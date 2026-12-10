#!/usr/bin/env python3
"""Fill the Spanish sermon slides in Canva by running Claude Code (which has the Canva connector).

  sermon-slides designs                                   list the designs in the Canva folder
  sermon-slides fill --design 2026-12-07 --notes <file.md> [--reset]
  sermon-slides info --notes <file.md>                    title and primary text read from the notes (no Canva)

`fill` runs `claude -p` in /srv/sermones with the canva-verse-slides skill
(.claude/skills/canva-verse-slides/SKILL.md), allowing only the Canva connector, reading files and
python3. It takes several minutes. The full log is kept in ~/.cache/sermon-slides/.
"""
import argparse
import datetime
import importlib.util
import os
import subprocess
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parents[4]
CLAUDE_SKILL = REPO / '.claude' / 'skills' / 'canva-verse-slides' / 'SKILL.md'
VAULT = Path(os.environ.get('SERMON_ROOT', '/home/exedev/vaults/Sermons'))
FOLDER_ID = 'FAHXj8EzeMw'
FOLDER_LINK = 'https://canva.link/asj76a7unc709pt'
LOGS = Path.home() / '.cache' / 'sermon-slides'
SERMON_PY = REPO / '.agents' / 'skills' / 'sermon-html' / 'scripts' / 'sermon.py'
CANVA = 'mcp__claude_ai_Canva'
READ_ONLY = ','.join(f'{CANVA}__{t}' for t in ('list-folder-items', 'search-folders', 'search-designs', 'help'))
FILL_TOOLS = f'{CANVA},Read,Grep,Glob,Bash(python3:*)'


def notes_info(notes):
    """Title, English title and primary text of the notes, read by the sermon-html parser
    (sermon.py titles()): YAML frontmatter name-spanish / name / primary-text-spanish
    (primary-text-english as fallback); older notes without them are read from the body."""
    spec = importlib.util.spec_from_file_location('sermon', SERMON_PY)
    sermon = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(sermon)
    return sermon.titles(notes)


NOTES_FORMAT = (
    'About the notes file: it may start with YAML frontmatter (from a first line `---` to the next `---`: '
    'name, name-spanish, primary-text-english, primary-text-spanish, sermon-lang, tags). That block is '
    'metadata (the title and passage above were read from it): never make a slide from it, and start '
    'reading the slides after it. Verse slides come only from the `>` blockquotes. In a callout such as '
    '`> [!verse] Lucas 1:5-17` the `[!verse]` marker is not part of the reference (the reference box is '
    '`Lucas 1:5-17`); a `> [!quote]` callout is not Scripture.\n')


def describe(t):
    return (f'Sermon title (Spanish): {t["h1"] or "(none)"}\n'
            f'Sermon title (English): {t["en"] or "(none)"}\n'
            f'Primary text: {t["first_ref"] or "(none)"}\n'
            f'Read from: {"YAML frontmatter" if t["from_meta"] else "the body (older notes, no frontmatter title)"}\n')


def check_notes(path):
    notes = Path(path).expanduser().resolve()
    if not notes.is_file() or notes.suffix.lower() != '.md':
        print(f'FAIL: notes file not found or not .md: {notes}')
        return None
    if VAULT.resolve() not in notes.parents:
        print(f'FAIL: notes file must be in the vault ({VAULT}): {notes}')
        return None
    return notes


def cmd_info(a):
    notes = check_notes(a.notes)
    if not notes:
        return 1
    print(f'Notes file: {notes}')
    print(describe(notes_info(notes)), end='')
    return 0


def run_claude(prompt, tools, log_name, timeout):
    LOGS.mkdir(parents=True, exist_ok=True)
    log = LOGS / f'{datetime.datetime.now():%Y%m%d-%H%M%S}-{log_name}.log'
    cmd = ['claude', '-p', prompt, '--allowedTools', tools]
    with open(log, 'w', encoding='utf-8') as f:
        f.write(f'$ claude -p <prompt> --allowedTools {tools}\n--- prompt ---\n{prompt}\n--- output ---\n')
        f.flush()
        try:
            r = subprocess.run(cmd, cwd=REPO, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                               text=True, timeout=timeout)
            out, code = r.stdout, r.returncode
        except subprocess.TimeoutExpired as e:
            out = (e.stdout or b'').decode() if isinstance(e.stdout, bytes) else (e.stdout or '')
            out += f'\nFAIL: claude did not finish within {timeout // 60} minutes.'
            code = 124
        f.write(out)
    print(out.strip())
    print(f'\n(log: {log})')
    if code != 0:
        print(f'FAIL: claude exited with code {code}')
    return 1 if code != 0 or '\nFAIL:' in '\n' + out else 0


def cmd_designs(_):
    prompt = (f'Using only the Canva tools, list the items in the Canva folder {FOLDER_ID} '
              f'("Message Slides Spanish", {FOLDER_LINK}). Change nothing. Print only one line per design, '
              'newest first: `<title> | <design ID> | <page count> | <last modified, America/Los_Angeles>`.')
    return run_claude(prompt, READ_ONLY, 'designs', 300)


def cmd_fill(a):
    notes = check_notes(a.notes)
    if not notes:
        return 1
    t = notes_info(notes)
    print(describe(t), end='')
    prompt = (f'Read {CLAUDE_SKILL} and follow it exactly.\n\n'
              f'Design name: {a.design.strip()}\n'
              f'Notes file: {notes}\n' + describe(t) + NOTES_FORMAT +
              f'Reset (delete slides 4 and later): {"yes" if a.reset else "no"}\n' +
              ('Custom main-point slides must be kept: slide 2 is point 1, slide 4 is point 2, slide 5 is point 3. Keep slide 1 and slide 3 as the verse template. Do not create, change or delete the custom main-point slides.\n' if a.keep_custom_points else ''))
    return run_claude(prompt, FILL_TOOLS, f'fill-{a.design.strip().replace("/", "-")}', a.timeout * 60)


def main():
    ap = argparse.ArgumentParser(prog='sermon-slides', description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest='cmd', required=True)
    sub.add_parser('designs')
    i = sub.add_parser('info')
    i.add_argument('--notes', required=True, help='sermon .md file in the vault')
    f = sub.add_parser('fill')
    f.add_argument('--design', required=True, help='design title in the "Message Slides Spanish" folder')
    f.add_argument('--notes', required=True, help='sermon .md file in the vault')
    f.add_argument('--reset', action='store_true', help='delete slides 4 and later before filling')
    f.add_argument('--keep-custom-points', action='store_true', help='keep custom main-point slides; use slide 3 as the only verse template')
    f.add_argument('--timeout', type=int, default=40, help='minutes (default 40)')
    a = ap.parse_args()
    return {'designs': cmd_designs, 'info': cmd_info, 'fill': cmd_fill}[a.cmd](a)


if __name__ == '__main__':
    sys.exit(main())
