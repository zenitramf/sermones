import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

const dir = mkdtempSync(join(tmpdir(), "sermones-test-"));

// A tiny Bible with made-up words, so the tests don't need the real database.
process.env.BIBLE_DB = join(dir, "bible.sqlite");
const db = new DatabaseSync(process.env.BIBLE_DB);
db.exec("CREATE TABLE verses (translation TEXT, book INTEGER, chapter INTEGER, verse INTEGER, text TEXT)");
const add = db.prepare("INSERT INTO verses VALUES (?, ?, ?, ?, ?)");
for (const t of ["KJV", "RVR1960"]) for (let v = 1; v <= 20; v++) add.run(t, 42, 2, v, `${t} Lucas dos verso ${"i".repeat(v)}.`);
db.close();

/** Writes a notes file into a throwaway vault and returns its path. */
export function notesFile(text: string, date = "2026-12-20"): string {
  const year = join(dir, date.slice(0, 4));
  mkdirSync(year, { recursive: true });
  const file = join(year, `${date}-Prueba.md`);
  writeFileSync(file, text);
  return file;
}
export const scratch = dir;
