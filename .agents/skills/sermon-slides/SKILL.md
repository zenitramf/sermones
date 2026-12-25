---
name: sermon-slides
description: Fill the Spanish sermon slide deck in Canva (folder "Message Slides Spanish") with the main-point titles and verses from a sermon notes file, using the Canva MCP server. Use when the user asks to fill in, build or update the slides, verses or titles for a sermon (predicación) in Canva.
---

# Sermon slides in Canva

You do this work yourself with the Canva MCP server, registered in Shelley as `canva`. It's the Obsidian sermon agent's Canva connection, shared on this server, so one sign-in covers both. The rules for filling a deck are in [procedure.md](procedure.md). Never run `claude` for it.

The decks live in the Canva folder **Message Slides Spanish** (`https://canva.link/asj76a7unc709pt`, folder ID `FAHXj8EzeMw`). Each week's design is usually named after the sermon date (e.g. `2026-11-29`).

## A deck ready to fill has 3 slides

1. **Title slide**: the sermon title. The user designs it, and it's never changed.
2. **Header slide**: the "Title" layout. It's copied once for each main point.
3. **Verse slide**: the reference at the top and the verse below. It's copied once for each verse.

## Steps

1. **Check the sign-in:** `shelley mcp list canva`. If it says Canva isn't connected, give the user exactly this link, which explains the steps, and wait: [Sign in to Canva](https://zen-sermons-sync.exe.xyz/__exe.dev/login?redirect=/agent/canva/connect). Don't use `shelley mcp auth` or a `/mcp/login/` link: Canva refuses Shelley's own address.
2. **Ask for the design.** List the folder and ask the user which design to fill, showing the list. Don't pick one yourself, even if a title matches this week's date.
   ```
   shelley mcp call canva.list-folder-items folder_id=FAHXj8EzeMw 'item_types=["design"]' sort_by=modified_descending
   ```
3. **Ask for the notes file.** Run `sermon list` and ask the user which sermon `.md` to fill the verses and titles from, showing the likely candidates (full path: `/home/exedev/vaults/Sermons/<year>/<file>.md`). Don't guess.
   - If the user already named both in their request, confirm both in one short message instead of asking twice.
4. **Fill:** read [procedure.md](procedure.md) and follow it exactly, with Reset **no**.
5. **If it stops:**
   - `has N slides; it should have 3`: the design already has more slides (an older week, or a deck filled before). Tell the user and ask whether to delete slides 4 and later. Only if they say yes, start again with Reset **yes**.
   - Design not found, wrong template layout, or Canva errors: tell the user exactly what happened. Don't retry more than once without asking.
6. **Report** to the user: the design, the slide order table, and anything you left out or couldn't do (non-Scripture quotes, long verses, highlights to add by hand).

Nothing is committed for a slides run; the deck in Canva is the result. Changes to this skill are committed and pushed in `/srv/sermones` like everything else.

## Calling Canva

- Before the first call to a tool, read its parameters: `shelley mcp list canva.<tool>`. If a tool named in procedure.md isn't there, use the one that does the same job (`shelley mcp search canva <words>`).
- Send long arguments as JSON on stdin (`shelley mcp call canva.<tool> - < args.json`) and save long results to a file in `/tmp`, then parse them with `python3`.
- With `-json`, pictures such as thumbnails come back as base64 in `content`. Save them as image files and look at them.
- Make the calls one after another. An editing transaction belongs to this conversation's session, so don't run `shelley mcp restart canva` while one is open.
