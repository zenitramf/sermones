#!/usr/bin/env python3
"""Sermon pulpit pages: notes (.md in the Obsidian vault) -> <yyyy-MM-dd>.html in this repository.

The sermon body (content.html) is written by the agent (Shelley) following ../build-agent.md.
This script does everything else: finds the notes and cover image, checks the agent's output
against the notes word for word, assembles the page from ../template.html, and rebuilds index.html.

  sermon list                      dates with notes, cover image, and whether a page exists
  sermon info 2026-11-29           how the notes are read: title, reference, body (changes nothing)
  sermon prepare 2026-11-29        copy the notes to the work folder for the agent
  sermon assemble 2026-11-29       check the agent's content.html and build the page
  sermon check 2026-11-29          check a built page against its notes (PASS / FAIL)
  sermon check 2026-11-22 --shell-only
  sermon update-shell [DATE]       put built pages in the current template.html (no agent)

Needs only Python 3 and ImageMagick (convert, identify).
"""
import argparse
import base64
import html
import os
import re
import shutil
import subprocess
import sys
import unicodedata
from datetime import date as Date
from pathlib import Path

SKILL_DIR = Path(__file__).resolve().parent.parent
REPO_ROOT = SKILL_DIR.parent.parent.parent
DEFAULT_SERMON_ROOT = Path('/home/exedev/vaults/Sermons')
WORK_ROOT = Path(os.environ.get('SERMON_WORK', Path.home() / '.cache' / 'sermon-build'))
DATE_RE = re.compile(r'^\d{4}-\d{2}-\d{2}$')
SPANISH_SUFFIX = re.compile(r'\s*\((Español|Espanol|Spanish)\)\s*$', re.I)
MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto',
          'septiembre', 'octubre', 'noviembre', 'diciembre']
SUPERSCRIPTS = '⁰¹²³⁴⁵⁶⁷⁸⁹'
LETTER = r'[^\W\d_]'


class Fail(Exception):
    pass


def read_text(path):
    with open(path, encoding='utf-8-sig', newline='') as f:
        return f.read()


def write_text(path, text):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    with open(path, 'w', encoding='utf-8', newline='') as f:
        f.write(text)


def read_lines(path):
    return re.split(r'\r\n|\r|\n', read_text(path))


# ---------- finding things ----------

def sermon_root(arg=None):
    if arg:
        return Path(arg)
    if os.environ.get('SERMON_ROOT'):
        return Path(os.environ['SERMON_ROOT'])
    local = REPO_ROOT / 'sermon-root.local.txt'
    if local.exists():
        return Path(read_text(local).strip())
    if DEFAULT_SERMON_ROOT.exists():
        return DEFAULT_SERMON_ROOT
    raise Fail(f'Sermon folder unknown. Pass --sermon-root, set SERMON_ROOT, or put the path in {local}')


def find_markdown(root, d):
    """<root>/<year>/<yyyy-MM-dd>*.md (files in subfolders such as Notes are not sermons)."""
    folder = root / d[:4]
    found = sorted(p for p in folder.glob(f'{d}*.md') if p.is_file()) if folder.is_dir() else []
    if not found:
        raise Fail(f'No sermon notes for {d} in {folder} (expected a file named {d}-<passage>.md).')
    if len(found) > 1:
        raise Fail(f'More than one .md for {d}: {", ".join(p.name for p in found)}. Pass --markdown.')
    return found[0]


def find_covers(root, d):
    """Only <yyyy-MM-dd>-cover.png|jpg|jpeg goes on the page, from <root>/<year>/Images or <root>/Images.
    Every other image for a date (diagrams, mind maps) is for the notes and is never used."""
    out = []
    for folder in (root / d[:4] / 'Images', root / 'Images'):
        if folder.is_dir():
            out += [p for p in folder.iterdir() if p.is_file() and p.stem.lower() == f'{d}-cover'
                    and re.fullmatch(r'\.(png|jpe?g)', p.suffix, re.I)]
    return out


def select_cover(root, d):
    covers = find_covers(root, d)
    return max(covers, key=lambda p: p.stat().st_size) if covers else None


def to_html_text(s):
    return s.replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;').replace('"', '&quot;')


def image_size(path):
    out = subprocess.run(['identify', '-format', '%w %h\n', str(path)], check=True,
                         capture_output=True, text=True).stdout.split('\n')[0].split()
    return int(out[0]), int(out[1])


