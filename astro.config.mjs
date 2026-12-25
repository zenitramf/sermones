import { satteri } from "@astrojs/markdown-satteri";
import mdx from "@astrojs/mdx";
import { defineConfig } from "astro/config";

export default defineConfig({
  site: "https://zen-sermons-sync.exe.xyz",
  output: "static",
  // /2026-12-20.html, the address every sermon has always had.
  build: { format: "file" },
  integrations: [mdx()],
  // The pastor's words go on the page as written: no curly quotes, no links made from text.
  markdown: { processor: satteri({ features: { smartPunctuation: false, gfm: false } }), syntaxHighlight: false },
  devToolbar: { enabled: false },
});
