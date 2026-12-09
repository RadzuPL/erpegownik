# Systems and sheet templates

🇵🇱 [Wersja polska](../pl/templates.md)

A game system is **data**, not code: a folder in [templates/](../../templates) with a JSON structure and one label file per language. The server loads and validates everything at start and refuses to run with a broken template. The same files are used by the browser, so a card is calculated identically in the editor and on the server.

```
templates/
  coc7/                     <- one folder per system, named like the system id
    system.json             <- name of the system and its sheet versions
    modern.json             <- structure of one sheet (fields, formulas)
    modern.pl.json          <- Polish labels
    modern.en.json          <- English labels
```

## system.json

```json
{
  "id": "coc7",
  "name": { "pl": "Zew Cthulhu 7. edycja", "en": "Call of Cthulhu 7th Edition" },
  "variants": [
    { "id": "modern", "file": "modern", "name": { "pl": "Karta badacza – współczesna", "en": "Investigator sheet – modern" } }
  ]
}
```

The *New character* screen offers the systems and, after one is chosen, its `variants` (sheet versions). `file` is the file name without `.json`.

## Sheet structure (modern.json)

Top level: `id` (unique, e.g. `coc7-modern`), `system`, `variant`, `version` (whole number, see *Versions*), `rules` (optional rule module, see below) and `sections`.

