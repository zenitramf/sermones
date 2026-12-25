// Bible passages for the sermon pages, from the verse-copier's database (KJV and RVR1960).
// Reads /srv/verse-copier/bible.sqlite (or $BIBLE_DB), which the verse-copier plugin in obsidian-sermon-tools
// publishes. The book names and abbreviations are the ones in that plugin (src/lib/books.ts).
import { existsSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { Fail, type Lang } from "./common.ts";

export const TRANSLATION: Record<Lang, string> = { en: "KJV", es: "RVR1960" };

/** English, Spanish, chapters, abbreviations; in the database's order: Genesis is book 1. */
const BOOKS: [en: string, es: string, chapters: number, aliases: string][] = [
  ["Genesis", "Génesis", 50, "gn ge"],
  ["Exodus", "Éxodo", 40, "ex exo"],
  ["Leviticus", "Levítico", 27, "lv le"],
  ["Numbers", "Números", 36, "nm nu nb"],
  ["Deuteronomy", "Deuteronomio", 34, "dt dtn"],
  ["Joshua", "Josué", 24, "jsh"],
  ["Judges", "Jueces", 21, "jdg jg jgs jc"],
  ["Ruth", "Rut", 4, "rt ru"],
  ["1 Samuel", "1 Samuel", 31, "1sa 1s 1sm"],
  ["2 Samuel", "2 Samuel", 24, "2sa 2s 2sm"],
  ["1 Kings", "1 Reyes", 22, "1kgs 1ki 1k 1r 1re"],
  ["2 Kings", "2 Reyes", 25, "2kgs 2ki 2k 2r 2re"],
  ["1 Chronicles", "1 Crónicas", 29, "1ch 1chr 1cr 1cro"],
  ["2 Chronicles", "2 Crónicas", 36, "2ch 2chr 2cr 2cro"],
  ["Ezra", "Esdras", 10, "ezr esd"],
  ["Nehemiah", "Nehemías", 13, "ne"],
  ["Esther", "Ester", 10, "est es"],
  ["Job", "Job", 42, "jb"],
  ["Psalms", "Salmos", 150, "ps psa psm pss psalm sal salmo sl"],
  ["Proverbs", "Proverbios", 31, "pr prv pro prov"],
  ["Ecclesiastes", "Eclesiastés", 12, "ec ecc eccl qoh qohelet"],
  ["Song of Solomon", "Cantares", 8, "ss sos song songofsongs cnt cant cantar cantardeloscantares"],
  ["Isaiah", "Isaías", 66, "is isa"],
  ["Jeremiah", "Jeremías", 52, "jr"],
  ["Lamentations", "Lamentaciones", 5, "la"],
  ["Ezekiel", "Ezequiel", 48, "ez eze ezk"],
  ["Daniel", "Daniel", 12, "dn da"],
  ["Hosea", "Oseas", 14, "ho os"],
  ["Joel", "Joel", 3, "jl"],
  ["Amos", "Amós", 9, "am"],
  ["Obadiah", "Abdías", 1, "ob obd abd"],
  ["Jonah", "Jonás", 4, "jon jnh"],
  ["Micah", "Miqueas", 7, "mi mic mq"],
  ["Nahum", "Nahúm", 3, "na"],
  ["Habakkuk", "Habacuc", 3, "hb hab"],
  ["Zephaniah", "Sofonías", 3, "zep zp sof"],
  ["Haggai", "Hageo", 2, "hg hag"],
  ["Zechariah", "Zacarías", 14, "zec zc zac"],
  ["Malachi", "Malaquías", 4, "ml"],
  ["Matthew", "Mateo", 28, "mt mat matt"],
  ["Mark", "Marcos", 16, "mk mr mc mrk"],
  ["Luke", "Lucas", 24, "lk lc luk lu"],
  ["John", "Juan", 21, "jn jhn jo"],
  ["Acts", "Hechos", 28, "ac act hch hech hechosdelosapostoles actsoftheapostles"],
  ["Romans", "Romanos", 16, "ro rm rom"],
  ["1 Corinthians", "1 Corintios", 16, "1co 1cor"],
  ["2 Corinthians", "2 Corintios", 13, "2co 2cor"],
  ["Galatians", "Gálatas", 6, "ga gl gal"],
  ["Ephesians", "Efesios", 6, "ep eph ef"],
  ["Philippians", "Filipenses", 4, "php phil pp flp fil"],
  ["Colossians", "Colosenses", 4, "cl"],
  ["1 Thessalonians", "1 Tesalonicenses", 5, "1th 1thes 1thess 1ts 1tes"],
  ["2 Thessalonians", "2 Tesalonicenses", 3, "2th 2thes 2thess 2ts 2tes"],
  ["1 Timothy", "1 Timoteo", 6, "1ti 1tm 1tim"],
  ["2 Timothy", "2 Timoteo", 4, "2ti 2tm 2tim"],
  ["Titus", "Tito", 3, "ti tt"],
  ["Philemon", "Filemón", 1, "phm phlm flm"],
  ["Hebrews", "Hebreos", 13, "he"],
  ["James", "Santiago", 5, "jas jm stg sant st"],
  ["1 Peter", "1 Pedro", 5, "1p 1pe 1pt 1pet 1ped"],
  ["2 Peter", "2 Pedro", 3, "2p 2pe 2pt 2pet 2ped"],
  ["1 John", "1 Juan", 5, "1jn 1jhn 1jo 1jua"],
  ["2 John", "2 Juan", 1, "2jn 2jhn 2jo 2jua"],
  ["3 John", "3 Juan", 1, "3jn 3jhn 3jo 3jua"],
  ["Jude", "Judas", 1, "jd jds"],
  ["Revelation", "Apocalipsis", 22, "re rev rv ap apoc apocalypse revelations revelationofjohn"],
];
const PSALMS = 19;

/** From chapter:verse to chapter:verse. Verses are null for whole chapters. */
export interface Range { c: number; v: number | null; c2: number; v2: number | null }
export type Passage = { book: number; ranges: Range[] }[];
export interface VerseRow { chapter: number; verse: number; text: string }

const ORDINALS: Record<string, string> = {
  i: "1", ii: "2", iii: "3", first: "1", second: "2", third: "3", "1st": "1", "2nd": "2", "3rd": "3",
  primera: "1", segunda: "2", tercera: "3", primer: "1", "1ra": "1", "2da": "2", "3ra": "3",
};

/** Lower case, no accents, spaces or punctuation; "I" or "Primera de" becomes 1. */
function bookKey(name: string): string {
  const words = name.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").split(/[^a-z0-9]+/).filter(Boolean);
  while (words.length > 1 && ["san", "st", "saint"].includes(words[0])) words.shift();
  if (words.length > 1 && ORDINALS[words[0]]) {
    words[0] = ORDINALS[words[0]];
    if (words[1] === "de") words.splice(1, 1);
  }
  return words.join("");
}

const NAMES = new Map<string, number>();
BOOKS.forEach(([en, es, , aliases], i) => {
  for (const key of [bookKey(en), bookKey(es), ...aliases.split(" ")]) if (!NAMES.has(key)) NAMES.set(key, i + 1);
});

function findBook(name: string): number {
  const key = bookKey(name);
  const exact = NAMES.get(key);
  if (exact) return exact;
  const starts = key.length < 3 ? [] : BOOKS.flatMap(([en, es], i) => (bookKey(en).startsWith(key) || bookKey(es).startsWith(key) ? [i + 1] : []));
  if (starts.length !== 1) throw new Fail(`no Bible book is called "${name.trim()}"`);
  return starts[0];
}

/** "Lucas 2:8-20", "Salmo 51:1-3, 7", "Juan 3:36-4:2", "Psalm 23" or "Isaías 7:14; Mateo 1:23". */
export function parsePassage(text: string): Passage {
  const out: Passage = [];
  let book: number | undefined;
  for (const part of text.replace(/[–—]/g, "-").split(";")) {
    const m = /^\s*((?:[1-3]\s*)?\p{L}[^\d:,;-]*)?(\d[\d\s:,-]*)$/u.exec(part);
    if (!m || !(m[1] || book)) throw new Fail(`"${part.trim()}" is not a Bible reference such as Lucas 2:8-20`);
    if (m[1]) book = findBook(m[1]);
    const ranges: Range[] = [];
    // "Judas 3" is verse 3: these books have one chapter.
    let chapter: number | null = BOOKS[book! - 1][2] === 1 && !m[2].includes(":") ? 1 : null;
    for (const item of m[2].replace(/\s/g, "").split(",")) {
      const r = /^(?:(\d+):)?(\d+)(?:-(?:(\d+):)?(\d+))?$/.exec(item);
      if (!r) throw new Fail(`"${item}" in "${text.trim()}" is not a verse or a range of verses`);
      const [c, v, c2, v2] = r.slice(1).map((x) => (x ? Number(x) : null));
      if (c === null && chapter === null) {
        // Whole chapters: "Salmo 23", "Isaías 52-53", or "3-4:2".
        ranges.push({ c: v!, v: null, c2: c2 ?? v2 ?? v!, v2: c2 ? v2 : null });
        continue;
      }
      chapter = c ?? chapter!;
      ranges.push({ c: chapter, v, c2: c2 ?? chapter, v2: v2 ?? v });
      chapter = c2 ?? chapter;
    }
    out.push({ book: book!, ranges });
  }
  return out;
}

/** The passage a text names, or null when it isn't a reference. */
export function tryPassage(text: string): Passage | null {
  try {
    return parsePassage(text);
  } catch {
    return null;
  }
}

/** The reference in English or Spanish: "Luke 2:8-20", "Lucas 2:8-20". */
export function passageLabel(passage: Passage, lang: Lang): string {
  let lastBook = 0;
  return passage.map(({ book, ranges }) => {
    let chapter: number | null = null;
    const items = ranges.map(({ c, v, c2, v2 }) => {
      if (v === null) return c2 === c ? `${c}` : `${c}-${c2}${v2 ? `:${v2}` : ""}`;
      const start = v === null || c === chapter ? `${v}` : `${c}:${v}`;
      chapter = c2;
      return start + (c2 === c && v2 === v ? "" : c2 === c ? `-${v2}` : `-${c2}:${v2}`);
    });
    let name = BOOKS[book - 1][lang === "en" ? 0 : 1];
    if (book === PSALMS && new Set(ranges.flatMap((r) => [r.c, r.c2])).size === 1) name = lang === "en" ? "Psalm" : "Salmo";
    const label = (book === lastBook ? "" : `${name} `) + items.join(", ");
    lastBook = book;
    return label;
  }).join("; ");
}

/** Sorts passages in Bible order. */
export function passageOrder(passage: Passage): number {
  const { book, ranges } = passage[0];
  return book * 1_000_000 + ranges[0].c * 1000 + (ranges[0].v ?? 0);
}

/** Whether a verse number can be in the passage. */
export function hasVerse(passage: Passage, verse: number): boolean {
  return passage.some(({ ranges }) => ranges.some(({ c, v, c2, v2 }) =>
    v === null || v2 === null ? true : c === c2 ? verse >= v && verse <= v2 : verse >= v || verse <= v2));
}

export const databasePath = () => process.env.BIBLE_DB ?? "/srv/verse-copier/bible.sqlite";

/** The verses of each part of the reference. Every verse named must exist, so a typo such as 2:8-200 isn't cut short. */
export function passageVerses(passage: Passage, lang: Lang): { reference: string; verses: VerseRow[] }[] {
  const file = databasePath();
  if (!existsSync(file)) throw new Fail(`the Bible database is missing: ${file}`);
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    const query = db.prepare(`SELECT chapter, verse, text FROM verses WHERE translation = ? AND book = ?
      AND (chapter, verse) >= (?, ?) AND (chapter, verse) <= (?, ?) ORDER BY chapter, verse`);
    return passage.map(({ book, ranges }) => ({
      reference: passageLabel([{ book, ranges }], lang),
      verses: ranges.flatMap((r) => {
        const rows = query.all(TRANSLATION[lang], book, r.c, r.v ?? 1, r.c2, r.v2 ?? 999) as unknown as VerseRow[];
        const first = rows[0], last = rows.at(-1);
        if (!first || !last || first.chapter !== r.c || first.verse !== (r.v ?? 1) || last.chapter !== r.c2 || (r.v2 && last.verse !== r.v2)) {
          throw new Fail(`${passageLabel([{ book, ranges: [r] }], lang)} does not exist in the ${TRANSLATION[lang]}`);
        }
        return rows.map(({ chapter, verse, text }) => ({ chapter, verse, text }));
      }),
    }));
  } finally {
    db.close();
  }
}
