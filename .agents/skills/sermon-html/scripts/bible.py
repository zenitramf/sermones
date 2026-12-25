"""Bible passages for the sermon pages, from the verse-copier's database (KJV and RVR1960).

Reads /srv/verse-copier/bible.sqlite (or $BIBLE_DB), which the verse-copier plugin in obsidian-sermon-tools
publishes. The book names and abbreviations are the ones in that plugin (src/lib/books.ts).
"""
import os
import re
import sqlite3
import unicodedata
from pathlib import Path

DB = Path(os.environ.get('BIBLE_DB', '/srv/verse-copier/bible.sqlite'))
TRANSLATION = {'en': 'KJV', 'es': 'RVR1960'}

# (English, Spanish, chapters, abbreviations), in the database's order: Genesis is book 1.
BOOKS = [
    ('Genesis', 'Génesis', 50, 'gn ge'),
    ('Exodus', 'Éxodo', 40, 'ex exo'),
    ('Leviticus', 'Levítico', 27, 'lv le'),
    ('Numbers', 'Números', 36, 'nm nu nb'),
    ('Deuteronomy', 'Deuteronomio', 34, 'dt dtn'),
    ('Joshua', 'Josué', 24, 'jsh'),
    ('Judges', 'Jueces', 21, 'jdg jg jgs jc'),
    ('Ruth', 'Rut', 4, 'rt ru'),
    ('1 Samuel', '1 Samuel', 31, '1sa 1s 1sm'),
    ('2 Samuel', '2 Samuel', 24, '2sa 2s 2sm'),
    ('1 Kings', '1 Reyes', 22, '1kgs 1ki 1k 1r 1re'),
    ('2 Kings', '2 Reyes', 25, '2kgs 2ki 2k 2r 2re'),
    ('1 Chronicles', '1 Crónicas', 29, '1ch 1chr 1cr 1cro'),
    ('2 Chronicles', '2 Crónicas', 36, '2ch 2chr 2cr 2cro'),
    ('Ezra', 'Esdras', 10, 'ezr esd'),
    ('Nehemiah', 'Nehemías', 13, 'ne'),
    ('Esther', 'Ester', 10, 'est es'),
    ('Job', 'Job', 42, 'jb'),
    ('Psalms', 'Salmos', 150, 'ps psa psm pss psalm sal salmo sl'),
    ('Proverbs', 'Proverbios', 31, 'pr prv pro prov'),
    ('Ecclesiastes', 'Eclesiastés', 12, 'ec ecc eccl qoh qohelet'),
    ('Song of Solomon', 'Cantares', 8, 'ss sos song songofsongs cnt cant cantar cantardeloscantares'),
    ('Isaiah', 'Isaías', 66, 'is isa'),
    ('Jeremiah', 'Jeremías', 52, 'jr'),
    ('Lamentations', 'Lamentaciones', 5, 'la'),
    ('Ezekiel', 'Ezequiel', 48, 'ez eze ezk'),
    ('Daniel', 'Daniel', 12, 'dn da'),
    ('Hosea', 'Oseas', 14, 'ho os'),
    ('Joel', 'Joel', 3, 'jl'),
    ('Amos', 'Amós', 9, 'am'),
    ('Obadiah', 'Abdías', 1, 'ob obd abd'),
    ('Jonah', 'Jonás', 4, 'jon jnh'),
    ('Micah', 'Miqueas', 7, 'mi mic mq'),
    ('Nahum', 'Nahúm', 3, 'na'),
    ('Habakkuk', 'Habacuc', 3, 'hb hab'),
    ('Zephaniah', 'Sofonías', 3, 'zep zp sof'),
    ('Haggai', 'Hageo', 2, 'hg hag'),
    ('Zechariah', 'Zacarías', 14, 'zec zc zac'),
    ('Malachi', 'Malaquías', 4, 'ml'),
    ('Matthew', 'Mateo', 28, 'mt mat matt'),
    ('Mark', 'Marcos', 16, 'mk mr mc mrk'),
    ('Luke', 'Lucas', 24, 'lk lc luk lu'),
    ('John', 'Juan', 21, 'jn jhn jo'),
    ('Acts', 'Hechos', 28, 'ac act hch hech hechosdelosapostoles actsoftheapostles'),
    ('Romans', 'Romanos', 16, 'ro rm rom'),
    ('1 Corinthians', '1 Corintios', 16, '1co 1cor'),
    ('2 Corinthians', '2 Corintios', 13, '2co 2cor'),
    ('Galatians', 'Gálatas', 6, 'ga gl gal'),
    ('Ephesians', 'Efesios', 6, 'ep eph ef'),
    ('Philippians', 'Filipenses', 4, 'php phil pp flp fil'),
    ('Colossians', 'Colosenses', 4, 'cl'),
    ('1 Thessalonians', '1 Tesalonicenses', 5, '1th 1thes 1thess 1ts 1tes'),
    ('2 Thessalonians', '2 Tesalonicenses', 3, '2th 2thes 2thess 2ts 2tes'),
    ('1 Timothy', '1 Timoteo', 6, '1ti 1tm 1tim'),
    ('2 Timothy', '2 Timoteo', 4, '2ti 2tm 2tim'),
    ('Titus', 'Tito', 3, 'ti tt'),
    ('Philemon', 'Filemón', 1, 'phm phlm flm'),
    ('Hebrews', 'Hebreos', 13, 'he'),
    ('James', 'Santiago', 5, 'jas jm stg sant st'),
    ('1 Peter', '1 Pedro', 5, '1p 1pe 1pt 1pet 1ped'),
    ('2 Peter', '2 Pedro', 3, '2p 2pe 2pt 2pet 2ped'),
    ('1 John', '1 Juan', 5, '1jn 1jhn 1jo 1jua'),
    ('2 John', '2 Juan', 1, '2jn 2jhn 2jo 2jua'),
    ('3 John', '3 Juan', 1, '3jn 3jhn 3jo 3jua'),
    ('Jude', 'Judas', 1, 'jd jds'),
    ('Revelation', 'Apocalipsis', 22, 're rev rv ap apoc apocalypse revelations revelationofjohn'),
]
PSALMS = 19