def save_cover(src, out_path):
    """At most 1100 px wide, JPEG quality 72. Returns (width, height) for the <img> tag."""
    out_path.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run(['convert', f'{src}[0]', '-auto-orient', '-background', 'white', '-flatten',
                    '-resize', '1100x>', '-strip', '-quality', '72', f'jpg:{out_path}'], check=True)
    return image_size(out_path)


def hero_html(src, alt, w, h):
    return f'<figure class="hero"><img src="{src}" alt="{to_html_text(alt)}" width="{w}" height="{h}"></figure>'


# ---------- text comparison ----------

def plain(s):
    """Letters and digits only, lower case, superscript digits made plain. Accents are kept."""
    s = html.unescape(s)
    s = ''.join(str(SUPERSCRIPTS.index(c)) if c in SUPERSCRIPTS else c for c in s)
    return ''.join(c for c in s.lower() if unicodedata.category(c)[0] == 'L' or unicodedata.category(c) == 'Nd')


def html_plain(h):
    h = re.sub(r'(?s)<(script|style)\b.*?</\1>', ' ', h)
    return plain(re.sub(r'<[^>]+>', ' ', h))


def remove_markdown(line):
    """The words of one Markdown line, without its Markdown syntax."""
    t = re.sub(r'<!--.*?-->', '', line)
    t = re.sub(r'^\s{0,3}#{1,6}\s+', '', t)
    t = re.sub(r'^\s*(>\s?)+', '', t)
    t = re.sub(CALLOUT, '', t)  # Obsidian callout marker: '> [!verse] Marcos 10:46-52'
    t = re.sub(r'^\s*([-*+]|\d+[.)])\s+', '', t)
    t = re.sub(r'!\[[^\]]*\]\([^)]*\)', '', t)
    t = re.sub(r'\[([^\]]*)\]\([^)]*\)', r'\1', t)
    return t.strip()


def yaml_scalar(v):
    """One YAML scalar as text: quotes removed, a trailing ' # comment' dropped."""
    v = v.strip()
    if len(v) >= 2 and v[0] == v[-1] == '"':
        return re.sub(r'\\(.)', r'\1', v[1:-1])
    if len(v) >= 2 and v[0] == v[-1] == "'":
        return v[1:-1].replace("''", "'")
    return re.sub(r'\s+#.*$', '', v).strip()


def split_frontmatter(lines):
    """YAML frontmatter: a '---' first line, up to the next '---' (or '...') line.
    Returns (metadata dict, index of the first body line). No frontmatter: ({}, 0).
    Only what the notes use is read: 'key: value' and 'key:' followed by '  - item' lines
    (or 'key: [a, b]'). Lists come back as Python lists."""
    if not lines or lines[0].strip() != '---':
        return {}, 0
    end = next((i for i in range(1, len(lines)) if lines[i].strip() in ('---', '...')), None)
    if end is None:
        return {}, 0
    meta, key = {}, None
    for l in lines[1:end]:
        if not l.strip() or l.lstrip().startswith('#'):
            continue
        item = re.match(r'\s*-\s+(.*)$', l)
        if item and key is not None:
            if not isinstance(meta[key], list):
                meta[key] = [] if meta[key] == '' else [meta[key]]
            meta[key].append(yaml_scalar(item.group(1)))
            continue
        kv = re.match(r'([^\s:][^:]*?)\s*:(?:\s+(.*))?$', l)
        if kv and not l[0].isspace():
            key, val = kv.group(1).strip(), (kv.group(2) or '').strip()
            flow = re.fullmatch(r'\[(.*)\]', val)
            meta[key] = [yaml_scalar(x) for x in flow.group(1).split(',') if x.strip()] if flow else yaml_scalar(val)
    return meta, end + 1


def frontmatter(path):
    return split_frontmatter(read_lines(path))[0]


def meta_text(meta, key):
    """A frontmatter field as one line of text ('' if missing, empty or a list)."""
    v = meta.get(key, '')
    return re.sub(r'\s+', ' ', v).strip() if isinstance(v, str) else ''


def body_lines(path):
    """The lines of the notes after the YAML frontmatter (all lines if there is none)."""
    lines = read_lines(path)
    return lines[split_frontmatter(lines)[1]:]


