// Compares a built page with the notes, word for word and in order. It reads the raw lines of the notes and the
// finished HTML on its own, without the converter's code, so a mistake in the converter can't hide itself.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { passageVerses } from "./bible.ts";
import { plain, short } from "./common.ts";
import type { Notes } from "./notes.ts";

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
const decode = (s: string) => s.replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (all, dec, hex, name) =>
  dec ? String.fromCodePoint(Number(dec)) : hex ? String.fromCodePoint(Number.parseInt(hex, 16)) : ENTITIES[name] ?? all);
const textOf = (html: string) => decode(html.replace(/<(script|style)\b.*?<\/\1>/gs, " ").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
/** Tags don't separate words here: "<strong>Rom</strong>anos" is one word, and plain() drops the spaces anyway. */
const plainHtml = (html: string) => plain(textOf(html));

/** The words of one line of the notes, without its Markdown. */
function words(line: string): string {
  return line.replace(/<!--.*?-->|%%.*?%%/g, "").replace(/^\s{0,3}#{1,6}\s+/, "").replace(/^\s*(>\s?)+/, "").replace(/^\[![\w-]+\][+-]?\s*/, "")
    .replace(/^\s*([-*+]|\d+[.)])\s+/, "").replace(/!\[\[[^\]]*\]\]|!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, "$1").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").trim();
}

function notesLines(notes: Notes): string[] {
  let comment = false;
  const lines: { raw: string; words: string }[] = [];
  for (const { text } of notes.body) {
    if (comment) { if (/-->|%%/.test(text)) comment = false; continue; }
    if ((/<!--/.test(text) && !/-->/.test(text)) || (text.match(/%%/g) ?? []).length % 2) { comment = true; continue; }
    if (plain(words(text))) lines.push({ raw: text, words: words(text) });
  }
  if (!notes.primary) return lines.map((l) => l.words);
  // The page shows the primary text from the Bible database. A first section that only repeats it isn't on the page again.
  const next = lines.findIndex((l, i) => i > 0 && /^\s*##/.test(l.raw));
  const first = lines.slice(0, next < 0 ? lines.length : next).map((l) => plain(l.words));
  const isPrimary = first[0] === "textoprimario" || first[0] === "primarytext" || first[0] === plain(notes.reference);
  const verses = (["en", "es"] as const).flatMap((l) => passageVerses(notes.primary!, l)).flatMap((p) => [plain(p.reference), ...p.verses.map((v) => plain(v.text))]);
  const repeats = isPrimary && first.slice(1).every((l) => verses.some((v) => v === l.replace(/^\d+/, "") || v === l));
  return lines.slice(repeats ? first.length : 0).map((l) => l.words);
}

/** Everything wrong with the page of these notes. Empty: it matches. */
export function checkPage(notes: Notes, date: string, site: string, hasCover: boolean): { problems: string[]; lines: number } {
  const file = join(site, `${date}.html`);
  if (!existsSync(file)) return { problems: [`the page wasn't built: ${file}`], lines: 0 };
  const html = readFileSync(file, "utf8");
  const problems: string[] = [];
  const main = /<main\b[^>]*>(.*)<\/main>/s.exec(html)?.[1] ?? "";
  const header = /<header class="title">(.*?)<\/header>/s.exec(main)?.[1] ?? "";
  let content = main.slice(main.indexOf("</header>") + 9);

  if (textOf(/<h1>(.*?)<\/h1>/s.exec(header)?.[1] ?? "") !== notes.title) problems.push(`the title isn't "${notes.title}"`);
  if (notes.subtitle && !plainHtml(header).includes(plain(notes.subtitle))) problems.push(`the subtitle isn't "${notes.subtitle}"`);
  if (notes.reference && !plainHtml(header).includes(plain(notes.reference))) problems.push(`the reference isn't "${notes.reference}"`);
  if (!html.includes(`<html lang="${notes.lang}"`)) problems.push(`the page's language isn't "${notes.lang}"`);
  if (hasCover && !main.includes('class="hero"')) problems.push("the cover image is missing");

  if (notes.primary) {
    const first = /^\s*<section\b[^>]*\bid="primary-text"[^>]*>(.*?)<\/section>/s.exec(content);
    const want = passageVerses(notes.primary, notes.lang).flatMap((p) => p.verses);
    if (!first) problems.push("the page doesn't start with the primary text");
    else {
      const got = [...first[1].matchAll(/<sup>(.*?)<\/sup>(.*?)<\/p>/gs)].map((m) => textOf(m[2]));
      if (got.length !== want.length || want.some((v, i) => got[i] !== v.text.replace(/\s+/g, " ").trim())) problems.push("the primary text isn't the one in the Bible database");
      content = content.slice(first[0].length);
    }
  }

  // Every line of the notes is on the page, in order.
  const lines = notesLines(notes), page = plainHtml(content.replace(/<span class="num">.*?<\/span>/gs, " "));
  let at = 0;
  for (const l of lines) {
    const p = plain(l), found = page.indexOf(p, at);
    if (found < 0) problems.push(`${page.includes(p) ? "out of order" : "missing from the page"}: ${short(l)}`);
    // Nothing may stand between two lines of the notes.
    else if (found > at) problems.push(`the page has something else before: ${short(l)} (${short(page.slice(at, found))})`);
    if (found >= 0) at = found + p.length;
  }
  if (at < page.length) problems.push(`the page has something after the end of the notes: ${short(page.slice(at))}`);

  if (/\*\*|==|\[!|\]\]/.test(textOf(content))) problems.push(`Markdown marks show on the page: ${short(/.{0,30}(\*\*|==|\[!|\]\]).{0,30}/.exec(textOf(content))![0])}`);
  return { problems, lines: lines.length };
}

/** The parts every page shares, on every page of the built site. */
export function checkSite(site: string, dates: string[]): string[] {
  const problems: string[] = [];
  const pages = ["index.html", ...dates.map((d) => `${d}.html`)];
  const index = existsSync(join(site, "index.html")) ? readFileSync(join(site, "index.html"), "utf8") : "";
  for (const page of pages) {
    if (!existsSync(join(site, page))) { problems.push(`${page} wasn't built`); continue; }
    const html = readFileSync(join(site, page), "utf8");
    for (const [, url] of html.matchAll(/(?:src|href)="(\/[^"#?]*)/g)) {
      if (!existsSync(join(site, url === "/" ? "index.html" : url))) problems.push(`${page}: ${url} doesn't exist`);
    }
    for (const id of ["timer", "resetTimer"]) if (!html.includes(`id="${id}"`)) problems.push(`${page} has no ${id} button`);
    const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
    const twice = ids.find((id, i) => ids.indexOf(id) !== i);
    if (twice) problems.push(`${page}: two elements have the id ${twice}`);
    if (page !== "index.html") {
      if (!/id="sheet"[^>]*\shidden/.test(html)) problems.push(`${page}: the menu isn't closed at the start`);
      if (!index.includes(`href="/${page}"`)) problems.push(`the list of sermons doesn't link to ${page}`);
    }
  }
  if (!existsSync(join(site, "sw.js"))) problems.push("sw.js (offline copies) wasn't built");
  return problems;
}