class BadReference(Exception):
    pass


def book_key(s):
    """Lower case, no accents, spaces or punctuation; 'I' or 'Primera de' becomes 1."""
    s = ''.join(c for c in unicodedata.normalize('NFD', s.lower()) if not unicodedata.combining(c))
    words = re.sub(r'[^a-z0-9]+', ' ', s).split()
    while len(words) > 1 and words[0] in ('san', 'st', 'saint'):
        words.pop(0)
    ordinals = {'i': '1', 'ii': '2', 'iii': '3', 'first': '1', 'second': '2', 'third': '3', '1st': '1', '2nd': '2', '3rd': '3',
                'primera': '1', 'segunda': '2', 'tercera': '3', 'primer': '1', '1ra': '1', '2da': '2', '3ra': '3'}
    if len(words) > 1 and words[0] in ordinals:
        words[0] = ordinals[words[0]]
        if words[1] == 'de':
            words.pop(1)
    return ''.join(words)


NAMES = {}
for _i, (_en, _es, _n, _aliases) in enumerate(BOOKS, 1):
    for _k in [book_key(_en), book_key(_es), *_aliases.split()]:
        NAMES.setdefault(_k, _i)


def find_book(name):
    k = book_key(name)
    if k in NAMES:
        return NAMES[k]
    starts = {i for i, (en, es, _n, _a) in enumerate(BOOKS, 1) if len(k) >= 3 and (book_key(en).startswith(k) or book_key(es).startswith(k))}
    if len(starts) != 1:
        raise BadReference(f'no Bible book is called "{name.strip()}"')
    return starts.pop()


