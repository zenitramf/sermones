import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { notesFile, scratch } from "./helpers.ts";
import { checkPage } from "../tools/check.ts";
import { readNotes } from "../tools/notes.ts";

const notes = readNotes(notesFile("---\nname-spanish: La Prueba\n---\n## Uno\nPrimera línea.\n- Segunda **línea**.\n> Lucas 2:4\n> ⁴ Tercera.\n"));
const GOOD = `<section id="uno"><h2><span class="num">1</span>Uno</h2><p>Primera línea.</p><ul><li>Segunda <strong>línea</strong>.</li></ul><div class="scripture"><span class="ref">Lucas 2:4</span><p><sup>4</sup>Tercera.</p></div></section>`;

function problems(body: string): string[] {
  mkdirSync(join(scratch, "site"), { recursive: true });
  writeFileSync(join(scratch, "site", "2026-12-20.html"), `<html lang="es"><main><header class="title"><h1>La Prueba</h1>Lucas 2:4</header>${body}</main></html>`);
  return checkPage(notes, "2026-12-20", join(scratch, "site"), false).problems;
}

test("a page that matches passes", () => assert.deepEqual(problems(GOOD), []));
for (const [what, body, message] of [
  ["a dropped line", GOOD.replace("<p>Primera línea.</p>", ""), /missing.*Primera/],
  ["a changed word", GOOD.replace("Tercera", "Tercero"), /missing.*Tercera/],
  ["an added line", GOOD.replace("<ul>", "<p>Nueva.</p><ul>"), /something else before.*nueva/],
  ["text after the end", `${GOOD}<p>Fin.</p>`, /after the end.*fin/],
  ["lines out of order", GOOD.replace("Primera línea.", "X").replace("Tercera.", "Tercera.</p><p>Primera línea."), /Primera/],
  ["a changed verse number", GOOD.replace("<sup>4<", "<sup>5<"), /missing.*4? ?Tercera/],
  ["Markdown marks", GOOD.replace("Tercera.", "**Tercera."), /Markdown marks/],
] as const) test(`${what} is reported`, () => assert.match(problems(body).join("\n"), message));
