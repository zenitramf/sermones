// The offline worker. Its version is a fingerprint of the styles, script and fonts, so phones drop their saved
// copies when one of those changes, and nobody has to remember to bump a number.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { asset } from "../lib/assets";
import worker from "../sw.js?raw";

export function GET() {
  const root = join(process.cwd(), "public");
  const files = readdirSync(join(root, "assets"), { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => join(e.parentPath, e.name)).sort();
  const hash = createHash("sha256").update(worker);
  for (const file of files) hash.update(readFileSync(file));
  // The same addresses the pages use (src/layouts/Site.astro)
  const address = (path: string) => (/\.(css|js)$/.test(path) ? asset(path.slice("/assets/".length)) : path);
  const shell = ["/", "/index.html", ...files.map((f) => address(`/${relative(root, f).split(sep).join("/")}`))];
  const body = worker.replace("'__VERSION__'", JSON.stringify(hash.digest("hex").slice(0, 12))).replace("['__SHELL__']", JSON.stringify(shell, null, 2));
  return new Response(body, { headers: { "Content-Type": "text/javascript; charset=utf-8" } });
}
