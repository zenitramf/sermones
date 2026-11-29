---
name: sermon-html
description: Turn a dated sermon notes file (Predicaciones\<year>\<yyyy-MM-dd>-<passage>.md in the Victory Baptist Church OneDrive) into a phone-friendly pulpit page (HTML) with that date's image, and publish it on GitHub Pages. Use when the user names a sermon date or week ("11-29", "last week's message", "this Sunday") and asks for an HTML, a phone version, pulpit notes, or a public link for it.
---

# Sermon page from the Markdown notes

This skill turns one sermon's notes (`.md`) into `<yyyy-MM-dd>.html`, a page meant to be read on a phone at the pulpit. It has a section menu, text size buttons, a dark mode, a timer, and it keeps the screen awake. **Do not write or edit the HTML by hand.** Run the scripts and report what they print.

Paths here are relative to the root of this repository (the folder that contains `index.html`). Run every command with `pwsh` (PowerShell 7).

## How it's built

- **The sermon body** is written by a GitHub Copilot CLI agent: model `mai-code-2`, reasoning effort `high`, following [build-agent.md](build-agent.md). The build script starts it in a scratch folder with only the notes and those instructions, and it can only write `content.html` (no shell commands).
- **Everything else** comes from the script: the shell from [template.html](template.html), the title and date line from the notes, the menu from the agent's sections, and the image.
- **The check** compares the agent's output with the notes word for word, in both directions and in order. If anything was dropped, reworded, moved or added, the agent gets one more try with the list of problems. If it still fails, nothing is written.
- **The shell is shared.** Every page links to `assets/sermon.css` (styles, the Alegreya fonts in `assets/fonts/`) and `assets/sermon.js` (timer that starts when the page opens, menu, text size, dark mode, screen wake lock, tap a line to mark where you left off with "Ir a donde quedé" in the menu). `sw.js` keeps opened pages working offline. Images are files in `img/<date>.jpg`.

## Where things are

