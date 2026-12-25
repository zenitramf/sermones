import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const REPO = dirname(dirname(fileURLToPath(import.meta.url)));
/** The generated sermons, one <yyyy-MM-dd>.mdx each. */
export const CONTENT = join(REPO, "src/content/sermons");
/** Cover pictures, served as /img/<yyyy-MM-dd>.jpg. */
export const COVERS = join(REPO, "public/img");
/** Built copies of the site. nginx serves the one that .site/current points to. */
export const SITE = join(REPO, ".site");
export const SITE_URL = process.env.SITE_URL ?? "https://zen-sermons-sync.exe.xyz/";
