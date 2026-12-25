// One line of the notes -> Markdown nodes. The notes come from Word and phones, so the marks are messy
// ("**(1 Juan** **3:****14-15)**", "Dios,** tentaron**", an opening ** that never closes). Each mark simply
// switches bold or italic on and off, and spaces at the edges of a bold run are left outside it.
import type { PhrasingContent } from "mdast";
import type { MdxJsxTextElement } from "mdast-util-mdx-jsx";

type Mark = "ask" | "highlight" | "bold" | "italic";
interface Char { c: string; marks: Set<Mark> }

const ORDER: Mark[] = ["ask", "highlight", "bold", "italic"];

/** Links become their text, pictures and comments are left out. */
export function stripLinks(s: string): string {
  return s.replace(/<!--.*?-->/g, "").replace(/%%.*?%%/g, "")
    .replace(/!\[\[[^\]]*\]\]/g, "").replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, "$1").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1");
}

export class Inline {
  readonly chars: Char[];
  constructor(chars: Char[]) { this.chars = chars; }

  static parse(source: string): Inline {
    // A run of 4 or more * closes one mark and opens another: "Salmo ****51" is still bold.
    const s = stripLinks(source).replace(/\*{4,}/g, (run) => (run.length % 2 ? "*" : ""));
    const chars: Char[] = [];
    const on = new Map<Mark, number>();
    const toggle = (mark: Mark) => { if (on.has(mark)) on.delete(mark); else on.set(mark, chars.length); };
    const letter = (c: string | undefined) => c !== undefined && /[\p{L}\p{N}]/u.test(c);
    for (let i = 0; i < s.length;) {
      const rest = s.slice(i);
      const run = /^\*+/.exec(rest)?.[0].length ?? 0;
      if (rest[0] === "\\" && /^\\[!-/:-@[-`{-~]/.test(rest)) {
        chars.push({ c: rest[1], marks: new Set(on.keys()) });
        i += 2;
      } else if (run) {
        // A lone * with a space on both sides is an asterisk, not italics.
        if (run === 1 && !on.has("italic") && /^\*(\s|$)/.test(rest)) chars.push({ c: "*", marks: new Set(on.keys()) });
        else {
          if (run >= 2) toggle("bold");
          if (run !== 2) toggle("italic");
        }
        i += run;
      } else if (rest[0] === "_" && (on.has("italic") ? !letter(rest[1]) : !letter(s[i - 1]) && /^_[^\s_][^_]*_(?![\p{L}\p{N}])/u.test(rest))) {
        toggle("italic");
        i += 1;
      } else if (rest.startsWith("==") && (on.has("highlight") || rest.indexOf("==", 2) > 0)) {
        toggle("highlight");
        i += 2;
      } else {
        const c = String.fromCodePoint(rest.codePointAt(0)!);
        chars.push({ c, marks: new Set(on.keys()) });
        i += c.length;
      }
    }
    // A mark that never closes was a typing slip. At the start of the line it's meant for all of it; anywhere else, drop it.
    for (const [mark, from] of on) if (from > 0) for (const ch of chars.slice(from)) ch.marks.delete(mark);
    return new Inline(chars).collapseSpaces();
  }

  get text(): string { return this.chars.map((ch) => ch.c).join(""); }

  private collapseSpaces(): Inline {
    const out = this.chars.map((ch) => (/\s/.test(ch.c) ? { ...ch, c: " " } : ch)).filter((ch, i, all) => ch.c !== " " || all[i - 1]?.c !== " ");
    return new Inline(out).trim();
  }

  private trim(): Inline {
    let a = 0, b = this.chars.length;
    while (a < b && this.chars[a].c === " ") a++;
    while (b > a && this.chars[b - 1].c === " ") b--;
    return new Inline(this.chars.slice(a, b));
  }

  /** Without the first `n` characters (and the spaces after them). */
  after(n: number): Inline {
    return new Inline([...this.chars.slice(n)]).trim();
  }

  /** ¿…? stands out on the page. */
  withQuestions(): Inline {
    const chars = this.chars.map((ch) => ({ c: ch.c, marks: new Set(ch.marks) }));
    let from = -1;
    chars.forEach((ch, i) => {
      if (ch.c === "¿" && from < 0) from = i;
      if (ch.c === "?" && from >= 0 && chars[i + 1]?.c !== "?") {
        for (const q of chars.slice(from, i + 1)) q.marks.add("ask");
        from = -1;
      }
    });
    return new Inline(chars);
  }

  nodes(): PhrasingContent[] {
    const chars = this.chars.map((ch) => ({ c: ch.c, marks: new Set(ch.marks) }));
    for (const mark of ORDER) {
      for (let i = 0; i < chars.length;) {
        if (!chars[i].marks.has(mark)) { i++; continue; }
        let end = i;
        while (end < chars.length && chars[end].marks.has(mark)) end++;
        for (let a = i; a < end && chars[a].c === " "; a++) chars[a].marks.delete(mark);
        for (let b = end - 1; b >= i && chars[b].c === " "; b--) chars[b].marks.delete(mark);
        i = end;
      }
    }
    return group(chars, ORDER);
  }
}

function group(chars: Char[], marks: Mark[]): PhrasingContent[] {
  if (!chars.length) return [];
  const [mark, ...others] = marks;
  if (!mark) return [{ type: "text", value: chars.map((ch) => ch.c).join("") }];
  const out: PhrasingContent[] = [];
  for (let i = 0; i < chars.length;) {
    const inside = chars[i].marks.has(mark);
    let end = i;
    while (end < chars.length && chars[end].marks.has(mark) === inside) end++;
    const children = group(chars.slice(i, end), others);
    if (inside) out.push(wrap(mark, children)); else out.push(...children);
    i = end;
  }
  return out;
}

function wrap(mark: Mark, children: PhrasingContent[]): PhrasingContent {
  if (mark === "bold") return { type: "strong", children };
  if (mark === "italic") return { type: "emphasis", children };
  return jsxText(mark === "ask" ? "Ask" : "mark", {}, children) as PhrasingContent;
}

export function jsxText(name: string, attributes: Record<string, string>, children: PhrasingContent[]): MdxJsxTextElement {
  return {
    type: "mdxJsxTextElement", name, children,
    attributes: Object.entries(attributes).map(([key, value]) => ({ type: "mdxJsxAttribute", name: key, value })),
  };
}