def read_markdown(path):
    """Every line of the notes that has words, with whether it is in the title block.
    The YAML frontmatter is metadata, not text: it is left out entirely."""
    paras, in_comment, in_title = [], False, True
    for l in body_lines(path):
        if in_comment:
            if '-->' in l:
                in_comment = False
            continue
        if '<!--' in l and '-->' not in l:
            in_comment = True
            continue
        if re.match(r'\s*##', l):
            in_title = False
        t = remove_markdown(l)
        if re.match(r'\s*#\s', l):
            t = SPANISH_SUFFIX.sub('', t)
        p = plain(t)
        if p:
            paras.append({'raw': l, 'text': t, 'plain': p, 'in_title': in_title})
    return paras


CALLOUT = r'^\[![\w-]+\][+-]?\s*'
REF_RE = re.compile(r'^\s*([1-3]\s*)?' + LETTER + r'(?:' + LETTER + r'|[.\s])*\s\d+(\s*:\s*\d+([\-–,]\s*\d+)*)?\s*$', re.I)


def titles(path):
    """The page title, English subtitle and verse reference.

    New notes keep them in the YAML frontmatter: name-spanish (the big title), name (the
    English subtitle), primary-text-spanish (the reference; primary-text-english if there is no
    Spanish one). Each field the frontmatter lacks comes from the body, read the old way
    ('# English title (Español)', then the first plain line, then the first '>' reference line).
    'from_meta' is True when the frontmatter supplies a title."""
    meta = frontmatter(path)
    old = body_titles(body_lines(path))
    fm_es, fm_en = meta_text(meta, 'name-spanish'), meta_text(meta, 'name')
    fm_ref = meta_text(meta, 'primary-text-spanish') or meta_text(meta, 'primary-text-english')
    from_meta = bool(fm_es or fm_en)
    if from_meta:
        es = fm_es or old['es']
        en = fm_en or old['hash']
        if not es:  # only an English name: it is the only title there is
            es, en = en, ''
        if plain(en) == plain(es):
            en = ''
        h1 = es
    else:
        h1, en = old['h1'], old['en']
    lang = meta.get('sermon-lang', '')
    lang = [lang] if isinstance(lang, str) and lang else lang if isinstance(lang, list) else []
    return {'h1': h1, 'en': en, 'first_ref': fm_ref or old['first_ref'],
            'lang': lang, 'from_meta': from_meta}


def body_titles(lines):
    """Old notes' title block: '# English title (Español)' then the first plain line (the Spanish
    title), and the first '>' line that is only a reference."""
    en = es = ref = ''
    for l in lines:
        m = re.match(r'\s*#\s+(.+)$', l)
        if not en and m:
            en = SPANISH_SUFFIX.sub('', m.group(1)).strip()
            continue
        if re.match(r'\s*##', l) and not es:
            es = '-'
        if not es and l.strip() and not re.match(r'\s*[>#-]', l):
            es = re.sub(r'\s+', ' ', re.sub(r'[*_]', '', remove_markdown(l)))
        m = re.match(r'\s*>\s*(.+?)\s*$', l)
        if not ref and m:
            q = re.sub(r'[*_]', '', re.sub(CALLOUT, '', m.group(1)))
            if len(q) < 60 and REF_RE.match(q):
                ref = q.strip()
    if es == '-':
        es = ''
    es = es.strip().rstrip('.')
    return {'h1': es or en, 'en': en if es else '', 'first_ref': ref, 'hash': en, 'es': es}


def content_blocks(content):
    """The text blocks a reader sees in the body, without the point numbers and box labels."""
    c = re.sub(r'<span class="(num|tag)">.*?</span>', ' ', content)
    out = []
    for m in re.finditer(r'(?s)<(p|h[2-4])\b[^>]*>(.*?)</\1>|<span class="ref">(.*?)</span>|<li\b[^>]*>(.*?)(?=<ul|<ol|<li\b|</li>)', c):
        inner = ' '.join(g or '' for g in (m.group(2), m.group(3), m.group(4)))
        text = html.unescape(re.sub(r'\s+', ' ', re.sub(r'<[^>]+>', ' ', inner)).strip())
        if len(plain(text)) >= 2:
            out.append(text)
    return out


def short(s):
    return s[:90] + '…' if len(s) > 90 else s


