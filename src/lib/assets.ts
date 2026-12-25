import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/** The address of a file in public/assets/, with a fingerprint of its contents. A phone may still have the last
 *  version saved for offline use: with a new address, a new page never gets the old styles or script. */
export function asset(name: string): string {
  const hash = createHash("sha256").update(readFileSync(join(process.cwd(), "public/assets", name))).digest("hex").slice(0, 8);
  return `/assets/${name}?v=${hash}`;
}
