# Export, import and print of a sheet

🇵🇱 [Wersja polska](../pl/export.md)

A sheet can also be printed or saved as a PDF (see [PDF for printing](#pdf-for-printing)). It can be written to a file and read back later: as a backup of one character, to move it to another Erpegownik, or to hand it to somebody (for a copy inside one server, **Send a copy** is shorter, see [characters](characters.md)).

## How

- **Export:** on **My sheets** press **Export** next to the sheet. Tick **Include session notes** if the notes should go into the file too, then press **Download the file**. The file is called after the character (`Harvey Walters.erpegownik.json`; accents are taken off the name).
- **Import:** on **My sheets** press **Import from file** and choose such a file. A **new** sheet appears in the list. Importing never changes or replaces a sheet that exists, not even the one the file came from, so importing a file twice gives two sheets.

Only the owner of a sheet can export it (an administrator and a GM can read a sheet, but not export it: the notes are the owner's alone).

## What is in the file

| In the file | Not in the file |
|---|---|
| The name of the sheet and its type (system, sheet version) | Where the rolls go (the Discord server and channel): they belong to the server, so the imported sheet rolls in the browser until you choose a channel on its **Settings** tab |
| The values that were typed (only those: derived values are worked out again) | Who owns it, the e-mail address, the id, campaigns, tags |
| The optional rules of the sheet (spending Luck, how many bonus and penalty dice, exploding tens) | The roll log (it lives in the browser) |
| The picture of the character | |
| Session notes, only when **Include session notes** was ticked (with their dates) | |

A file with notes puts the notes into the new sheet when imported. A file without them makes a sheet with no notes.

## What is checked on import

The file is read as strictly as a save. If anything is wrong, **nothing** is imported (no half a sheet):

| Message | Cause |
|---|---|
| That is not a Erpegownik sheet file. | Not JSON, or not a file of this kind. |
| This file was written by a newer Erpegownik that this version does not understand. | The layout of the file (`formatVersion`) is newer than this app knows. Update the app. |
| This server has no sheet (template) that the file comes from. | The system is not installed here. |
| The file comes from a newer version of the sheet than the one installed on the server. | The sheet layout in the file (`template.version`) is newer than the installed one; importing could silently drop fields. Update the app. |
| The file has values that do not fit the sheet. | A value of the wrong type or out of range. |
| That is not a valid picture. / PNG, JPEG and WebP are supported. | The picture in the file is damaged or of another type (it is checked like an uploaded one: at most 300 KB, never SVG). |
| The title can be 100 characters, the note 50,000. | A note is too long, or there are more than 300 notes. |
| Sheet limit reached. | The account already has 200 sheets. |
| The file is too big. | More than 16 MB. |

Anything in the file that is not listed above (an id, an owner, Discord settings) is ignored. At most 30 files can be imported per minute.

## The file

A JSON file. An older sheet or an older file stays readable: the layout number `formatVersion` is raised only when an older reader would misread the file.

```json
{
  "format": "erpegownik-card",
  "formatVersion": 1,
  "exportedAt": "2026-11-03T10:00:00.000Z",
  "app": "0.7.5",
  "template": { "id": "coc7-modern", "version": 1 },
  "name": "Harvey Walters",
  "values": { "name": "Harvey Walters", "str": 50 },
  "rules": { "spendLuck": true, "maxDice": 1, "explodeTens": false },
  "picture": { "mime": "image/png", "data": "<base64>" },
  "notes": [
    { "title": "2026-11-09", "body": "…", "createdAt": "2026-11-09T19:00:00.000Z", "updatedAt": "2026-11-09T21:30:00.000Z" }
  ]
}
```

`picture` is left out when the sheet has none, `notes` when the notes were not exported (newest first). `name` and `app` are for people: the name of the new sheet is worked out from `values`. The field ids in `values` are the ones of the template ([templates](templates.md)).

## PDF for printing

On **My sheets** press **Export** next to the sheet, then **PDF for printing** (an open sheet has the **Printing** link at the top of its **Settings** tab). The print version opens in a new tab and the print dialog opens by itself. Choose the printer **Save as PDF** (or a real printer), paper **A4**, and leave **Headers and footers** off. Ticking **Include session notes** first puts the notes at the end of the print.

What the print is like:

- Every section of every tab, one after another, in two columns. No background, no colours, no buttons: only words, numbers and thin lines, so it prints cheaply and readably.
- A section is not torn between two columns or two pages (unless it is taller than a whole column). Long lists (the skills, the abilities in dots) and wide tables (the weapons) use the full width of the page.
- What is empty stays a blank box or line, to be written in by hand, and every table has two blank rows. The tick boxes of the development phase are printed as empty or ticked squares.
- The picture, the roll log and the **Settings** tab are not printed. The language is the one the app is switched to.
- Whoever can open a sheet can print it (an administrator or a GM too); the notes are only ever printed for the owner.

With the examples in the repository the Mage sheet takes one page and the Call of Cthulhu sheet two (the latter mostly the backstory texts).

Why the browser's own print instead of a PDF made by the server: the layout is the same for every system that is ever added (it is made from the template, like the sheet), it needs no extra library, and the Polish letters come from the fonts of the system. The price is one more choice in the print dialog. If a button that downloads a ready PDF with no dialog is ever wanted, it would need a PDF library and a font in the server.

## For developers

- `GET /api/characters/:id/export` (owner only; `?notes=1` adds the notes) answers with the file and `Content-Disposition: attachment`.
- `POST /api/characters/import` takes the file as its JSON body and answers `201 { character, notes }` with the new sheet. Its body limit is 16 MB (every other request: 1 MB).
- The print version is the route `/c/:id/print` (`?notes=1` adds the notes, `?auto=1` opens the print dialog by itself), drawn by `apps/web/src/sheet/print.tsx` from the template with the same `CardEvaluator` as the sheet; its styles are the `.p-*` rules at the end of `styles.css` (CSS columns, `break-inside: avoid`, `@page` A4 with 8 mm margins). Browser suite: `scripts/e2e/print.cjs`.
- The layout is described and checked in `packages/engine/src/cardfile.ts` (`makeCardFile`, `parseCardFile`); the routes are in `apps/server/src/routes/characters.ts`; tests: `apps/server/test/export.test.ts`, `packages/engine/test/cardfile.test.ts`.
