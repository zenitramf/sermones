---
name: sermon-html
description: Turn a dated sermon Word document (Predicaciones\<year>\<yyyy-MM-dd> - <Title>.docx) into a phone-friendly pulpit page (HTML) with that date's image, and publish it on GitHub Pages. Use when the user names a sermon date or week ("11-22", "last week's message", "this Sunday") and asks for an HTML, a phone version, pulpit notes, or a public link for it.
---

# Sermon page from a Word document

This skill turns one sermon .docx into `<yyyy-MM-dd>.html`, a single page meant to be read on a phone at the pulpit. It has a section menu, text size buttons, a dark mode, a timer, and it keeps the screen awake. The image and styles are embedded, so the file works offline. The scripts do all of the reading and formatting. **Do not write or edit the HTML by hand.** Run the scripts and report what they print.

Paths in these steps are relative to the root of this repository (the folder that contains `index.html`). Run every command with `pwsh` (PowerShell 7).

## Where things are

- Sermon documents: `<SermonRoot>\<year>\<yyyy-MM-dd> - <English title>.docx`
- Images for a sermon: `<SermonRoot>\<year>\Images\<yyyy-MM-dd>*.png|jpg`. They're matched by the date at the start of the file name. A file with `header`, `side`, `sketch` or `thumb` in its name is only used when nothing else matches. Otherwise the largest image is used. If a date has no images, the page simply has no picture. That's normal, so don't go looking for other images.
- `<SermonRoot>` comes from `sermon-root.local.txt` in the repository root. That file is not committed. If it's missing, ask the user for the path to their `Predicaciones` folder, then create the file with that one line.
- Output: `<yyyy-MM-dd>.html` and an updated `index.html` in the repository root. A copy is also saved next to the .docx (`<same name>.html`).

## Steps

1. **Work out the date** as `yyyy-MM-dd`.
   - "11-22" means the current year: `2026-11-22`.
   - "this Sunday", "today's sermon": the Sunday of the current week.
   - "last week's message": the sermon document dated 7 days before the most recent sermon date that is on or before today.
   - If you're unsure, list what's available and pick from it:
     ```
     pwsh -NoProfile -File .github/skills/sermon-html/scripts/build-sermon.ps1 -List
     ```
     Each line shows a date, how many images it has, whether a page already exists, and the document name. If two dates could fit, ask the user.

2. **Build the page:**
   ```
   pwsh -NoProfile -File .github/skills/sermon-html/scripts/build-sermon.ps1 -Date 2026-11-22
   ```
   It prints a summary: the document, the title, the image it used (or `none`), and counts of points, scripture blocks and illustrations. If the document is open in Word, that's fine, because the script can still read it.

3. **Check the page:**
   ```
   pwsh -NoProfile -File .github/skills/sermon-html/scripts/check-sermon.ps1 -Date 2026-11-22
   ```
   - `PASS` means every paragraph of the document is on the page, the menu starts closed, and `index.html` links to it.
   - `FAIL` lists what is wrong. Don't patch the HTML. Tell the user exactly what the check printed. If the problem is in the scripts, fix the scripts, then run steps 2 and 3 again.

4. **Report** to the user: the title, which image was used (or that the date has none), the points, and the path of the page.

5. **Publish (only when the user asks for a public link or says to publish).** GitHub Pages serves this repository at `https://zenitramf.github.io/sermones/`.
   ```
   git add <yyyy-MM-dd>.html index.html
   git commit -m "Add <yyyy-MM-dd> sermon page"
   git push
   ```
   The link is `https://zenitramf.github.io/sermones/<yyyy-MM-dd>.html`. It goes live about a minute after the push. Check that it loads:
   ```
   pwsh -NoProfile -Command "(Invoke-WebRequest https://zenitramf.github.io/sermones/<yyyy-MM-dd>.html -UseBasicParsing).StatusCode"
   ```
   Wait 15 seconds and retry, up to 2 minutes, until it prints `200`. Pushing uses HTTPS with the GitHub CLI sign-in (`gh auth git-credential`, set in this repo's git config). If the push is refused, tell the user. Don't switch the remote to SSH.

## How the Word document is read

The scripts depend on the Word styles the sermons already use:

| In Word | On the page |
|---|---|
| **Title** style (English title, "(Español)" removed) | small italic subtitle |
| First plain line after the Title | the big Spanish title |
| **Heading 1** "Texto Primario", "Declaración", "Telos", "Transición" | small labels. Declaración and Telos text is shown large |
| **Heading 1** "Introducción", "Conclusión" (also Invitación, Aplicación) | unnumbered section |
| any other **Heading 1** | numbered point 1, 2, 3… |
| **Heading 2** | subsection (indented in the menu) |
| **Quote** style lines | scripture box. A line like "Marcos 10:46-52" becomes the reference, and a leading number becomes the verse number |
| **List Paragraph** / bulleted lines | bullets, nested by list level |
| a paragraph starting with "Ilustración:" | dashed illustration box |
| bold text | bold. Questions (¿…?) are shown in green |

A blank line between two Quote lines starts a new scripture box. The script keeps the document's wording exactly as written and doesn't correct anything.

## Files

- `scripts/build-sermon.ps1` builds the page (`-Date`, `-List`, `-OutDir`, `-DocxPath`, `-NoCopyToSermonFolder`)
- `scripts/check-sermon.ps1` compares the page with the document
- `scripts/SermonDocx.ps1` holds the shared .docx reader
- `template.html` is the page design. Change the look here, never in a generated page.
