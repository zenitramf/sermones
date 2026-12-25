// Finding and reading the sermon notes in the Obsidian vault. Nothing here ever writes to the vault.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { basename, join } from "node:path";
import { parse as parseYaml } from "yaml";
import { parsePassage, passageLabel, type Passage } from "./bible.ts";
import { Fail, plain, type Lang } from "./common.ts";
import { REPO } from "./paths.ts";

export function vaultRoot(): string {
  if (process.env.SERMON_ROOT) return process.env.SERMON_ROOT;
  const local = join(REPO, "sermon-root.local.txt");
  if (existsSync(local)) return readFileSync(local, "utf8").trim();
  const server = "/home/exedev/vaults/Sermons";
  if (existsSync(server)) return server;
  throw new Fail(`The Obsidian vault isn't at ${server}. Set SERMON_ROOT, or put its path in ${local}`);
}

export function needDate(d: string | undefined): string {
  const date = d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? new Date(`${d}T00:00:00Z`) : null;
  if (!d || !date || Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== d) {
    throw new Fail(`Pass the date as yyyy-MM-dd (for example 2026-11-29). Got '${d ?? ""}'.`);
  }
  return d;
}

const files = (dir: string) => (existsSync(dir) ? readdirSync(dir, { withFileTypes: true }).filter((e) => e.isFile()).map((e) => e.name).sort() : []);

/** Every sermon in the vault, newest first: <vault>/<year>/<yyyy-MM-dd>*.md. Subfolders such as Notes aren't sermons. */
export function allNotes(root = vaultRoot()): { date: string; file: string }[] {
  return readdirSync(root).filter((y) => /^\d{4}$/.test(y))
    .flatMap((y) => files(join(root, y)).filter((n) => /^\d{4}-\d{2}-\d{2}.*\.md$/.test(n)).map((n) => ({ date: n.slice(0, 10), file: join(root, y, n) })))
    .sort((a, b) => b.date.localeCompare(a.date));
}

export function findNotes(date: string, root = vaultRoot()): string {
  const folder = join(root, date.slice(0, 4));
  const found = files(folder).filter((n) => n.startsWith(date) && n.endsWith(".md"));
  if (!found.length) throw new Fail(`No sermon notes for ${date} in ${folder} (expected a file named ${date}-<passage>.md).`);
  if (found.length > 1) throw new Fail(`More than one .md for ${date}: ${found.join(", ")}. Ask the user which one is the sermon; the other needs another name.`);
  return join(folder, found[0]);
}

/** Only <yyyy-MM-dd>-cover.png|jpg|jpeg goes on the page, from <vault>/<year>/Images or <vault>/Images.
 * Every other image for a date (diagrams, mind maps) is for the notes and is never used. */
export function findCover(date: string, root = vaultRoot()): string | null {
  const covers = [join(root, date.slice(0, 4), "Images"), join(root, "Images")].flatMap((dir) =>
    files(dir).filter((n) => new RegExp(`^${date}-cover\\.(png|jpe?g)$`, "i").test(n)).map((n) => join(dir, n)));
  return covers.sort((a, b) => statSync(b).size - statSync(a).size)[0] ?? null;
}

export interface Line { text: string; /** Line number in the file, from 1. */ no: number }

export interface Notes {
  file: string;
  lang: Lang;
  title: string;
  /** The title in the other language; "" if there is none. */
  subtitle: string;
  /** The passage in the frontmatter, for the first section of the page. */
  primary: Passage | null;
  reference: string;
  /** What the other language's primary-text field says that the page doesn't use. */
  primaryNote: string;
  /** The frontmatter names the sermon. If not, the title comes from the first lines, the way older notes have it. */
  titled: boolean;
  /** Lines between the frontmatter and the first ##. */
  head: Line[];
  /** The sermon: from the first ## on. */
  body: Line[];
}

const SPANISH_SUFFIX = /\s*\((Español|Espanol|Spanish)\)\s*$/i;
const oneLine = (v: unknown) => (typeof v === "string" || typeof v === "number" ? String(v).replace(/\s+/g, " ").trim() : "");

/** A `>` line's text when it's only a Bible reference: "Marcos 10:46-52", with or without [!verse] and bold. */
export function referenceOnly(text: string): string | null {
  const t = text.replace(/^\[![\w-]+\][+-]?\s*/, "").replace(/[*_]/g, "").trim();
  return t.length < 60 && /^([1-3]\s*)?\p{L}[\p{L}.\s]*\s\d+(\s*:\s*\d+(\s*[-–,]\s*\d+(:\d+)?)*)?$/u.test(t) ? t : null;
}

