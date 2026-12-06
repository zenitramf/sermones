---
name: canva-verse-slides
description: Fill a Spanish sermon slide deck in Canva (folder "Message Slides Spanish") with the main-point titles and the verses from a sermon notes file, in sermon order, with each verse centered vertically. Run headless by the sermon-slides command on the zen-sermons-sync VM; the design name, notes file and options are given in the prompt.
---

# Sermon verse slides in Canva

You run headless (`claude -p`), so there is no one to ask. The prompt gives you:

- **Design name**: the title of a design in the Canva folder **Message Slides Spanish** (folder ID `FAHXj8EzeMw`, share link `https://canva.link/asj76a7unc709pt`).
- **Notes file**: a sermon `.md` in the Obsidian vault (`/home/exedev/vaults/Sermons/<year>/<yyyy-MM-dd>-<Libro>-<cap>-<vers>.md`). Read it; never edit it.
- **Reset**: whether pages after slide 3 may be deleted.

Whenever a step says **stop**, change nothing more in the design (`cancel` an open transaction), print a line starting with `FAIL:` that says why, and end. Otherwise do the whole job without stopping. It's a routine weekly task.

## 1. Find the design

List the folder `FAHXj8EzeMw` with `list-folder-items`. Pick the design whose title equals the design name, ignoring case and surrounding spaces. If none matches, **stop** and list the titles that are there. If more than one matches, **stop** and list them with their IDs. Never use a design outside this folder.

## 2. Check the three template slides

Read the design (`read-design` with thumbnails and page metadata). A deck ready to fill has exactly **3 slides**:

1. **Title slide**: the sermon's title. The user designs it. Never change, move or delete it.
2. **Header slide**: the "Title" layout, a single large title text (about 146 px) with the coins art. Used for main points.
3. **Verse slide**: a reference box at the top (about 112 px), the verse text below (about 93 px), and a group of three texture rectangles behind them.

- Exactly 3 slides in that order and layout: continue.
- Slides 1 to 3 aren't that (missing, wrong order, different layout): **stop**, and describe what each of the first pages is.
- If the prompt lists custom main-point slides that must be kept:
  - Keep slide 1 exactly as the title slide.
  - Slide 2 is main point 1, slide 4 is main point 2, slide 5 is main point 3. Do not change or delete them.
  - Slide 3 is the only verse template. Do not create or duplicate the header/main-point slides.
  - Verify slide 2 is `## Dios mora con los que le temen`, slide 4 is `## Dios da provisión a los que le temen`, slide 5 is `## Dios da libertad a los que le temen`. If any differs, **stop** and describe it.
  - Count only verse slides for V below; H is 0 because the three main-point slides already exist.
  - Continue to step 4, but skip deleting or duplicating slides 2, 4 or 5. Duplicate only slide 3 for the verse slides. Reorder the final deck to the sermon order in step 5.
- More than 3 slides: if Reset is **yes**, continue and delete slides 4 and later in step 4. If Reset is **no**, **stop** with `FAIL: <design> has N slides; it should have 3 (title, header, verse). Run again with --reset to delete slides 4–N.`

## 3. Plan the slides from the notes

Read the notes from top to bottom and list the slides in order. Slide 1 stays first.

- **Verse slides:** one slide for **each verse** in every `> Libro cap:vers` blockquote, in the order the blockquotes appear. A passage that is used twice gets slides both times.
  - Reference box: the full reference as written in the file (e.g. `Proverbios 2:1-5`), the same on every slide of that passage.
  - Verse box: the plain verse number, a space, then the text, e.g. `4 Si como a la plata la buscares, Y la escudriñares como a tesoros,`. Convert superscript numbers (⁴) to normal digits. Leave out `==highlight==`, `**bold**` and other Markdown marks.
