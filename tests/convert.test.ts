import assert from "node:assert/strict";
import { test } from "node:test";
import { notesFile } from "./helpers.ts";
import { convert } from "../tools/convert.ts";
import { Fail } from "../tools/common.ts";
import { readNotes } from "../tools/notes.ts";
import { parsePassage, passageLabel, passageOrder } from "../tools/bible.ts";

const TOP = "---\nname: The Test\nname-spanish: La Prueba\nsermon-lang:\n  - Español\n---\n";
const page = (body: string, top = TOP) => convert(readNotes(notesFile(top + body)), null);
const mdx = (body: string, top = TOP) => page(body, top).mdx.split("publish again. */}\n\n")[1];

test("sections: labels, points, subsections and unnumbered parts", () => {
  const { sections } = page("## Declaración\nUno\n## Introducción:\nDos\n## Un Punto\n### La Lección\nTres\n## Otro Punto\n## Conclusión\n### Un detalle\n");
  assert.deepEqual(sections, [
    { id: "declaracion", title: "Declaración" },
    { id: "introduccion", title: "Introducción" },
    { id: "un-punto", title: "Un Punto", number: 1 },
    { id: "la-leccion", title: "La Lección", number: 1, sub: true },
    { id: "otro-punto", title: "Otro Punto", number: 2 },
    { id: "conclusion", title: "Conclusión" },
    { id: "un-detalle", title: "Un detalle", sub: true },
  ]);
});

test("two sections with the same heading get different ids", () => {
  assert.deepEqual(page("## Fe\n## Fe\n").sections.map((s) => s.id), ["fe", "fe-2"]);
});

test("every line is its own paragraph, and questions stand out", () => {
  assert.match(mdx("## Uno\nPrimera línea\nSegunda. ¿Una **buena** pregunta?\n"), /\n {2}Primera línea\n\n {2}Segunda\. <Ask>¿Una \*\*buena\*\* pregunta\?<\/Ask>\n/);
});

test("scripture: callouts, plain references, superscripts, a line that lost its >", () => {
  const out = mdx("## Uno\n> [!verse] Lucas 2:1-3\n> ¹ Uno.\n² Dos.\n> **3 Tres.**\n\n> Lucas 2:4\n> 4Cuatro.\n");
  assert.match(out, /<Scripture reference="Lucas 2:1-3">\s*<Verse n="1">Uno\.<\/Verse>\s*<Verse n="2">Dos\.<\/Verse>\s*<Verse n="3">\*\*Tres\.\*\*<\/Verse>\s*<\/Scripture>/);
  assert.match(out, /<Scripture reference="Lucas 2:4">\s*<Verse n="4">Cuatro\.<\/Verse>/);
});

test("a number that isn't one of the verses stays in the text", () => {
  assert.match(mdx("## Uno\n> [!verse] Lucas 2:1\n> 400 años de silencio\n"), /<Verse>400 años de silencio<\/Verse>/);
  assert.match(mdx("## Uno\n> [!quote] Jim Elliot\n> 3 cosas\n"), /<Scripture reference="Jim Elliot">\s*<Verse>3 cosas<\/Verse>/);
});

test("illustrations and statements", () => {
  assert.match(mdx("## Uno\n**Ilustración**: Una historia.\n"), /<Illustration label="Ilustración">Una historia\.<\/Illustration>/);
  assert.match(mdx("## Telos (Proposición)\n¿Vives así?\n"), /<Statement kind="proposition">¿Vives así\?<\/Statement>/);
});

test("nested and numbered lists", () => {
  const out = mdx("## Uno\n- a\n\n- b\n\t- c\n- d\n1. uno\n2. dos\n");
  assert.match(out, /- a\n {2}- b\n {4}- c\n {2}- d\n/);
  assert.match(out, /1\. uno\n {2}2\. dos/);
});