def compare_text(md_path, reader_html, content_html):
    """Compare page text with the notes both ways. Returns a list of problems (empty = match)."""
    problems = []
    paras = read_markdown(md_path)  # without the YAML frontmatter, which is never on the page
    page_plain = html_plain(reader_html)
    body_plain = html_plain(content_html)  # order is checked in the body only
    lenient = titles(md_path)['from_meta']
    pos = 0
    for i, p in enumerate(paras):
        if p['in_title']:  # the page shows the title block in its own order; only check it is there
            # When the frontmatter has the title, lines before the first ## are skipped by the
            # rules (build-agent.md), so they are not required: title_block_notes() lists them.
            if not lenient and p['plain'] not in page_plain:
                problems.append(f'missing from page: {short(p["text"])}')
            continue
        at = body_plain.find(p['plain'], pos)
        nxt = body_plain.find(paras[i + 1]['plain'], pos) if i + 1 < len(paras) else -1
        if at >= 0 and 0 <= nxt < at:
            problems.append(f'out of order (moved from where the notes have it): {short(p["text"])}')
        elif at >= 0:
            pos = at + len(p['plain'])
        elif p['plain'] in body_plain:
            problems.append(f'out of order (moved from where the notes have it): {short(p["text"])}')
        else:
            problems.append(f'missing from page: {short(p["text"])}')
    md_plain = ''.join(p['plain'] for p in paras)
    for b in content_blocks(content_html):
        if plain(b) not in md_plain:
            problems.append(f'not in the notes (changed or added text): {short(b)}')
    return problems


def title_block_notes(md_path, reader_html):
    """Text before the first ## that is not on the page (title in the frontmatter only).
    Not an error: shown so the pastor knows, e.g., a verse typed above the first section."""
    if not titles(md_path)['from_meta']:
        return []
    page_plain = html_plain(reader_html)
    return [f'not on the page (before the first ##, skipped): {short(p["text"])}'
            for p in read_markdown(md_path) if p['in_title'] and p['plain'] not in page_plain]


# ---------- page assembly ----------

def toc(content):
    """Menu entries from the body's sections: <section id data-label [class="sub"]><h2|h3>..."""
    out = []
    for m in re.finditer(r'(?s)<section\b([^>]*)>\s*<(h2|h3)>(.*?)</\2>', content):
        attrs, head = m.group(1), m.group(3)
        idm = re.search(r'\bid="([^"]+)"', attrs)
        if not idm:
            continue
        num = re.search(r'<span class="num">(\d+)</span>', head)
        text = re.sub(r'\s+', ' ', re.sub(r'<[^>]+>', '', re.sub(r'<span class="num">.*?</span>', '', head))).strip()
        n = f'<span class="n">{num.group(1)}</span>' if num else ''
        cls = ' class="sub"' if re.search(r'class="[^"]*\bsub\b', attrs, re.I) else ''
        out.append(f'<li><a{cls} href="#{idm.group(1)}">{n}{text}</a></li>')
    return out


STYLES = '\n'.join([
    '<link rel="preload" href="assets/fonts/alegreya-sans-400.woff2" as="font" type="font/woff2" crossorigin>',
    '<link rel="preload" href="assets/fonts/alegreya.woff2" as="font" type="font/woff2" crossorigin>',
    '<link rel="stylesheet" href="assets/sermon.css">',
])
SCRIPTS = '<script src="assets/sermon.js"></script>'


def new_page(parts):
    """parts: title, eyebrow, h1 (escaped), en ('<p class="en">…' or ''), hero, toc (list), content."""
    t = read_text(SKILL_DIR / 'template.html')
    for key, val in (('STYLES', STYLES), ('SCRIPTS', SCRIPTS), ('PAGE_TITLE', parts['title']),
                     ('HERO', parts['hero']), ('EYEBROW', parts['eyebrow']), ('H1', parts['h1']),
                     ('EN', parts['en']), ('TOC', '\n      '.join(parts['toc'])),
                     ('CONTENT', parts['content'].rstrip() + '\n')):
        t = t.replace('{{' + key + '}}', val)
    return t


def page_parts(h):
    """Read the parts back out of a built page."""
    def g(p):
        m = re.search(p, h)
        return m.group(1) if m else ''

    def v(p):
        m = re.search(p, h)
        return m.group(0) if m else ''
    return {
        'title': g(r'<title>(.*?)</title>'),
        'hero': v(r'(?s)<figure class="hero">.*?</figure>'),
        'eyebrow': g(r'<div class="eyebrow">(.*?)</div>'),
        'h1': g(r'(?s)<h1>(.*?)</h1>'),
        'en': v(r'<p class="en">.*?</p>'),
        'toc': [x for x in re.split(r'\r?\n\s*', g(r'(?s)<ol id="toc">\s*(.*?)\s*</ol>')) if x],
        'content': g(r'(?s)</header>\s*?\n(.*?)\s*(?:<p class="end">.*?</p>\s*)?</main>').lstrip('\r\n'),
    }


