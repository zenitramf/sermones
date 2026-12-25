---
name: sermon-html
description: Turn a dated sermon notes file (~/vaults/Sermons/<year>/<yyyy-MM-dd>-<passage>.md, the Obsidian vault synced to this VM) into a phone-friendly pulpit page served at https://zen-sermons-sync.exe.xyz/<yyyy-MM-dd>.html, and commit it to the zenitramf/sermones repository. Use when the user names a sermon date or week ("11-29", "last week's message", "this Sunday") and asks for an HTML, a phone version, pulpit notes, a page or a link for it, or asks to change how sermon pages look or are built.
---

# Sermon page from the Markdown notes

This skill turns one sermon's notes (`.md`) into `<yyyy-MM-dd>.html`, a page the pastor reads on a phone at the pulpit. It has a section menu, text size buttons, a dark mode, a timer, and keeps the screen awake.

You write the sermon body yourself (`content.html`, following [build-agent.md](build-agent.md)). The `sermon` script does everything else and checks your work word for word against the notes. **Never write or patch the final `<date>.html` page by hand.** Only `content.html` is yours.

## Where things are (all on this VM)

- **Repository and website:** `/srv/sermones` (clone of `zenitramf/sermones`). nginx serves this folder directly on port 8000, which exe.dev publishes at `https://zen-sermons-sync.exe.xyz/`. A page is live the moment it's written; there is no deploy step. The `sermon` command is `/usr/local/bin/sermon` → `scripts/sermon.py` here.
- **Sermon notes:** `/home/exedev/vaults/Sermons/<year>/<yyyy-MM-dd>-<passage>.md` (for example `2026/2026-11-29-Proverbios-23-23.md`). The `obsidian-sync` service keeps this vault in sync with the user's Obsidian. Files in other folders (`Notes/`, `Word/`) are not sermons. **Never edit anything in the vault**; it syncs back to the user's devices.
- **Cover image:** only `<yyyy-MM-dd>-cover.png|jpg|jpeg`, in `<vault>/Images/` or `<vault>/<year>/Images/`, goes on the page. Every other image for a date (diagrams, mind maps, headers) is for the notes and is never used. No cover means no picture. That's normal, so don't look for another image.
- **Output:** `<yyyy-MM-dd>.html`, `img/<yyyy-MM-dd>.jpg` (if there's a cover) and an updated `index.html`, all in `/srv/sermones`.
- **Work folder:** `~/.cache/sermon-build/<yyyy-MM-dd>/` holds `sermon.md` (a copy of the notes), your `content.html` and, after a failed check, `feedback.txt`.

## Steps

1. **Work out the date** as `yyyy-MM-dd`.
   - "11-29" means the current year: `2026-11-29`.
   - "this Sunday", "today's sermon": the Sunday of the current week.
   - "last week's message": the notes dated 7 days before the most recent sermon date that is on or before today.
   - If you're unsure, run `sermon list`. Each line shows a date, whether it has a cover image, whether a page already exists, and the notes file. If two dates could fit, ask the user.

2. **Prepare:** `sermon prepare 2026-11-29`. It copies the notes to the work folder and prints the title, the reference and the paths.

3. **Write the body:** read [build-agent.md](build-agent.md) and `~/.cache/sermon-build/<date>/sermon.md`, then write `~/.cache/sermon-build/<date>/content.html` exactly as build-agent.md says. Every word of the notes stays as written: no fixes, no translation, nothing added.

4. **Assemble:** `sermon assemble 2026-11-29`. It checks `content.html` against the notes in both directions and in order, then builds the page and `index.html`, and prints a summary (notes, title, cover image used or `none`, points, sections, scripture blocks, illustrations).
   - If it prints `FAIL`, it lists the problems (also in `feedback.txt`). Fix `content.html` and run `assemble` again. After **two** failed fixes, stop and tell the user exactly what it printed.

5. **Check:** `sermon check 2026-11-29`.
   - `PASS` means every line of the notes is on the page in order, nothing was added, the page uses the shared shell, the menu starts closed, and `index.html` links to it. It also fails if a cover image exists but the page has none.
   - On `FAIL`, tell the user exactly what it printed. If the problem is in the script, fix the script, then run steps 4 and 5 again.

6. **Commit and push** (always; the repository is the history of every page):
   ```
   cd /srv/sermones
   git add <date>.html index.html img/<date>.jpg   # leave out img/ when there's no cover
   git commit -m "Add <date> sermon page"            # or "Update <date> sermon page"
   git push
   ```
   Pushing goes through the exe.dev GitHub integration (`https://github.int.exe.xyz/...` remote); there are no tokens on the VM. If the push is refused, tell the user. Don't change the remote.

7. **Confirm it's served:** `curl -s -o /dev/null -w '%{http_code}\n' http://localhost:8000/<date>.html` must print `200`.

8. **Report** to the user: the title and language, the primary text and its translation (or that the notes don't name one), the cover image used (or that the date has no `-cover` image), the number of points, and the link `https://zen-sermons-sync.exe.xyz/<date>.html`.

## Changing the look or the tools

All of these are in `/srv/sermones`. Commit and push every change, the same as a page.

- **Styles, fonts, timer, menu behavior:** edit `assets/sermon.css` or `assets/sermon.js`. Every page picks it up; nothing to rebuild. Then bump `VERSION` in `sw.js` so phones drop their saved copies.
- **Shell markup** (the top bar or the menu sheet in `template.html`): edit `template.html`, then put every existing page in the new shell without rewriting any body: `sermon update-shell` (or `sermon update-shell <date>`).
- **How notes become HTML:** edit `build-agent.md`, and add any new class to `assets/sermon.css`. If the check needs to understand the new markup, update `scripts/sermon.py` too.
- **This skill itself:** edit this file. Shelley reads it from here through the symlink `~/.config/shelley/sermon-html`.

## How the notes are read

New notes start with YAML frontmatter that holds the title and the passage:

```markdown
---
name: The Census
name-spanish: El Censo
primary-text-english: Luke 2:1-7
primary-text-spanish: Lucas 2:1-7
sermon-lang:
  - English
---

## Declaración
…
```

| In the notes | On the page |
|---|---|
| frontmatter `name`, `name-spanish` | the big title, in the sermon's language: `name` for an English sermon, `name-spanish` for a Spanish one. The other one is the small italic subtitle (left out if it's the same). If only one is filled in, it's the title |
| frontmatter `primary-text-english` / `primary-text-spanish` | the first section of the page, with the whole passage, and the reference after the date at the top (see below) |
| frontmatter `sermon-lang` | the **English** / **Spanish** tag above the title and in the list of sermons, and the language of the title and the primary text. With two languages, the first one counts; with none, Spanish |
| the rest of the frontmatter (`tags`, …) | nothing: metadata only, never on the page and not compared |
| everything before the first `##` | nothing: it's the title block (see below) |

**The site's own text is always in English**, on every page: the menu, the buttons, the date, the language tag and the list of sermons. Only what belongs to the sermon (title, reference, primary text, body) is in the sermon's language.

**The primary text always comes first.** The script writes that section itself; it's never part of `content.html`. An English sermon (`sermon-lang: English`) uses `primary-text-english` and the KJV, under "Primary Text". A Spanish one uses `primary-text-spanish` and the RVR1960, under "Texto Primario". If the field for that language is empty, the other one is used, with the book name translated. The verses come from the verse-copier's database (`/srv/verse-copier/bible.sqlite`, read by `scripts/bible.py`), not from the notes. A reference that doesn't exist stops `prepare`: tell the user what it printed, so they can correct the field in Obsidian. If neither field is filled in, the page has only what the body has (`## Texto Primario` in older notes).

If only the frontmatter changed in the notes, `sermon refresh <date>` updates the page without writing the body again. Then check, commit and push as above.

Older notes have no title in the frontmatter (or no frontmatter at all). For those, the body is read the old way, and any field the frontmatter lacks is filled the same way. If both have a title, the frontmatter wins.

| Older notes | On the page |
|---|---|
| `# English title (Español)` | small italic subtitle ("(Español)" removed) |
| first plain line after it | the big Spanish title (for an English sermon, these two are the other way around) |
| first `>` line that is only a reference | the reference after the date |

**The title block** is the frontmatter plus every line before the first `##`. It's never part of `content.html`. The word-for-word check never compares the frontmatter. When the frontmatter has the title, it doesn't require the other lines before the first `##` either. `assemble` and `check` list them as `note: not on the page (before the first ##, skipped)` so you can tell the user, for example, that a verse was typed above the first section. In older notes without a frontmatter title, those lines must still be on the page (as the title and subtitle), as before.

`sermon info <date>` (or `sermon info --markdown <file>`) shows how a notes file is read: frontmatter fields, the title and where it came from, the reference, the title block lines and the number of body lines compared. It changes nothing.

| In the body | On the page |
|---|---|
| `## Texto Primario`, `Declaración`, `Telos`, `Transición` | small labels. Declaración and Telos text is shown large |
| `## Introducción`, `Conclusión`, `Invitación`, `Aplicación`, `Oración` | unnumbered section |
| any other `##` | numbered point 1, 2, 3… |
| `###` | subsection (indented in the menu) |
| `####` | small heading inside the section |
| `>` lines | scripture box. A line like `Marcos 10:46-52` (or the callout `> [!verse] Marcos 10:46-52`, whose `[!verse]` marker is dropped) becomes the reference, and a leading number (or ⁴⁶) becomes the verse number |
| `-` / `1.` lists | bullets / numbered list, nested by indent |
| a paragraph starting with `Ilustración:` | dashed illustration box |
| `**bold**`, `*italic*` | bold, italic. Questions (¿…?) are shown in green |

The page keeps the notes' wording exactly as written and doesn't correct anything.

## Files

- `scripts/sermon.py` (`sermon`): `list`, `info <date>|--markdown <file>`, `prepare <date>`, `assemble <date>`, `check <date> [--shell-only]` (for a page with no notes), `refresh [<date>]`, `update-shell [<date>]`. Global options: `--sermon-root <vault>` (default `$SERMON_ROOT` or `/home/exedev/vaults/Sermons`), `--out-dir <site>` (default this repository). Needs Python 3 and ImageMagick.
- `scripts/bible.py`: reads Bible references in English or Spanish and gets their verses from the database.
- `build-agent.md`: the rules for turning notes into `content.html`.
- `template.html`: the page shell. The styles and script live in `assets/` at the repository root.
- `/srv/sermones/deploy/nginx-sermones.conf`: the web server config (installed at `/etc/nginx/sites-enabled/sermones`).
