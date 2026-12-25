# Sermones

The pastor's sermon pages: phone-friendly pulpit pages made from the Spanish and English sermon notes in the Obsidian vault, served from the `zen-sermons-sync` exe.dev VM at https://zen-sermons-sync.exe.xyz/. An [Astro](https://astro.build) site; every page is static.

```
Obsidian notes (.md) ─ tools/convert.ts ─▶ src/content/sermons/<date>.mdx ─ Astro ─▶ .site/releases/<time> ─ tools/check.ts ─▶ .site/current ─ nginx
```

- **To publish or update a sermon, use the `sermon-publish` skill** (`sermon publish <date>`). Never write or edit a `.mdx` in `src/content/sermons/` by hand: the next publish replaces it.
- **To fill the Canva verse slides from a sermon's notes, use the `sermon-slides` skill** (`.agents/skills/sermon-slides/SKILL.md`). It uses the Canva MCP server through the Obsidian sermon agent's sign-in, which Shelley shares (`canva` in `shelley mcp list`).
- On the VM, this repository is checked out at `/srv/sermones`. A change is live after `sermon rebuild`, not when a file is saved. Commit and push every change.
- The notes are in `/home/exedev/vaults/Sermons`, synced with the user's Obsidian. Read them; never edit them.
- The conversion is code with fixed rules. Don't replace a step with a model's judgment: if notes come out wrong, fix the rule and add a test.

## Layout

| Path | What |
|---|---|
| `tools/sermon.ts` | the `sermon` command (Node runs the TypeScript as it is) |
| `tools/notes.ts`, `inline.ts`, `convert.ts` | reading the notes, one line's bold and italics, and notes → MDX |
| `tools/check.ts` | compares the built page with the notes, on its own: it shares no conversion code, so keep it that way |
| `tools/site.ts` | build, put live (switches the `.site/current` link, keeps 5 builds), lock, git |
| `tools/bible.ts` | references, and verses from the verse-copier's database |
| `src/content/sermons/` | the generated `.mdx` files; `src/content.config.ts` describes their frontmatter |
| `src/pages/`, `src/layouts/`, `src/components/` | the list of sermons, the sermon page, the shared header (menu, timer, reset), and in `sermon/` the components the `.mdx` files use |
| `public/assets/` | styles, page script and fonts. `public/img/` has the cover images (generated) |
| `src/sw.js` | offline support. Its version comes from the files in `public/assets/`; there's nothing to bump |
| `deploy/` | VM setup: `setup-vm.sh` and the nginx config |

## Working on it

```
npm ci
npm test                # conversion and check
npm run typecheck
sermon rebuild          # or: npm run sermon -- rebuild
npm run test:browser    # the built site, phone and desktop (once: npx playwright install chromium)
npm run dev
```

Away from the VM, set `SERMON_ROOT` to the vault and `BIBLE_DB` to a copy of `bible.sqlite`. There, `sermon publish` also commits and pushes; use `sermon convert` and `sermon rebuild` to try things. After a `git pull` on the VM: `npm ci && sermon rebuild`.

To go back to an earlier build on the VM: `ln -sfn releases/<name> /srv/sermones/.site/current`.