def reader_html(h):
    m = re.search(r'(?s)<main>(.*?)</main>', h)
    return m.group(1) if m else ''


def built_pages(out_dir):
    return sorted((p for p in out_dir.iterdir() if p.is_file() and re.fullmatch(r'\d{4}-\d{2}-\d{2}\.html', p.name)),
                  key=lambda p: p.name, reverse=True)


def write_index(out_dir):
    items = []
    for p in built_pages(out_dir):
        m = re.search(r'<title>(.*?)</title>', read_text(p))
        items.append(f'  <li><a href="{p.name}"><span class="d">{p.stem}</span>{m.group(1) if m else ""}</a></li>')
    write_text(out_dir / 'index.html', f'''<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>Sermones</title>
<link rel="stylesheet" href="assets/sermon.css">
</head>
<body class="list">
<main>
<h1>Sermones</h1>
<ul class="list-items">
{chr(10).join(items)}
</ul>
</main>
<script src="assets/sermon.js"></script>
</body>
</html>''')


# ---------- commands ----------

def need_date(d):
    if not d or not DATE_RE.match(d):
        raise Fail(f"Pass the date as yyyy-MM-dd (for example 2026-11-29). Got '{d}'.")
    Date.fromisoformat(d)
    return d


def cmd_list(a):
    root, out_dir = sermon_root(a.sermon_root), Path(a.out_dir)
    years = sorted((p for p in root.iterdir() if p.is_dir() and re.fullmatch(r'\d{4}', p.name)), key=lambda p: p.name, reverse=True)[:2]
    for y in years:
        for md in sorted((p for p in y.glob('*.md') if re.match(r'\d{4}-\d{2}-\d{2}', p.name)), key=lambda p: p.name, reverse=True):
            d = md.name[:10]
            built = 'yes' if (out_dir / f'{d}.html').exists() else 'no '
            print(f'{d}  cover:{len(find_covers(root, d))}  page:{built}  {md.name}')


def cmd_info(a):
    """How the notes are read (titles, reference, what the check compares). Changes nothing."""
    if a.markdown:
        md = Path(a.markdown)
    else:
        md = find_markdown(sermon_root(a.sermon_root), need_date(a.date))
    lines = read_lines(md)
    meta, start = split_frontmatter(lines)
    t = titles(md)
    paras = read_markdown(md)
    print(f'Notes:         {md}')
    print(f'Frontmatter:   ' + (f'lines 1-{start}: ' + ', '.join(meta) if start else 'none'))
    print(f'Title source:  {"frontmatter" if t["from_meta"] else "body (# line, first plain line)"}')
    print(f'Title:         {t["h1"]}')
    print(f'EnglishTitle:  {t["en"]}')
    print(f'Reference:     {t["first_ref"]}')
    print(f'Language:      {", ".join(t["lang"])}')
    head = [p['text'] for p in paras if p['in_title']]
    print(f'Before ##:     {len(head)} line(s)' + (' (skipped; not required on the page)' if t['from_meta'] else ' (required on the page)'))
    for x in head:
        print(f'    {short(x)}')
    print(f'Body lines:    {len(paras) - len(head)} (compared word for word, in order)')
    return 0


def work_dir(d):
    return WORK_ROOT / d


def cmd_prepare(a):
    d = need_date(a.date)
    md = Path(a.markdown) if a.markdown else find_markdown(sermon_root(a.sermon_root), d)
    w = work_dir(d)
    if w.exists():
        shutil.rmtree(w)
    w.mkdir(parents=True)
    shutil.copyfile(md, w / 'sermon.md')
    (w / 'source.txt').write_text(str(md) + '\n', encoding='utf-8')
    t = titles(md)
    print(f'Notes:        {md}')
    print(f'Title:        {t["h1"]}' + (f'  ({t["en"]})' if t['en'] else ''))
    print(f'Reference:    {t["first_ref"] or "(none)"}')
    print(f'Work folder:  {w}')
    print(f'Next: follow {SKILL_DIR / "build-agent.md"} to turn {w / "sermon.md"} into {w / "content.html"},')
    print(f'      then run: sermon assemble {d}')


