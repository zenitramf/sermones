---
name: sermon-slides
description: Fill the Spanish sermon slide deck in Canva (folder "Message Slides Spanish") with the main-point titles and verses from a sermon notes file, by running Claude Code, which has the Canva connector. Use when the user asks to fill in, build or update the slides, verses or titles for a sermon (predicación) in Canva.
---

# Sermon slides in Canva (through Claude Code)

Shelley has no Canva tools. Claude Code (`claude`) on this VM is signed in to the user's claude.ai account and has the **Canva connector**, so Canva work goes through the `sermon-slides` command, which runs `claude -p` with the [canva-verse-slides skill](../../../.claude/skills/canva-verse-slides/SKILL.md). Don't call Canva any other way and don't edit designs yourself.

The decks live in the Canva folder **Message Slides Spanish** (`https://canva.link/asj76a7unc709pt`, folder ID `FAHXj8EzeMw`). Each week's design is usually named after the sermon date (e.g. `2026-11-29`).

## A deck ready to fill has 3 slides

1. **Title slide**: the sermon title. The user designs it, and it's never changed.
2. **Header slide**: the "Title" layout. It's copied once for each main point.
3. **Verse slide**: the reference at the top and the verse below. It's copied once for each verse.

Claude duplicates slides 2 and 3 as many times as needed, fills them in sermon order after slide 1, sets the verse size and texture, and centers each verse.

## Steps

1. **Ask for the design.** Run `sermon-slides designs` in the foreground (it takes about 15 seconds) and ask the user which design in the folder to fill, showing that list. Don't pick one yourself, even if a title matches this week's date.
2. **Ask for the notes file.** Run `sermon list` and ask the user which sermon `.md` to fill the verses and titles from, showing the likely candidates (full path: `/home/exedev/vaults/Sermons/<year>/<file>.md`). Don't guess. `sermon-slides info --notes "<path>"` prints each file's title and primary text without touching Canva. Show them so the user can tell the files apart.
   - New notes keep the title and passage in YAML frontmatter at the top: `name-spanish` (title), `name` (English title), `primary-text-spanish` (passage; `primary-text-english` if there's no Spanish one). Older notes have them in the body (`# English title (Español)`, the Spanish line under it, the first `>` reference). If both are present, the frontmatter wins. `sermon-slides` reads both formats with the same parser as the pulpit page (`sermon.py` `titles()`) and passes the result to Claude.
   - If the user already named both in their request, confirm both in one short message instead of asking twice.
3. **Fill:** run as a background job (it takes about 5 to 20 minutes) and wait for it to finish:
   ```
   sermon-slides fill --design "<design name>" --notes "<path to .md>"
   ```
   It first prints the sermon title and primary text read from the notes, then Claude's report and the log path. It exits non-zero and prints `FAIL: …` if something's wrong.
4. **If it fails:**
   - `has N slides; it should have 3`: the design already has more slides (an older week, or a deck filled before). Tell the user and ask whether to delete slides 4 and later. Only if they say yes, run the same command again with `--reset`.
   - Design not found, wrong template layout, or Canva errors: tell the user exactly what it printed. Don't retry more than once without asking.
   - Canva not connected or the sign-in expired: the user needs to reconnect Canva in their claude.ai connector settings (or run `claude` on the VM and `/mcp`).
5. **Report** to the user: the design, the slide order table from Claude's report, and anything it left out or couldn't do (non-Scripture quotes, long verses, highlights to add by hand).

Nothing is committed for a slides run; the deck in Canva is the result. Changes to this skill, the canva-verse-slides skill or `scripts/sermon-slides.py` are committed and pushed in `/srv/sermones` like everything else.
