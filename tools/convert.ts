// Sermon notes -> MDX for the site. The same notes always give the same page: every rule is here, and none of
// them changes, adds or drops a word. What a line becomes depends only on how it starts and the section it's in.
import type { BlockContent, List, ListItem, Paragraph, PhrasingContent, Root, RootContent } from "mdast";
import { mdxJsxToMarkdown, type MdxJsxFlowElement } from "mdast-util-mdx-jsx";
import { toMarkdown } from "mdast-util-to-markdown";
import { basename, dirname } from "node:path";
import { stringify as stringifyYaml } from "yaml";
import { hasVerse, passageLabel, passageOrder, passageVerses, TRANSLATION, tryPassage, type Passage } from "./bible.ts";
import { Fail, plain, plainDigits, short, slug, type Lang } from "./common.ts";
import { Inline, jsxText, stripLinks } from "./inline.ts";
import { referenceOnly, type Line, type Notes } from "./notes.ts";

/** What the layout needs to know about a section, kept in the page's frontmatter. */
export interface SectionInfo { id: string; title: string; number?: number; sub?: boolean }

export interface Converted {
  mdx: string;
  sections: SectionInfo[];
  scriptures: string[];
  illustrations: number;
  primary: { reference: string; translation: string; verses: number } | null;
  /** For the user: things in the notes that aren't on the page. */
  notes: string[];
}

export interface Cover { width: number; height: number }

const PRIMARY_LABEL: Record<Lang, string> = { en: "Primary Text", es: "Texto Primario" };

/** ## headings shown as small labels, by how they start. */
const LABELS = /^(texto$|text$|textoprimario|primarytext|declaración|declaracion|declaration|telos|proposición|proposicion|proposition|transición|transicion|transition)/;
/** ## headings that are parts of every sermon, not its points: no number. */
const UNNUMBERED = /^(introducción|introduccion|introduction|conclusión|conclusion|invitación|invitacion|invitation|aplicación|aplicacion|application|oración|oracion|prayer)$/;
const STATEMENT = /^(declaraci[oó]n|declaration)/;
const PROPOSITION = /^(telos|proposici[oó]n|proposition)/;

function flow(name: string, attributes: Record<string, string | boolean>, children: (BlockContent | MdxJsxFlowElement)[]): MdxJsxFlowElement {
  return {
    type: "mdxJsxFlowElement", name, children: children as MdxJsxFlowElement["children"],
    attributes: Object.entries(attributes).filter(([, v]) => v !== false)
      .map(([key, value]) => ({ type: "mdxJsxAttribute", name: key, value: value === true ? null : String(value) })),
  };
}

/** A component on a line of its own that holds one line of text. */
const line = (name: string, attributes: Record<string, string>, children: PhrasingContent[]): Paragraph =>
  ({ type: "paragraph", children: [jsxText(name, attributes, children) as PhrasingContent] });

const paragraph = (children: PhrasingContent[]): Paragraph => ({ type: "paragraph", children });

const HEADING = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/;
const QUOTE = /^\s{0,3}(?:>\s?)+/;
const ITEM = /^(\s*)([-*+]|\d{1,3}[.)])\s+(.*)$/;
const RULE = /^\s{0,3}([-*_])(\s*\1){2,}\s*$/;

/** Comments that run over several lines, dropped without losing the line numbers. */
function withoutComments(lines: Line[]): Line[] {
  let close: string | null = null;
  return lines.map(({ text, no }) => {
    let out = "", rest = text;
    while (rest) {
      if (close) {
        const end = rest.indexOf(close);
        if (end < 0) break;
        rest = rest.slice(end + close.length);
        close = null;
      } else {
        const open = /<!--|%%/.exec(rest);
        if (!open) { out += rest; break; }
        out += rest.slice(0, open.index);
        rest = rest.slice(open.index + open[0].length);
        close = open[0] === "%%" ? "%%" : "-->";
      }
    }
    return { text: out, no };
  });
}

interface RawSection { level: number; heading: Inline; no: number; lines: Line[] }

function splitSections(body: Line[]): RawSection[] {
  const out: RawSection[] = [];
  for (const l of withoutComments(body)) {
    const h = HEADING.exec(l.text);
    // Another # title after the first ## counts as a section.
    if (h && h[1].length <= 3) out.push({ level: Math.max(2, h[1].length), heading: Inline.parse(h[2].replace(/:\s*(\**)$/, "$1")), no: l.no, lines: [] });
    else out.at(-1)?.lines.push(l);
  }
  return out;
}

