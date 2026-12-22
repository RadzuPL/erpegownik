# Rules checked against the books

🇵🇱 [Wersja polska](../pl/rules.md)

Every rule of the game that the sheets and the dice use, with the page of the book it comes from, so that it can be checked with the book at hand. A rule that is not in the book is marked as an assumption. The code points here from its comments.

## Rules checked against the Keeper's Book

Page numbers are the printed pages of the Polish *Księga Strażnika* (they equal the PDF page numbers).

| Rule | In Erpegownik | Book | Result |
|---|---|---|---|
| Hit points maximum: (CON + SIZ) / 10, rounded down | `hp_max` | pp. 37, 38 | confirmed |
| Magic points maximum: POW / 5 | `mp_max` | p. 38 (rounding: p. 36) | confirmed |
| Starting sanity equals POW | `san_start` | p. 38 | confirmed |
| Maximum sanity: 99 − Cthulhu Mythos | `san_max` | p. 171 (example: 99 → 96) | confirmed |
| Maximum luck: 99 | `luck_max` | p. 111 | confirmed; the starting value is 3D6 × 5 (pp. 36, 38), rolled in the wizard |
| ½ and ⅕ rounded down | all skills and characteristics | p. 36 | confirmed |
| Damage bonus and Build, including "every further 80 points" | `damage_bonus()`, `build()` | p. 37 (Table I), p. 39 | confirmed |
| Movement rate 7 / 8 / 9 from STR, DEX, SIZ | `move()` | pp. 37–38 | confirmed |
| Age penalty to movement | `move()` | pp. 37–38 | **corrected**: −1 per decade, but never more than −5 (ages 80–90); the first version gave −6 at 90 |
| Dodge starts at ½ DEX | `sk_dodge` | p. 83 | confirmed; the entry does not say how to round, so rounded down by the general rule on p. 36 |
| Language (Own) starts at EDU | `sk_language_own` | pp. 36, 61 | confirmed |
| Base values of all 47 skills on the sheet | skills | pp. 38, 61 | confirmed |
| Unarmed damage 1D3 + damage bonus | weapons table | pp. 116–117 | confirmed |
| *Czasowa* and *Chwilowa niepoczytalność* | `insanity_indefinite`, `insanity_temporary` | p. 172 | confirmed: *chwilowa* is temporary (1D10 hours), *czasowa* is indefinite |
| Full names of the characteristics | `*.full` labels | p. 41 | confirmed |
| Appearance and Education cannot exceed 99 | limits of `app`, `edu` | pp. 36, 41 | **added** |
| Ride (05%) | `sk_ride` | pp. 38, 61 | **added**: a standard skill that the printed sheet leaves out |
| Major wound: damage from one attack of at least half the maximum hit points, rounded up | `major_wound_threshold` | p. 132 (15 HP → 8 damage) | **added** |
| Spending level, cash and assets from Credit Rating | `spending`, `cash_amount`, `assets_amount`, `cr_*()` | p. 50 (Table II) | **added** (modern table; the 1920s table is in the code for a future 1920s sheet). For Credit Rating 99+ the book says "over 100 million" for assets; the field starts at 100 000 000 |

**Rolls** (Call of Cthulhu):

| Rule | In Erpegownik | Book | Result |
|---|---|---|---|
| A percentile test is 1D100: a tens die and a units die, 00 and 0 together are 100 | `rollPercentile()` | pp. 101–102 | confirmed |
| Six results: critical success on 01; extreme ≤ ⅕, hard ≤ ½, regular ≤ the value; failure above it | `successLevel()` | p. 101 | confirmed; ½ and ⅕ rounded down (p. 36) |
| Fumble on 100, or on 96–100 when the value is below 50 | `successLevel()` | p. 101 | confirmed |
| Bonus die: roll an extra tens die and take the lower; penalty die: the higher; one of each cancel | `dice` of the request, `rollPercentile()` | p. 102 (with the examples 24 and 41, which are in the tests) | confirmed |
| A success is ticked next to the skill, but not when a bonus die helped | the tick box, the button in the roll list | p. 105 | confirmed |
| No tick box for Cthulhu Mythos and Credit Rating | `mark` is left off both | p. 106 | confirmed |
| Development test: one per ticked skill, 1D100; above the skill or above 95: +1D10 (the skill may pass 100%); otherwise nothing; then the ticks are wiped | `rollDevelopment()`, the *Development phase* panel | p. 106 (the examples 55% → 58% and 20% with 08 are in the tests) | confirmed |
| A skill that gets to 90% or more earns 2D6 Sanity | `rollDevelopment()` | p. 106 (the Sword 85% → 93% example is in the tests) | **assumed**: it is given when the skill gets to 90% from below it; the book does not say whether a skill that was already at 90% or more earns it again. Sanity is added up to the maximum (`san_max`), and only when the current Sanity field is filled in |
| A failed test of a skill or a characteristic can be pushed: a second and last try, the same skill and difficulty; failing it gives the Keeper a free hand, a success counts as if it were the first | the **Push** button, `pushRoll()` | pp. 95–96 | confirmed |
| Only skill and characteristic tests can be pushed: not Luck, Sanity, combat, damage or Sanity-loss rolls, and not opposed tests | every roll carries what is tested (`test`: skill, combat, luck, sanity); `canPush()` is true for skills and characteristics only | pp. 96, 101 | confirmed. **Assumed**: Dodge, Brawl and the two Firearms skills are combat rolls wherever they are rolled (the sheet marks them `test: "combat"`), and so are the attack buttons of the weapons table |
| Pushing needs a justification from the player ("what do you do to justify it?") | the button asks first and shows the question | p. 95 | confirmed |
| Luck: one point for one point of change in the roll, any number up to what you have, only on your own rolls; spent points are taken off Luck | **Spend Luck**, `luckOptions()`, `spendLuck()`; the sheet's Luck goes down | p. 110 | confirmed. The page speaks of changing the result of a skill or characteristic roll and does not limit it to a failure, so a **regular or a hard success can be raised** too (to hard or extreme, the same price per point): that is an interpretation, **assumed**. It is an **optional rule** of the book, so it is a setting of the card (*Optional rules*), on by default |
| Luck cannot be spent on Luck tests, damage, Sanity tests or Sanity-loss rolls | `canSpendLuck()`: not offered on `luck` and `sanity` tests; damage and free dice are not percentile rolls | p. 110 | confirmed. The page lists exactly these exceptions (Luck tests, damage, Sanity tests, Sanity-loss rolls), so a combat roll can be changed with Luck: read from the list, not stated outright |
| Criticals, fumbles and weapon malfunctions stay as rolled whatever Luck is spent | `canSpendLuck()` is false for a fumble, a critical success and an extreme success (the only level above it is a critical); a roll at or above the malfunction number of the weapon (read from the table when it is a number) cannot be bought up | p. 111 | confirmed |
| A Sanity test is rolled against the current Sanity (success at or below it) | the 🎲 next to **Sanity** | p. 170 | confirmed |
| A Luck test is rolled against the current Luck | the 🎲 next to **Luck** | p. 100 (speaks of the Luck value and of who rolls a group test), pp. 101–102 (the general rule) | **assumed**: that the roll is a plain percentile test against the value is not written out on the Luck pages |
| No bonus or penalty dice on a Sanity test (the one exception, self-help, is not modelled) | the Sanity button always rolls without them, the server and the browser both | p. 170 (self-help: p. 185) | confirmed |
| Weapons add half the damage modifier ("1K6 + połowa MO", "1K3 + 1/2 MO", thrown and drawn weapons: the table of weapons, p. 452; p. 119 for bows and slings) | written `1/2 MO`, `½MO`, `MO/2` or `połowa MO` in the damage of a weapon | pp. 119, 452 | the weapons are **confirmed**; how to halve is **assumed**: the book does not say, so a plain modifier (−2, −1) is halved toward zero, and a modifier of dice (+1D4) is rolled and its sum halved, rounded down |
| Damage is rolled as dice and the damage modifier is added; the unarmed damage is 1D3 + modifier | **Damage** button of a weapon: the text of the column (`1K3 + MO`, `2K6+2`, …) is read as dice, `MO` / `DB` is replaced by the modifier of the card; free dice take the same notation | pp. 116–117 | confirmed. The total is shown as rolled: a negative modifier can bring it below 0 and the book is not consulted on that |
| After a failure either push or spend Luck; Luck cannot be spent on a pushed roll | the buttons disappear after either | p. 110 | confirmed |
| A skill whose roll was changed with Luck is not ticked for development | the tick button is not offered for a roll that Luck changed (`markable()`) | p. 111 | confirmed |
| Pushing a fumble | offered | pp. 95–96 | **assumed**: the pages do not exclude a fumble (Luck on a fumble is excluded, see above) |
| A roll bought down with Luck counts as the level that was paid for | `spendLuck()` | p. 110 | **assumed**: bought down to 1 it is an extreme success, not a natural critical (p. 111 says criticals cannot be affected by Luck, which fits, but does not say outright that one cannot be bought) |
| A pushed roll is made at the same difficulty and with the same bonus or penalty dice as the first | `pushRoll()` repeats the request | p. 96 ("zazwyczaj pozostają niezmienione") | **assumed** |
| One bonus or penalty die; a second one only in very good or bad conditions, at the Keeper's decision | the card's optional rule *Bonus and penalty dice on one roll (at most)*: 1 by default, 2 on request; the server refuses more | p. 102 (and p. 117, which caps a maneuver penalty at two) | **house default** of the table: one die, as the group plays; two is the book's extreme case |

Development phase, left for later (p. 107): recovering Sanity through self-help, checking Credit Rating, lowering the Sanity-loss limits; ticks for the rows of *Additional skills*; development rolls follow the card's setting like any other roll (the **Apply** is not posted to Discord, only the rolls).

Not taken from the book: the English names of skills, sections and labels (the book is Polish), which are the standard English terms. The "+1 / −1" boxes by Movement on the printed sheet are not explained in the character-creation chapter and are not modelled (use the override on `move`).

### Call of Cthulhu: the creation wizard

The numbers are in the `creation` block of `templates/coc7/modern.json`, the arithmetic in `packages/engine/src/coccreation.ts`. The steps: *Characteristics*, *Age and Luck*, *Occupation*, *Skills*, *Backstory*. The example of the book (p. 42) is a test.

