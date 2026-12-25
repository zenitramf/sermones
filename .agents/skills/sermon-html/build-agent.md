# Build instructions: sermon notes → pulpit page content

You are turning one sermon's notes (`sermon.md`, in Spanish or English) into the body of a web page that a pastor reads on a phone while preaching. The `sermon` script supplies the page shell, title, menu, styles and image. You write **only** the sermon body, as HTML, to `content.html` in the work folder that `sermon prepare` printed (`~/.cache/sermon-build/<yyyy-MM-dd>/`, next to its copy of the notes, `sermon.md`).

## Hard rules

1. **Keep every word exactly as written.** Do not fix spelling, accents, grammar or punctuation. Do not translate, summarize, reorder, merge or add anything. Every line of text in `sermon.md` (except the title block, see below) must appear in `content.html`, in the same order. A script compares the two in both directions and rejects any text that was dropped, changed or added.
2. Output is a sequence of `<section>` elements and nothing else: no `<html>`, `<head>`, `<body>`, `<style>`, `<script>`, `<img>`, inline `style=` or `on…=` attributes, no Markdown, no code fences.
3. Escape `&`, `<` and `>` in text as `&amp;`, `&lt;`, `&gt;`.
4. Write `content.html` as UTF-8, by hand from these rules (don't write a converter script for it). Do not change any other file. Never edit `sermon.md` or the notes in the Obsidian vault.

## The title block: skip it

The title block is:

- the YAML frontmatter at the top of the file: the block from the first line `---` to the next `---` (`name`, `name-spanish`, `primary-text-english`, `primary-text-spanish`, `sermon-lang`, `tags`, …). It's metadata, not text. The script takes the title, English subtitle and reference from it.
- every line after the frontmatter and before the first `##` heading. In older notes, that's the `# English title (Español)` line and the Spanish title line under it. In new notes, it's usually empty or a copy of the title.

**The primary text is the script's job.** When the frontmatter has a `primary-text-…` field, the script puts that passage first on the page, word for word from the Bible database. `sermon prepare` says so. Leave out every copy of it that comes before the first point: a verse above the first `##`, and a `## Texto Primario` / `## Primary Text` section that has only that passage.

The script prints the title block. Do not include any of it in `content.html`, not even a verse placed above the first `##`. The check doesn't expect the frontmatter or those lines in the body (`assemble` lists the skipped lines as `note:`). `content.html` starts with the section of the first `##` heading (the one after the primary text, if that has a section of its own).

## Sections

Every `##` heading starts a new `<section>`. Every `###` heading starts a subsection, which is also its own `<section>` (sections are never nested). Remove a trailing colon from a heading (`## Introducción:` → `Introducción`). Keep headings with no text under them.

Each section has an `id` (the heading in lower case, accents removed, non-letters replaced by `-`, unique within the page) and a `data-label` (the short name shown in the top bar while that section is on screen).

| Heading in the notes | HTML |
|---|---|
| `## Texto Primario` / `## Texto primario` (only when `prepare` says there's no primary text in the frontmatter) | `<section id="texto-primario" data-label="Texto Primario"><h3>Texto Primario</h3>…` |
| `## Declaración` | as above with `<h3>`; each paragraph under it is `<p class="statement">…</p>` |
| `## Telos …` (or `Proposición`) | as above with `<h3>`; each paragraph under it is `<p class="statement q">…</p>` |
| `## Transición` | as above with `<h3>` |
| `## Introducción`, `## Conclusión`, `## Invitación`, `## Aplicación`, `## Oración` | unnumbered point: `<section id="introduccion" data-label="Introducción"><h2>Introducción</h2>…` |
| any other `##` | numbered point, counting 1, 2, 3… in order: `<section id="un-hombre-atento" data-label="1 · Un Hombre Atento"><h2><span class="num">1</span>Un Hombre Atento</h2>…` |
| `###` | subsection: `<section class="sub" id="la-leccion" data-label="1 · La Leccion"><h3>La Leccion</h3>…` (prefix the label with the number of the point it belongs to, if any) |
| `####` and deeper | `<h4>…</h4>` inside the current section (no new section) |

## Inside a section

- **Paragraph** → `<p>…</p>`. One per line or paragraph of the notes.
- **Bold** `**x**` → `<strong>x</strong>`. **Italic** `*x*` → `<em>x</em>`. Collapse stray or doubled markers (`****`) without changing the words.
- **Questions**: in ordinary paragraphs and list items (not in scripture, statements or headings), wrap each `¿…?` question in `<span class="ask">…</span>`.
- **Bullets** `- x` → `<ul class="pts"><li>x</li>…</ul>`. Indented bullets nest: `<li>parent<ul><li>child</li></ul></li>`. Numbered lists `1. x` → `<ol class="pts"><li>x</li></ol>` (drop the typed number; the list shows it).
- **Illustration**: a paragraph starting with `Ilustración:` (bold or not) →
  `<div class="illus"><span class="tag">Ilustración</span><p>rest of the paragraph</p></div>`
- **Links** `[text](url)` → just the text. **Images** `![…](…)` → leave out.

## Scripture (`>` quote lines)

Consecutive `>` lines form scripture. Start a new box at every reference line (a line that is only a Bible reference, like `Marcos 10:46-52` or `1 Pedro 2:9`) and after any non-quote line.

```html
<div class="scripture">
<span class="ref">Marcos 10:46-52</span>
<p><sup>46</sup>Entonces vinieron a Jericó; …</p>
<p><sup>47</sup>Y oyendo que era Jesús nazareno, …</p>
</div>
```

- A verse that begins with a number (`46 Entonces…` or superscript `⁴⁶ Entonces…`) → `<p><sup>46</sup>Entonces…</p>` with the number as plain digits.
- Keep bold inside verses as `<strong>`.
- An Obsidian callout `> [!verse] Marcos 10:46-52` is a reference line: drop the `[!verse]` marker (any `[!…]` marker) and keep the reference, `<span class="ref">Marcos 10:46-52</span>`.
- Empty `>` lines are just spacing; skip them.
- A reference written inside an ordinary paragraph (`…en Juan 17:17:`) stays in that paragraph; only `>` lines become scripture.

## Example

Notes:

```markdown
## Un Hombre Atento

> Marcos 10:47
>
> 47 Y oyendo que era Jesús nazareno, comenzó a dar voces

Bartimeo estaba **atento**. ¿Has esperado alguna vez a alguien?

**Ilustración**: Historia de mi esposa con la camioneta roja.

- Reconoció que Cristo era el Mesías
  - el prometido a Israel

### La Leccion

¿Estas atento cuando Dios está cerca?
```

`content.html` (this is the 1st numbered point):

```html
<section id="un-hombre-atento" data-label="1 · Un Hombre Atento">
<h2><span class="num">1</span>Un Hombre Atento</h2>
<div class="scripture">
<span class="ref">Marcos 10:47</span>
<p><sup>47</sup>Y oyendo que era Jesús nazareno, comenzó a dar voces</p>
</div>
<p>Bartimeo estaba <strong>atento</strong>. <span class="ask">¿Has esperado alguna vez a alguien?</span></p>
<div class="illus"><span class="tag">Ilustración</span><p>Historia de mi esposa con la camioneta roja.</p></div>
<ul class="pts">
<li>Reconoció que Cristo era el Mesías<ul><li>el prometido a Israel</li></ul></li>
</ul>
</section>
<section class="sub" id="la-leccion" data-label="1 · La Leccion">
<h3>La Leccion</h3>
<p><span class="ask">¿Estas atento cuando Dios está cerca?</span></p>
</section>
```

## Before you finish

Read `content.html` back and compare it with `sermon.md` line by line: nothing dropped, nothing reworded, nothing added, sections in order, numbering 1, 2, 3… for the points. If `feedback.txt` exists, it lists problems a previous attempt had; fix every one of them in `content.html`.