test("Word's broken bold", () => {
  const line = (s: string) => /<\/Num>Uno\n\n {2}(.*)\n/.exec(mdx(`## Uno\n${s}\n`))![1];
  assert.equal(line("**(****Heb****reos**** 11:2)**"), "**(Hebreos 11:2)**");
  assert.equal(line("con Dios,** tentaron a Jehová** otra vez"), "con Dios, **tentaron a Jehová** otra vez");
  assert.equal(line("***Las Bendiciones****** De Dios***"), "**_Las Bendiciones De Dios_**");
  assert.equal(line("Un ** suelto"), "Un suelto");
  assert.equal(line("**¡Dios cumple!"), "**¡Dios cumple!**");
  assert.equal(line("==no la vendas==, dijo"), "<mark>no la vendas</mark>, dijo");
});

test("characters that mean something in MDX are escaped", () => {
  const out = mdx("## Uno\nSi {esto} y <eso> & 2 * 3 [x] import\nexport de trigo\n- {a}\n");
  assert.match(out, /Si \\\{esto\\?\} y (\\<|&lt;)eso>/);
  assert.doesNotMatch(out, /(^|[^\\]){/m);
});

test("the primary text comes first, from the database, and isn't repeated", () => {
  const top = "---\nname: The Test\nname-spanish: La Prueba\nprimary-text-english: Luke 2:1-2\nsermon-lang: English\n---\n";
  const p = page("## Primary Text\n> [!verse] Luke 2:1-2\n> ¹ KJV Lucas dos verso i.\n> ² KJV Lucas dos verso ii.\n## A Point\nText\n", top);
  assert.deepEqual(p.sections.map((s) => s.title), ["Primary Text", "A Point"]);
  assert.match(p.mdx, /<Verse n="2">KJV Lucas dos verso ii\.<\/Verse>/);
  assert.match(p.mdx, /^title: The Test\nsubtitle: La Prueba\nlang: en\nreference: Luke 2:1-2$/m);
});

test("problems stop with the line to fix", () => {
  const fails = (body: string, message: RegExp, top = TOP) => assert.throws(() => page(body, top), (e) => e instanceof Fail && message.test(e.message));
  fails("## Uno\n\n| a | b |\n", /line 9: tables/);
  fails("Sin secciones\n", /no ## sections/);
  fails("## Uno\n", /primary-text-spanish.*Lukas/, "---\nname: X\nprimary-text-spanish: Lukas 2:1\n---\n");
  fails("## Uno\n", /Lucas 2:200 does not exist/, "---\nname: X\nprimary-text-spanish: Lucas 2:200\n---\n");
  fails("## Uno\n", /no title/, "");
});

test("older notes: title and reference from the first lines", () => {
  const notes = readNotes(notesFile("# The Census (Español)\n\n***El Censo***\n\n## Texto Primario\n\n**1 Pedro 2:9**\n"));
  assert.deepEqual([notes.title, notes.subtitle, notes.reference, notes.lang], ["El Censo", "The Census", "1 Pedro 2:9", "es"]);
});

test("left out: comments, pictures and what's before the first ##", () => {
  const p = page("![[audio.wav]]\n## Uno\nA <!-- no --> b\n%%\nprivado\n%%\n![[foto.png]]\n[[Otra nota|un enlace]]\n");
  assert.match(p.mdx, / {2}A b\n\n {2}un enlace\n/);
  assert.doesNotMatch(p.mdx, /privado|foto/);
  assert.equal(p.notes.length, 2);
});

test("references", () => {
  const label = (s: string, l: "en" | "es") => passageLabel(parsePassage(s), l);
  assert.equal(label("Sal 23", "es"), "Salmo 23");
  assert.equal(label("Salmo 51:1-3, 7", "en"), "Psalm 51:1-3, 7");
  assert.equal(label("Juan 3:36-4:2", "en"), "John 3:36-4:2");
  assert.equal(label("Primera de Pedro 2:9; Judas 3", "en"), "1 Peter 2:9; Jude 1:3");
  assert.ok(passageOrder(parsePassage("Juan 3:16")) < passageOrder(parsePassage("Juan 10:1")));
});