| Rule or fact | In Erpegownik | Book |
|---|---|---|
| STR, CON, DEX, APP, POW are 3D6 × 5; SIZ, INT, EDU are (2D6 + 6) × 5 | `rolls`; rolled in the wizard or typed in | pp. 34-35, 38 |
| Age 15-90. 15-19: 5 points off STR and SIZ together, EDU −5, Luck rolled twice and the higher kept. 20-39: one EDU check. 40-49, 50-59, 60-69, 70-79, 80-90: 5, 10, 20, 40, 80 points off STR, CON and DEX together, APP −5, −10, −15, −20, −25, and 2, 3, 4, 4, 4 EDU checks | `ages`; the changes of one age do not add to those of another | pp. 36, 38 |
| EDU check: 1D100 above EDU gives 1D10, never past 99 | `cocRollEdu`; the second check is made against the raised EDU | pp. 36, 38, 42 |
| Luck is 3D6 × 5 | `cocRollLuck` | pp. 36, 38 |
| 28 sample occupations with eight skills each, their Credit Rating and their points (EDU × 4, or EDU × 2 and a characteristic × 2) | `occupations` | pp. 44-45 |
| An occupation of one's own has at most eight skills | *My own occupation*: eight free skills, any Credit Rating, the player picks how the points are counted | p. 44 |
| Occupation points go to the skills of the occupation and to the Credit Rating within its range; interest points (INT × 2) to any skill but the Cthulhu Mythos; both add to the base value; points left over are lost | `cocProblems`, `cocValues` | p. 40 |
| Sanity starts at POW, Magic Points at POW / 5, Hit Points at (CON + SIZ) / 10 | `start` | pp. 35, 37-38 |
| Six entries of the backstory; the key connection is marked with a star | the last step; a ★ before the entry | pp. 43, 48 |
| Cash, assets and the spending level | worked out by the sheet from the Credit Rating | p. 50 |

Assumptions and what is not in the book:

- Nothing falls below 1 because of age. The book gives no lower limit, only what a characteristic of 0 means.
- A skill starts at 99% at most. The book has only an optional limit, for example 75% (p. 52).
- *Firearms* with no specialisation named opens both fields of the sheet (handgun, rifle/shotgun), because p. 40 lets the player choose one or more. *Fighting* with none named is *Brawl*. Other specialisations of both are added on the sheet.
- A farmer has *Drive Auto*; *Carriage driving*, which the book gives as the other choice, is not on the modern sheet.
- A Credit Rating outside the range of the occupation needs the Keeper's consent (the example of p. 42), so the wizard keeps to the range; change it on the sheet.
- The other ways of making an Investigator (p. 52) are not built in; the characteristics they give can be typed in. The random tables of the backstory (pp. 47-48) are prose and are not copied.
- The English names of the occupations are standard terms, not from this book.

## Mage: The Ascension: checked against the handbook

Page numbers are those of the Polish handbook *Mag: Wstąpienie* (they equal the PDF page numbers). The sheet is the one printed on p. 296; the creation steps and the tables are summarised on pp. 138–139 and explained on pp. 86–87.

| Rule or fact | In Erpegownik | Book |
|---|---|---|
| Attributes rated 1–5, every character starts with 1 dot in each | `strength` … `wits` (`min` 1, `max` 5, `base` 1) | p. 86 |
| Three attribute groups: Physical, Social, Mental (Strength, Dexterity, Stamina; Charisma, Manipulation, Appearance; Perception, Intelligence, Wits) | the three boxes of the *Attributes* section | pp. 86, 296 |
| 33 abilities in three columns of 11: Talents, Skills, Knowledges, rated 0–5 | the *Abilities* section | p. 296; creation limit of 3 dots per ability on p. 138 |
| The skill printed as "Do" is the full name (the Way, the basis of martial arts) and "Znajomość" is the full name of the Knowledge about hidden groups | `s_do`, `k_lore` | pp. 125, 130 |
| Nine Spheres: Time, Spirit, Entropy, Correspondence, Matter, Prime, Forces, Mind, Life; rated 0–5 | the *Spheres* section | pp. 138, 296 |
| A Sphere may not be higher than Arete; no Sphere above 3 at the start | `arete_margin` (Arete minus the highest Sphere; negative means a Sphere is too high) | p. 87 |
| Arete rated 1–10, starts at 1 | `arete` | p. 87 |
| Willpower rated 1–10, starts at 5; dots are the permanent value, boxes the current points | `willpower`, `willpower_points` (the current points follow the permanent value until you spend some) | pp. 83, 87 |
| Quintessence starts equal to the Avatar Background, Paradox starts at 0 | `quintessence`, `paradox` | p. 87 |
| Quintessence and Paradox share one line of 20 boxes: Quintessence from one end, Paradox from the other, and they never take more than the line | the `tug` field of the *Advantages* section; both numbers stay ordinary fields | **assumed**: from the printed sheet (the ring), not from a page of the book; the book is not asked what happens when the two meet, so nothing happens in the sheet except that neither can grow |
| Seven health levels with penalties: Bruised 0, Hurt −1, Injured −1, Wounded −2, Mauled −2, Crippled −5, Incapacitated (unable to act; one more level lost is death) | `health` (one box per level, template version 4; before: `hl_1` … `hl_7`), `wound_penalty` (penalty of the deepest box marked, whatever its kind of damage); the penalty is taken from the dice pool of every roll of the sheet (a chip on the roll bar, on by default, can turn it off for one roll) | p. 139; taking it as dice off the pool is the usual reading of the World of Darkness, **check against p. 139** |
| Every mage starts with one prop (focus) per Sphere | `foci_list` (a table: Sphere, prop, notes, *lost*); the old text box `foci` became a note of the sheet (template version 5, migration 29) | p. 87 |
| Kinds of damage: bashing `/`, lethal `X`, aggravated `*` | a click on a box of `health` goes round them | **not from the 2nd edition**: the sheet uses the three kinds of the later World of Darkness on purpose; the 2nd edition may know only ordinary and aggravated damage (page needed). An old ticked box became lethal damage (migration 28) |
| Fourteen Backgrounds: Avatar, Library, Chantry, Dream, Mentor, Familiar, Destiny, Sanctum, Allies, Resources, Arcane, Talisman, Node, Influence | `backgrounds` (free name and rating, five rows on the sheet) | p. 139 |
| Combat table: weapon, "ST", damage | `weapons` | p. 296 |

**Rolls** (Mage):

| Rule | In Erpegownik | Book |
|---|---|---|
| One d10 per dot of the traits, usually an Attribute plus an Ability; at most two traits; Sphere dots are never rolled | the pool builder (attribute required, ability optional, no Spheres) | p. 80 |
| Difficulty 2–10, standard 6; a die at or above it is a success; a 10 always is | `rollPool()` | p. 80 |
| An extra point added to the total gives one more die | the *Dice +/−* choice | p. 79 |
| Every 1 cancels one success; more 1s than successes is a botch (*pech*); no 1s and no successes is a plain failure | `rollPool()` | p. 80 |
| Degrees of success: 1 marginal, 2 moderate, 3 complete, 4 exceptional, 5 phenomenal | text of the result | p. 80 |
| A specialty needs four dots in the trait; each 10 rolled on that trait is rolled again, the first success stays, until it is not a 10 | the *Specialty* choice | pp. 88, 120 |
| Every 10 on any die is followed by one more die, again until it is not a 10 ("to the end") | the card setting *Exploding tens* (**Settings** tab, off by default); the server takes it from the card, not from the request; extra dice are marked ↻ in the log | **an optional rule of the table, not looked up**: the handbook gives it to a specialty only (above). A 1 among the extra dice cancels a success like any other; the safety limit is 100 extra dice. With the rule on a specialty adds nothing. Page needed if it is from the book |

**Sheet version 5 (2026-12-07, layout).** Five tabs: *Character* (details; Arete, permanent Willpower as a number with the current Willpower as dots under it, the Quintessence line, and the health track beside them; temporary conditions; combat), *Attributes & Abilities* (with Backgrounds, experience and Specialties), *Magic* (Spheres, foci, talismans, the roll settings), *Magical abilities* (what each dot of a Sphere allows) and *History & traits* (Nature and Demeanor with a description each, Merits and Flaws, history, goals). A click on Arete or on permanent Willpower rolls that trait alone (`pool: "single"`); the difficulty is the one chosen on the bar, the book's difficulties for a Willpower roll are not built in. The Avatar box went: the Avatar is a Background (p. 87 lists it among them), so migration 29 put its text into the description of the Background row named *Awatar* (an existing one with no description, else a new row); a text over 5000 characters or a full table became a note. The *Foci: notes* box went too (the table holds the foci) and its text became a note. Nothing was dropped.

**Sheet version 6 (2026-12-09).** Taken from page images of the Polish 2nd-edition handbook (all on **p. 139**: that page and p. 81 carry no printed number, a table covers it, so they were counted from the pages beside them): the 20 archetypes of Nature and Demeanor, the 14 Backgrounds (spelled *Avatar*, as in the book; migration 30 renamed the rows *Awatar* that migration 29 wrote), the experience costs (new Ability 3, new Sphere 10, Willpower and Knowledges × current rating, Talents and Skills × 2, Attributes × 4, the Tradition's Sphere × 7, other Spheres × 8, Arete × 8; the Tradition's Sphere is the field *Tradition Sphere*) and the freebie costs (Attribute 5, Ability 2, Background 1, Arete 4, Willpower 1, Sphere 7, 1 point = 4 Quintessence), and the health table, which the sheet already matched (0, −1, −1, −2, −2, −5, unable to act; at the last level the roll bar warns and still rolls, a deliberate choice). The English names of the archetypes and Backgrounds are standard terms from memory, not from this book.

**The roll of magic** (template version 4, `MagicBuilder` in `sheet/rolls.tsx`). Only that every magical effect is a roll of Arete and that a Sphere is never rolled (p. 80) is from the book here; every number of the difficulty is a **field of the sheet** (`magic_*`, tab *Magic*, section *Magic roll rules*), so that the table can set them without a change of the code:

| What | In Erpegownik | Book |
|---|---|---|
| The pool is Arete | the *Magic* switch of the roll bar | p. 80 (Spheres are not rolled) |
| Difficulty = the highest Sphere used + 3 (coincidental) or + 4 (vulgar) | `magic_coincidental` (3), `magic_vulgar` (4) | **assumed** (the numbers of the later editions), page of the 2nd edition needed |
| A point of Quintessence lowers the difficulty by 1, at most 3 a roll; the sheet takes them off the line | `magic_quint_limit` (3) | **assumed**, page needed |
| Paradox: +1 after vulgar magic; after a botch of vulgar magic + the highest Sphere (offered with a button) | `magic_paradox_vulgar` (1), `magic_paradox_botch` (1 per dot) | **assumed**, page needed; 0 turns either off |
| A correction of the difficulty (−5 … +5) and the temporary conditions | the roll bar; the table `conditions` (a condition with *every roll* is on by itself, the others are chips) | the GM's ruling |
| A prop missing for a Sphere | a warning on the bar and *no focus* in the log; nothing is refused | the book's consequence not modelled, page needed |
| Difficulty above 10 | the roll goes at 10 and the bar says what it worked out at | **assumed**: the rule for more than 10 is the GM's |

