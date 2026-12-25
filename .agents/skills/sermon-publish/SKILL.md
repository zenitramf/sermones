---
name: sermon-publish
description: Publish a sermon's notes from the Obsidian vault as a page at https://zen-sermons-sync.exe.xyz/<yyyy-MM-dd>.html, or update one, with the `sermon publish` command. Use when the user names a sermon date or week ("11-29", "last week's message", "this Sunday") and asks to publish or upload it, or for its page, HTML, phone version, pulpit notes or link, or asks to change how sermon pages look or are made.
---

# Publish a sermon

One command does everything. It converts the notes to MDX, builds the site, checks the page word for word against the notes, puts it live, commits and pushes:

```
sermon publish 2026-11-29
```

It takes a few seconds, and the same notes always give the same page. **Never write or edit a page, or a file in `src/content/sermons/`, yourself.** What's on the page comes only from the notes. To change it, the user changes the notes in Obsidian, and you publish again.

## Steps

1. **Work out the date** as `yyyy-MM-dd`.
   - "11-29" means the current year. "This Sunday" is the Sunday of the current week. "Last week's message" is the notes dated 7 days before the most recent sermon on or before today.
   - If you're unsure, run `sermon list`. If two dates could fit, ask the user.
2. **Publish:** `sermon publish <date>` (several dates are fine).
3. **Tell the user** what it printed: title and language, primary text, cover image or none, number of points, each `note:`, and the link.

## If it prints FAIL

Nothing was published, and the live site hasn't changed, unless the message says the page is live. Tell the user exactly what it printed, and:

| It says | Do this |
|---|---|
| `line N: …`, or something about the title or `primary-text-…` | The user corrects it in Obsidian. Never edit the vault. Then publish again |
| `The page doesn't match the notes` or `the site didn't build` | A problem in the tools. Fix it as below, then publish again. Never work around the check |
| `the page is live and committed, but not pushed` | Run `git -C /srv/sermones push` once. If that's refused too, tell the user. Don't change the remote |
| `Astro isn't installed` | `cd /srv/sermones && npm ci` |

## Other commands

- `sermon list`: every sermon in the vault, whether it has a cover image and a page.
- `sermon info <date>`: how the notes are read. Changes nothing.
- `sermon publish --all`: publish again every sermon that has a page, after changing the conversion.
- `sermon rebuild`: put live what's in the repository, after changing how pages look.

## What the notes need

- **File:** `<vault>/<year>/<yyyy-MM-dd>-<passage>.md`. Files in other folders aren't sermons.
- **Properties:** `name` and `name-spanish` (the title is the one in the sermon's language, the other is the subtitle), `primary-text-english` or `primary-text-spanish`, and `sermon-lang` (`English` or `Español`; Spanish if empty).
- **Cover image:** only `<yyyy-MM-dd>-cover.png|jpg|jpeg`, in `<vault>/Images/` or `<vault>/<year>/Images/`. No cover is normal; don't look for another image.
- **Primary text:** always first on the page, from the Bible database (KJV for an English sermon, RVR1960 for a Spanish one).

| In the notes | On the page |
|---|---|
| before the first `##` | nothing (the command prints a `note:` about it) |
| `## Texto Primario`, `Declaración`, `Telos`, `Proposición`, `Transición` | small label; Declaración and Telos in large type |
| `## Introducción`, `Conclusión`, `Invitación`, `Aplicación`, `Oración` | section without a number |
| any other `##` | numbered point |
| `###` / `####` | subsection, in the menu / small heading |
| `> [!verse] Marcos 10:46` or `> Marcos 10:46`, then `> 46 …` or `> ⁴⁶ …` | scripture box with verse numbers |
| `Ilustración: …` | illustration box |
| `¿…?` | question, in green |
| lists, `**bold**`, `*italic*`, `==highlight==` | the same |
| links; pictures and comments | their text; left out |

The English names of these headings work too.

## Changing the look or the tools

Read `/srv/sermones/AGENTS.md`. Then test, `sermon rebuild` (or `sermon publish --all` if the conversion changed), commit and push.