- Sermon notes: `<SermonRoot>\<year>\<yyyy-MM-dd>-<passage>.md` (for example `2026\2026-11-29-Proverbios-23-23.md`). Files in subfolders such as `Notas\` and `Word\` are not used.
- Cover image: only `<SermonRoot>\<year>\Images\<yyyy-MM-dd>-cover.png|jpg` goes on the page. Every other image for a date (diagrams, mind maps, sketches) is for the notes and is never used. If a date has no cover, the page simply has no picture. That's normal, so don't go looking for other images.
- `<SermonRoot>` comes from `sermon-root.local.txt` in the repository root (not committed; normally `C:\Users\<you>\OneDrive - Victory Baptist Church of Fresno\Predicaciones`). If it's missing, ask the user for the path to their `Predicaciones` folder, then create the file with that one line.
- Output: `<yyyy-MM-dd>.html`, `img/<yyyy-MM-dd>.jpg` and an updated `index.html` in the repository root. A self-contained copy (styles, script and image inside the file) is also saved next to the notes as `<same name>.html`.
- Needs the GitHub Copilot CLI (`copilot`) signed in.

## Steps

1. **Work out the date** as `yyyy-MM-dd`.
   - "11-29" means the current year: `2026-11-29`.
   - "this Sunday", "today's sermon": the Sunday of the current week.
   - "last week's message": the notes dated 7 days before the most recent sermon date that is on or before today.
   - If you're unsure, list what's available and pick from it:
     ```
     pwsh -NoProfile -File .github/skills/sermon-html/scripts/build-sermon.ps1 -List
     ```
     Each line shows a date, how many images it has, whether a page already exists, and the notes file. If two dates could fit, ask the user.

2. **Build the page** (takes about 1 to 3 minutes, mostly the agent):
   ```
   pwsh -NoProfile -File .github/skills/sermon-html/scripts/build-sermon.ps1 -Date 2026-11-29
   ```
   It prints a summary: the notes file, the title, the cover image it used (or `none`), counts of points, scripture blocks and illustrations, and how many agent attempts it took. If it prints `FAIL`, tell the user exactly what it printed. Don't patch the HTML, and don't run it again more than once without telling the user.

3. **Check the page:**
   ```
   pwsh -NoProfile -File .github/skills/sermon-html/scripts/check-sermon.ps1 -Date 2026-11-29
   ```
   - `PASS` means every line of the notes is on the page in order, nothing was added, the page uses the shared shell, the menu starts closed, and `index.html` links to it. It also fails if a cover image exists but the page has none.
   - `FAIL` lists what is wrong. Tell the user exactly what the check printed. If the problem is in the scripts, fix the scripts, then run steps 2 and 3 again.

4. **Report** to the user: the title, the cover image used (or that the date has no `-cover` image), the points, and the path of the page.

5. **Publish (only when the user asks for a public link or says to publish).** GitHub Pages serves this repository at `https://zenitramf.github.io/sermones/`.
   ```
   git add <yyyy-MM-dd>.html img/<yyyy-MM-dd>.jpg index.html
   git commit -m "Add <yyyy-MM-dd> sermon page"
   git push
   ```
   (Leave out the image if the date has none.) The link is `https://zenitramf.github.io/sermones/<yyyy-MM-dd>.html`. It goes live about a minute after the push. Check that it loads:
   ```
   pwsh -NoProfile -Command "(Invoke-WebRequest https://zenitramf.github.io/sermones/<yyyy-MM-dd>.html -UseBasicParsing).StatusCode"
   ```
   Wait 15 seconds and retry, up to 2 minutes, until it prints `200`. Pushing uses HTTPS with the GitHub CLI sign-in (`gh auth git-credential`, set in this repo's git config). If the push is refused, tell the user. Don't switch the remote to SSH.

## Changing the look or the tools

- **Styles, fonts, timer, menu behavior:** edit `assets/sermon.css` or `assets/sermon.js`. Every page picks it up; nothing to rebuild. After changing them, bump `VERSION` in `sw.js` so phones drop their saved copies.
- **Shell markup** (the top bar, the menu sheet in `template.html`): edit `template.html`, then put every existing page in the new shell without re-running the agent:
  ```
  pwsh -NoProfile -File .github/skills/sermon-html/scripts/update-shell.ps1
  ```
- **How notes become HTML:** edit `build-agent.md` (the agent's instructions). Add any new class to `assets/sermon.css`.

## How the notes are read

| In the notes | On the page |
|---|---|
| `# English title (Español)` | small italic subtitle ("(Español)" removed) |
| first plain line after it | the big Spanish title |
| `## Texto Primario`, `Declaración`, `Telos`, `Transición` | small labels. Declaración and Telos text is shown large |
| `## Introducción`, `Conclusión`, `Invitación`, `Aplicación`, `Oración` | unnumbered section |
| any other `##` | numbered point 1, 2, 3… |
| `###` | subsection (indented in the menu) |
| `####` | small heading inside the section |
| `>` lines | scripture box. A line like `Marcos 10:46-52` becomes the reference, and a leading number (or ⁴⁶) becomes the verse number |
| `-` / `1.` lists | bullets / numbered list, nested by indent |
| a paragraph starting with `Ilustración:` | dashed illustration box |
| `**bold**`, `*italic*` | bold, italic. Questions (¿…?) are shown in green |

The page keeps the notes' wording exactly as written and doesn't correct anything.

## Files

- `scripts/build-sermon.ps1` builds the page (`-Date`, `-List`, `-MarkdownPath`, `-OutDir`, `-NoCopyToSermonFolder`, `-Model` (default `mai-code-2`), `-Effort` (default `high`), `-Attempts` (default 2))
- `scripts/check-sermon.ps1` compares the page with the notes (`-ShellOnly` checks only the shell, for a page with no notes)
- `scripts/update-shell.ps1` re-wraps existing pages in the current `template.html`
- `scripts/SermonCommon.ps1` holds the shared helpers (finding notes and images, page assembly, the text comparison)
- `build-agent.md` is the Copilot agent's instructions
- `template.html` is the page shell. The styles and script live in `assets/` at the repository root.