/** Older notes: "# English title (Español)", then the Spanish title as the first plain line, then a "> reference". */
function titleFromHead(head: Line[]): { en: string; es: string; reference: string } {
  let en = "", es = "", reference = "";
  for (const { text } of head) {
    const named = /^[\s>*_]*(?:vers[ií]culo|texto|primary)\s+(?:primario|text|verse)[*_]*\s*:(.*)$/i.exec(text);
    if (named) { reference ||= referenceOnly(named[1]) ?? ""; continue; }
    const h1 = /^\s*#\s+(.+)$/.exec(text);
    if (h1) en ||= h1[1].replace(SPANISH_SUFFIX, "").replace(/[*_]/g, "").trim();
    else if (/^\s*>/.test(text)) reference ||= referenceOnly(text.replace(/^\s*>\s*/, "")) ?? "";
    else if (/^\s*[^\s\-!#]/.test(text)) es ||= text.replace(/[*_]/g, "").replace(/\s+/g, " ").trim().replace(/\.$/, "");
  }
  return { en, es, reference };
}

export function readNotes(file: string): Notes {
  const lines: Line[] = readFileSync(file, "utf8").replace(/^\uFEFF/, "").split(/\r\n|\r|\n/).map((text, i) => ({ text, no: i + 1 }));
  let meta: Record<string, unknown> = {};
  let start = 0;
  const end = lines[0]?.text.trim() === "---" ? lines.findIndex((l, i) => i > 0 && /^(---|\.\.\.)\s*$/.test(l.text)) : -1;
  if (end > 0) {
    start = end + 1;
    try {
      const parsed: unknown = parseYaml(lines.slice(1, end).map((l) => l.text).join("\n"));
      if (parsed && typeof parsed === "object") meta = parsed as Record<string, unknown>;
    } catch (e) {
      throw new Fail(`The properties at the top of ${basename(file)} can't be read: ${(e as Error).message.split("\n")[0]}`);
    }
  }
  const firstSection = lines.findIndex((l, i) => i >= start && /^\s{0,3}##/.test(l.text));
  if (firstSection < 0) throw new Fail(`${basename(file)} has no ## sections yet, so there's nothing to publish.`);
  const head = lines.slice(start, firstSection), body = lines.slice(firstSection);

  const langs = ([] as unknown[]).concat(meta["sermon-lang"] ?? []);
  const lang: Lang = /^(en|ing)/.test(plain(oneLine(langs[0]))) ? "en" : "es";

  const old = titleFromHead(head);
  const titled = Boolean(oneLine(meta["name-spanish"]) || oneLine(meta.name));
  const es = oneLine(meta["name-spanish"]) || old.es, en = oneLine(meta.name) || old.en;
  const title = (lang === "en" ? en || es : es || en);
  if (!title) throw new Fail(`${basename(file)} has no title: fill in name or name-spanish in its properties.`);
  const other = lang === "en" ? es : en;

  const field = { en: "primary-text-english", es: "primary-text-spanish" };
  const otherLang: Lang = lang === "en" ? "es" : "en";
  let primary: Passage | null = null, primaryNote = "";
  for (const key of [field[lang], field[otherLang]]) {
    const text = oneLine(meta[key]);
    if (!text) continue;
    try {
      const passage = parsePassage(text);
      if (!primary) primary = passage;
      else if (JSON.stringify(primary) !== JSON.stringify(passage)) {
        primaryNote = `${field.en} and ${field.es} are different passages; the page uses ${passageLabel(primary, lang)}`;
      }
    } catch (e) {
      if (!primary) throw new Fail(`${key} in the notes: ${(e as Error).message}. Ask the user to correct it in Obsidian.`);
      primaryNote = `${key}: ${(e as Error).message}`;
    }
  }

  let reference = primary ? passageLabel(primary, lang) : old.reference;
  if (!reference) {
    // Older notes: the first > line that is only a reference, or any such line under "## Texto Primario".
    let primaryHeading = false;
    for (const { text } of body) {
      if (/^\s{0,3}#/.test(text)) { primaryHeading = /^(textoprimario|primarytext|texto|text)$/.test(plain(text)); continue; }
      const ref = primaryHeading || /^\s*>/.test(text) ? referenceOnly(text.replace(/^\s*>\s*/, "")) : null;
      if (ref) { reference = ref; break; }
    }
  }
  return { file, lang, title, subtitle: plain(other) === plain(title) ? "" : other, primary, reference, primaryNote, titled, head, body };
}