def parse(text):
    """'Lucas 2:8-20', 'Salmo 51:1-3, 7', 'Juan 3:36-4:2', 'Psalm 23' or 'Isaías 7:14; Mateo 1:23'
    -> [(book, [(chapter, verse, end chapter, end verse), ...]), ...]; verses are None for whole chapters."""
    out, book = [], None
    for part in re.sub(r'[–—]', '-', text).split(';'):
        m = re.fullmatch(r'\s*((?:[1-3]\s*)?[^\W\d_][^\d:,;-]*)?(\d[\d\s:,-]*)', part)
        if not m or not (m.group(1) or book):
            raise BadReference(f'"{part.strip()}" is not a Bible reference such as Lucas 2:8-20')
        if m.group(1):
            book = find_book(m.group(1))
        ranges, chapter = [], None
        if BOOKS[book - 1][2] == 1 and ':' not in m.group(2):
            chapter = 1  # 'Judas 3' is verse 3; these books have one chapter
        for item in re.sub(r'\s', '', m.group(2)).split(','):
            r = re.fullmatch(r'(?:(\d+):)?(\d+)(?:-(?:(\d+):)?(\d+))?', item)
            if not r:
                raise BadReference(f'"{item}" in "{text.strip()}" is not a verse or a range of verses')
            c, v, c2, v2 = (int(x) if x else None for x in r.groups())
            if c is None and chapter is None:  # whole chapters: 'Salmo 23', 'Isaías 52-53', or '3-4:2'
                ranges.append((v, None, c2 or v2 or v, v2 if c2 else None))
                continue
            chapter = c or chapter
            ranges.append((chapter, v, c2 or chapter, v2 or v))
            chapter = c2 or chapter
        out.append((book, ranges))
    return out


def label(passage, lang):
    """The reference in 'en' or 'es': 'Luke 2:8-20', 'Lucas 2:8-20'."""
    parts, last_book = [], None
    for book, ranges in passage:
        items, chapter = [], None
        for c, v, c2, v2 in ranges:
            if v is None:
                t = str(c) if c2 == c else f'{c}-{c2}' + (f':{v2}' if v2 else '')
            else:
                t = (f'{v}' if c == chapter else f'{c}:{v}') + ('' if (c2, v2) == (c, v) else f'-{v2}' if c2 == c else f'-{c2}:{v2}')
                chapter = c2
            items.append(t)
        name = BOOKS[book - 1][0 if lang == 'en' else 1]
        if book == PSALMS and len({x for r in ranges for x in (r[0], r[2])}) == 1:
            name = 'Psalm' if lang == 'en' else 'Salmo'
        parts.append(('' if book == last_book else name + ' ') + ', '.join(items))
        last_book = book
    return '; '.join(parts)


def verses(passage, lang):
    """[(reference, [(chapter, verse, text), ...]), ...]: one entry for each part of the reference."""
    if not DB.exists():
        raise BadReference(f'the Bible database is missing: {DB}')
    db = sqlite3.connect(f'{DB.resolve().as_uri()}?mode=ro&immutable=1', uri=True)
    out = []
    try:
        for book, ranges in passage:
            found = []
            for r in ranges:
                c, v, c2, v2 = r
                rows = db.execute('SELECT chapter, verse, text FROM verses WHERE translation = ? AND book = ? '
                                  'AND (chapter, verse) >= (?, ?) AND (chapter, verse) <= (?, ?) ORDER BY chapter, verse',
                                  (TRANSLATION[lang], book, c, v or 1, c2, v2 or 999)).fetchall()
                # Every verse named must exist, so a typo such as 2:8-200 isn't quietly cut short.
                if not rows or rows[0][:2] != (c, v or 1) or rows[-1][0] != c2 or (v2 and rows[-1][1] != v2):
                    raise BadReference(f'{label([(book, [r])], lang)} does not exist in the {TRANSLATION[lang]}')
                found += rows
            out.append((label([(book, ranges)], lang), found))
    finally:
        db.close()
    return out