def cmd_assemble(a):
    d = need_date(a.date)
    out_dir = Path(a.out_dir)
    w = work_dir(d)
    content_file, feedback_file = w / 'content.html', w / 'feedback.txt'
    if not (w / 'source.txt').exists():
        raise Fail(f'No work folder for {d}. Run: sermon prepare {d}')
    md = Path((w / 'source.txt').read_text(encoding='utf-8').strip())
    if not md.exists():
        raise Fail(f'The notes moved or were renamed: {md}. Run: sermon prepare {d}')
    if not content_file.exists():
        raise Fail(f'{content_file} does not exist yet. Write it following build-agent.md first.')

    content = read_text(content_file)
    content = re.sub(r'^\s*```\w*\s*', '', content)
    content = re.sub(r'\s*```\s*$', '', content).strip()
    t = titles(md)
    problems = []
    if not re.match(r'<section\b', content):
        problems.append('content.html must start with <section')
    if re.search(r'(?i)<(script|style|iframe|img|link|meta)\b|\son\w+\s*=|\sstyle\s*=', content):
        problems.append('content.html contains a tag or attribute that is not allowed (script/style/img/on…=/style=)')
    entries = toc(content)
    if not entries:
        problems.append('no <section id=… data-label=…><h2|h3> headings found')
    reader = f'<h1>{to_html_text(t["h1"])}</h1><p>{to_html_text(t["en"])}</p>\n{content}'
    problems += compare_text(md, reader, content)
    if problems:
        write_text(feedback_file, '\n'.join(problems) + '\n')
        print(f'FAIL: content.html does not match the notes ({len(problems)} problem(s)). Nothing was written.')
        for p in problems[:25]:
            print(f'  - {p}')
        print(f'  (full list in {feedback_file}; fix content.html and run assemble again)')
        return 1
    if feedback_file.exists():
        feedback_file.unlink()
    for n in title_block_notes(md, reader):
        print(f'  note: {n}')

    hero, image_used = '', 'none'
    cover = select_cover(sermon_root(a.sermon_root), d)
    if cover:
        w_, h_ = save_cover(cover, out_dir / 'img' / f'{d}.jpg')
        hero = hero_html(f'img/{d}.jpg', t['h1'], w_, h_)
        image_used = cover.name

    when = Date.fromisoformat(d)
    eyebrow = f'{when.day} de {MONTHS[when.month - 1]} de {when.year}'
    if t['first_ref']:
        eyebrow += f' · {t["first_ref"]}'
    parts = {
        'title': to_html_text(t['h1']), 'eyebrow': to_html_text(eyebrow), 'h1': to_html_text(t['h1']),
        'en': f'<p class="en">{to_html_text(t["en"])}</p>' if t['en'] else '',
        'hero': hero, 'toc': entries, 'content': content,
    }
    page = out_dir / f'{d}.html'
    write_text(page, new_page(parts))
    write_index(out_dir)
    print(f'Notes:         {md}')
    print(f'Title:         {t["h1"]}')
    print(f'EnglishTitle:  {t["en"]}')
    print(f'Image:         {image_used}')
    points = content.count('<span class="num">')
    scripture = content.count('class="scripture"')
    illus = content.count('class="illus"')
    print(f'Points:        {points}')
    print(f'Sections:      {len(entries)}')
    print(f'Scripture:     {scripture}')
    print(f'Illustrations: {illus}')
    print(f'Page:          {page}')
    return 0