A **section** has an `id`, a `layout` (`grid` is the default, `stack` for long text boxes, `skills` for the two-column skill list sorted alphabetically in the current language), `fields` and an optional `tab`. The sheet shows one tab at a time: sections that share a `tab` id are shown together on that tab (each keeps its own heading), and a section without `tab` is a tab of its own. A section with `"band": "<id>"` belongs to a part of a paper sheet: following sections with the same band are drawn together, with the label `band.<id>` running down a strip on their left (on top on a phone; Delta Green's profiles). A section with `"beside": true` stands next to the section before it on a wide screen (the Conditions and the Luck beside the Attributes of Tajemnice Pętli; the later ones of a row share one column) and below it on a narrow one. Tabs appear in the order of their first section. The open tab is kept in the address (`#<tab id>`), so a reload returns to it.

Field types (every field has an `id` in `lower_snake_case`, unique in the sheet, and may have a `group`: consecutive fields with the same group are drawn in one box):

| `type` | What the user gets | Extra properties |
|---|---|---|
| `text` | one-line input | |
| `textarea` | multi-line input | `rows` |
| `checkbox` | tick box | |
| `number` | number input | `min`, `max`, `base`, `formula`, `thresholds`, `roll`, `test` |
| `skill` | row: name, base, value, ½, ⅕ | `base` (number) or `formula`, `roll`, `test`, `mark`, `named` |
| `dots` | clickable dots (or boxes) | `max` (default 5), `min` (default 0), `base`, `formula`, `shape` (`dot` or `box`), `pool`, `defaultAttribute`, `temp`, `markFirst` (the dots stand before the name) |
| `tug` | one line of boxes shared by two numbers | `other` (the id of the second number), `max` (default 20) |
| `levels` | a text box for every dot of another `dots` field | `of` (that field), `max` |
| `computed` | read-only calculated value | `formula` (required), `format` (`dice` shows D as K in Polish), `thresholds`, `roll`, `test` |
| `health` | a box for every health level, each empty or `/` bashing, `X` lethal, `*` aggravated (a click goes round); stored as a list of numbers 0-3; formulas see the number of the deepest box marked (Mage: `wound_penalty`) | `levels` (default 7); labels `<id>.level.<n>`, `<id>.state.<1-3>` |
| `table` | editable rows | `columns`, `fixedRows`, `rolls` |

`number` and `skill` fields follow one rule: **the value the user typed, otherwise the `formula`, otherwise the `base`, otherwise empty.** The calculated value is shown as the placeholder in the accent colour; typing over it is an override and a **↺** button returns to the calculated value. Only what the user typed is stored, never a derived value, so changing a formula fixes every existing sheet.

`thresholds: true` shows ½ and ⅕ of the value (rounded down). Skills always show them.

A `dots` field follows the same rule as `number` (typed value, else formula, else base): the default is drawn in the accent colour, a click on the last filled dot takes one back, and `min` is the lowest value a click can reach (attributes in Mage never go below 1).

**Pool helpers on `dots`.** `defaultAttribute` on an ability (`pool: "ability"`) names the attribute that usually goes with it: a click on the name of the ability, on the sheet, picks both in the dice roller (the player can change the attribute there). It is a convenience of the sheet, not a rule of the book, and the test checks that it names an attribute of the pool. `temp: true` on an attribute lets the player add temporary dots for a scene (a spell that gives extra dots): they are stored under `<id>_temp` (0–5, so no other field may have that id), count as dice in the pool (the roller shows *Intelligence (3+2)*), are not counted for the four dots a specialty needs, and a button *End of the scene* clears them.

**Two numbers on one line (`tug`).** A `tug` field draws `max` boxes: the number of its own `id` fills them from the left, the number of `other` from the right (Mage: Quintessence and Paradox), and together they never take more than the line. Both are stored as ordinary numbers under their own ids and are ordinary fields as far as formulas are concerned; both need a `.desc` label. A save that would give them more than the line cuts the second to what is left, rather than being refused.

**Text for every dot (`levels`) and small tabs (`layout: "tabs"`).** A `levels` field shows as many text boxes as the `dots` field it follows (`of`) has dots now (Mage: what each dot of a Sphere allows), with the rating itself to change above them; the texts are stored as a list under its own `id`, and a text above the current rating is kept, only not shown. The words around the boxes are Mage's by default ("Rating of the Sphere", "Dot 1:"); a template words them itself with the labels `<id>.rating` (the heading beside the second row of dots; an **empty** one leaves that row out, for a trait whose own `dots` field is already on the sheet), `<id>.level` (with `{n}` for the number), `<id>.placeholder`, `<id>.none` and `<id>.hidden` (with `{levels}`): Mroczny Graal does it for the Taint and the Wind of Corruption. A label `<id>.effect.<n>` (n = the level) prints a short line, in a muted colour, above the box of that level: the Wind of Corruption has the table of its effects there. The line is not stored and is not printed with the sheet. **The Wind is optional** on a `"roll": "graal"` template: a sheet with no field called `wind` (the fan sheets with none) rolls without the rule of the Wind at 6 and its results never say that the Wind rises (`noWind` in the request); a field called `wind` must be a number or dots. A text field named `<group>_name` in the same group as an Archetype (the universal sheet) is the name of that Archetype's roll in the log. In a section with `"layout": "stack"` the boxes take the whole row under the trait. A section with `"layout": "tabs"` makes a small tab of every `group` (every field of it needs one; the tab is called by the label `group.<id>` and shows the rating when it has a `levels` field): the nine Spheres are one such section, each group a description box and a `levels` field. The print leaves out a group that has no dot and no text.

**Named skills.** A `skill` with `"named": true` gets a small text box next to its name for what it is about (*Language (Other)*: which language). The text is stored in the values under `<skill id>_name` (so no other field may have that id), at most 60 characters, and goes into the name of the roll (*Language (Other) (English)*). On the Call of Cthulhu sheet: both languages, Science, Art/Craft, Pilot and Survival.

**Development ticks.** A `skill` with `"mark": true` gets a tick box ("used with success", for the development phase). The tick is stored in the values under `<skill id>_used` (only a set tick is stored), so no other field may have that id. In Call of Cthulhu every skill has it except Cthulhu Mythos and Credit Rating (Keeper's Book p. 106). A sheet with ticks gets the *Development phase* panel above its skill list.

**Rolls.** The top level of a template may have `"roll": "percentile"`, `"roll": "pool"` or `"roll": "graal"`. With `percentile` (Call of Cthulhu), every `number` or `skill` field with `"roll": true` gets a 🎲 button that rolls 1D100 against the field's value. With `pool` (Mage), `dots` fields with `"pool": "attribute"` or `"pool": "ability"` are offered by the pool builder above the sheet; `"pool": "single"` (also on a `number` field) is a trait rolled on its own, with no ability (Mage: Arete, permanent Willpower), and a click on its name picks it. With `graal` (Mroczny Graal), every `number` field with `"roll": true` is an Archetype: its 🎲 rolls the Test die, as many d6 as the field's value and the Graal dice chosen in the roll bar (the `group.<id>` label names the roll); the sheet needs a `wind` field (`number` or `dots`), and at 6 a 2 is a Doom too. `test` says what the roll is, because the book allows different things after a failure: `skill` (the default: a skill or a characteristic, can be pushed and bought up with Luck), `combat` (an attack or a dodge: Luck only), `luck` and `sanity` (neither; a Sanity test also takes no bonus or penalty dice). `computed` fields can have `roll` too (Dodge). A **table** with `"rolls": { "name": "weapon", "attack": "normal", "damage": "damage", "malfunction": "malfunction" }` gets, in every row, an attack button next to the number column and a damage button next to the text column: the text is read as dice (`1K3 + MO`, `2K6+2`; D or K; plus and minus), `MO` or `DB` is replaced by the `damage_bonus` field of the sheet, and the malfunction number is taken from its column when it is a number. A test fails when the flags and the template's `roll` do not match, or the columns named in `rolls` are of the wrong type. Every sheet also gets a last tab, **Settings**, which is not part of the template: it holds the settings of that one card (where its rolls go, later optional rules and house rules). They are stored in their own column, next to the values and never inside them.

**Year Zero rolls and the creation wizard.** `"roll": "yearzero"` (Tajemnice Pętli, Tajemnice Powodzi) needs `number` (or `dots`) fields with `"pool": "attribute"` and `"pool": "ability"` (the Loop and the Flood sheets keep them as numbers, as on the printed sheet; a click on the name picks it in the roll bar), and every skill a `defaultAttribute`; the roll bar rolls Attribute + Skill + bonus dice minus the Conditions (the checkboxes with ids `cond_nervous`, `cond_scared`, `cond_tired`, `cond_hurt`, `cond_exhausted`). Luck, Pride, Shame and Scars follow from the fields `luck` / `luck_now`, `pride` and `shame` (a `textarea` with `"mark": true`: a tick box "used in this Mystery" at the right end of its label, stored as `<id>_used`, label `<id>.mark`) and the table `scars` (with a `used` column of type `checkbox`, stored as 1): a sheet without them cannot use them. A top-level **`creation`** block makes a wizard: `{ kind: 'yearzero', fields: { name, type, age, item }, age: { min, max }, attributePoints: 'age' or a number, attributeMin, attributeMax, skillPoints, keySkillMax, otherSkillMax, page, text: [text field ids], types: [{ id, page, keySkills: [three skill ids], items: [item ids] }] }`. The labels are `creation.type.<id>` and `creation.item.<id>` (in both languages; a test checks them), the fields in `fields` and `text` must exist and be text fields, and the key skills must be skills of the sheet. The wizard only writes typed values, so nothing else about the sheet changes.

Fields with the same `group` that follow each other are drawn in one box; if the label file has a `group.<group id>` entry it becomes the title of that box ("Physical", "Talents"...). A `group.<group id>.after` entry is a short word after the fields of the box; when every field of the box is a ticked checkbox, the word is highlighted (Delta Green: "adapted" after the three boxes). Boxes and text areas that stand side by side in one row take the height of the tallest of them; a text area only keeps a height it was dragged to by hand. A text field whose label is the same as the title of its section does not repeat it (it stays for screen readers only), and a `<field id>.placeholder` label gives a longer text a hint in its empty box.

A column may carry `"width"` (its share of the table in per cent: give it to all of them, the table is then laid out by those shares), and a `textarea` column with `"inline": true` is a cell of the row (one line high, growing with the text, dragged taller by hand) instead of a line under it (the Pokémon sheet). A **table** has `columns` of type `text`, `number`, `select`, `choice`, `dots` (rated in dots, `max` default 5), `textarea` (a longer text that sits under its row, as wide as the table) or `computed` (with a `formula`). A `choice` column picks one of a few kinds, `options`, whose labels are `<table>.<column>.<option>`; a table with `"rowIds": true` gives every row an id of its own (stored as `_id`), and one with `"skills": {"prefix", "name", "base", "value", "combat"}` is a table of extra skills: every row gets a 🎲, is called *Kind (Name)* (*Fighting (Whip)*), and the rows of the kinds listed in `combat`, and those with no kind, can be picked as the skill of a weapon by a `select` column with `"plus": "<that table>"` (stored as `<table>:<row id>`; a skill that was deleted gives no value). A `select` column has `options`, a list of ids of `number` or `skill` fields; the row stores the id that was picked, and the choices are shown with the labels of those fields. A `number` column with `"from": "<select column>"` takes its value from the field picked in that column of the same row, unless a number is typed over it (the weapons table: the skill picked in *Skill* gives *Regular*, and with it *Hard* and *Extreme*). Inside a column formula a bare name refers first to another column of the same row, then to a field of the sheet. `fixedRows` are rows every sheet has and nobody can edit, for example "Unarmed": `{ "id": "unarmed", "cells": { "weapon": { "textKey": "weapon_unarmed" }, "normal": { "formula": "sk_brawl" } } }`. A `textKey` is a label key, so the text follows the language.

## Formulas

A small safe language (no JavaScript, nothing can be executed):

- numbers, `+ - * / %`, brackets, comparisons `< <= > >= == !=`, `&&`, `||`, `!`;
- names of fields (and of columns inside a table);
- functions `floor`, `ceil`, `round`, `abs`, `min`, `max`, `coalesce(a, b, ...)` (first non-empty value) and `if(condition, then, else)`;
- **an empty field makes the result empty**, so derived values stay blank until their inputs are filled in; use `coalesce(x, 0)` where "empty" should count as zero. Dividing by zero also gives empty.

Examples from the Call of Cthulhu sheet:

```
floor((con + siz) / 10)          hit points
99 - coalesce(sk_mythos, 0)      maximum sanity
floor(dex / 2)                   dodge
floor(coalesce(value, base) / 2) half of a custom skill
```

## Rule modules

What does not fit in a one-line formula goes to code. `"rules": "coc7"` makes these functions available (source: [packages/engine/src/rules/coc7.ts](../../packages/engine/src/rules/coc7.ts)):

| Function | Result |
|---|---|
| `build(x)` | Build for STR+SIZ |
| `damage_bonus(x)` | Damage bonus for STR+SIZ, e.g. `+1D4` |
| `move(str, dex, siz, age)` | Movement rate including the age penalty (never below the book's −5) |
| `cr_spending(cr, era)`, `cr_cash(cr, era)`, `cr_assets(cr, era)` | Spending level, cash and assets for a Credit Rating, from Table II (`era` is `"modern"` or `"classic"`) |

A new system with its own tables adds a module next to it and registers it in `rules/index.ts`.

## Labels

`modern.pl.json` and `modern.en.json` are flat dictionaries: `"<field id>": "text"`, `"section.<section id>": "title"`, `"tab.<tab id>": "tab name"` (needed for every `tab` used; a section without `tab` uses its `section.` title), `"<table id>.<column id>": "heading"`, any `textKey` used by a fixed row, and optionally `"<field id>.full": "Strength"` (the full name of an abbreviated characteristic: the sheet and the log show *Strength (STR)*, or just the full name when it is the same word). For the tooltips: `"<field id>.desc"` says in a sentence what the field is, and `"<field id>.how"` says how an automatic value is worked out (give the page when the rules book has it); without a `.how`, a field with a formula shows the formula with the names of the fields, and a skill with a `base` shows its base value. The tooltip adds the numbers the card has now (*CON 60 · SIZ 65 → 12*). Write these in your own words: the repository copies nothing from the rulebooks. A test fails when a label is missing in either language, when a `number`, `skill`, `dots` or `computed` field has no `.desc`, or when an automatic field has no `.how`.

## Checks that run for you

At server start and in `npm test`: ids are unique, every formula parses, every name and function used in a formula exists, no field refers to itself in a circle, and every label exists in Polish and English. A mistake stops the start with a message that names the culprit.

## Adding a system

1. Create `templates/<system id>/system.json`, `<sheet>.json`, `<sheet>.pl.json`, `<sheet>.en.json`.
2. Run `npm test` and fix what it reports.
3. If the system needs a table or a rule that a formula cannot express, add a rule module.
4. Rebuild the image. Existing sheets of other systems are not touched.

A system can be a whole family: `templates/wod/` (World of Darkness) is meant to hold one sheet per game, each its own entry of `variants`. A card stores the **id of its template** (`mage-handbook`), never the folder or the system id, so moving a sheet to another system or renaming its `variant` leaves the cards, exported files and links as they were; what must not change is the `id` inside the template. The folder name must equal the `id` in `system.json`.

## Shared cards and Conditions of kinds

Two optional keys of a template (`schema.ts`, `validate.ts`):

- `"shared": "headquarters"` marks a sheet as a card of that **kind** that a campaign has one of and all its members edit (see [characters.md](characters.md#shared-cards-of-a-campaign)). The kind is a short id; the label `shared.name` gives its name in both languages. Another system's ship sheet would use `"shared": "ship"`.
- `"conditions": [{ "id", "attributes", "fields", "exhausted" }]` (Year Zero sheets only, `roll: "yearzero"`): the Conditions are of **kinds**. `attributes` are ids of `pool: attribute` fields; `fields` are the checkbox ids that take a die away; `exhausted` is the checkbox of the kind's extreme state, after which the sheet does not roll. Every Attribute must be in exactly one kind. A sheet with no `conditions` key (the Loop and the Flood) has the four Conditions that count for every roll.
- The label `yz.item` renames the *Special Item* chip of the roll bar when a game calls it something else.

A `supply` column with `"reset": true` gets a button under its table that clears what is used in every row (label `<table>.<column>.reset`): the uses of a Mage Merit at the start of a new story.

**Mage roll bar.** A `pool` sheet that has an `arete` field gets a second mode of the roll bar, *Magic*; what it reads from the sheet (fixed ids: `sph_*`, `wound_penalty`, `health`, `willpower_points`, `quintessence`/`paradox`, the tables `foci_list` and `conditions`, the `magic_*` settings) is listed at `mageCtl` in `apps/web/src/sheet/Sheet.tsx`. The pool request takes `wounds`, `willpower` and `magic` (for the log and Discord). Values written for an older version of a template are brought up by `upgradeCard` (`packages/engine/src/upgrade.ts`) when a card file is imported (a text the new layout has no box for becomes a note of the new sheet); the database is moved by a migration that does the same.

**Suggestions, mirrors, picks and the experience calculator** (Mage, version 6). A `text` field or a `text` table column with `suggest: "<list>"` offers the names of `suggestions.<list>` of the template while typing (labels `suggest.<list>.<item>`; what is picked is stored as text in the sheet's language, and any other text is taken too). A `text` field with `mirror: "<id>"` shows another text field a second time: it stores nothing, reading and writing go to that field (Mage: the names of Nature and Demeanor above their descriptions); the print and the MCP tools leave it out. A `text` field with `options` is a pick from a list (labels `<id>.<option>`, stored as the id). The top-level `xp` block (`spent`, `available`, `groups` with `fields`, `per`, `first`, `freebie`, `affinity`) drives the calculator drawn under the group of the experience spent: the next dot costs the rating times `per` (`first` for a trait with none; the Sphere named by `affinity.field` costs `affinity.per`), and *Buy* adds the dot and the cost in one change (`xpPrice` in `packages/engine/src/xp.ts`).

## Versions

Each sheet remembers the `version` of the template it was last saved with. When you change a template in a way that **renames or removes** a field id, raise `version` and plan how old data should move; adding fields, changing labels and changing formulas needs nothing.

## Source of the CoC sheet

The field list follows the community sheet *Karta Badacza – współczesna* by Krzysztof „graywulf" Stępień. Skill names and base values are those printed on it (checked against the Keeper's Book); Ride is added because the book lists it as a standard skill and the printed sheet leaves it out. What was checked against the Keeper's Book, with page numbers, is in the [rules](rules.md) under *Rules checked against the Keeper's Book*.

**Creation of the archetype kind and public sections.** A `creation` block with `"kind": "archetype"` (Vaesen) describes a wizard of the second shape: age groups with points for the Attributes and the skills (`ages`), the limits of an Attribute and of a skill and of the best one of the archetype (`attributeMin`, `attributeMax`, `bestAttributeMax`, `skillMax`, `bestSkillMax`), and `archetypes` with the best Attribute and skill, the talents to choose from and the range of Resources; the labels are `creation.archetype.<id>`, `creation.talent.<id>`, `creation.age.<id>`. The block without `kind` (or `"kind": "yearzero"`) is the older wizard of Tajemnice Pętli and Powodzi. A section with `"public": true` is the **basics** of the sheet: the only part that the other players of a campaign or a session read (the server filters the values, a sheet with no such section is invisible to them as before); every character template marks its identity section so. On a Year Zero template `"roll": true` on a `number` field gives it a die button that rolls that many dice **plainly** (no push, no Luck): the Resources of Vaesen. The roll bar also takes dice from the *Gear* and *Weapons* tables (`gear_mod`, `weapon_mod`) and the armour penalty from the Agility tests (`armor_penalty`).

**Fields and keys added for OBSCURE.** A column of a `number` table takes `min` and `max` (default 0 and 9999; a modifier can be negative) and `align: "left"` (numbers are right-aligned by default; the Modifier and Availability columns of the gear tables read better on the left). A field `{"type": "afterlife", "part": "switch"}` is the tick that says the character is dead; `{"type": "afterlife", "part": "ghost", "of": "<switch id>"}` is the back of the card: the kind of ghost is stored under its `id` (`bad` or `helpful`) and the six boxes under `<id>_<kind>_<1-3>`; the labels are `<id>.<kind>` and `<id>.<kind>.<1-3>`. A column `{"type": "supply", "max": 12, "dice": "1d6"}` is a supply: its cell is the number of boxes, the used ones are stored under `<column>_used` and the dice it was rolled with under `<column>_dice` (a roll button appears when the dice are known). A `dots` field with `"maxFrom": "<field id>"` shows as many boxes as that field says, never more than its `max`. A `textarea` with `"wide": true` takes a line of its own in a grid section (a `checkbox` with a long label takes it too, Delta Green's First Aid box); a section with `"single": true` is one column whatever the width. In the creation block, `supply` on a category names the supply column and `supply` on an item the dice of its own (`2d6`). A section with `"when": "<switch id>"` exists only while that switch is on: no tab, nothing drawn, not printed. `"roll": "obscure"` makes the roll bar an Effort Test and needs `pe` and `pl` fields. A `creation` block with `"kind": "obscure"` describes the wizard (Energy, flashbacks, the number of items and the suggested equipment per table).

**Fields and keys added for Kepler.** A `creation` block with `"kind": "kepler"` describes the wizard: the fields it writes to (`fields`) and the columns of the two tables it fills (`columns`), `skillMax`, `freePoints`, `archetypeRaise`, `traitsAtStart`, `extraCost` and `startCredits`, the `slots` (the text field and the `dots` field of each place for an extra skill; the level printed in the place is the `base` of that `dots` field), the list of `extraSkills`, the `firearms`, the `archetypes` (four skill ids each: a field of the sheet or an extra skill) and the `traits` (a `group` makes the traits of one group exclude each other, `pain` is what a trait adds to the Pain Threshold). Labels: `creation.archetype.<id>` (`.desc`, `.kit`), `creation.trait.<id>` (`.desc`), `creation.extra.<id>`, `creation.firearm.<id>`, `creation.kit.base`, `creation.base.knife`. The validator checks that every skill an archetype names exists and that the places are distinct fields. `roll: "kepler"` on the template and `roll: true` on a `dots` field give the field a dice button that rolls a Kepler pool against its level (an extra skill takes its name from the text field `<id>_name`); the validator wants a number field `willpower`. A `dots` field with `grow: true` only goes up: its `base` and the dots that were saved earlier cannot be taken back, there is no reset arrow, and the padlock above the sheet's skills blocks every change until it is opened. A trait takes `vitality` next to `pain`, and the creation block names the two modifier fields as `painMod` and `vitalityMod` (the sheet adds them to 3 and to Endurance). A table column cannot share the id of a field of the sheet: the columns of Kepler are `trait_name`, `weapon_name` and so on.

**Keys added for Delta Green.** `"percentileRules": "dg"` (only with `"roll": "percentile"`) makes the sheet's rolls Delta Green ones: one level of success, a critical on a double or 01 and a fumble on a double or 00, a modifier of ±20 or ±40 on the roll bar instead of the bonus and penalty dice, no push and no Luck; the tick of a skill (`mark`) is offered after a **failure**, and the development panel adds 1D4 to every ticked skill instead of rolling over it. The skill rows lose their ½ and ⅕ columns. A `number` field with `"times": 5` shows the number times five next to it and its 🎲 rolls against that product (a statistic ×5). The rule module `dg` gives `damage_mod(str)`, the Strength modifier to damage as a text (`-1`, `0`, `+2`) that `MO` in a weapon's damage is replaced by.

**The Delta Green creation block.** A `creation` block with `"kind": "deltagreen"` describes the wizard: `page`, `fields` (the ids of name, profession, employer, nationality, sex, age, the Bonds table and its `bondName` / `bondValue` columns, motivations, disorders, `extraSkills`, `san`, `bp`, `occult`, `unnatural`, `cha`, `pow`), `statistics`, `arrays`, `bonus` (`count`, `points`, `cap`), `kinds` (named skill → the kind of an extra skill row for a second one), `languageKind`, `professions` (`id`, `bonds`, `skills` and `options` as `{skill, value, spec?, pick?}` or `{alt: [...], value}`, `choose`) and `numbers` (optional: the box numbers of the paper sheet, keyed by a role of `fields`, `statistics` or `derived`, shown before the wizard's labels) and `traumas` (`id`, `occult`, `san` as a number or `"pow"`, optional `cha`, `pow`, `adapt`, `skills` with `skillBonus`, `unnatural`, `dropBond`, `disorder`). Labels: `creation.profession|spec|trauma.<id>` (`.desc` for traumas) and `creation.disorder`. It needs `percentileRules: "dg"`; the validator checks the fields, the kinds against the prefix options of the extra skills and that `choose` is not above the options.

**Fields and keys added for Iron Angels.** `roll: "ironangels"` and a block `ironangels` on the template name the fields the dice need: `power` (Attribute → text field with options `k8`/`k10`), `mental` (the Attributes whose push costs mental damage), `armorSkills`, `cortexSkills` and `cortex`, `recognition` and `recognitionSkills` (PR d6 added), `armorPoints`, `damage` (`physical`, `mental`: dots fields), `talents` (table and column), `doublePush` (Attribute → talent id) and `weapons` (table, name and modifier columns). A `creation` block with `"kind": "ironangels"` describes the wizard: `fields`, `pr`, `serviceMax`, the Attribute numbers (`attributePoints`, `attributeMin`, `attributeMax`, `mainMax`), the skill numbers (`skillPoints`, `specSkillMax`, `otherSkillMax`, `professionalMin`, `professionalMax`), `coin`, `profSlots` (Attribute → `name` and `level` fields), `archetypes` (with `flaws`), `specializations` (`main`, three `skills`, `talents`), `roles` (`skill`, `attribute`, `maxPr`), `turningPoints`, `relations`, `upgrades` (`field`, `max`), `cargo`, `gearPort`, `weapons` and `gear` (`damage`, `mod`, `range`, `gearPort` which may be 0.5, `only`), `freeWeapon`, `tables` and `text`. Labels: `creation.archetype|flaw|spec|talent|role|prof|turning|rank|relation|upgrade|weapon|gear.<id>` (with `.desc`, and `.traits` for weapons and gear) and `creation.decimal`. The validator checks that every named field exists and has the right type.

**Iron Angels vehicles.** A block `ironangelsVehicle` (with `roll: "ironangels"`, instead of `ironangels`) names `ai` (`auto`, `assist`: the dice now, usually computed), `aiLoss`, `armor`, `hull`, `hullDamage` (dots) and `weapons` (table, `name`, `mod`, optional `count` and `points`). A `creation` block with `"kind": "ironangels-vehicle"`: `page`, `fields` (kind, model, squad, crew, hull, armor, aiAuto, aiAssist, powerCore, mass, length, speed), `weapons` (the table and its columns), `models` (`kind`, `crew`, `hull`, optional `armor` and `powerCore`, `ai` as two numbers, `mass`, `length`, `starter`) and `vehicleWeapons` (`dmg`, `mod`, `range`, `cost`, `rocket`, `fits`). Labels: `creation.model.<id>` and `.speed`, `creation.kind.<kind>`, `creation.vweapon.<id>` and `.traits`, `creation.range.<range>`, `creation.decimal`. A roll with `strain: "ai"` is pushed without damage and its push rolls the complication die (`complication`).
