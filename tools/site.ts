// Building the site and putting a build live. nginx serves .site/current, a link to one build in .site/releases,
// so visitors see the old build or the new one, never half of one.
import { spawnSync } from "node:child_process";
import { closeSync, existsSync, lstatSync, mkdirSync, openSync, readdirSync, readFileSync, renameSync, rmSync, symlinkSync, unlinkSync, writeSync } from "node:fs";
import { basename, join } from "node:path";
import { checkSite } from "./check.ts";
import { Fail } from "./common.ts";
import { CONTENT, REPO, SITE } from "./paths.ts";

const RELEASES = join(SITE, "releases");
const KEEP = 5;

export const publishedDates = () => (existsSync(CONTENT) ? readdirSync(CONTENT) : [])
  .flatMap((n) => /^(\d{4}-\d{2}-\d{2})\.mdx$/.exec(n)?.[1] ?? []).sort().reverse();

/** Builds every page into a new folder, which isn't live yet. */
export function build(): string {
  const release = join(RELEASES, `${new Date().toISOString().replace(/[-:]/g, "").replace(/\..*/, "")}-${process.pid}`);
  mkdirSync(RELEASES, { recursive: true });
  const cli = join(REPO, "node_modules/astro/bin/astro.mjs");
  if (!existsSync(cli)) throw new Fail(`Astro isn't installed. Run: cd ${REPO} && npm ci`);
  const r = spawnSync(process.execPath, [cli, "build", "--outDir", release], {
    cwd: REPO, encoding: "utf8", timeout: 5 * 60_000, env: { ...process.env, ASTRO_TELEMETRY_DISABLED: "1", NO_COLOR: "1" },
  });
  if (r.status !== 0) {
    discard(release);
    throw new Fail(`the site didn't build:\n${`${r.stdout ?? ""}${r.stderr ?? ""}${r.error?.message ?? ""}`.trim().slice(-3000)}`);
  }
  const problems = checkSite(release, publishedDates());
  if (problems.length) {
    discard(release);
    throw new Fail(`the built site has ${problems.length} problem(s):\n${problems.map((p) => `  - ${p}`).join("\n")}`);
  }
  return release;
}

export const discard = (release: string) => rmSync(release, { recursive: true, force: true });

export function goLive(release: string): void {
  const current = join(SITE, "current"), next = join(SITE, `current-${process.pid}`);
  if (existsSync(current) && !lstatSync(current).isSymbolicLink()) throw new Fail(`${current} should be a link to a build. Look at what it is before removing it.`);
  symlinkSync(join("releases", basename(release)), next);
  renameSync(next, current);
  for (const old of readdirSync(RELEASES).sort().reverse().slice(KEEP)) if (old !== basename(release)) discard(join(RELEASES, old));
}

/** One publish at a time: Shelley and the Obsidian agent use the same folder. */
export async function withLock<T>(work: () => Promise<T>): Promise<T> {
  mkdirSync(SITE, { recursive: true });
  const file = join(SITE, "lock");
  for (const until = Date.now() + 120_000; ;) {
    try {
      const fd = openSync(file, "wx");
      writeSync(fd, String(process.pid));
      closeSync(fd);
      break;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
      if (!alive(file)) { rmSync(file, { force: true }); continue; }
      if (Date.now() > until) throw new Fail("Another publish has been running for 2 minutes. Try again when it's done.");
      await new Promise((r) => setTimeout(r, 500));
    }
  }
  const release = () => { try { unlinkSync(file); } catch { /* already gone */ } };
  const stop = () => { release(); process.exit(130); };
  process.once("SIGINT", stop).once("SIGTERM", stop);
  try {
    return await work();
  } finally {
    release();
  }
}

/** Whether the publish that holds the lock still runs. A lock without a number was just made. */
function alive(file: string): boolean {
  try {
    const pid = Number(readFileSync(file, "utf8"));
    if (!pid) return Date.now() - lstatSync(file).mtimeMs < 5000;
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === "EPERM";
  }
}

export function git(...args: string[]): { ok: boolean; out: string } {
  const r = spawnSync("git", args, { cwd: REPO, encoding: "utf8", timeout: 60_000, env: { ...process.env, GIT_TERMINAL_PROMPT: "0" } });
  return { ok: r.status === 0, out: `${r.stdout ?? ""}${r.stderr ?? ""}`.trim() };
}
