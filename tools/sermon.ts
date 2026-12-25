#!/usr/bin/env -S node --disable-warning=ExperimentalWarning
// Sermon pages: notes in the Obsidian vault -> src/content/sermons/<yyyy-MM-dd>.mdx -> the Astro site.
// See .agents/skills/sermon-publish/SKILL.md.
import { existsSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { basename, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { checkPage } from "./check.ts";
import { Fail } from "./common.ts";
import { convert, type Converted, type Cover } from "./convert.ts";
import { allNotes, findCover, findNotes, needDate, readNotes, type Notes } from "./notes.ts";
import { CONTENT, COVERS, REPO, SITE_URL } from "./paths.ts";
import { build, discard, git, goLive, publishedDates, withLock } from "./site.ts";

const HELP = `Usage: sermon <command>

  sermon list                       every sermon in the vault: date, cover image, whether it's published, notes file
  sermon info <date>                how the notes are read, and what the page would have. Changes nothing
  sermon publish <date> [<date>…]   convert the notes, build and check the site, put it live, commit and push
  sermon publish --all              the same for every sermon that already has a page
  sermon convert <date> [<date>…]   only write the .mdx (and the cover image)
  sermon rebuild                    build, check and put live what's in the repository (after changing how pages look)

Dates are yyyy-MM-dd.`;

interface Made { date: string; notes: Notes; page: Converted; /** What to call the picture in the report. */ cover: string | null; files: string[] }

/** What the converter makes of a sermon's notes. Writes nothing. */
async function make(date: string): Promise<{ made: Made; image: Buffer | null }> {
  const notes = readNotes(findNotes(date)), cover = findCover(date);
  const files = [join(CONTENT, `${date}.mdx`), join(COVERS, `${date}.jpg`)];
  let image: Buffer | null = null, size: Cover | null = null;
  if (cover) {
    const { data, info } = await sharp(cover).rotate().flatten({ background: "white" }).resize({ width: 1100, withoutEnlargement: true }).jpeg({ quality: 72 }).toBuffer({ resolveWithObject: true });
    image = data;
    size = { width: info.width, height: info.height };
  } else if (existsSync(files[1])) {
    // The picture is on the site but no longer in the vault: keep it.
    const { width, height } = await sharp(files[1]).metadata();
    size = { width, height };
  }
  const page = convert(notes, size);
  return { made: { date, notes, page, cover: cover ? basename(cover) : size ? "the one already on the site (not in the vault any more)" : null, files }, image };
}

async function write(date: string): Promise<Made> {
  const { made, image } = await make(date);
  const [mdx, jpg] = made.files;
  mkdirSync(CONTENT, { recursive: true });
  mkdirSync(COVERS, { recursive: true });
  writeFileSync(mdx, made.page.mdx);
  if (image) writeFileSync(jpg, image);
  return made;
}

function report({ date, notes, page, cover }: Made): void {
  const points = page.sections.filter((s) => s.number && !s.sub).length;
  console.log(`Notes:         ${notes.file}`);
  console.log(`Title:         ${notes.title}${notes.subtitle ? `  (${notes.subtitle})` : ""}`);
  console.log(`Language:      ${notes.lang === "en" ? "English" : "Spanish"}`);
  console.log(`Primary text:  ${page.primary ? `${page.primary.reference} (${page.primary.translation}, ${page.primary.verses} verses)` : `none in the notes' properties${notes.reference ? `; the reference is ${notes.reference}` : ""}`}`);
  console.log(`Cover image:   ${cover ?? `none (no ${date}-cover image in the vault)`}`);
  console.log(`Points:        ${points}, in ${page.sections.length} sections, with ${page.scriptures.length} passages and ${page.illustrations} illustrations`);
  for (const n of page.notes) console.log(`  note: ${n}`);
}

async function publish(dates: string[]): Promise<void> {
  // Put back what was there if anything goes wrong, so a failed page can't get into the next publish.
  const before = new Map<string, Buffer | null>();
  const keep = (date: string) => [join(CONTENT, `${date}.mdx`), join(COVERS, `${date}.jpg`)].forEach((f) => before.set(f, existsSync(f) ? readFileSync(f) : null));
  const restore = () => { for (const [f, data] of before) if (data) writeFileSync(f, data); else rmSync(f, { force: true }); };

  const all: Made[] = [];
  const checked = new Map<string, number>();
  let release: string | undefined;
  try {
    for (const date of dates) {
      keep(date);
      all.push(await write(date));
    }
    release = build();
    const problems = all.flatMap(({ date, notes, cover }) => {
      const r = checkPage(notes, date, release!, cover !== null);
      checked.set(date, r.lines);
      return r.problems.map((p) => `${date}: ${p}`);
    });
    if (problems.length) {
      throw new Fail(`${problems.length} problem(s). The page doesn't match the notes, so nothing was published:\n${problems.slice(0, 25).map((p) => `  - ${p}`).join("\n")}`);
    }
    goLive(release);
  } catch (e) {
    restore();
    if (release) discard(release);
    throw e;
  }

  for (const made of all) {
    report(made);
    console.log(`Check:         PASS, all ${checked.get(made.date)} lines of the notes are on the page, in order`);
    console.log(`Page:          ${SITE_URL}${made.date}.html\n`);
  }
  commit(all);
}

function commit(all: Made[]): void {
  const files = all.flatMap((m) => m.files).map((f) => relative(REPO, f)).filter((f) => existsSync(join(REPO, f)) || git("ls-files", "--error-unmatch", f).ok);
  const add = git("add", "-A", "--", ...files);
  if (!add.ok) throw new Fail(`the page is live, but it wasn't committed: ${add.out}`);
  if (git("diff", "--cached", "--quiet", "--", ...files).ok) console.log("Commit:        nothing changed since the last publish");
  else {
    const isNew = all.some((m) => !git("cat-file", "-e", `HEAD:${relative(REPO, m.files[0])}`).ok);
    const made = git("commit", "-m", `${isNew ? "Publish" : "Update"} ${all.map((m) => m.date).join(", ")}`, "--", ...files);
    if (!made.ok) throw new Fail(`the page is live, but it wasn't committed: ${made.out}`);
    console.log(`Commit:        ${git("log", "-1", "--format=%h %s").out}`);
  }
  const push = git("push");
  if (!push.ok) throw new Fail(`the page is live and committed, but not pushed: ${push.out}`);
  console.log("Pushed.");
}

async function main([command, ...args]: string[]): Promise<void> {
  const dates = () => {
    if (!args.length) throw new Fail(`Which sermon? For example: sermon ${command} 2026-11-29`);
    return [...new Set(args.map(needDate))];
  };
  switch (command) {
    case "list": {
      const published = new Set(publishedDates());
      for (const { date, file } of allNotes()) console.log(`${date}  cover:${findCover(date) ? "yes" : "no "}  page:${published.has(date) ? "yes" : "no "}  ${file}`);
      return;
    }
    case "info":
      for (const date of dates()) report((await make(date)).made);
      return;
    case "convert":
      return withLock(async () => { for (const date of dates()) { report(await write(date)); console.log(); } });
    case "publish":
      if (args.length === 1 && args[0] === "--all") args = publishedDates();
      return withLock(() => publish(dates()));
    case "rebuild":
      return withLock(async () => {
        goLive(build());
        console.log(`Live: ${publishedDates().length} sermons at ${SITE_URL}`);
      });
    case undefined: case "help": case "-h": case "--help":
      console.log(HELP);
      return;
    default:
      throw new Fail(`Unknown command: ${command}\n\n${HELP}`);
  }
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch((e: unknown) => {
    console.log(`FAIL: ${e instanceof Fail ? e.message : e instanceof Error ? e.stack : String(e)}`);
    process.exitCode = 1;
  });
}