- **Header slides:** If the prompt says custom main-point slides are already present, do not create, change or delete them. Use them as the three main-point slides in the order already in the deck, and place the verse slides relative to them. Otherwise, one for each `##` **main point** only, with the heading text (no trailing colon). These are the points the pulpit page numbers 1, 2, 3…. No header slide for Texto primario, Declaración, Telos/Proposición, Introducción, Transición, Conclusión, Invitación, Aplicación or Oración. **Never add a "Conclusión" slide.** Verses under those sections still get verse slides in their place, so the conclusion's verses go straight after the last main point's verses.
- Quotes that aren't Scripture (e.g. Jim Elliot) get no slide. Mention them in the report.

Count H header slides and V verse slides.

## 4. Duplicate and organize

`merge-designs` (`modify_existing_design`) accepts only **one operation per call**. Close any open transaction with `cancel` first.

1. If Reset is yes and there are more than 3 slides: `delete_pages` for slides 4 and later. Do not do this when custom main-point slides must be kept.
2. One `insert_pages` copying slide 3 (V − 1) times, or slide 2 (H − 1) times and slide 3 (V − 1) times in the normal template case, in a single list, e.g. `page_numbers: [3,3,3,…]` or `page_numbers: [2,2,3,3,3,…]`. The templates themselves get filled too, so they count as one each. If H is 0 and there is no custom main-point exception, delete slide 2; if V is 0, delete slide 3.
3. The resulting order can come out shuffled. Don't trust it. You fix the order in step 5.

## 5. Fill and order (one `edit-design` call)

Open a transaction with `read-design` (`open_transaction: true`, `design_content`). The output is large and may be saved to a file. Parse that file with `python3` to list each page's ID and its text locators (reference ~112 px, verse ~93 px, header title ~146 px).

Map pages to the plan **by their layout** (header vs. verse), not by position. Then, in a single `edit-design` call:

- `replace_text` for every reference and verse, and for header titles only in the normal template case (operations can target locators on any page in one call). Do not replace text on kept custom main-point slides.
- `reorder_page` so the deck reads: slide 1 (title), then the plan in order. In the custom main-point case this means: title, kept custom point 1, verse slides through the first main point's section, kept custom point 2, verse slides through the second main point's section, kept custom point 3, verse slides for the third section and conclusion.
- **Verse text size: 90 pt = `font_size: 120`.** The Canva editor shows pt, the API uses px, and 1 pt = 4/3 px. The verse box comes in at 93.3 px (70 pt), so apply `format_text` with `font_size: 120` to every verse box. These slides are projected for a congregation: never shrink text to fit. Leave the reference (~112 px) and header titles at the template's sizes.
- On every verse slide, set the background texture group (the large `group` of three texture rects behind the text) to `update_opacity` `0.4`. The template has 0.69; 40% makes the verse easier to read.

At 120 px a verse box holds about 35–45 characters per line, 144 px per line. Verses up to ~190 characters (4 lines) fit. If one would need more than 5 lines, still fill it and point it out in the report.

## 6. Center each verse vertically

Read the design again (heights change after the text and size change). For every verse text box:

- `update_text_anchoring` to `center`
- `position_element` with `top = 540 - height/2`, keeping its current `left`
- The reference box ends at about y = 242. If a centered verse's top would be above 290 (a 4-line verse), use `top: 290` so there's a gap under the reference.

The reference box stays at the top.

## 7. Check and save

Check thumbnails for the longest verses and for a header slide: look for overflow or wrong text. Then `commit`. Read `page_metadata` after the commit to confirm the saved order (metadata read inside a transaction can be stale, so trust the thumbnails there).

## 8. Report

End with:

- `OK: <design title> (<design ID>), N slides` on its own line.
- A short table of the final order: slide → `Title`, `Header: <text>`, or `<reference> v<n>`.
- Anything left out (quotes that aren't Scripture), verses longer than 4 lines, and any typos you fixed in the sermon text on the slides (the notes file itself stays unchanged).
- Formatting the tool can't do: `format_text` styles a whole text box, so a highlighted phrase inside a verse has to be done by hand.