**Willpower** (p. 81): a chip of the roll bar spends a point of `willpower_points` for one automatic success, in every roll of the sheet (traits and magic); the sheet takes the point off after the roll. That the ones of the roll cannot take that success away (so the roll is never a botch) is **an assumption**: p. 81 (read on 2026-12-09) says only that a spent point gives one automatic success, not whether a 1 can cancel it. Also on p. 81 and **not built**: an automatic success without a roll when the pool is at least the difficulty (the Storyteller's call), and a retry after a failure at +1 difficulty each time.

Also on the sheet and not from the book: *temporary dots* of an attribute (`temp`: a spell adds dots for a scene, they count as dice, not for the four dots of a specialty, and the limit of 5 is a safety limit; the spell itself is not modelled, page needed), the *usual attribute* of an ability (`defaultAttribute`, a convenience for the dice roller, chosen by the author of the sheet and easy to change in `templates/wod/mage.json`), Backgrounds rated in dots (0–5) with a description, free-text *Merits* and *Flaws* (a name and a description each, as many as wanted), the *Age* of the character, *experience* as earned / spent / available (`xp_total`, `xp_spent`, `xp_available`; migration 28 made the old single number the experience earned), *talismans* (name, Arete, Quintessence now and at most, effect), the uses of a Merit (`merit_uses`, boxes, with a button that clears them at the start of a new story), *History*, *Avatar* and *Goals* (values of the sheet, so an agent reads them through MCP, unlike the notes), and a tab of its own, *Sphere abilities*: nine small tabs, one for each Sphere, each with a box for its description (to paste from the handbook) and then a box for every dot the Sphere has (as many boxes as the rating; texts for dots above the rating are kept and come back when the Sphere is raised).

Assumptions: a 1 shown by a specialty re-roll cancels a success like any other 1 (the book does not say); the specialty re-rolls only the dice of the specialized trait (p. 88: "on the specialized trait"); the English names of the degrees are the standard terms; the limit of 30 dice per roll is a safety limit, not a rule. Not done yet: splitting a pool between actions, extended and resisted actions (pp. 81–82).

Not taken from the book: the English names (the book is Polish), the reading of "ST" on the sheet as *Stopień Trudności* (difficulty, the term of p. 83), and the limit of 20 for Quintessence and Paradox, which is the number of boxes counted on the ring printed on the sheet (the text does not state it).

### Mage: the creation wizard

The numbers are in the `creation` block of `templates/wod/mage.json`, the arithmetic in `packages/engine/src/magecreation.ts`. The steps: *Concept*, *Attributes*, *Abilities*, *Backgrounds*, *Spheres*, *Freebie points*.

| Rule or fact | In Erpegownik | Book |
|---|---|---|
| 7, 5 and 3 points for the three groups of Attributes, in an order the player chooses; every Attribute starts with one dot | `attributePoints`; a rank for each group, no two alike | p. 138 |
| 13, 9 and 5 points for Talents, Skills and Knowledges, in an order the player chooses | `abilityPoints` | p. 138 |
| No Ability above 3 dots at this step | `abilityMax` | pp. 86, 138; freebie points may raise it later |
| 7 points of Backgrounds | `backgroundPoints`; the 14 names of p. 139 or an own one | p. 138 |
| 5 points of Spheres and one dot more in the Sphere of the Tradition | `spherePoints`, `affinityDots`; the nine Traditions bring their Sphere (`traditions`), the Hollow Ones and magi outside the list pick one | pp. 87, 138 |
| 15 freebie points: Attribute 5, Ability 2, Background 1, Sphere 7, Arete 4, Willpower 1, 1 point for 4 Quintessence | `freebies` | p. 139 |
| Arete starts at 1, Willpower at 5, Quintessence at the rating of the Avatar | `mageValues` | pp. 87, 138 |
| No Sphere above Arete | the wizard does not finish until the Arete is bought or the Sphere lowered | p. 87 |
| No Sphere starts above 3 | `sphereMax`, with the freebie points too | p. 87 |
| An Arete above 3 at the start is advised against | a remark in the last step, not a limit (`areteAdvised`) | p. 87 |
| The four Essences | suggestions (`essences`); no rule depends on them | pp. 86, 138 |
| One prop for each Sphere | text boxes in the step *Spheres* | p. 87 |

The book does not say what happens to freebie points that are not spent. The sheet has no place for them, so the wizard says so and lets the player finish. The English names of the Traditions and Essences are standard terms, not from this book.

## Mroczny Graal: checked against the rulebook

Page numbers are those of the extended edition PDF (the printed page numbers equal the PDF's). The one-page character sheet of the game is the second source. The English names are standard terms, not from the book (the book is Polish).

| Rule or fact | In Erpegownik | Book |
|---|---|---|
| A test is a pool of one Test die (d6) and as many Archetype dice as the character has; the highest die decides | `rollGraal`, `readGraal` | p. 6 |
| A 1 is a Doom, and each 1 rolled in the test cancels the highest die | `dooms`, `cancelled` | p. 6; the example 6, 3, 5, 1 is a test in `graal.test.ts` |
| The results: 1 Doom, 2-4 Complication, 5 Lesser success, 6 Greater success | `graalOutcome` | the sheet; p. 6 (the names; p. 6 says "Wielki sukces", p. 9 and the sheet "Większy sukces", Erpegownik uses the latter) |
| Graal dice are any number of extra d6 added to the pool; a 1 on them cancels like any other 1 | `graal` in the request | p. 7; the example (1, 4, 5, 5 and Graal 1, 3 gives a Complication of 4) is a test |
| A Doom on a Graal die with no Greater success (6) in the test raises the Wind of Corruption by 1 | `windRises` | p. 7 (see the first assumption below) |
| The Wind of Corruption starts at 1; it rises by 1 when a character dies, a Graal die shows a Doom or the characters fail a mission, and falls by 1-3 when they finish a mission or defeat a significant enemy | the `wind` dots (`base` 1, 1-6), changed by hand | p. 8 |
| At the Wind of 6 a roll of 1 or 2 counts as a Doom | the option *windSix* of the roller; on the sheet it is on when the `wind` dots are at 6 | p. 8 (read from the page image: the numbers of the table are drawings the text layer lacks) |
| The Taint rises with the Wind, and does not fall when the Wind falls; it has levels up to 6 | `flaw_level` (1-6) and a text for every level | p. 8 |
| Wounds take Archetype dice away (a light wound one die of the chosen Archetype) | the dice left now, `<archetype>_now`: worked out as the dice given until a lower number is typed | p. 9 |
| Creation: six d6 shared between the Archetypes, by default no more than three in one | the Archetype fields (0-10, so that dice won are possible) and *Dice shared out* (`dice_total`), a plain total beside them; it is a counter, not a limit, because dice are added later (p. 17) | p. 14 |
| Five Archetypes: Knight, Hunter, Rogue, Priest, Sorcerer (*Rycerz, Łowca, Łotrzyk, Kapłan, Czarownik*) | the *Archetypes* section | p. 15; the sheet |
| The effects of the Wind by its value: 1 nothing beyond the usual gloom; 2-3 the powers of the Graal grow, Taint of the heroes up by 1; 4-5 night takes over from day, Taint up by 1, water and food run short, enemies get an extra die; 6 plants wither and streams dry up, a 1 or a 2 is a Doom, Taint goes to its highest level (6), enemies get an extra die | a line above the box of each level of the Wind (`wind_levels.effect.1` to `6`, in Erpegownik's own short words, not the book's); only the Doom at 6 is worked out (above); Taint and the extra die of enemies are for the table to apply | p. 8 (the table, read from the page image) |
| Development (an optional rule of the Polish edition): a Doom in a test ticks one box of experience, three boxes give one die to any Archetype | not built | p. 17 |
| Starting equipment: one item for each die given to an Archetype, from the lists of that Archetype | the wizard's step *Equipment*, only on the standard sheet; written to the free text of the equipment | p. 18 |
| Resisting the Winds (an optional rule of the Polish edition): instead of the Taint rising, the character rolls as many d6 as the new level of the Wind and takes a light wound for each 1 not made up by a 6 | not built | p. 25 |
| The Taint, level by level, of the six Taints (Beast, Undead, Demon, Deep One, Wraith, Avenger of Vengeance) | the text boxes of `flaw_levels`, typed by the player | pp. 16, 19-24 |

Assumptions and what is not in these pages:

- The Wind rule of p. 7 says the Wind rises when a Graal die shows a Doom and "w całym teście nie ma Wielkiego sukcesu (6) do zignorowania". Read as: no die of the whole test shows a 6. The book's example fits (no 6, the Wind rises); the case of a 6 on a die that is itself cancelled is not covered.
- That a test whose dice are all cancelled gives 1 (a Doom) is how the rule is played at the table; it is not printed on pp. 6-9.
- The limits of the roller (0-10 dice in each of the two parts, 30 in all) are Erpegownik's, not the book's.
- The Wind and the Taint levels have a text box each, with no rules of their own. The effects of p. 8 are printed above the boxes of the Wind; the book does not say whether the effect of a lower level goes on when the Wind is higher (for the Taint it does, p. 19), so the sheet shows each level's own line and applies nothing but the Doom at 6.
- The per-level texts of the six Taints (pp. 19-24) are not on the sheet: they are the book's prose and are not copied; the player writes what the Taint does in the boxes.

### Mroczny Graal: the creation wizard

The `creation` block of each sheet in `templates/graal/`, the arithmetic in `packages/engine/src/graalcreation.ts`. The steps: *Hero*, *Archetypes*, *Taint*, *Equipment*.

| Rule or fact | In Erpegownik | Book |
|---|---|---|
| Six d6 shared between the Archetypes, at most three in one; an Archetype may stay with none | `dice`, `perArchetype`; all six have to be given | p. 14 |
| The Taint is chosen or rolled with a d6; it starts at level 1 | `taints` in the order of the page (the book does not number them), a roll button, or an own Taint typed in | p. 16 |
| Playing without a Taint | the choice *No Taint*, marked as an optional rule | p. 25 |
| One item for each die of an Archetype, from the list of that Archetype | `archetypes[].items`; each item once | p. 18 |

The fan sheets use the same numbers with their own Archetypes. They have no list of equipment of their own, so the wizard skips the step *Equipment* there. That the six dice and the limit of three hold for them too is **an assumption**: the sheets print no creation rules.

### The fan sheets of Mroczny Graal

Six more sheets are offered after *Mroczny Graal* on the new-sheet screen: a universal one, a pirate one and four themed ones (Harry Potter, Star Wars, Pokémon, Ilvermorny). They are **fan-made sheets by hobbyists** who shared them on the Imaginarium Discord server, which translated the game into Polish; they are treated as fan translations, nobody here claims any right to the brands they use, and they are there so that a group can play privately in that setting. Erpegownik takes only the field names, the names of the Archetypes and the layout, no artwork, logos or crests. The Archetype names are the ones printed on the sheets; the English names are standard terms.

| What the printed sheet has | In Erpegownik | In the rulebook |
|---|---|---|
| The five Archetypes with a box for the dice and a diamond or box for the dice "now" | the same two fields per Archetype and a 🎲 on the second (the roll is the one of pp. 6-7); *Dice shared out* counts them | pp. 6, 9, 14 |
| No Wind of Corruption and no Taint (pirate, Pokémon, Ilvermorny) | no such fields; a roll of such a sheet never says that the Wind rises, and the rule of the Wind at 6 is not applied (the player said the table plays without it) | n/a |
| Taint 1-6 with a line for every level (universal, Harry Potter, Star Wars) | the same `flaw` fields as the standard sheet | pp. 8, 16, 19-24 |
| **Karma**: nine circles and a scale 1-6 (Harry Potter, Star Wars); three boxes (Ilvermorny) | boxes to tick (`dots`), with no rule attached | **not in the rulebook** (the whole text was searched); what it does is for the table to say |
| **Devil's luck** (three marks), **ship** (name, Hull, Crew, Sails, Guns, three lines, Hold), ship's log (pirate) | fields as printed, no rules | not in the rulebook |
| **States** with their effects on the Archetypes (Ilvermorny: Tired, Wounded ×2, Cursed ×2, Charmed, Rage, Jealous, Frightened, Dazed, Unconscious) | one circle (two for Wounded and Cursed, as on the sheet) for each, to the left of the name like on the sheet, the effect written beside it; nothing is worked out | not in the rulebook; a rule of the sheet's author |
| **Experience**: four boxes (pirate, Ilvermorny) | four boxes | the optional development rule (p. 17) counts three boxes for one die; these sheets have four |
| Six Pokémon slots with a type (Pokémon), a backpack and a Pokédex | a table with a row per Pokémon, with no limit: Pokémon (25% of the width), Type (25%) and a Description (50%, a text that grows and can be dragged taller), which the printed sheet has not; two text boxes | not in the rulebook |
| Five blank Archetype names and a titled tracker with six levels (universal) | a name field per Archetype (the name is the name of the roll in the log) and a tracker with a title, a level of 1-6 and a text for every level, not tied to the rolls | n/a |

The names of the States and their numbers are as printed on the sheet (the author's rules, not the rulebook's); where a printed number could not be read with certainty the sheet should be checked against the original.

## Tajemnice Pętli and Tajemnice Powodzi: checked against the books

The two Polish books (*Tajemnice Pętli*, *Tajemnice Powodzi*; Year Zero Engine). **The printed page numbers are the PDF page minus one in both books** (the PDF's page 78 carries the printed number 77); the numbers below are the printed ones, so they match the book on the table. L = the Loop book, F = the Flood book. The English names (Tales from the Loop, Things from the Flood, the Types, the Conditions, the Items of the Types) are standard terms or the project's own translation: the books are Polish. The lists of Items and the Types' key skills are names and numbers only; none of the book's prose is copied.

| Rule or fact | In Erpegownik | Book |
|---|---|---|
| The pool is the Attribute (1-5) plus the Skill (0-5) in six-sided dice, plus the bonus dice; without a Skill only the Attribute is rolled. Every 6 is a success, and one success is usually enough | `rollYearZero` (`yearzero.ts`), the roll bar of the sheet | L p. 80; F p. 84 |
| A Special Item adds two dice (other Items of the Flood 1-3, which the Game Master decides: the roll bar has a bonus stepper for those) | the *Special Item +2* chip and the bonus stepper | L p. 81; F p. 75 |
| Every Condition takes one die away (four: Upset, Scared, Tired, Hurt), never below one die; the fifth, Exhausted, makes every roll fail | the Condition boxes on the *State* tab; the pool is cut by the ticked ones; with *Exhausted* ticked the sheet does not roll | L p. 76; F p. 78 |
| A push (*forsowanie*): once, straight after a failure (and, to buy more Effects, after a success): tick a Condition and roll every die that is not a 6 again; a failed push still leaves Luck and Pride | `pushYearZero`; the roll bar asks which Condition to tick (or says the Kid is Exhausted when all four are ticked) | L p. 83; F pp. 86-87 |
| Luck (the Loop only): after a failed roll one Luck point rerolls the dice that are not a 6, with no Condition; one point per roll, also before or after a push | `luckYearZero`; offered only on a sheet that has a `luck` field (the server checks) | L pp. 81, 83 |
| Luck at the start is 15 minus the age, comes back at the start of every session, and falls for good with every year of age | the `luck` formula `15 - age`, `luck_now` follows it until a lower number is typed | L pp. 72, 81 |
| Pride (the Loop) once per Mystery, Shame (the Flood) once per Mystery and every Scar once, ever: an automatic success, before or after the roll, also after a success, for one more Effect | `boostYearZero`; ticks `pride_used`, `shame_used` and the *used* dot of a Scar on the sheet | L pp. 74, 81; F pp. 76, 85 |
| Creation: a Type, the age (Loop 10-15, Flood 14-19), the Attribute points (Loop as many as the age, Flood 14; at least 1 and at most 5 on each), 10 points over the skills (the Type's three key skills at most 3, the others at most 1), a Special Item, a Problem, a Motivation, Pride or Shame, Relations, an Anchor, a name, a description | `creation` block of the template, `creation.ts`, the wizard (`CreationWizard.tsx`) | L pp. 61, 72; F pp. 61, 74 |
| The Types: ten in the Loop book (pp. 62-71: eight of the original and two made for the Polish edition), twelve in the Flood book (pp. 62-73), each with three key skills and Special Items to choose from | `creation.types[]` of `loop.json` and `flood.json`, labels `creation.type.<id>` and `creation.item.<id>` | L pp. 62-71; F pp. 62-73 |
| Scars: every Exhaustion leaves a Scar; from the second one a die is rolled and the Teen is out of the game when the result is below the number of Scars | the table of Scars on the Flood sheet (text and a mark *used*); **the death roll is not built** | F p. 78 |

Not built, on purpose: the extra successes some NPCs need (L p. 83, F p. 86; the Game Master reads the successes), Complications and bought Effects (the sheet shows the number of successes, the table decides the rest), the Anchor and Relations as anything more than text, Experience and the end of a Mystery (L and F, the chapter on experience), the Flood's Hooks and Tensions as anything more than text (no rules for them were read), and the Mystery Land variant. The team dice rooms do not roll Year Zero.

## Vaesen: checked against the book

The Polish book (*Vaesen. Mityczne istoty*, Year Zero Engine). **The printed page numbers are the PDF page minus one** (as in the Loop and Flood books); the numbers below are the printed ones. The English names (Physique, Precision, Logic, Empathy, Agility, Close Combat, Force, Medicine, Ranged Combat, Stealth, Investigation, Learning, Vigilance, Inspiration, Manipulation, Insight, the Conditions Exhausted, Battered, Wounded, Angry, Frightened, Hopeless and Broken, Resources, Keepsake, Advantages, Gifts and Flaws, Facilities, Contacts, Staff) are standard terms: the book is Polish. Names and numbers only; none of the book's prose is copied. The pages were read from the PDF when the sheet was made; check any of them against the book before relying on it.

| Rule or fact | In Erpegownik | Book |
|---|---|---|
| Four Attributes (Physique, Precision, Logic, Empathy) and twelve skills, three under each Attribute; the pool is the Attribute plus the skill in six-sided dice, plus bonus dice; every 6 is a success | the `abilities` section of `templates/vaesen/character.json` (`pool: attribute` / `ability`, `defaultAttribute` on every skill), `rollYearZero` | pp. 20-21, 39 |
| Conditions come in two **kinds**: physical (Exhausted, Battered, Wounded) for Physique and Precision, mental (Angry, Frightened, Hopeless) for Logic and Empathy; each ticked Condition of the kind of the rolled Attribute takes one die away | the `conditions` key of the template (`kinds`), the roll bar counts the ones of the rolled Attribute's kind | pp. 24, 40 |
| A character with all three Conditions of a kind who takes the next one is *Broken* in that kind and cannot roll Attributes of it | one extra box per kind (`exhausted` of the kind); with it ticked the sheet does not roll | pp. 24, 40 |
| A push (*forsowanie*): once, straight after a roll, tick a Condition **of the kind of the Attribute** and roll every die that is not a 6 again; no Luck, Pride or Shame in this game | the roll bar asks for a box of the kind of the rolled Attribute (the server keeps the Attribute id of the roll) | p. 39 |
| Resources (*Zasobność*) and the Keeper-less Keepsake as one number and one text | `resources` (1-8, rolled as that many dice with no push, pp. 22 and 73) and `keepsake` | p. 22 |
| Relations, Motivation, Trauma and Dark Secret are text | text boxes on the *Character* tab | pp. 17-19 |
| An Advantage: once per session +2 dice to a test of the skill it supports, declared before the roll or when pushing; it is gone after the Mystery, and a new one may not support the same skill | the table `advantages` (text, skill, *Used*); the roll bar offers the unused ones of the chosen skill (or with none), adds 2 dice and ticks the row used | pp. 42-43, 25 |
| Gifts and Flaws come from critical injuries: a Flaw is a negative modifier to a skill (or a Fear test) that the GM triggers, a Gift extra dice to a skill once per session; each is physical or mental | the tables `gifts` and `flaws` (name, kind, skill, modifier, *Permanent*, description); the roll bar has a toggle for each one of the chosen skill | pp. 66-67 |
| The regeneration roll after the Mystery: physical with Physique + Precision dice, mental with Logic + Empathy; each success removes one Flaw or makes one Gift permanent, as the player picks; Flaws not picked stay for good, Gifts not picked are lost; Headquarters upgrades may allow a push or more dice; Conditions do not count | the button *Regeneration roll…* under the Flaws (template key `regeneration`, `settleRegeneration`): the roll is logged, no push, extra dice can be added; the picks are capped at the successes | p. 88 |
| Spending experience: 5 XP raise a skill by one step (at most 5) or buy a talent, any number of talents | the buttons *+ Skill* and *+ Talent* under `xp` from 5 XP (`advancement.spend`, `spendAdvancement`); a note in the roll log | p. 25 |
| Combat: one slow and one fast action a round; a melee attack on Close combat (Force unarmed), a ranged one on Ranged combat; dodge on Agility and parry on Close combat with a weapon or Force without, both reactions; each defending success removes one success of the attacker | the column *Skill* of `weapons`; the roll bar's *Combat action* (attack with a weapon, dodge, parry armed or unarmed); the window *Combat actions…* lists the typical slow and fast actions with their skills (names only) | pp. 58-61 |
| Development points of the party's Headquarters and its upgrades (Facilities, Discoveries, Contacts, Staff) | `templates/vaesen/headquarters.json`: four tables and a number of points | pp. 86-95 |
| The table *Modifiers from Resources*: dice for bartering and Capital by level | computed `living_mod` and `capital` (levels 1-8), and `capital_spent` for what was spent in the Mystery; the roll bar has a chip *Bartering* that adds `living_mod` to a Manipulation test | p. 73 |
| Availability of gear and weapons (1-5) matters when buying only | not on the sheet (template version 3 dropped the columns); gear has a column *Effect* instead | p. 73 |
| The standard of living by Resources: 1 destitute, 2 poor, 3 modest, 4 stable, 5 comfortable, 6 wealthy, 7 rich, 8 obscenely rich (English names are standard terms from memory) | computed `living_standard` (`format: name`); the die beside `living_mod` picks Empathy + Manipulation + the modifier as the player's side of an opposed test | p. 73 |
| Armour: light 2 points and −1 Agility, medium 4 and −2, heavy 6 and −3 | the hint of the field *Type* | pp. 73-74 |
| A character's experience points: after every session the GM asks eight questions (took part in the session, which always gives at least 1 XP; a confrontation with vaesen; identifying an unknown vaesen; the Dark Secret came into play; a risk to protect others; learning something new; expanding something at the headquarters; something remarkable), 1 XP for every "yes"; 5 XP raise a skill by one step (at most 5) or buy a talent | the field `xp` and the button *Questions after the Mystery…* (the `advancement` block of `character.json`): a window with the questions, *Accept* adds 1 XP per "yes"; the answers are not stored; spending them: see above | p. 25 |
| The headquarters' development points: after a Mystery the group answers seven questions together (a scene at the headquarters, a new kind of vaesen, a magical place, being the target of magic, occult books or important items brought back to the headquarters, important contacts, an unusually hard and heroic Mystery), 1 point for every "yes" | the field `points` and the same button on the Headquarters sheet (the `advancement` block of `headquarters.json`) | p. 87 |
| Cover and armour rolled as plain dice (the armour points, the cover rating; the cover table: furniture 3, wooden door 4, hill 5, building wall 6) | `armor_points` and `cover` with a roll button (plain dice, no push) | p. 74 |

Not built: the rolls of the Headquarters (the only one in the book is the Game Master's **secret** threat roll for an Upgrade, p. 86, and the app has no roll that only the Game Master sees: use the team dice or the free dice), healing times (pp. 71-72), buying gear against Capital by availability (the numbers sit on the sheet, the purchase is the player's) and rolling the armour against a hit as one action (the dice are there). The Headquarters is a separate sheet that a campaign shares: see [characters.md](characters.md).

### Vaesen: the creation wizard (done)

| Rule or fact | In Erpegownik | Book |
|---|---|---|
| The steps of making a character: archetype, age, name, Attributes, skills and Resources, talent, Motivation, Trauma, Dark Secret, Relations | the wizard: *Archetype*, *Age and Attributes*, *Skills and Resources*, *Story* (name, talent, the four texts) | p. 18 |
| Age groups and their points: Young (17-25) 15 for the Attributes and 10 for the skills; Mature (26-50) 14 and 12; Old (over 50) 13 and 14 | `creation.ages` of `templates/vaesen/character.json`; the points must be spent exactly | p. 18 |
| An Attribute is 2 at least and 4 at most at creation; the best Attribute of the archetype may be 5 | `attributeMin` 2, `attributeMax` 4, `bestAttributeMax` 5; the sheet keeps an Attribute between 2 and 5 | p. 20 |
| A skill is 2 at most at creation; the best skill of the archetype may be 3 | `skillMax` 2, `bestSkillMax` 3 | p. 21 |
| One talent of the three of the archetype | a choice in the last step; written as a row of the *Talents* table, with its description | pp. 21, 26-35 |
| Resources: the archetype gives a range; the game starts at the lowest, and every point of the skills raises it by one, up to the highest, only before play | a counter in the skills step; a point in Resources is a point less for the skills | p. 21, p. 22 |
| The ten archetypes and what each gives (best Attribute, best skill, talents, Resources) | `creation.archetypes`, one page each (see the table below) | pp. 26-35 |
| Resources are rolled in the preparation phase: as many dice as the value, every success buys gear | the dice on the **Resources** field of the sheet: that many six-sided dice, **no push, no Luck, no Pride** (`plain` in the roll request) | p. 73 (the raising of Resources before play: p. 22) |

| Archetype (PL) | Page | Best Attribute | Best skill | Talents | Resources |
|---|---|---|---|---|---|
| Ksiądz (Priest) | 26 | Empathy | Insight | Confessor, Absolution, Blessing | 4-6 |
| Myśliwa (Hunter) | 27 | Precision | Ranged Combat | Hawk Eye, Tracker, Herbalism | 2-4 |
| Oficer (Officer) | 28 | Precision | Ranged Combat | Gentleman, Tactical Sense, Battle-hardened | 3-7 |
| Pani doktór (Doctor) | 29 | Logic | Medicine | Field Medicine, Veteran, Aesculapius | 4-6 |
| Pisarka (Writer) | 30 | Empathy | Inspiration | Automatic Writing, Journalist's Trade, Word Magic | 2-5 |
| Powsinoga (Vagabond) | 31 | Physique | Manipulation | Wanderer, Like a Shadow, Suspicious | 1-3 |
| Prywatny detektyw (Private Detective) | 32 | Logic | Investigation | Elementary!, Quick Mind, Concentration | 2-5 |
| Sługa (Servant) | 33 | Physique | Force | Loyalty, Iron Fist, Toughness | 2-4 |
| Uczona (Academic) | 34 | Logic | Learning | Bookworm, Erudition, Lens and Eye | 4-6 |
| Wiedźma (Witch) | 35 | Precision | Stealth | Illusionism, Medium, Chill of Fear | 1-4 |

The names, the pages and the numbers were read from the page images of the book (the Polish names are the book's, the English ones are standard terms). The suggestions of Motivation, Trauma, Dark Secret, Relations and Equipment printed under each archetype are prose and are **not copied**: the wizard asks for the texts, the book (page of the archetype) has the suggestions. "Precision" is *Koordynacja* in the Polish book. Not built: the equipment of an archetype and the Keepsake roll. **Hints in the wizard:** a name of an Attribute, a skill, Resources and an age group has a bubble `?` with what it does (pp. 18-22), and each talent of the chosen archetype shows its effect under its name, in the project's own words from pp. 50-53 (general talents p. 54); the book's prose is not copied.

**Modifiers (pp. 73-74, done in the roll bar).** The book gives an item or a weapon a *modifier*: as many extra dice on the test it is used for (p. 74). The roll bar has a list *Gear or weapon* built from the rows of the *Gear* and *Weapons* tables that have a modifier above 0; choosing one adds those dice to the pool and puts its name in the log. A worn armour has a penalty that takes dice from Agility tests (p. 73): the number in `armor_penalty` is taken off the pool, and only when the Attribute rolled is Agility's (the roll bar shows *armour −n*). The pool is never smaller than one die. The table of what Resources give (p. 73) is on the sheet as `living_mod` and `capital`; the chip *Bartering* in the roll bar (visible for Manipulation) adds the modifier of the standard of living to the pool, a negative one takes dice away, and the log says so. **Not built:** buying gear by availability.


## OBSCURE: checked against the book

The Polish book (*OBSCURE*, a found-footage horror game), read from an OCR text. **The page numbers of pp. 6-9 can be off by one** (the OCR put the columns of a page in one stream, and the footer sits between the Energy Points and the Advantage rules); the rest is read from the footers. The English names (Energy Points, Fear Points, Effort Test, Observer, Advantage) are the project's own translation.

| Rule or fact | In Erpegownik | Book |
|---|---|---|
| An **Effort Test** is 2d6 against a Difficulty (ST) set by the Observer; the result has to be **higher** than the ST | `readObscure` / `rollObscure` in `packages/engine/src/obscure.ts`. "Higher" is the book's wording; a result equal to the ST is a **tie**: nothing happens and nothing is lost. The source is the authors' own handwritten note under *Atakowanie przeciwnika* on the combat page (the stylised page has it as a handwritten footnote that the OCR missed): when the result equals the opponent's PE, both of you miss. The same page says a lower result costs the missing points as PE; the Difficulty is the opponent's PE in a fight. The page number is not visible on the page image, so none is given here | pp. 6-7; combat page |
| The equipment tables: roll a d6 for the left and a d6 for the right column of each of the three tables (Devices and gear, Weapons and tools, Food), so six items for 3 × 2 | `obscureEquipmentRoll` (`creation.ts`) with the `roll` place of every item in the template (a test checks that all 36 results of every table give an item); the wizard has a button per table | p. 16 (the image of the page was supplied) |
| Supplies: every electronic device has d6 × 30 minutes of battery (a camera with a display and a Polaroid have 2d6 pictures instead); every firearm has d6 rounds; hand flares are d3; a pack of cigarettes holds d6; the spare batteries are d6 × 30 minutes | `supply` columns, `rollSupply`, `obscureSupplyDice`; rolled in the wizard for a picked item and from the card. The book does not say how many shots a flare pistol has, so it has no dice (the number is typed). Food and drink heal d3 PE plus the printed modifier. Only one character of a group can have a dog (roll again) | p. 16 |
| **Energy Points** (PE) are spent before the test, one d6 (an Energy Die) for each; only the **highest** Energy Die is added | the roll bar's stepper; the sheet takes the spent PE off the sheet by itself (the one place where a sheet changes on its own, because the PE are spent by the roll) | p. 6 |
| Fitting equipment gives **+1** to the result | the roll bar lists the gear of the sheet with +1 by default and a modifier of its own where the book gives one | p. 6 |
| When a test in a dangerous situation fails, the character loses PE (the shortfall is the usual cost, the Observer decides) | the log offers a button *Take off N PE*, which the player presses; nothing is taken off by itself | p. 6 |
| **Fear Points** (PL): every PL adds a d6 (a Fear Die) to every test; the **lowest** is added to the result; a **1** on any Fear Die is a **panic** | `fear` of the request, `panic` in the result; the roll is posted with the word PANIKA | p. 7 |
| A **Phobia** can make an experience worth 2 PL instead of 1 | a tooltip in the wizard; nothing is counted | p. 7 |
| **Advantage**: a third plain d6 on the test, the lowest die is dropped | a chip *Advantage* in the roll bar | pp. 8-9 |
| **Flashbacks**: one d3 at the start, the number for a session | the wizard rolls a d3; the sheet has three boxes | pp. 12, 15 |
| Creation: **6 + d6** Energy Points, which is also the maximum; a Phobia and a personal agenda; **6 items** of equipment, a scenario can give a ready list | the wizard (`creation` with `kind: "obscure"`, `obscureProblems`, `obscureValues`); at most 6 items, so that a scenario's own list works | pp. 14-15 |
| Suggested equipment (devices, weapons and tools, food and drink with their modifiers, e.g. a hip flask -2) | the lists of `creation.equipment`; **taken from an OCR text, so check the names and numbers against p. 16** | p. 16 |
| **Death of a character**: turn the card over; roll a d6: **1-3 a bad ghost, 4-6 a helpful one**; three actions, each used once, at any moment until the end of the game; the book also names three actions for each kind | the section *Umarłeś* (`when: dead`): `ghostFor`, the labels `ghost.<kind>.1-3` (own words) and six boxes; the actions of the other kind are shown too, greyed out | p. 21 |

What the app adds on top of the book (the project's own design):

- The back of the card **does not exist while the character lives**: there is no tab and nothing is drawn, and the print version leaves it out. This is a screen-level promise only; the texts are in the label files the browser loads, so it is no protection against someone who opens them.
- The die after death is rolled as a **plain `1d6` named "Roll after death"**, so the chat and the campaign's roll log show only `Total: 2`, never which kind of ghost it makes. The sheet itself says it to the player.
- Both kinds are on the card with a **switch of the active version**; the three boxes can be ticked only in the active one; the ticks of the other kind are kept. The switch also lets the player override the roll.
- **Going back to the living card** (*Take the death back*) forgets the ghost and its ticks; the next death is a new roll. Dying and going back both ask for confirmation.

Not built: the premade characters (pp. 18-19), a **roll for equipment** on p. 16 that the OCR left unreadable (the wizard picks or types instead; send the page image to add it), the Panic Table (p. 26), improving special skills (p. 22), recovery of PE by rest, and the equipment points of a campaign as a wizard step.

## Kepler: read from the author's material

Kepler is an independent system by its author (Kepler is a working name, so it may change). There is no book: the sources are the author's **creation text** (Markdown) and the **printed character sheet** (PDF, two pages), so there are **no page numbers** and the rules below are as the author wrote them. The Polish names are the author's; the English ones (Presence, Armed Combat, Willpower, the archetypes, the traits) are the project's own translation.

| Rule or fact | In Erpegownik | Source |
|---|---|---|
| Five basic skills start at level 3, four combat skills and ten advanced ones at level 2; every skill has six circles (0-6) | `dots` fields with `base` in `templates/kepler/character.json`; a level that stays at the printed one is not stored | the sheet |
| Six places for extra skills; the level printed in a place (3, 3, 2, 2, 1, 1) is the level of the skill written there. The extra skills the sheet lists are Biotech, Heavy Weapons, Cybernetics, Economics, Forgery, Physics, Riding, Archery, Navigation, Piloting, Space Piloting, Heavy Vehicles, Marine Vehicles and Law | fields `extra1_name`/`extra1` … `extra6_name`/`extra6`; the list is `creation.extraSkills` | the sheet (p. 2) and the creation text |
| Initiative is Perception + Agility; the Pain Threshold is 3 plus modifiers | `initiative` (computed), `pain_threshold` (`3 + pain_mod`, typed over when needed); `pain_mod` is written by the wizard from the traits | the sheet |
| The maximum Vitality is Endurance, the maximum Willpower is Will; the current Vitality is lost in play and Willpower is spent (on rerolls and on buying successes) | `vitality_max` (`endurance + vitality_mod`), `willpower_max` (`will`), and `vitality`, `willpower`, which follow their maximum until a value is typed; both maxima can be typed over | **project decision** |
| Every dot marked on the sheet is permanent and cannot be taken back, only more can be bought; the empty skills deliberately print different numbers of dots | `grow` on every `dots` field of the skills: the printed dots and the saved ones are fixed (a dot added during the current visit can still be taken back), there is no reset arrow, and a padlock above the skills (shut whenever the sheet is opened) blocks every change until it is opened | **project decision** |
| In the wizard an extra skill costs one point, whatever the number of dots printed in its place | `extraCost: 1` | **project decision** |
| Every character starts with three traits | `traitsAtStart: 3` | **project decision** |
| Experience: levels 1-4 cost 100 each, the fifth 200, the sixth 300; the fourth trait costs 200, the fifth 400, the sixth 600 | the tooltip of `xp_unspent`; nothing is spent automatically | the sheet (p. 2) |
| Creation in three steps: archetype, traits, free points | the wizard (`KeplerWizard.tsx`, `creation.ts` `kepler*`), with the equipment as a last step | the creation text |
| Six archetypes (Hustler, Medic, Technician, Pilot, Strongarm, Soldier); each raises four named skills by one level and has a starting kit. The Hustler takes the kit of any other archetype | `creation.archetypes`; labels `creation.archetype.<id>` (`.desc`, `.kit`) | the creation text |
| A skill of an archetype that has no line on the sheet is written into a free place of the player's choice | a place picker per skill in the wizard; no two skills share a place | the creation text |
| Four free points for any skills; no skill above level 4 at creation | `keplerProblems` (`points`, `level`); a skill the archetype raised counts | the creation text |
| Every character starts with 1000 credits, a space suit, a knife, one TraumaPack and a light pistol or a shotgun; the firearm is a poor 3D print: no Willpower in tests with it | wizard step *Equipment*, rows of the weapons table, the note in the *Info* column | the creation text |
| 35 traits; the ones marked "instead of trait X" exclude each other (Authority, Empathy, Wit; Surgeon, Chemist; Gunslinger, Cowboy; Ego, Shaman, Zen; Gladiator, Fencing Master, Knifeman; Commando, Sniper, Stormtrooper; the three Coprocessors; Tough, Inner Armour) | `creation.traits` with `group`; the wizard offers one per group; the effects are in the labels `creation.trait.<id>.desc`, **shortened, in the project's own words** | the creation text |
| The trait Tough raises the Pain Threshold and the Vitality by one, Giant raises the Vitality by two | `pain` and `vitality` on the trait: the wizard writes `pain_mod` and `vitality_mod`, the sheet adds them | the creation text |
| A standard test is a roll of six d10; a die showing the level of the skill or less is a success, a 1 counts as two successes | `kepler` roll (`kepler.ts`): `dice` 6 by default (1-10), the skill's level is the target; the face "0" is the value 10 and never a success | the sheet (p. 2, *Skrót Mechaniczny*) |
| Ordinary dice: a 1 counts twice. Strong dice: a 1 and a 2 count twice. Weak dice: a die cannot give two successes | `dieKind` `normal`, `strong`, `weak` (buttons on the roll bar) | the sheet (p. 2) |
| A single die may be rerolled, unless it shows 0 | a die of the log is a button; one reroll in a test; the server keeps the roll and checks it | the sheet (p. 2) |
| Every point of Willpower buys one more success, two at most in a test, never damage | the button *Buy a success*: the sheet crosses a point of Willpower out; two at most, checked by the server | the sheet (p. 2) |
| A quick attack rolls one die less (and one damage die less for melee), a full attack rolls six | the player sets the number of dice on the roll bar; nothing else of the attack rules is automatic | the sheet (p. 2) |

**My readings, not the author's words** (each one a line in `kepler.ts` and in the docs of the roll bar):

- **A die doubles only when it is a success.** The sheet says a 1 counts as two successes, and a 1 and a 2 on a strong die; Interpretation: a 2 against a skill of level 1 is not a success, so it does not double. A 1 against level 0 is not one either.
- **One reroll in a test.** The sheet says a single die may be rerolled; the traits "Reroll ..." give that right. One reroll is allowed in a test, and the sheet does not check that a trait gives it: the player knows.
- **The face "0" of the d10 is 10.** The rule says a die that shows 0 cannot be rerolled; 0 is a failure, as a 10 would be.
- **Buying a success is after the roll.** The sheet says Willpower buys a success in a test; it can be done after the dice are seen. The server counts the two at most; the point of Willpower is the player's to cross out, and the sheet does it from the button.

**Not built.** The roll of damage (the author does not say how damage dice are counted), a full attack, a quick attack, a dodge, a counter, disarming and the rest of the attack rules as such (the player sets the number of dice), the effects of traits on a roll (the rerolls, the two successes that a point of Willpower buys for Authority or Internal Arsenal, no Willpower with a firearm from the kit), the roll for Initiative, spending experience.

## Delta Green: checked against the starter

The source is the Polish starter **Delta Green: Dostęp ograniczony** (52 pages; the printed page is the PDF page minus one, the pages below are the printed ones) and the official Polish **Agent sheet** (*Karta Agenta*, the DD 315 form). The full rulebook (*Podręcznik Agenta*) was not supplied. The English names are the standard Delta Green terms, from memory: the Polish books do not have them.

| Rule or fact | In Erpegownik | Source |
|---|---|---|
| Six statistics: STR, CON, DEX, INT, POW, CHA, usually 3-18; a test of a statistic is rolled under the statistic ×5; a statistic below 9 or above 12 gets a distinguishing feature | number fields with `times: 5` (the product is shown and the 🎲 rolls against it), a text field `<id>_note` per statistic | p. 11 |
| HP = the average of STR and CON rounded up, WP = POW, SAN = POW × 5, Breaking Point = SAN − POW (example: STR 12, CON 13, POW 14 → 13 HP, 14 WP, 70 SAN, BP 56) | `hp_max`, `wp_max`, `san` (start value), `bp` (`pow * 4`); the current HP and WP follow their maximum until a number is typed | p. 16 |
| When SAN falls to the Breaking Point the Agent gains a disorder and a new BP is worked out (current SAN − POW) | `bp` is typed over by the player; the tooltip says how | pp. 11, 37 |
| The highest SAN is 99 minus Unnatural; therapy restores SAN up to POW × 5 | `san_max` = `99 - sk_unnatural` | p. 38 |
| Bonds start at CHA each; the number depends on the profession | the table `bonds` (name and score), filled in by hand | pp. 12, 17 |
| Three boxes each for Violence and Helplessness; marked on a loss without going insane, cleared on going insane; three marks = adapted (Violence: −1D6 CHA and as much from every Bond; Helplessness: −1D6 POW) | checkboxes `violence_1..3`, `helpless_1..3`; the word "adapted" after the boxes lights up when all three are ticked; nothing is changed automatically | pp. 12, 38 |
| 42 skills with their base values, as printed on the sheet; Art, Craft, Military Science, Pilot and Science are chosen fields; foreign languages and other skills are added | `skill` fields with `base`; `named` on the five; the table `extra_skills` | the sheet (p. 13) |
| A test: 1D100, at or under the value is a success; a success with the same number on both dice, or 01, is a critical success; a failure with the same number on both dice, or 00, is a critical failure | `percentileRules: "dg"`, `deltaGreenLevel` in `dice.ts` | p. 33 |
| The Handler may set a −20% or +20% modifier, −40% or +40% in exceptional cases | the modifier buttons of the roll bar (back to 0 after a roll); the value with the modifier is kept between 0 and 99 | p. 33 |
| A Luck test is a plain 50% roll | not on the sheet (not printed on it); the free dice roller does it | p. 33 |
| Tick the box of a skill when a test of it fails; after the session add 1D4 to every ticked skill and clear the boxes. Unnatural has no box | `mark` on every skill but `sk_unnatural`; the roll log offers the tick after a failure; the development panel rolls 1D4 per skill (never above 99) and clears the ticks | the sheet (p. 13) |
| Strength changes the damage of Unarmed Combat and Melee Weapons: −2 at STR 3-4, −1 at 5-8, +1 at 13-16, +2 at 17-18; the damage can fall to zero but not below | `damage_bonus` = `damage_mod(str)` (rule module `dg`); `MO` in the damage of a weapon is replaced by it. **The "not below zero" is not enforced** by the dice roller: the tooltip says so | p. 35 |
| Unarmed Combat does 1D4−1 | the fixed row of the weapons table, `1K4 − 1 + MO` | p. 35 |
| The weapons table: skill %, base range, damage, armor piercing, lethality %, kill radius, ammo | the table `weapons`; attack and damage rolls | the sheet (p. 14) |

**The creation wizard** (2026-12-09, pp. 16-19; numbers in the `creation` block of `templates/deltagreen/agent.json`, arithmetic in `packages/engine/src/deltagreen.ts`):

| Rule or fact | In Erpegownik | Page |
|---|---|---|
| Statistics come from one of three sets, each value given to one statistic: 13 13 12 12 11 11, 15 14 12 11 10 10, 17 14 13 10 10 8 | `arrays`; the step *Statistics* offers only the values still free | 16 |
| Six professions, each with its skills and values, some with a choice between two skills or a specialisation to name, and a list from which some more skills are chosen: Anthropologist or Historian (4 Bonds, choose 2), Computer Scientist or Engineer (3 Bonds, choose 4), Federal Agent (3 Bonds, choose 1), Physician (3 Bonds, choose 2), Scientist (4 Bonds, choose 3), Special Operator (2 Bonds, none) | `professions` (`skills`, `options`, `choose`, `bonds`); a professional value replaces the base value | 17-18 |
| A second Foreign Language, a second Science or Craft, or one that the sheet has no row for goes to the extra skills | rows of `extra_skills` with the kind (`kinds`, `languageKind`) in the prefix column | the sheet (p. 13) |
| Eight bonuses of +20% to any skills, none above 80%; what is left over goes to another skill | `bonus` (`count` 8, `points` 20, `cap` 80); **interpretation**: a click adds up to 20 and never past 80, the rest stays in a pool of 160 points to be given elsewhere; a new skill (a language) can be added and raised in this step; Unnatural is not excluded here, as the page does not exclude it | 18 |
| Each Bond starts at CHA; motivations are written down | the `bonds` table gets the names typed and CHA as the score | 17 |
| A veteran takes one past trauma from the table: brutal violence (Occult +10%, −5 SAN, −3 CHA and each Bond −3, adapted to Violence), captivity or imprisonment (Occult +10%, −5 SAN, −3 POW that does not lower SAN, adapted to Helplessness), hard experience (Occult +10%, −5 SAN, +10% to four skills other than Unnatural, one Bond goes), things man was not meant to know (Occult +20%, SAN reduced by POW, Unnatural +10%, a new Breaking Point, a disorder) | `traumas`; the Bonds take the CHA after the trauma; all three boxes of the adapted track are ticked; the disorder gets a line in `disorders` whose details the Handler sets. **Interpretation** (the page does not say it): SAN comes from POW before the trauma, the Breaking Point is the final SAN minus the final POW; the +10% of a hard experience is not held to 80% | 19 |

The wizard writes only the fields; nothing in the sheet changes. Pages in its texts are the printed ones. Not built in it: the distinguishing feature is offered but not required, and the age and the employer are free text.

**Not built.** A roll of Lethality (a percentile roll under the lethality %, with the damage of a failure being the sum of the two dice as d10s, p. 35), the rules of Sanity loss and protecting it with Willpower and a Bond (pp. 36-38), the knock-out and the CON test at 2 HP or less (p. 35). Pushing a roll and spending Luck are Call of Cthulhu rules and are switched off on this sheet.

## Iron Angels: checked against the handbook

Iron Angels is a published Polish role-playing game (with a free starter). The source is the Polish handbook *Iron Angels: Gra Fabularna* (PDF, January 2026, 77 pages; the PDF page numbers equal the printed ones). Also used: the published character sheet and vehicle sheet (July 2026, the source of the field layout) and the published tables of archetypes, specialisations and roles (August 2025 and undated). **When the handbook and a handout differ, the handbook wins** (a house rule). The Polish names are the book's; the English ones are standard terms. The descriptions in the labels are short paraphrases in the project's own words.

| Rule or fact | In Erpegownik | Page |
|---|---|---|
| Four Attributes (Strength, Dexterity, Intelligence, Empathy), three skills each, plus one Professional Skill that comes from the role | `templates/ironangels/character.json`, the sections `attr_*`; the professional skill is a slot per Attribute (`<str/dex/int/emp>_prof_name` + `_prof`) | 17, 36 |
| A test is a pool of d6: Attribute + skill + modifiers. A die gives successes by its result: 1-5 none, 6-7 one, 8-9 two, 10-11 three, 12 four | `ironangels.ts` (`iaSuccesses`, `rollIronAngels`), request kind `ironangels` in `dice.ts` | 36 |
| Power Dice: a test of a Strength or Dexterity skill adds that Attribute's Power Die (k8 or k10, decided by a coin at creation: heads k8, tails k10) | `power_str`, `power_dex`; `iaPool` | 26, 36 |
| Armour Die: in the Auron-7 a test of a skill marked with a helmet (Combat, Endurance, Impact, Agility, Marksmanship, Perception) adds a k10; Overheat makes it a k12 | the chips *W Auronie* (on by default) and *Overheat* on the roll bar; `armorSkills` | 32-33 |
| Marksmanship and Perception take the Armour Die only with the helmet's HoloCom active (interference, a removed helmet or no SkyLink switch it off) | the chip *HoloCom* (on by default); `holoComSkills` | 32 |
| Cortex: the Armour Die also for Assessment and Technology | `upg_cortex`, `cortexSkills` | 34 |
| A Charisma roll adds as many d6 as the Recognition Level (PR) | `recognitionSkills` | 26 |
| Two successes or more is a feat (*Wyczyn*): an extra effect | the word *Wyczyn* under the roll | 37 |
| A push rerolls the whole pool; it costs one physical damage (Strength and Dexterity skills) or one mental damage (Intelligence and Empathy). Talents Człowiek-demolka, Brawura, Bystrzacha and Psycholog allow a second push | the push button in the log ticks the damage on the sheet. Pushes are **not limited and not checked against the talents** (a house rule): every push of the same roll is numbered in the log (*Forsowanie nr 2*), so the GM sees how many there were | 37, 44 |
| The damage of an attack: the first success deals the weapon's Base Damage, every further success is a Critical Hit that adds the Base Damage once more, at most three | the weapon picked on the roll bar sends its Base Damage; the log shows *Obrażenia: 8 (Bazowe 2, 3 Trafienia Krytyczne)* or a miss (`iaAttackDamage`) | 44 |
| Determination Points (optional): two a session; one point is one automatic success or a narrative edge | `determination` (base 2, at most 10); the chip *Determinacja (n)* adds one success to the next roll and takes a point off | 28 |
| Experience: 1 XP for each *yes* to the ten questions after a session; a skill level costs 5 (one level at a time), a new skill 5, a talent 5; spent after eight hours of rest or between sessions | `xp`, `xp_spent`, `xp_left`; the costs are in the field hint | 40 |
| Sponsorship contracts: at most PR × 2 | `contracts_max`, the table `contracts` (sponsor, terms) | 26 |
| The Defence Roll: Armour Points as d6 plus a k10 (a k12 with Overheat); each success cancels one damage; never pushed | the button *Rzut Obrony* | 44 |
| Physical Resilience = Strength and Dexterity averaged, rounded up, + PR + 2; Mental Resilience = Intelligence and Empathy averaged, rounded up; talents Twardziel and Niezłomny add one each time, at most three times | `phys_res`, `ment_res` (formulas), `phys_res_bonus`, `ment_res_bonus` | 27 |
| Damage equal to Resilience: Overload (physical) and Breakdown (mental) | a warning on the roll bar | 45 |
| Critical Wounds and Psychological Traumas: reaching the Resilience is the Critical Threshold 0 (Physical Shock, Panic); every further damage is the next Wound or Trauma. The table: 0, 1-2, 3, 4, 5, 6 with the deadline of death and the consequences | `phys_crit`, `ment_crit`: the threshold read as **the number of damage past the Resilience** (see the open questions); a push past the Resilience raises it instead of ticking a box; the roll bar shows the row of the table (`iaCriticalRow`) | 45-47 |
| Talent Farciarz: on a Critical Wound or Trauma roll 3k6 and take the lowest as the threshold | the button *Farciarz (3k6)* while a threshold is shown: a `dice` roll with `unit: 'lowest'` | 38 |
| Creation path in 19 steps: PR 1-6; any age; at most 10 years of service; name; archetype and one Flaw (rolled or picked); specialisation and one of its three talents; role and its Professional Skill; turning point; relations (Buddy, Rival, Enemy, Authority); personal goal; the coin for the Power Dice; 14 points over the Attributes (2-4, the specialisation's Main Attribute up to 5); 13 points over the skills and the Professional Skill (the specialisation's three up to 4, the others up to 2, the Professional Skill at least 2); Resilience; Hyperdopamine Trigger; looks; personal data; weapons; the squad's name | the wizard `IronAngelsWizard.tsx` (nine steps in the book's order), `creation.ts` `ia*` | 20, 26-27 |
| The role's Professional Skill has at least 2 of the 13 points (p. 24 says it starts at 2) | `professionalMin` 2, `professionalMax` 4 (the cap of the other non-specialisation skills is 2, so 4, the specialisation cap, is a reading) | 24, 27 |
| The book's three roles (Anioł Śmierci, Łowca Zdrady, Gladiator) are for ranks 1-2; an own role is agreed with the GM | `roles[].maxPr` 2: the wizard offers them up to PR 2; *Własna rola* always | 24-25 |
| Ranks by PR: podporucznik, porucznik, kapitan, major, pułkownik, generał | `creation.rank.<1-6>`, written to `rank` | 29 |
| Auron-7: 7 Armour Points, 3 Energy Points, 10 GearPort slots; as many upgrades as PR: StormCharge, NanoCarbon (+1 Armour Point), PowerPack (+1 Energy, up to three times), CyberWizard, Cortex, Cargo (+3 GearPort) | `armor_max`, `energy_max`, `gearport_max` (formulas), `upg_*` | 26, 32-34 |
| Weapons and their GearPort (a grenade takes half a slot; the service pistol Shadow is carried outside the GearPort); weapons are picked freely before every mission | `creation.weapons`, `creation.gear` (the OWL drone for the combat technician only); the wizard checks the GearPort | 27, 48-53 |
| **Vehicles** (pp. 54-59; the vehicle sheet of July 2026 gives the fields: class/name, damage boxes, SQUAD, crew, Hull, armour, AI level x/y, PowerCore, mass, length, top speed, the weapon configuration with name, base damage, mod, range, traits) | `templates/ironangels/vehicle.json` (template `ironangels-vehicle`, block `ironangelsVehicle`); one vehicle per sheet, its kind (ironwing, transporter, other) a pick; *Szt.* (count) and *Pkt* (Hull points) are extra columns of the app, not on the paper | 54-59 |
| The AI level x/y: x is the d6 of every test the vehicle makes on its own (Autonomous), y the pilot's bonus dice in Assist; Manual is the pilot alone | `ai_auto`, `ai_assist`; the button *Test SI* rolls x d6 plus the weapon modifier; the bar tells the pilot what to add on their own sheet | 55, 59 |
| Armour: the d6 of the vehicle's defence test (fire, an explosion, a collision) | the button *Obrona pojazdu*: armour as d6, no Armour Die, never pushed | 55 |
| Damage up to the Hull makes the vehicle unusable | `hull_dmg` (boxes up to the Hull, at most 20); a warning on the bar | 55 |
| An autonomous vehicle acts on its own initiative card with 3 Action Points | a hint on the roll bar | 55 |
| Repairs: a Technology test, then an Agility test, each needing 1 success (combat technician) or 2 (anyone else), restore 1 Hull point; it takes as many hours as Hull points; a failed repair can be tried again with +3. A full repair is done in the docks | the buttons *Naprawa (1 pkt)* (one box of `hull_dmg` off) and *Dok* (all boxes and `ai_loss` cleared) | 56 |
| Flying and crashing: a crash deals k3 + 1 for every altitude zone to everyone inside; Agility successes reduce it; survivors take 3 mental damage | `altitude` (zones); the button *Katastrofa* rolls k3 + the zones as damage | 58 |
| Rockets are used up as they are fired | the button *Zużyj 1 szt.* lowers the *Szt.* of the picked weapon | 58-59 |
| Ramming: base damage = half the Hull, rounded up | `ram_damage` | 55 |
| A push of an AI test (Autonomous only; as often as wanted, numbered) rerolls the pool and costs no damage; one more d6 is rolled: 1 hallucinations, 2 critical error (a permanent loss of one AI level, −1/−1, until repaired), 3 glitch, 4-6 all right | strain `ai` in `ironangels.ts` (`complication`, `iaComplication`); the push button of the log; a 2 adds one to `ai_loss` on the sheet, and `ai_auto_now` / `ai_assist_now` are the digits minus it | 56 |
| Firing from a vehicle: Autonomous tests x plus the weapon modifier; Assist tests the operator's Marksmanship plus y plus the weapon modifier, **without the Armour Die even with an active HoloCom**; a rocket's Explosion counts once | the bar's hint | 59 |
| Weapon configuration: any weapons whose cost together is not above the Hull points; VORTEX and ANATHEMA 3, DRAGON and HELLSTORM 2, every rocket 1; rockets are limited to the pieces fitted. Example: a Goliat (Hull 15) with ANATHEMA, DRAGON, 4 NILFHEIM and 6 RED REDEMPTION | `creation.vehicleWeapons` (`cost`, `rocket`, `fits`), `iavPoints`, `iavProblems`; the bar sums the *Pkt* column and warns over the Hull | 58 |
| The vehicles table (crew, Hull, armour, AI, PowerCore, mass, length, speed) and the vehicle weapons table (damage, mod, range, compatible vehicles, traits) | `creation.models`, `creation.vehicleWeapons` | 58, 59 |
| A SQUAD starts with one Reaper ironwing and one Scorpion or Goliat | ★ in the wizard | 54 |

**Readings and house rules** (each one is a value of the template or a short piece of code):

1. **The Professional Skill at creation** is at least 2 (p. 27); the wizard allows up to 4.
2. **Roles:** the book's three roles are for PR 1-2; an own role agreed with the GM is always possible.
3. **Pushes** are not limited and not checked against the talents; the log numbers them and the GM decides.
4. **HoloCom:** a separate chip; Marksmanship and Perception lose the Armour Die without it (p. 32). Firing a vehicle weapon in Assist never adds it (p. 59).
5. **A critical error (p. 56)** says both "a permanent loss of one AI level (−1/−1)" and "a −1 to later Autonomous and Assist tests until repaired". Read as one effect: `ai_loss` takes one die off each digit and nothing more.
6. **More than one of the same cannon** on a vehicle is allowed within the Hull points (two crew members can each fire one).
7. **The Critical Threshold** is read as the number of damage past the Resilience (0 at the Resilience, then 1, 2, …); the other possible reading is a k6 roll for every Wound. Open until the GM decides.

**Where the handouts differ from the handbook** (the handbook's version is used): Mesjasz's flaw *Syndrom bohatera* (handouts: *Syndrom ocalałego*); Showtime! *once a session* is only in the handbook; *Urodzony z giwerą* includes energy weapons in the handbook.

**Not built yet:** the stabilisation and the Last Chance roll as a guided roll (pp. 46-47; they are ordinary Medicine and Endurance tests), healing over time, the movement of an autonomous vehicle in zones.

## Fallout 2D20: checked against the handbook

The source is the Polish core rulebook of the Fallout role-playing game (2nd printing; the page numbers are the printed ones, the PDF page is two higher) and the published four-page character sheet, human and robot, which is the source of the field layout. The Polish names are the book's; the English ones are standard terms from memory. The hints in the labels are short paraphrases in the project's own words.

| Rule or fact | In Erpegownik | Page |
|---|---|---|
| A test: 2d20 against attribute + skill (the target number); each die at or below it is a success; the test is passed with as many successes as the difficulty (0-5); the surplus is Action Points | `rollFallout` in `fallout.ts`, request kind `fallout`; the roll bar shows the target number | 13-14 |
| Up to three more d20 for Action Points | the stepper *Kości k20* (2-5) | 15-16 |
| A tag skill: a die at or below the skill's rank is a critical success, two successes; without a tag only a 1 is | `<skill>_spec`; `focus` in the request | 14 |
| A 20 is a complication; a circumstance can widen the range | the stepper *Komplikacja* (20, 19-20, ...) | 14 |
| Luck Points = Luck; one point rerolls one d20, or one to three Combat Dice; a die is rerolled once | click the dice in the log, then *Przerzuć za Szczęście*: the server rerolls them and the point leaves the sheet. *Przerzuć za darmo* is for rerolls that a perk gives | 20-21 |
| Luck instead of the attribute for a point (*Czysty fart*) | the chip *Szczęście zamiast atrybutu* | 20 |
| Combat Dice: 1 and 2 give their number, 3 and 4 nothing, 5 and 6 one and an Effect | `falloutDie`; the log counts the damage and the Effects | 29 |
| More damage: melee and thrown attacks +1 Combat Die per Action Point, at most three; ranged ones +1 per extra shot, up to the rate of fire | the stepper next to the damage button, with the limit of the picked weapon | 29 |
| Bonus Combat Dice in melee from Strength (7-8: 1, 9-10: 2, 11 and more: 3), unarmed and melee weapons only | `melee_dice` (formula), added by the bar | 49 |
| Hit locations on a d20: head 1-2, torso 3-8, arms 9-11 and 12-14, legs 15-17 and 18-20; a robot has its own names for the same numbers | the chip *Lokalizacja*; `locations: human` or `robot` | 28, 56 |
| Defence 1, or 2 with Agility 9 and more; Initiative = Perception + Agility; Health = Endurance + Luck, and one more for every level above the first | `defence`, `initiative`, `hp_max` | 48-49 |
| Radiation damage lowers the maximum Health until it is healed | `rad`; `hp_now` starts at the maximum less the radiation | 31 |
| Carry weight 150 + 10 × Strength pounds (a robot 150); over it Strength and Agility tests are harder by 1 and Initiative is lower by 1, and by one more for every 50 lb; with twice the carry weight Initiative is 0 | `carry_max`, `load` (weapons and gear), `overload`; the bar adds the steps to the difficulty | 48, 56 |
| Experience to the next level | `xp_next` | 50 |
| Resistances per hit location; clothes and armour do not add up, the higher one counts | the wizard writes the higher value of each kind | 124-132, 146 |
| Creation: origin; 5 points over attributes that start at 5 (4 gives a point back, 10 is the most) or a ready set 6-6-6-6-6-5-5, 8-7-6-6-5-4-4, 9-8-5-5-5-4-4; three tag skills at rank 2; 9 + Intelligence points, no skill over 3; one perk; equipment | `FalloutWizard.tsx`, `falloutcreation.ts`, the `creation` block | 51-81 |
| Origins: Ghoul, Vault Dweller, Vault Ghoul (with the GM's consent), Brotherhood Initiate, Survivor (two traits, or one and a second perk), Super Mutant; on the robot sheet Mister Handy | `creation.origins`, `creation.traits` | 52-58 |
| Perks and their requirements; only those open at level 1 are offered | `creation.perks` (74 for a human) | 60-74 |
| Starting kits, the choices in them and the amounts in Combat Dice | `creation.kits`; one button rolls all amounts | 76-79 |
| What every tag skill brings, and the table of 20 trinkets | `creation.specGear`, `creation.trinkets` | 80 |
| Weapons, their damage, effects, qualities, range and weight | `creation.items` | 95-120 |

**Readings and house rules:**

1. **Overload** is 1 from the first pound over the carry weight and goes up at every full 50 lb over it (so 50 lb over is 2). With twice the carry weight the book fails Strength and Agility tests outright; the bar does not block the roll.
2. **The weight of robot modifications** (sensors −5, heater −10) is read as a change of the carry weight. The tools built into a robot's arms weigh nothing, and each weapon arm starts with 20 shots.
3. **A super mutant** starts from 7 in Strength and Endurance and may lower them like anybody else; both can reach 12.
4. **The third arm** of the nurse and the nanny can be any accessory of the kits.
5. **Things under a pound** count as weightless.
6. **The wizard makes a character of level 1.** Starting at a higher level (p. 81) is done by hand on the sheet.
7. **What a trader sells and the food found at random** (the tables of pp. 200-207) are rolled at the table; the sheet gets a line that says so.
8. **Perks are not added to the rolls by themselves.** Those that change a fixed number (Health, carry weight, resistances) are worked in by the wizard; a widened complication range or a free reroll is set on the bar.

**Not built:** spending experience as a guided step, the penalties of injuries, hunger and tiredness, power armour, settlements.

## How the dice were checked

Before the dice code was written, the dice bot of the group (`ganz-graf-dice-roller`) was audited. It takes its numbers from Python's `random` module (a Mersenne Twister seeded by the operating system), never seeds it by hand, and makes every die with `randint`, which discards the draws that would favour small results instead of folding them with a modulo. It was run on a million rolls per test: d2 to d1000, sums of two dice, pairs of consecutive rolls, exploding dice, the wild magic table without repeats. Every chi-square check passed (27 of 27), and twelve fresh starts gave twelve different sequences. The limits on the number of dice and of re-rolls hold too. One thing is not ideal and was not copied: a Mersenne Twister is not a cryptographic generator.

Erpegownik uses the same method on a stronger source: `crypto.getRandomValues` (the operating system's generator, in the browser and on the server), with rejection sampling ([packages/engine/src/dice.ts](../../packages/engine/src/dice.ts)). The tests ([dice.test.ts](../../packages/engine/test/dice.test.ts)) check, on the real generator: the rejection itself with a scripted source; uniformity of d2…d1000; independence of consecutive rolls; the distribution of the percentile roll and the 75% and 25% chances that a bonus or a penalty die gives for a value of 50; the binomial shape of a pool and the mean of specialty re-rolls. A control test shows that the same check does catch a generator that folds a byte with a modulo. Because the tests use real randomness, their threshold is p > 10⁻⁶ (a false alarm about once in a million runs); a bias of even a fraction of a percent is far below it. This is a statistical check, not a certificate.