class SectionBody {
  readonly blocks: (BlockContent | MdxJsxFlowElement)[] = [];
  readonly scriptures: string[] = [];
  readonly notes: string[] = [];
  illustrations = 0;
  private readonly lines: Line[];
  private readonly style: "text" | "statement" | "proposition";

  constructor(lines: Line[], style: "text" | "statement" | "proposition") {
    this.lines = lines;
    this.style = style;
    for (let i = 0; i < lines.length;) i = this.block(i);
  }

  /** Reads the block that starts at line i and returns where the next one starts. */
  private block(i: number): number {
    const { text, no } = this.lines[i];
    if (!text.trim()) return i + 1;
    if (/^\s*(```|~~~)/.test(text)) throw new Fail(`line ${no}: code blocks can't go on a sermon page.`);
    if (/^\s*\|.*\|\s*$/.test(text)) throw new Fail(`line ${no}: tables can't go on a sermon page yet. Ask the user to write it as a list.`);
    if (RULE.test(text)) { this.blocks.push({ type: "thematicBreak" }); return i + 1; }
    if (QUOTE.test(text)) return this.quote(i);
    if (ITEM.test(text)) return this.list(i);
    const h = HEADING.exec(text);
    const content = Inline.parse(h ? h[2] : text);
    if (!content.text) {
      if (/!\[/.test(text)) this.notes.push(`line ${no}: picture or file left out: ${text.trim()}`);
      return i + 1;
    }
    if (h) this.blocks.push({ type: "heading", depth: 4, children: content.nodes() });
    else this.blocks.push(this.text(content));
    return i + 1;
  }

  /** A line of ordinary text. */
  private text(content: Inline): Paragraph {
    if (this.style !== "text") return line("Statement", this.style === "proposition" ? { kind: "proposition" } : {}, content.nodes());
    const tag = /^(Ilustraci[oó]n|Illustration)\s*:\s*/i.exec(content.text);
    if (tag) {
      this.illustrations++;
      return line("Illustration", { label: tag[1] }, content.after(tag[0].length).withQuestions().nodes());
    }
    // MDX makes no paragraph around a line that is only a component, such as one question.
    const nodes = content.withQuestions().nodes(), bare = nodes.every((n) => n.type !== "text" || !n.value.trim()) && nodes.some((n) => (n.type as string) === "mdxJsxTextElement");
    return bare && !nodes.some((n) => n.type === "strong" || n.type === "emphasis") ? line("p", {}, nodes) : paragraph(nodes);
  }

  /** > lines: a box for each reference, with its verses. As in Obsidian, a line right after a > line still belongs to it. */
  private quote(i: number): number {
    let box: { reference: string; passage: Passage | null; lines: Paragraph[] } | null = null;
    const close = () => {
      if (box && (box.reference || box.lines.length)) this.blocks.push(flow("Scripture", box.reference ? { reference: box.reference } : {}, box.lines));
      box = null;
    };
    for (let open = false; i < this.lines.length; i++) {
      const { text } = this.lines[i];
      const quoted = QUOTE.test(text);
      if (!quoted && !(open && text.trim() && !HEADING.test(text) && !ITEM.test(text) && !RULE.test(text))) break;
      const inner = text.replace(QUOTE, "").trim();
      open = Boolean(inner);
      const callout = /^\[![\w-]+\][+-]?\s*(.*)$/.exec(inner);
      const content = Inline.parse(callout ? callout[1] : inner);
      if (callout || referenceOnly(content.text)) {
        close();
        box = { reference: content.text, passage: tryPassage(content.text), lines: [] };
        if (box.passage) this.scriptures.push(content.text);
        continue;
      }
      if (!content.text) continue;
      box ??= { reference: "", passage: null, lines: [] };
      box.lines.push(verse(content, box.passage));
    }
    close();
    return i;
  }

  private list(i: number): number {
    interface Level { indent: number; list: List }
    const stack: Level[] = [];
    let last: ListItem | null = null;
    for (; i < this.lines.length; i++) {
      const { text, no } = this.lines[i];
      if (!text.trim()) continue;
      const m = ITEM.exec(text);
      if (!m || RULE.test(text)) {
        // Indented text under an item is another paragraph of it. Anything else ends the list.
        if (last && /^(\s{2,}|\t)\S/.test(text) && !QUOTE.test(text) && !HEADING.test(text)) {
          const more = Inline.parse(text).withQuestions().nodes();
          const nested = last.children.findIndex((c) => c.type === "list");
          const target = last.children[0] as Paragraph;
          if (nested >= 0) throw new Fail(`line ${no}: text after a nested list can't be placed. Ask the user to make it a list item.`);
          target.children.push({ type: "break" }, ...more);
          continue;
        }
        break;
      }
      const indent = m[1].replace(/\t/g, "    ").length, ordered = /\d/.test(m[2]);
      while (stack.length > 1 && indent < stack.at(-1)!.indent) stack.pop();
      let top = stack.at(-1);
      if (top && last && indent > top.indent + 1) {
        const list: List = { type: "list", ordered, spread: false, children: [] };
        last.children.push(list);
        stack.push(top = { indent, list });
      } else if (!top || top.list.ordered !== ordered) {
        // Bullets after numbers (or the other way around) are another list.
        const list: List = { type: "list", ordered, spread: false, children: [] };
        stack.pop();
        const parent = stack.at(-1)?.list.children.at(-1);
        if (parent) parent.children.push(list); else this.blocks.push(list);
        stack.push(top = { indent, list });
      }
      if (ordered && !top.list.children.length) top.list.start = Number.parseInt(m[2], 10);
      last = { type: "listItem", spread: false, children: [paragraph(Inline.parse(m[3]).withQuestions().nodes())] };
      top.list.children.push(last);
    }
    return i;
  }
}

/** A verse line: "46 Entonces…", "⁴⁶ Entonces…", "17Los sacrificios…". The number must fit the reference above it. */
function verse(content: Inline, passage: Passage | null): Paragraph {
  const m = /^((?:\d{1,3}:)?(\d{1,3}))(?![\d.,%:])\s*(?=\D)/.exec(plainDigits(content.text));
  if (m && passage && hasVerse(passage, Number(m[2]))) return line("Verse", { n: m[1] }, content.after(m[0].length).nodes());
  return line("Verse", {}, content.nodes());
}

/** The passage from the notes' frontmatter, word for word from the Bible database: always the first section. */
function primarySection(passage: Passage, lang: Lang) {
  const parts = passageVerses(passage, lang);
  const boxes = parts.map(({ reference, verses }) => {
    let chapter = verses[0].chapter;
    return flow("Scripture", { reference }, verses.map((v) => {
      const n = v.chapter === chapter ? `${v.verse}` : `${v.chapter}:${v.verse}`;
      chapter = v.chapter;
      return line("Verse", { n }, [{ type: "text", value: v.text.trim() }]);
    }));
  });
  return { boxes, verses: parts.flatMap((p) => p.verses) };
}

/** Whether the notes' first section is only the primary text again: older notes have it as "## Texto Primario". */
export function repeatsPrimary(primary: Passage, heading: string, lines: string[]): boolean {
  const names = new Set([...Object.values(PRIMARY_LABEL), passageLabel(primary, "en"), passageLabel(primary, "es")].map(plain));
  if (!names.has(plain(heading))) return false;
  const verses = (["en", "es"] as Lang[]).flatMap((l) => passageVerses(primary, l).flatMap((p) => p.verses));
  const all = verses.map((v) => plain(`${v.verse}${v.text}`)).join("");
  return lines.map((l) => plain(bareLine(l))).every((l) => !l || names.has(l) || all.includes(l) || all.includes(l.replace(/^\d+/, "")));
}

/** A line without its > and [!callout] marks. */
const bareLine = (l: string) => l.replace(/^\s*(>\s?)*(\[![\w-]+\][+-]?)?/, "");

/** The sermon's sections without one that repeats the primary text. The checker uses the same rule. */
function sermonSections(notes: Notes): RawSection[] {
  const sections = splitSections(notes.body);
  if (notes.primary && sections[0] && repeatsPrimary(notes.primary, sections[0].heading.text, sections[0].lines.map((l) => l.text))) sections.shift();
  return sections;
}

export function convert(notes: Notes, cover: Cover | null): Converted {
  const { lang } = notes;
  const source = `${basename(dirname(notes.file))}/${basename(notes.file)}`;
  const blocks: MdxJsxFlowElement[] = [];
  const sections: SectionInfo[] = [], scriptures: string[] = [], messages: string[] = [];
  let illustrations = 0, primary: Converted["primary"] = null;

  const ids = new Set<string>();
  const addSection = (info: Omit<SectionInfo, "id">, id: string, heading: PhrasingContent[], small: boolean, children: (BlockContent | MdxJsxFlowElement)[]) => {
    for (let n = 2, base = id; ids.has(id); n++) id = `${base}-${n}`;
    ids.add(id);
    sections.push({ id, ...info });
    const label = info.number ? `${info.number} · ${info.title}` : info.title;
    const number: PhrasingContent[] = info.number && !info.sub ? [jsxText("Num", {}, [{ type: "text", value: `${info.number}` }]) as PhrasingContent] : [];
    blocks.push(flow("Section", { id, label, sub: Boolean(info.sub) }, [{ type: "heading", depth: small ? 3 : 2, children: [...number, ...heading] }, ...children]));
  };

  if (notes.primary) {
    const { boxes, verses } = primarySection(notes.primary, lang);
    primary = { reference: notes.reference, translation: TRANSLATION[lang], verses: verses.length };
    scriptures.push(notes.reference);
    addSection({ title: PRIMARY_LABEL[lang] }, "primary-text", [{ type: "text", value: PRIMARY_LABEL[lang] }], true, boxes);
    if (notes.primaryNote) messages.push(notes.primaryNote);
  }

  let points = 0, current: number | undefined;
  for (const raw of sermonSections(notes)) {
    const title = raw.heading.text || "…";
    const key = plain(title), sub = raw.level === 3, label = !sub && LABELS.test(key);
    if (!sub) current = label || UNNUMBERED.test(key) ? undefined : ++points;
    let body: SectionBody;
    try {
      body = new SectionBody(raw.lines, label && STATEMENT.test(key) ? "statement" : label && PROPOSITION.test(key) ? "proposition" : "text");
    } catch (e) {
      throw e instanceof Fail ? new Fail(`${basename(notes.file)}, ${e.message}`) : e;
    }
    addSection({ title, ...(current ? { number: current } : {}), ...(sub ? { sub } : {}) }, slug(title), raw.heading.nodes(), sub || label, body.blocks);
    scriptures.push(...body.scriptures);
    messages.push(...body.notes);
    illustrations += body.illustrations;
  }

  if (notes.titled) {
    const known = [notes.title, notes.subtitle, notes.reference].map(plain);
    for (const { text } of withoutComments(notes.head)) {
      const t = text.trim(), words = plain(bareLine(stripLinks(t)).replace(/\((Español|Espanol|Spanish)\)/i, ""));
      if (!t || (!words && !/!\[/.test(t)) || (words && known.includes(words))) continue;
      if (words && notes.primary && repeatsPrimary(notes.primary, PRIMARY_LABEL.es, [stripLinks(t)])) continue;
      messages.push(`before the first ##, not on the page: ${short(t)}`);
    }
  }

  const passage = notes.primary ?? (notes.reference ? tryPassage(notes.reference) : null);
  const frontmatter = stringifyYaml({
    title: notes.title,
    ...(notes.subtitle ? { subtitle: notes.subtitle } : {}),
    lang,
    ...(notes.reference ? { reference: notes.reference } : {}),
    ...(passage ? { referenceOrder: passageOrder(passage) } : {}),
    ...(cover ? { cover } : {}),
    scriptures: [...new Set(scriptures)],
    sections,
    source,
  }, { lineWidth: 0 });
  const tree: Root = { type: "root", children: blocks as unknown as RootContent[] };
  const body = toMarkdown(tree, { bullet: "-", emphasis: "_", rule: "-", extensions: [mdxJsxToMarkdown({ printWidth: Infinity }), escapeBraces] });
  const mdx = `---\n${frontmatter}---\n\n{/* Written by \`sermon publish\` from the Obsidian notes. Don't edit: change the notes and publish again. */}\n\n${body}`;
  return { mdx, sections, scriptures, illustrations, primary, notes: messages };
}

/** { starts an expression in MDX, and < a tag (mdxJsxToMarkdown escapes that one). */
const escapeBraces = { unsafe: [{ character: "{", inConstruct: ["phrasing" as const] }, { character: "}", inConstruct: ["phrasing" as const] }] };