def cmd_check(a):
    d = need_date(a.date)
    out_dir = Path(a.out_dir)
    page = out_dir / f'{d}.html'
    if not page.exists():
        print(f'FAIL: page not found: {page}')
        return 1
    h = read_text(page)
    problems, checked, notes = [], 0, []
    if not a.shell_only:
        root = sermon_root(a.sermon_root)
        md = Path(a.markdown) if a.markdown else find_markdown(root, d)
        problems += compare_text(md, reader_html(h), page_parts(h)['content'])
        notes = title_block_notes(md, reader_html(h))
        checked = len(read_markdown(md))
        if find_covers(root, d) and 'class="hero"' not in h:
            problems.append('a cover image exists for this date but the page has none')
    if re.search(r'\{\{[A-Z_]+\}\}', h):
        problems.append('template placeholder left in the page')
    for asset in ('assets/sermon.css', 'assets/sermon.js'):
        if asset not in h:
            problems.append(f'page does not use the shared {asset}')
        elif not (out_dir / asset).exists():
            problems.append(f'{asset} is missing')
    if re.search(r'(?s)<style>.*</style>|<script>', h):
        problems.append('page has its own inline styles or script (should use the shared files)')
    css = out_dir / 'assets/sermon.css'
    if css.exists() and not re.search(r'\[hidden\]\s*\{\s*display:\s*none', read_text(css)):
        problems.append('menu would show open: [hidden] rule missing from sermon.css')
    if not re.search(r'id="sheet"[^>]*\shidden', h):
        problems.append('menu is not hidden at start')
    for m in re.finditer(r'<img\b[^>]*\bsrc="([^"]+)"', h):
        src = m.group(1)
        if src.startswith('data:'):
            problems.append('image is embedded in the page (should be a file in img/)')
        elif not (out_dir / src).exists():
            problems.append(f'image file missing: {src}')
    index = out_dir / 'index.html'
    if not index.exists() or f'{d}.html' not in read_text(index):
        problems.append('index.html does not link to the page')
    kb = round(page.stat().st_size / 1024)
    if problems:
        print(f'FAIL: {len(problems)} problem(s) in {page}')
        for p in problems:
            print(f'  - {p}')
        return 1
    what = 'shell OK' if a.shell_only else f'{checked} lines of the notes found'
    image = 'yes' if 'class="hero"' in h else 'none'
    print(f'PASS: {what} in {page} ({kb} KB, image: {image})')
    for n in notes:
        print(f'  note: {n}')
    return 0


def cmd_update_shell(a):
    out_dir = Path(a.out_dir)
    pages = built_pages(out_dir)
    if a.date:
        pages = [p for p in pages if p.stem == a.date]
    if not pages:
        raise Fail(f'No pages found in {out_dir}' + (f' for {a.date}' if a.date else '') + '.')
    for p in pages:
        parts = page_parts(read_text(p))
        if not parts['content']:
            print(f'skipped {p.name}: could not find the sermon body')
            continue
        m = re.search(r'src="data:image/(jpeg|png);base64,([^"]+)"', parts['hero'])
        if m:
            rel = f'img/{p.stem}.{"png" if m.group(1) == "png" else "jpg"}'
            (out_dir / 'img').mkdir(exist_ok=True)
            (out_dir / rel).write_bytes(base64.b64decode(m.group(2)))
            w_, h_ = image_size(out_dir / rel)
            alt = re.search(r'alt="([^"]*)"', parts['hero'])
            parts['hero'] = hero_html(rel, html.unescape(alt.group(1) if alt else ''), w_, h_)
        write_text(p, new_page(parts))
        print(f'updated {p.name}' + (' (image moved to img/)' if m else ''))
    write_index(out_dir)
    return 0


def main():
    ap = argparse.ArgumentParser(prog='sermon', description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--sermon-root', help='Obsidian vault folder (default: $SERMON_ROOT or /home/exedev/vaults/Sermons)')
    ap.add_argument('--out-dir', default=str(REPO_ROOT), help='site folder (default: this repository)')
    sub = ap.add_subparsers(dest='cmd', required=True)
    sub.add_parser('list')
    s = sub.add_parser('info', help='show how the notes are read (title, reference, body); changes nothing')
    s.add_argument('date', nargs='?')
    s.add_argument('--markdown', help='read this notes file instead of finding it by date')
    for name in ('prepare', 'assemble'):
        s = sub.add_parser(name)
        s.add_argument('date')
        if name == 'prepare':
            s.add_argument('--markdown', help='use this notes file instead of finding it by date')
    s = sub.add_parser('check')
    s.add_argument('date')
    s.add_argument('--markdown')
    s.add_argument('--shell-only', action='store_true', help='check only the shell (page has no notes)')
    s = sub.add_parser('update-shell')
    s.add_argument('date', nargs='?')
    a = ap.parse_args()
    try:
        if a.cmd == 'info' and not (a.date or a.markdown):
            raise Fail('Pass a date or --markdown <file>.')
        return {'list': cmd_list, 'info': cmd_info, 'prepare': cmd_prepare, 'assemble': cmd_assemble,
                'check': cmd_check, 'update-shell': cmd_update_shell}[a.cmd](a) or 0
    except Fail as e:
        print(f'FAIL: {e}')
        return 1


if __name__ == '__main__':
    sys.exit(main())
