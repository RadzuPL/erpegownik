# The design system of the web app

The look of every screen of Erpegownik: tokens, type, spacing, components, and the rules of layout. It was settled with the maintainer in December 2026 over six rounds of mock-ups. It replaces the look that had grown screen by screen: four styles of tabs, three page widths, 37 font sizes, a heading serif that was never shipped, and per-system colour palettes on the sheets. English only, like `CLAUDE.md`. The behaviour of the app (tabs and unsaved forms, hints, lists of people, the top bar's controls, consent) stays in [web-ui.md](web-ui.md). This file says how those things **look**. Where the two disagree on looks, this file wins.

**Status.** These rules are agreed. The stylesheet is being moved onto them in batches; the last section lists what is done. Until a screen is moved, it still uses the old rules. Do not "fix" an old screen halfway: either move it whole or leave it.

## Principles

1. **One concept, everywhere.** Every page and every sheet uses the same frame, the same tokens and the same components. A new screen is assembled from what is here. When something is missing, add it to this file first.
2. **Simple and readable before atmospheric.** Medium-weight text (500), soft contrast (no pure black bands on a light page, no pure white on a dark one), sharp edges.
3. **A sheet shows its system through a few knobs, never through its own palette.** See "Sheet flavour".
4. **Change one variable at a time** when showing the maintainer options: same palette and type, light next to dark, each option a separate full-resolution image with a name.

## Tokens

Colours are CSS variables, set for dark in `:root` and for light in `:root[data-theme='light']`. A rule never carries a hex value. A system theme may not redefine them.

| Token | Light | Dark | Use |
|---|---|---|---|
| `--bg` | `#efebe2` | `#161a1e` | page background |
| `--panel` | `#faf8f3` | `#1d2328` | panels |
| `--panel-2` | `#f2eee5` | `#232a30` | a quieter area inside a panel: the expand row, a hovered row, an avatar fill |
| `--field` | `#fffdf8` | `#181d22` | inputs, stat tiles, buttons that are not primary |
| `--line` | `#d6cfbf` | `#313b43` | panel borders, the line under tabs |
| `--line-soft` | `#e7e1d4` | `#29323a` | lines between rows inside a panel |
| `--line-strong` | `#958c76` | `#62707c` | borders of controls (inputs, tiles, buttons); at least 3:1 against `--field` and `--panel` |
| `--text` | `#24262a` | `#e2ddd1` | text |
| `--muted` | `#4f5359` | `#aeb6bc` | secondary text, labels |
| `--band` | `#3d3a34` | `#343d45` | the section band |
| `--band-text` | `#f6f2e9` | `#efe9dc` | text on the band |
| `--accent` | `#8a6d12` | `#c2a04a` | fills and borders: primary button, active tab line, avatar ring, focus ring |
| `--accent-ink` | `#ffffff` | `#17130a` | text on `--accent` |
| `--accent-text` | `#6f5609` | `#d6bc63` | the accent as text: links, "see all" in a band |
| `--accent-soft` | `rgba(138,109,18,.16)` | `color-mix(in srgb, var(--accent) 16%, transparent)` | selected segment, selected chip |
| `--ok` | `#2e7d32` | `#86c991` | success, "Saved" |
| `--danger` | `#b3261e` | `#e5807f` | failure, destructive actions |
| `--warn` | `#8f5a00` | `#e3ab5d` | warnings |

The **top bar** is dark in both themes, as before ([web-ui.md](web-ui.md), "The top bar"): background `#15191d`, a 2px line `#b39441` under it, links `#d5d9dc`, the current group `#fff` with a 2px `--accent` underline. Its set stays in the `--bar-*` variables.

Measured contrast (WCAG): text on panel 14.3 (light) and 11.7 (dark), muted on panel 7.3 and 7.7, band text on band 10.1 and 9.1, accent text on panel 6.6 and 8.5, `--ok` on panel 4.8 and 8.1, `--danger` on panel 6.2 and 5.8, accent ink on accent 4.9 and 7.4. Re-measure when a value changes.

### Type

- **Inter** for everything a person reads or types. Body is 16px at **weight 500 in both themes** (`--fw: 500`; the dark theme's 400 read as thin). Labels and row titles 600, emphasis 700. Never 300 or 400 for body text.
- **Crimson Pro** (OFL, shipped as a subset WOFF in `apps/web/public/fonts/` like Inter; weights 600 and 700) for the logo word, page titles, band titles and big numbers (stat values, points, a roll result). It replaces the `--serif` stack that pointed at fonts nobody had installed.
- Numbers that line up (values, dates, ½ and ⅕) use `font-variant-numeric: tabular-nums`.

| Token | Size | Use |
|---|---|---|
| `--fs-xs` | 13px | meta lines: ½/⅕, roll details, "Earlier" |
| `--fs-sm` | 14px | labels, second lines of rows, list rows in a side panel |
| `--fs-md` | 15px | top menu, tabs |
| `--fs-base` | 16px | body, inputs, buttons |
| `--fs-lg` | 18px | band titles (Crimson, 700, uppercase, `letter-spacing: .06em`) |
| `--fs-xl` | 22px | date tile number, smaller headings inside a page |
| `--fs-2xl` | 28px | page title (Crimson) and point values |
| `--fs-3xl` | 36px | stat values, the start page greeting (Crimson) |

Sizes are written in `rem` in the stylesheet (16px = 1rem). No size outside this table.

### Spacing, edges, widths

- Spacing steps: **2, 4, 8, 12, 16, 24, 32 px** (`--sp-1` … `--sp-7`). Panel padding 12px. Between panels and between columns 16px. Page padding 24px on the sides, 20px on top.
- **Sharp edges.** Panels and bands have no radius. Controls (inputs, buttons, tiles, segments) have 3px (`--radius`, which was 8px). Round only for avatars and real radio buttons.
- No shadows on panels. A shadow is for things that float: menus, bubbles, dialogs.
- **Page widths**: one width for the app, `--page-w: 1240px`, on every page (diary, campaigns, sign-ups, account, admin, start). The sheets use `--sheet-w: 1560px` because three columns need it. A page of one form or one subject (`page narrow`: a session, a campaign, the account) is a centred column of 46rem, so that a form never stretches across the screen. There is no other page width.
- Breakpoints: at most three (`--bp-phone: 640px`, `--bp-tablet: 960px`, `--bp-wide: 1280px`). The phone rules are in "Phone" below.

## Layout rules

- **Columns side by side end on one line** (pages, not sheets). No "turned L". On the start page the right column takes as many rows of one height as it needs to reach the bottom of the left one, or just past it, and then the last panel on the left grows by the rest (`useEqualColumns` in `Home.tsx`). A list that has more rows than room gets the expand row (below). An empty area is allowed only when there is truly no data, and then it shows an empty state sentence, never a bare frame.
- **Links to other pages go in the band, at the right** ("All →", "Planner →"), in `--accent-text`, `--fs-sm`. Never at the bottom of a list.
- **Expanding in place is a button, not a link**: a full-width row at the bottom of the list on `--panel-2`, text "Show 3 more ▾" (PL "Rozwiń: jeszcze 3 ▾"). It changes the list in place and does not navigate.
- **"X · Y" lines**: one line when both parts fit. When the line would wrap, put the parts on two lines and drop the dot. Never let a dot start or end a line.
- **Buttons**: the primary action is filled `--accent` and sits at the right of its form or band, or at the top right of the page ("Add session"). Other actions are outlined. A destructive action is outlined with `--danger` text and never looks like an export. Buttons are never stretched to full width, except the expand row and later on a phone. The `.btn-row .btn { flex: 1 }` rule goes away with the move.
- **One style of tabs** for all tab bars (session, campaign, sheet, account, admin): text links at `--fs-md`, the current one `--text` 700 with a 3px `--accent` line under it sitting on the 1px `--line` of the bar, the others `--muted`. `white-space: nowrap`, 8px 12px padding. No counters on tabs ([web-ui.md](web-ui.md)).

## Components

- **Panel**: `--panel`, 1px `--line`, no radius, no shadow. It usually starts with a band.
- **Band** (section header): `--band` background, `--band-text`, Crimson Pro 18px 700 uppercase, `letter-spacing: .06em`, padding 5px 12px. Optional at the right: a count, a link (see above). Optional second line under the title at `--fs-xs`, 85% opacity: a context line, such as the campaign and who sees the rolls.
- **Input**: 38px high, padding 0 10px, `--field`, 1px `--line-strong`, 3px radius, `--fs-base` 500. The label above it at `--fs-sm` 600 `--muted`, 4px gap. Focus: 2px `--accent` outline, offset 1px.
- **Button**: 38px high (34px for −/+ square buttons), padding 0 14px, 3px radius, `--fs-base` 600. Primary: `--accent` fill, `--accent-ink` text. Secondary: `--field`, 1px `--line-strong`. Danger: secondary with `--danger` text.
- **Segmented control** (−1 / 0 / +1): one outlined box split into equal parts, the selected part on `--accent-soft` and 700.
- **Marks**: square checkbox for "any number", radio only for "one of several", WoD dots stay dots ([web-ui.md](web-ui.md), "What a mark looks like says what it chooses").
- **Compact list row**: one line, 6px 12px, `--line-soft` between rows. Leading element optional (date tile, avatar), title 600, second line `--fs-sm` `--muted`, actions at the right as small outlined buttons ("Played", "Cancelled") or the "⋯" menu of a person row.
- **Date tile**: a small square (48px) with a band-coloured top strip for the month (`--fs-xs`, uppercase) and the day below it (Crimson `--fs-xl`). Used in session lists only.
- **Person row and avatar**: as in [web-ui.md](web-ui.md) ("Every list of people has one look"). The avatar is round with a 2px `--accent` ring on a sheet's identity card.
- **Empty state**: one sentence in `--muted` inside the panel and, if there is one, the action that fills it. No illustrations.
- **Status text**: "Saved" in `--ok` at `--fs-sm`; an error in `--danger`. No toast for a save that worked.

### Charts

- One series has one colour, `--accent` (columns, bars). Only a **pie** uses several: `--pie-1` … `--pie-6` in this order by rank, then `--pie-rest` (grey) for everything past the sixth. The order is part of the palette: neighbours, and the last slice against the first for any number of slices, were checked for colour-blind readers in both themes. Check again when a value or the order changes.
- A pie never stands alone: the bars beside it carry the names, numbers and percentages in the colours of the slices, and pointing at one dims the others in both. One system alone gets no pie (`SystemSplit` in `Stats.tsx`).
- The statistics have no MCP tool, by the maintainer's decision (2026-12-18), so the pie has none either.

### Sheet components

- **Frame**: three columns, left 17.5rem, centre `minmax(0, 1fr)`, right 20rem, 16px apart (`.sheet-frame` in `Sheet.tsx`). **No column is stretched to another** (the maintainer, 2026-12-21: a centre stretched to the sides or the sides to the centre looked wrong); each ends where its content ends. Only the rolls column runs down, invisible, so that the rolls panel inside it can stick. Below 1440px the rolls go under the identity card in the left column; below 900px everything is one column. Every system decides what goes into its **left column** (identity card, then the panel with its resources: points, Health, Willpower, Conditions). The centre holds the tabs and the system's sections. The right column is always the rolls panel.
- **Identity card** (top of the left column): avatar 60px with the ring, name in Crimson 26px, under it profession and age on **two lines**, and at the bottom the system name with the save status at the right. There is no "← My sheets" link and no Print/PDF button in the header: printing and export live on the sheet's **Settings** tab. The Print and export buttons on the *My sheets* list stay for now.
- **Stat tile**: an outlined button on `--field`. At the left the name (`--fs-base` 600) with the derived values under it (`--fs-xs` `--muted`, such as ½ 35 · ⅕ 14). At the right the value, big (Crimson `--fs-3xl`): "what" before "how much". The grid is `repeat(auto-fill, minmax(190px, 1fr))`.
- **Points row**: label (`--fs-sm` 600 `--muted`), the value in Crimson `--fs-2xl` with "/ max" smaller and muted, then − and + square buttons.
- **Rolls panel** (all sheets): the band "Rolls" with a second line of the campaign and who sees the rolls, two lines with no "Campaign:" prefix. Under it, first the modifier segment and **Free dice**, then the **current roll expanded** (result in Crimson 34px, what was rolled, the outcome in its colour, a 4px left border in the outcome colour, at most two lines of detail), then "Earlier" and the older rolls **collapsed** to one line each ("what" and "result"), expandable in place (`<details>`). The result is not a giant number.

### Phone

Checked at 360 and 390 px wide (2026-12-21). The rules, most of them in the block "a phone" at the end of `styles.css`:

- **The menu fits a 360 px screen** without scrolling: less padding around each entry below 440 px, and below 380 px no arrow by the two drop-down menus. Measure `scrollWidth` of `.top > .nav` after adding an entry.
- **A sheet's left column is a tab on a phone** (900 px and less, the width where the frame becomes one column): the side sections go into the first tab, *Status* (`SIDE_TAB` in `Sheet.tsx`, `useNarrow`), so the tabs stand right under the identity card instead of a screen lower. With no tab in the address the sheet still opens on its first own tab. On a wider screen nothing changes.
- The save bar keeps its word and its buttons on one row. A tab bar drops its grey title (`.subnav-title`). Statistic tiles stand two in a row; the month labels of a chart shrink so that twelve fit.
- A Call of Cthulhu skill row: narrower number boxes and a smaller base value, so the name gets the room and breaks only between words (`overflow-wrap: break-word`, never `anywhere`).
- A table with set column widths and four columns or more scrolls sideways (30rem, 36rem from six) instead of squeezing its inputs; its headings wrap inside their column. A track of more than twelve boxes wraps (the twelve Energy Points of OBSCURE stay on one line on purpose).
- Nothing may stand past the right edge of the page: a check that walks every page and every tab of every sheet and lists elements whose right edge is past the viewport (outside scrolling tables and tab bars) found the Iron Angels vehicle's damage track and its field repair button, both fixed.

## Sheet flavour

A sheet shows its game system through a **fixed list of knobs**, inside the frame above, with the tokens above. No system gets its own palette, its own background colour or its own fonts outside the list. The old per-system palettes (Vaesen, Delta Green) are removed with the move.

The knobs (proposal; settled together with the first sheet that is moved, Vaesen):

1. Band style: plain (default), framed by a thin rule, or the paper strip with a number (Delta Green form labels).
2. An ornament: a line, a rule under the band, or none.
3. The shape of a value box: square, a circle for a rated number (never for a checkbox), or a boxed numeral.
4. One accent shade from a short allowed pool, used only for the band line or the ornament, both themes checked for contrast.
5. A heading face from a short pool (Crimson Pro by default), only for band titles and the name.

A new knob is a decision for the maintainer, written here.

Fallout 2D20 (2026-12-22) uses 1 and 3: a slanted tab for a section title and a cogwheel around an attribute, both from the published sheet, in `--band` and `--line-strong`. The paper sheet's seven colours are left out.

## Moving the stylesheet

`styles.css` (about 6,700 lines) is moved in batches. Each batch is one commit with screenshots in dark and light from `bash scripts/e2e/run.sh`. Order:

1. Tokens, type scale, fonts (Crimson Pro shipped), radius, the one tab style, buttons and inputs.
2. Frame and pages: one page width, the top bar on a phone (it takes three rows, about 150px), the start page (two columns as agreed: left *To settle*, *Upcoming*, *News*; right *Recently played*).
3. Diary, campaigns, sign-ups, planner, account, admin.
4. The sheet frame and the rolls panel, then each system with its flavour (Vaesen first).
5. Phone round.

Done so far:

- **Batch 1**: tokens in both themes, Crimson Pro shipped (`crimson-pro-600.woff`, `crimson-pro-700.woff`, Latin and Latin Extended-A, merged and cut from the Fontsource files with fontTools), every `rem` font size mapped onto the `--fs-*` scale, radius 3px, one tab style (`.subnav`, `.sec-nav`, `.subtabs`), inputs and buttons 38px, `.btn.danger` outlined, `.btn-row .btn` no longer stretches (`.grow-btns` asks for it). A second, older input rule further down the stylesheet painted inputs with `--bg`; it was removed.
- **Batch 2**: one page width (`.page` is `--page-w`, a `.page.narrow` is a centred column of 46rem: tried at the left edge first, it left half the screen empty), the top bar's content on the page's edges, components `Band`, `Meta`, `DateTile`, `SessionLine` in `ui.tsx` with `.bpanel`, `.ds-band` (named apart from the `.band` strips of the Delta Green sheet), `.expand-row`, `.meta`, `.date-tile`, `.sline`; the start page in two columns (`pages/Home.tsx`); `NewsBox` is a band panel with its link in the band; on a phone the top bar is two rows (box of the logo and the controls, then the menu as one row that scrolls sideways; its drop-down lists hang from the bar so the scrolling row does not clip them).

- **Batch 3**: the heading that opens an old `.panel-box` or `.panel` is drawn as its band (negative margins take the panel's padding back), so every form and settings page got bands without touching its markup; a danger zone's band is tinted with `--danger`. Lists of sessions (`.session-list`), campaigns and polls (`.card-list`) and sheets (`.cards`) are one frame with rows split by `--line-soft` instead of a card per row. Badges have the 3px corner.

- **Batch 4**: the sheets. A template section with `"side": true` goes into the left column under the identity card instead of a tab (the vitals, health, conditions or derived values of each system; `schema.ts` knows the key, no template version changed). `Sheet.tsx` draws `.sheet-frame`: `aside.sheet-side` (identity card: picture, name, system and variant as a `Meta`, the save state; then the side sections, the last one running to the bottom), `.sheet-centre` (tabs and the panel), `.sheet-rolls` (the rolls panel, sticky). The bar with *Back* and *Print* is gone: the browser's back does the first, the print view is a link at the top of the Settings tab. In the rolls log only the newest roll is open; older ones are `RollFold` (`rolls.tsx`): one line with what was rolled and the result, a click opens it. In the side column fields stand one under another; a group of number boxes only (current and maximum) may stand side by side; a row of seven or more dots wraps under its label. The Vaesen and Delta Green palettes are gone: their `--vs-*` and `--dg-*` variables point at the global tokens, so the flavour is the drawing (Vaesen's framed strips, Delta Green's side bands and square corners), not colour. A Call of Cthulhu characteristic is a tile: name with ½ and ⅕ under it on the left, the value as a big number on the right.

How the start page fills its right column: the first five rows of *Played recently* are in the flow; the rest go into `.rlist-more`, which has `contain: size` (it adds nothing to the height of the grid row) and `flex: 1`, and `useRowsThatFit` in `Home.tsx` counts how many whole rows fit into it. So the left column decides the height, the right one never ends higher, and a gap at its bottom is always smaller than one row.

- **Phone round and the rest** (after v0.5.28): the rules under "Phone" above; the Mroczny Graal fan sheets follow the base sheet (Archetypes in the left column, everything else in the centre; Karma, the tracker, Devil's luck and the States moved to the centre, equipment to the character tab, the ship's log to the ship tab, the Pokédex to the Pokémon tab, so none of them has an *Equipment* tab any more; no field id changed, so no version was raised); in the left column number boxes that follow each other stand side by side and anything else in the group takes its own row (the universal sheet's Archetype name); Kepler's play values are "name ... box" lines like Call of Cthulhu's; a row of buttons in a roll pool takes the whole width.
- **Fixes after v0.5.27** (the maintainer's review, 2026-12-21): the rolls panel has one head on every sheet (`.rollbar-head`: the title and *clear* on one line, where the rolls go as a quiet button on the next, a long Discord channel wraps); a system's flavour covers the whole sheet, the left column too (the rules are scoped `:is(.sheet-body, .sheet-side)[data-system=…]`), never the rolls panel; Vaesen has a single frame in `--line` (the double frame looked heavy), Delta Green's frames are `--line-strong` instead of the ink colour; text boxes side by side start on one line (a `.fld.area` in a `.layout-stack` pushes its box to the bottom with `justify-content: flex-end`: `align-items: end` on the grid broke the equal heights of Delta Green; a box without its own caption, like a section's only *Description*, is `wide`); long lists are cut into pages (`Pager` in `ui.tsx`, 25 sessions a page, the page in the address); a section title standing on the page keeps a gap to what is under it; the save bar's line is as wide as the panels; the `.ics` download is a button everywhere; skill names wrap instead of being cut, the "which one" box goes under the name.

