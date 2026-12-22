import { z } from 'zod';
import { TEST_KINDS } from './dice';

const ident = z.string().regex(/^[a-z][a-z0-9_]*$/, 'id must be lower_snake_case');
const formula = z.string().min(1);
/** Fields with the same `group` that follow each other are drawn together in one box. */
const group = ident.optional();
/** What a roll made with the button of the field is (Keeper's Book pp. 96, 110): decides what can be done after a failure. Default `skill`. */
const testKind = z.enum(TEST_KINDS).optional();

/** `defaultFrom: "account_name"`: what the field shows until the user types something is the name of the account ("Player"). */
/**
 * `mark: true` puts a tick box in the line of the label, at its right end (label `<id>.mark`, stored under `<id>_used`): "used in this Mystery"
 * next to a Pride or a Shame.
 */
const textField = z.object({
  type: z.literal('text'),
  id: ident,
  group,
  defaultFrom: z.literal('account_name').optional(),
  mark: z.boolean().optional(),
  /** Names offered while typing (a list of `suggestions` of the template); any other text is still taken. */
  suggest: ident.optional(),
  /**
   * The same value as another text field of the sheet, shown in a second place (Mage: the name of the Nature above its description and in the
   * details). Nothing is stored under this field's own id: reading and writing go to the other field.
   */
  mirror: ident.optional(),
  /** A pick from a short list instead of free text: the value is one of these ids (labels `<id>.<option>`), or empty. */
  options: z.array(ident).min(1).optional(),
});
const textareaField = z.object({
  type: z.literal('textarea'),
  id: ident,
  group,
  rows: z.number().int().positive().optional(),
  mark: z.boolean().optional(),
  /** In a section of the grid layout the text takes the whole row, under the short fields. */
  wide: z.boolean().optional(),
});
const checkboxField = z.object({
  type: z.literal('checkbox'),
  id: ident,
  group,
  /** In a section of the grid layout a box with a long label takes the whole row instead of being wrapped into one column. */
  wide: z.boolean().optional(),
});

/** Number typed by the user. Optional `formula`/`base` give a default that the user can override. */
const numberField = z.object({
  type: z.literal('number'),
  id: ident,
  group,
  min: z.number().optional(),
  max: z.number().optional(),
  formula: formula.optional(),
  base: z.number().optional(),
  thresholds: z.boolean().optional(),
  /**
   * The test of this number is rolled against the number times this (Delta Green: a statistic ×5, starter p. 11): the product is shown next to the
   * input and the roll button uses it. Nothing is stored for it.
   */
  times: z.number().int().min(2).max(10).optional(),
  /** A button next to the field rolls a percentile test against its value (needs `roll: "percentile"` on the template); on a `roll: "graal"` template it is an Archetype and rolls a Graal test. */
  roll: z.boolean().optional(),
  test: testKind,
  /** Can be picked as a part of a dice pool (a `roll: "yearzero"` sheet that keeps its Attributes and skills as numbers). */
  pool: z.enum(['attribute', 'ability', 'single']).optional(),
  /** The Attribute that usually goes with this skill (a click on its name picks both in the roll bar). */
  defaultAttribute: ident.optional(),
});

/** A skill: like a number field, but shown as name | base | value | 1/2 | 1/5. */
const skillField = z.object({
  type: z.literal('skill'),
  id: ident,
  group,
  base: z.number().optional(),
  formula: formula.optional(),
  roll: z.boolean().optional(),
  test: testKind,
  /**
   * A tick box "used with success" next to the skill, for the development phase (Keeper's Book pp. 105-106).
   * The tick is stored in the values under `<id>_used`.
   */
  mark: z.boolean().optional(),
  /** A small text field next to the name for what the skill is about ("Language (Other)": which one). Stored under `<id>_name`. */
  named: z.boolean().optional(),
});

/**
 * A trait rated in dots (or boxes): clickable, from `min` (default 0) to `max` (default 5).
 * Like `number`, the value is the typed one, else `formula`, else `base`.
 */
const dotsField = z.object({
  type: z.literal('dots'),
  id: ident,
  group,
  max: z.number().int().positive().optional(),
  /** The number of boxes is the value of this other field of the sheet (OBSCURE: Energy Points are as many as the maximum), never more than `max`; `max` is shown while that field is empty. */
  maxFrom: ident.optional(),
  min: z.number().int().min(0).optional(),
  base: z.number().optional(),
  formula: formula.optional(),
  shape: z.enum(['dot', 'box']).optional(),
  /** Can be picked as a part of a dice pool (needs `roll: "pool"` on the template); `single`: a trait rolled on its own, never with an ability (Mage: Arete, Willpower). */
  pool: z.enum(['attribute', 'ability', 'single']).optional(),
  /**
   * The attribute that usually goes with this ability (a `pool: "attribute"` field): clicking the ability picks both in
   * the dice roller. A convenience of the sheet, not a rule: the player can change the attribute afterwards.
   */
  defaultAttribute: ident.optional(),
  /**
   * Extra dots that last for a scene (a spell that adds dots to an attribute). Stored under `<id>_temp`, they count as dots in
   * a dice pool but are not part of the rating itself.
   */
  temp: z.boolean().optional(),
  /** The dots only go up: the printed ones (`base`) and the ones already saved cannot be taken back, the player can only buy more (Kepler). A dot added during the current visit can still be taken back. */
  grow: z.boolean().optional(),
  /** A dice button next to the name rolls a Kepler pool against the level of this skill (needs `roll: "kepler"` on the template). */
  roll: z.boolean().optional(),
  /** The dots stand to the left of the name, like the circles of a State on a printed sheet (default: at the right edge). */
  markFirst: z.boolean().optional(),
});

/**
 * Two values on one line of `max` boxes: `id` fills it from the left, `other` from the right, and together they never
 * take more than the line (Mage: Quintessence and Paradox). Both are stored as numbers, under their own ids.
 */
const tugField = z.object({
  type: z.literal('tug'),
  id: ident,
  other: ident,
  group,
  max: z.number().int().positive().max(40).default(20),
});

/**
 * A text for every dot another `dots` field has now (Mage: what each dot of a Sphere allows): as many boxes as the rating
 * (`of`), at most `max`. Stored as a list of texts under `id`; a text above the current rating is kept, only not shown.
 */
const levelsField = z.object({
  type: z.literal('levels'),
  id: ident,
  of: ident,
  group,
  max: z.number().int().positive().max(10),
});

/**
 * OBSCURE: the death of a character and what comes after it (Polish edition p. 21; the back of the printed card). Two parts, both with an id of their own:
 * - `part: "switch"`: the flag that the character is dead, stored as `true`. It draws the button that marks the death (asking first) and, once dead, the
 *   button that brings the character back to the living card (asking first, and forgetting the ghost: dying again is a new ghost).
 * - `part: "ghost"` (`of` = the id of the switch): the back of the card. It exists only for a dead character and is meant to sit in a section with
 *   `when` = the switch, so the living card cannot be used to look at it. The die rolled after death (1-3 a bad ghost, 4-6 a helpful one) sets
 *   the active kind, stored as the text `bad` or `helpful` under the field's id; both kinds are shown, a switch changes the active one, and the three
 *   actions of a kind can be ticked only while that kind is active (`<id>_<kind>_<1..3>`, see `ghostKey`). Labels: `ghost.<kind>`, `ghost.<kind>.<1..3>`.
 */
const afterlifeField = z.object({
  type: z.literal('afterlife'),
  id: ident,
  group,
  part: z.enum(['switch', 'ghost']),
  of: ident.optional(),
});

/**
 * A track of health levels (World of Darkness): `levels` boxes, each empty or marked with one of three kinds of damage, in the order
 * bashing `/`, lethal `X`, aggravated `*` (a click goes round them). Stored as a list of numbers 0-3 under `id`, one per box; formulas see
 * the field as the number of the deepest box that is marked (0 when none), so that a wound penalty can be a formula. Labels:
 * `<id>.level.<1..levels>` (the name of a level) and `<id>.state.<1..3>` (the kinds of damage).
 */
const healthField = z.object({
  type: z.literal('health'),
  id: ident,
  group,
  levels: z.number().int().min(1).max(15).default(7),
});

/** Read-only derived value. */
const computedField = z.object({
  type: z.literal('computed'),
  id: ident,
  group,
  formula,
  /** `name`: the whole number is shown as the label `<id>.<n>` (Vaesen's standard of living from Resources). */
  format: z.enum(['number', 'dice', 'name']).optional(),
  thresholds: z.boolean().optional(),
  /** A button next to the value rolls a percentile test against it (like on `number`). */
  roll: z.boolean().optional(),
  test: testKind,
  /**
   * Year Zero: a button beside the value rolls `attribute` + `skill` + this value as the player's side of an opposed test (Vaesen p. 73: bartering is
   * Manipulation with the modifier of the standard of living; the other side is rolled by the game master). Label `<id>.opposed`.
   */
  opposed: z.object({ attribute: ident, skill: ident }).optional(),
});

/** A few dice of one size, written `2d6` (a supply of a character's equipment is rolled with them). */
export const supplyDice = z.string().regex(/^[1-4]d([2-9]|1[0-9]|20)$/);

/** What every column has: its id and, optionally, its share of the width of the table in per cent (give it to all of them). */
const col = { id: ident, width: z.number().int().min(5).max(95).optional() };

const tableColumn = z.discriminatedUnion('type', [
  /** `suggest`: names offered while typing (a list of `suggestions` of the template). */
  z.object({ type: z.literal('text'), ...col, suggest: ident.optional() }),
  z.object({
    type: z.literal('number'),
    ...col,
    formula: formula.optional(),
    /** The value comes from the field picked in this `select` column of the same row, unless a number is typed. */
    from: ident.optional(),
    /** The lowest and the highest number the column takes (default 0 and 9999): OBSCURE's modifiers go below zero (a flask is -2). */
    min: z.number().optional(),
    max: z.number().optional(),
    /** `left`: the column is aligned like text (Vaesen's Modifier and Availability); numbers are centred by default. */
    align: z.literal('left').optional(),
  }),
  /** A pick from a list of fields of the sheet (their labels are the choices); stores the id of the field. */
  z.object({
    type: z.literal('select'),
    ...col,
    options: z.array(ident).min(1),
    /** Id of a table with `skills`: its rows (the extra skills the player added) are offered as well, stored as `<table>:<row id>`. */
    plus: ident.optional(),
  }),
  /** A pick from a short list of kinds; the labels are `<table>.<column>.<option>`. */
  z.object({ type: z.literal('choice'), ...col, options: z.array(ident).min(1) }),
  z.object({ type: z.literal('computed'), ...col, formula }),
  /** Rated in dots, like a `dots` field (a background of a mage and how high it is). */
  z.object({ type: z.literal('dots'), ...col, max: z.number().int().positive().max(10).optional() }),
  /**
   * A supply that is counted out in boxes (OBSCURE: the shots of a camera, the half hours of a battery, flares): the cell is how many boxes there are (typed, or
   * rolled with `dice`), the ones that are used are kept in the row as `<column>_used`, and the dice the row was rolled with as `<column>_dice`.
   */
  z.object({
    type: z.literal('supply'),
    ...col,
    max: z.number().int().positive().max(12).optional(),
    dice: supplyDice.optional(),
    /** A button under the table clears what is used in every row (the uses of a Merit, back at the start of a new story); label `<table>.<column>.reset`. */
    reset: z.boolean().optional(),
  }),
  /** A tick box (stored as 1, like a dots column of one): a Scar that was used. */
  z.object({ type: z.literal('checkbox'), ...col }),
  /** A longer text for the row: shown under the row, as wide as the table, or, with `inline`, as a cell of the row that can be stretched downwards. */
  z.object({ type: z.literal('textarea'), ...col, inline: z.boolean().optional() }),
]);

/** A row that exists in every card and is not editable (e.g. "Unarmed" in the weapons table). */
const fixedRow = z.object({
  id: ident,
  cells: z.record(z.string(), z.object({ formula: formula.optional(), textKey: z.string().optional() })),
});

const tableField = z.object({
  type: z.literal('table'),
  id: ident,
  group,
  columns: z.array(tableColumn).min(1),
  fixedRows: z.array(fixedRow).optional(),
  /** Every row gets an id of its own (stored as `_id`), so that other fields can point at it. */
  rowIds: z.boolean().optional(),
  /**
   * A table of extra skills: a `choice` column with the kind ("Fighting"), the name ("Whip"), the base and the typed value.
   * Every row gets a 🎲, and the rows of the kinds in `combat` (and those with no kind) can be picked as the skill of a weapon.
   */
  skills: z
    .object({ prefix: ident, name: ident, base: ident, value: ident, combat: z.array(ident) })
    .optional(),
  /**
   * A table of weapons: which columns hold the name, the attack skill value, the damage (dice written as text, e.g.
   * `1K3 + MO`) and the malfunction number. Every row gets an attack button and a damage button.
   */
  rolls: z
    .object({
      name: ident,
      attack: ident,
      damage: ident,
      malfunction: ident.optional(),
    })
    .optional(),
});

export const fieldSchema = z.discriminatedUnion('type', [
  textField,
  textareaField,
  checkboxField,
  numberField,
  skillField,
  dotsField,
  computedField,
  tugField,
  levelsField,
  afterlifeField,
  healthField,
  tableField,
]);

export const sectionSchema = z.object({
  id: ident,
  /** Sections with the same `tab` are shown together on one tab; without it the section is its own tab. */
  tab: ident.optional(),
  /** Shown next to the section before it on a wide screen (Attributes and skills with the Conditions); below it on a narrow one. */
  beside: z.boolean().optional(),
  /** Kept in the left column of the sheet on every tab, under the picture and the name (docs/agent/design-system.md): what changes during play. */
  side: z.boolean().optional(),
  /** The part of a paper sheet the section belongs to (Delta Green's "Statistical profile"): following sections with the same band are drawn
   * together under its label `band.<id>`. */
  band: ident.optional(),
  /** The section (and the tab it makes) exists only while this switch field of the card is on: the back of an OBSCURE card, once the character is dead. */
  when: ident.optional(),
  /** The people of the same campaign or session, who are not the game master, may read this section of the card (the basics: who the character is). Nothing else of the card is shown to them. */
  public: z.boolean().optional(),
  /** The fields stand one under another in a single column, however wide the page is (a row of boxes that has to stay in one line). */
  single: z.boolean().optional(),
  /** `tabs`: every `group` of the section is a small tab of its own (the nine Spheres of a mage, each with its texts). */
  /** `ratings`: every `group` is one row of a list, sorted by name: a number, its tick box and its worked-out value (the skills of Fallout). */
  layout: z.enum(['grid', 'skills', 'stack', 'tabs', 'ratings']).default('grid'),
  fields: z.array(fieldSchema).min(1),
});

/**
 * The creation wizard of a sheet in the Year Zero engine (Tajemnice Pętli, Tajemnice Powodzi, printed p. 61 of both books): pick a Type
 * (three key skills, three Special Items to choose from), an age, spread points over the Attributes and the skills, then fill in the
 * short texts. Only names, numbers and page numbers are data here; the texts of the Types are the book's and are not copied.
 * Labels: `creation.type.<type id>` and `creation.item.<item id>`.
 */
export const creationSchema = z.object({
  kind: z.literal('yearzero'),
  /** The sheet's fields the wizard writes the picked Type, the age and the Item to. */
  fields: z.object({ name: ident, type: ident, age: ident, item: ident }),
  age: z.object({ min: z.number().int().positive(), max: z.number().int().positive() }),
  /** Points to spread over the Attributes: `age` (the Loop) or a fixed number (the Flood). */
  attributePoints: z.union([z.literal('age'), z.number().int().positive()]),
  attributeMin: z.number().int().min(0),
  attributeMax: z.number().int().positive(),
  skillPoints: z.number().int().positive(),
  keySkillMax: z.number().int().positive(),
  otherSkillMax: z.number().int().min(0),
  /** Printed page of the book where the creation is described. */
  page: z.number().int().positive(),
  /** Text fields shown on the last step, in this order. */
  text: z.array(ident),
  types: z
    .array(
      z.object({
        id: ident,
        page: z.number().int().positive(),
        keySkills: z.array(ident).length(3),
        items: z.array(ident).min(1),
      }),
    )
    .min(1),
});
export type Creation = z.output<typeof creationSchema>;

/**
 * The creation wizard of a sheet built on archetypes and age groups (Vaesen. Mityczne istoty, printed pp. 17-35): pick an archetype (its best
 * Attribute and best skill, three talents to choose one from, a range of Resources), an age group (points for the Attributes and for the
 * skills), spread the points, then fill in the short texts. Only names, numbers and page numbers are data here.
 * Labels: `creation.archetype.<id>`, `creation.age.<id>` and `creation.talent.<id>`.
 */
export const archetypeCreationSchema = z.object({
  kind: z.literal('archetype'),
  /** The sheet's fields the wizard writes the picked archetype, the age group, the name, the talent and the Resources to. */
  fields: z.object({ name: ident, archetype: ident, age: ident, talent: ident, resources: ident }),
  /** Printed page of the table of the age groups. */
  page: z.number().int().positive(),
  ages: z.array(z.object({ id: ident, attributePoints: z.number().int().positive(), skillPoints: z.number().int().positive() })).min(1),
  attributeMin: z.number().int().min(0),
  attributeMax: z.number().int().positive(),
  /** The Attribute that is the best of the archetype can go one higher. */
  bestAttributeMax: z.number().int().positive(),
  skillMax: z.number().int().positive(),
  bestSkillMax: z.number().int().positive(),
  /** Text fields shown on the last step, in this order. */
  text: z.array(ident),
  archetypes: z
    .array(
      z.object({
        id: ident,
        page: z.number().int().positive(),
        bestAttribute: ident,
        bestSkill: ident,
        talents: z.array(ident).min(1),
        /** Resources at the start (the lowest) and the highest the archetype allows; skill points raise it one by one (p. 22). */
        resources: z.object({ min: z.number().int().min(0), max: z.number().int().positive() }),
      }),
    )
    .min(1),
});
export type ArchetypeCreation = z.output<typeof archetypeCreationSchema>;
/**
 * The creation wizard of OBSCURE (Polish edition, printed pp. 15-16): name, short history, occupation, a Phobia and an agenda; one die for the number of
 * flashbacks per session; the Energy Points (a fixed number plus one die, and that is also the maximum); the equipment. Only names, numbers and page
 * numbers are data here. Labels: `creation.eq.<item id>`.
 */
export const obscureCreationSchema = z.object({
  kind: z.literal('obscure'),
  /** The sheet's fields the wizard writes to. */
  fields: z.object({ name: ident, occupation: ident, age: ident, phobia: ident, background: ident, pe: ident, peMax: ident, flashbacks: ident }),
  /** Printed page where the creation is described. */
  page: z.number().int().positive(),
  /** Energy Points at the start: `base` plus one die of `die` sides (p. 15). */
  energy: z.object({ base: z.number().int().min(0), die: z.number().int().min(2).max(20) }),
  /** Flashbacks per session: one die of `die` sides (p. 15). */
  flashbacks: z.object({ die: z.number().int().min(2).max(20) }),
  /** Text fields shown on the first step after the name, in this order. */
  text: z.array(ident),
  /** The equipment the character starts with (p. 15: six items). */
  startItems: z.number().int().positive(),
  /** What can be picked at the equipment step: a table of the sheet, the columns that take the name and the modifier, and suggestions with the numbers printed on p. 16. */
  equipment: z
    .array(
      z.object({
        id: ident,
        table: ident,
        name: ident,
        mod: ident.optional(),
        /** The `supply` column of that table: what the item brings, rolled in the wizard (the item's own `supply` dice, else the column's). */
        supply: ident.optional(),
        /** The table of the book this category's items are drawn from (p. 16: Devices and gear, Weapons, Food), for the random roll; the labels are `creation.group.<id>`. */
        group: ident.optional(),
        items: z.array(
          z.object({
            id: ident,
            mod: z.number().int().min(-5).max(5).optional(),
            supply: supplyDice.optional(),
            /** Its place in the book's table: the left (`a`) or the right (`b`) column and the number on the die. */
            roll: z.tuple([z.enum(['a', 'b']), z.number().int().min(1).max(6)]).optional(),
          }),
        ),
      }),
    )
    .min(1),
});
export type ObscureCreation = z.output<typeof obscureCreationSchema>;
/**
 * The creation wizard of Kepler (an independent homebrew system; the source is the author's creation text and the printed sheet, there are no
 * book pages): pick an archetype (it raises four skills by a level), a few traits (some exclude each other), spread the free points over the skills, then
 * the equipment. Only names and numbers are data here. Labels: `creation.archetype.<id>` (`.desc`, `.kit`), `creation.trait.<id>` (`.desc`), `creation.extra.<id>`,
 * `creation.firearm.<id>`.
 */
export const keplerCreationSchema = z.object({
  kind: z.literal('kepler'),
  /** The sheet's fields the wizard writes to. */
  fields: z.object({ name: ident, archetype: ident, painMod: ident, vitalityMod: ident, credits: ident, equipment: ident, traits: ident, weapons: ident }),
  /** The columns of the two tables the wizard fills: the name and the effect of a trait, the name and the info of a weapon. */
  columns: z.object({ traitName: ident, traitEffect: ident, weaponName: ident, weaponInfo: ident }),
  /** The highest level a skill can have at creation (4). */
  skillMax: z.number().int().positive(),
  /** Free points to spend on any skills (4). */
  freePoints: z.number().int().min(0),
  /** What the archetype adds to each of its four skills (1). */
  archetypeRaise: z.number().int().min(0),
  /** How many traits a new character has (three: the maintainer confirmed it). */
  traitsAtStart: z.number().int().min(0).max(6),
  /** What writing an extra skill (one the sheet has no line for) into a free place costs, in free points: one, however many dots the place has (the maintainer confirmed it). */
  extraCost: z.number().int().min(0),
  startCredits: z.number().int().min(0),
  /** The places for extra skills: the text field with the name and the dots field with the level; the level printed in the place is the `base` of that dots field. */
  slots: z.array(z.object({ name: ident, level: ident })).min(1),
  /** The skills of the printed list of extra skills (labels `creation.extra.<id>`); an archetype's skill that is not a field of the sheet is one of them. */
  extraSkills: z.array(ident),
  /** The firearms of the base kit, one of which a new character has. */
  firearms: z.array(ident).min(1),
  archetypes: z.array(z.object({ id: ident, skills: z.array(ident).length(4) })).min(1),
  /** The traits; the ones with the same `group` exclude each other. `pain` and `vitality` are what the trait adds to the Pain Threshold and to the maximum Vitality. */
  traits: z.array(z.object({ id: ident, group: ident.optional(), pain: z.number().int().min(0).max(5).optional(), vitality: z.number().int().min(0).max(5).optional() })).min(1),
});
export type KeplerCreation = z.output<typeof keplerCreationSchema>;
/**
 * The creation wizard of Iron Angels (a published Polish RPG; handbook of January 2026, "Ścieżka tworzenia Postaci", printed
 * pp. 26-27, with the archetypes, specialisations and roles of pp. 19-25, the Auron-7 upgrades of p. 34 and the weapons of pp. 49-53). Only names,
 * numbers and page numbers are data here; the short texts in the labels are paraphrases. Labels: `creation.archetype.<id>`, `creation.flaw.<id>`,
 * `creation.spec.<id>`, `creation.talent.<id>`, `creation.role.<id>`, `creation.prof.<skill id>`, `creation.turning.<id>`, `creation.upgrade.<id>`,
 * `creation.weapon.<id>`, `creation.gear.<id>` (each with `.desc` where it has an effect), `creation.rank.<1..6>`, `creation.relation.<id>`.
 */
const iaItem = z.object({
  id: ident,
  damage: z.number().int().min(0).max(20).optional(),
  mod: z.number().int().min(-5).max(10),
  range: z.enum(['melee', 'close', 'medium', 'long', 'extreme']).optional(),
  /** GearPort slots it takes (a grenade takes half of one); none: it does not count (the service pistol, p. 49). */
  gearPort: z.number().min(0).max(13).optional(),
  /** Only a character of this specialisation may take it (the OWL drone, p. 53). */
  only: ident.optional(),
});
export const ironAngelsCreationSchema = z.object({
  kind: z.literal('ironangels'),
  /** Printed page of the creation path. */
  page: z.number().int().positive(),
  /** The sheet's fields the wizard writes to. */
  fields: z.object({
    name: ident, pr: ident, rank: ident, age: ident, service: ident, archetype: ident, flaw: ident,
    specialization: ident, role: ident, turningPoint: ident, goal: ident, squad: ident,
  }),
  /** Level of Recognition (PR) 1-6 (p. 26). */
  pr: z.object({ min: z.number().int().min(1), max: z.number().int().max(10) }),
  /** At most this many years of service (p. 26). */
  serviceMax: z.number().int().positive(),
  attributePoints: z.number().int().positive(),
  attributeMin: z.number().int().min(0),
  attributeMax: z.number().int().positive(),
  /** The main Attribute of the specialisation can go this high (p. 27). */
  mainMax: z.number().int().positive(),
  skillPoints: z.number().int().positive(),
  /** The three skills of the specialisation, and every other one (p. 27). */
  specSkillMax: z.number().int().positive(),
  otherSkillMax: z.number().int().min(0),
  /** The professional skill of the role at creation: at least 2 (p. 27); the most is the maintainer's reading of "all other skills max. 2", to be confirmed. */
  professionalMin: z.number().int().min(0),
  professionalMax: z.number().int().positive(),
  /** The coin of step 11 (p. 26): what heads and tails give, as the option ids of the Power Die fields. */
  coin: z.object({ heads: ident, tails: ident }),
  /** For every Attribute: the text field of the name and the dots field of the level of its professional skill (the free line of the printed sheet). */
  profSlots: z.record(ident, z.object({ name: ident, level: ident })),
  archetypes: z.array(z.object({ id: ident, flaws: z.array(ident).min(1) })).min(1),
  specializations: z.array(z.object({ id: ident, main: ident, skills: z.array(ident).length(3), talents: z.array(ident).min(1) })).min(1),
  /** The roles of the book and the Attribute of their professional skill; `maxPr` is the highest PR they are listed for (p. 24). A role of one's own is always possible (p. 25). */
  roles: z.array(z.object({ id: ident, skill: ident, attribute: ident, maxPr: z.number().int().positive() })).min(1),
  turningPoints: z.array(ident).min(1),
  /** The relations the wizard asks for (p. 26), written as rows of the table `relations`. */
  relations: z.array(ident).min(1),
  /** The upgrades of the Auron-7 (p. 34): as many as the PR; the field is the number of times it was taken. */
  upgrades: z.array(z.object({ id: ident, field: ident, max: z.number().int().positive() })).min(1),
  /** The upgrade that adds GearPort slots (Cargo, p. 34). */
  cargo: z.object({ field: ident, slots: z.number().int().positive() }),
  /** GearPort slots of the armour (p. 32). */
  gearPort: z.number().int().positive(),
  weapons: z.array(iaItem).min(1),
  gear: z.array(iaItem),
  /** The weapon every operator has, outside the GearPort (p. 49). */
  freeWeapon: ident.optional(),
  /** The tables the wizard writes rows into, and their columns. */
  tables: z.object({
    talents: z.object({ table: ident, name: ident, note: ident }),
    weapons: z.object({ table: ident, name: ident, damage: ident, mod: ident, range: ident, gearPort: ident, traits: ident }),
    gear: z.object({ table: ident, name: ident, gearPort: ident, note: ident }),
    relations: z.object({ table: ident, kind: ident, who: ident }),
  }),
  /** Text fields of the last step, in this order. */
  text: z.array(ident),
});
export type IronAngelsCreation = z.output<typeof ironAngelsCreationSchema>;

/**
 * The creation wizard of an Iron Angels vehicle (handbook pp. 54-59): a model from the table of p. 58, whose numbers fill the technical data, and the
 * weapon configuration of p. 58: any weapons the model takes (the list of p. 59) whose cost together is not above the Hull points. A rocket is
 * counted by the piece (p. 59); `starter` marks the models a SQUAD starts with (a Reaper and a Scorpion or a Goliat, p. 54).
 */
export const ironAngelsVehicleCreationSchema = z.object({
  kind: z.literal('ironangels-vehicle'),
  /** Printed page of the vehicle table. */
  page: z.number().int().positive(),
  fields: z.object({
    kind: ident, model: ident, squad: ident, crew: ident, hull: ident, armor: ident, aiAuto: ident, aiAssist: ident, powerCore: ident, mass: ident, length: ident, speed: ident,
  }),
  weapons: z.object({ table: ident, name: ident, dmg: ident, mod: ident, range: ident, count: ident, points: ident, traits: ident }),
  /** The models of p. 58: no `armor` or `powerCore` where the table has a dash. Mass in tonnes and length in metres; the speed is a label. */
  models: z
    .array(
      z.object({
        id: ident,
        kind: z.enum(['ironwing', 'transporter', 'other']),
        crew: z.number().int().min(0),
        hull: z.number().int().min(1).max(20),
        armor: z.number().int().min(0).max(20).optional(),
        ai: z.tuple([z.number().int().min(0).max(12), z.number().int().min(0).max(6)]),
        powerCore: z.number().int().min(0).optional(),
        mass: z.number().positive(),
        length: z.number().positive(),
        starter: z.boolean().default(false),
      }),
    )
    .min(1),
  /** The vehicle weapons of p. 59 with their cost in Hull points (p. 58) and the models they fit. */
  vehicleWeapons: z
    .array(
      z.object({
        id: ident,
        dmg: z.number().int().min(0).max(20),
        mod: z.number().int().min(-5).max(10),
        range: z.enum(['close', 'medium', 'long', 'extreme']),
        cost: z.number().int().min(1).max(20),
        rocket: z.boolean().default(false),
        fits: z.array(ident).min(1),
      }),
    )
    .min(1),
});
export type IronAngelsVehicleCreation = z.output<typeof ironAngelsVehicleCreationSchema>;
export type IronAngelsItem = z.output<typeof iaItem>;
/** One skill a profession gives (starter p. 17-18): a skill of the sheet, or `language` (a row of the extra skills); `spec` names a fixed field of it
 * (label `creation.spec.<id>`), `pick` asks the player to type it; `alt` is "this or that". */
const dgSkill = z.object({
  skill: ident,
  value: z.number().int().min(0).max(99),
  spec: ident.optional(),
  pick: z.boolean().optional(),
});
const dgEntry = dgSkill.extend({ alt: z.array(dgSkill).min(2).optional() });
export type DeltaGreenSkillEntry = z.output<typeof dgEntry>;

/**
 * The creation wizard of Delta Green (Polish starter *Dostęp ograniczony*, printed pp. 16-19): a profession, one of three arrays of statistics, the
 * profession's skills and a few to choose, eight bonuses of +20% (no skill above 80%), the Bonds and motivations, and a past trauma for a veteran.
 * Only names, numbers and page numbers are data here. Labels: `creation.profession.<id>`, `creation.spec.<id>`, `creation.trauma.<id>` (`.desc`).
 */
export const deltaGreenCreationSchema = z.object({
  kind: z.literal('deltagreen'),
  page: z.number().int().positive(),
  /** The sheet's fields the wizard writes to. */
  fields: z.object({
    name: ident, profession: ident, employer: ident, nationality: ident, sex: ident, age: ident,
    bonds: ident, bondName: ident, bondValue: ident, motivations: ident, disorders: ident, extraSkills: ident,
    san: ident, bp: ident, occult: ident, unnatural: ident, cha: ident, pow: ident,
  }),
  /** The six statistics, in the order the wizard shows them. */
  statistics: z.array(ident).length(6),
  /** The arrays of values to assign, one value per statistic (p. 16). */
  arrays: z.array(z.array(z.number().int().min(3).max(18)).length(6)).min(1),
  /** Bonus skill points (p. 18): `count` bonuses of `points`, and no skill above `cap` at the start. */
  bonus: z.object({ count: z.number().int().min(1), points: z.number().int().min(1), cap: z.number().int().min(1).max(99) }),
  /** Skills of the sheet that take a field (`named`): the kind of the extra-skills row a second field of it goes to. `language` is always a row. */
  kinds: z.record(ident, ident),
  languageKind: ident,
  professions: z.array(z.object({ id: ident, bonds: z.number().int().min(0).max(10), skills: z.array(dgEntry).min(1), choose: z.number().int().min(0).default(0), options: z.array(dgSkill).default([]) })).min(1),
  /** The past traumas of a veteran (p. 19). `san` is the loss: a number, or `pow` (as much as POW). */
  traumas: z.array(
    z.object({
      id: ident,
      occult: z.number().int().min(0),
      san: z.union([z.number().int().min(0), z.literal('pow')]),
      cha: z.number().int().optional(),
      pow: z.number().int().optional(),
      /** The adaptation it gives: the checkbox fields that are ticked (the three boxes and the "adapted" one). */
      adapt: z.array(ident).optional(),
      /** +`skillBonus` to `skills` skills of the player's choice (never `fields.unnatural`). */
      skills: z.number().int().min(0).optional(),
      skillBonus: z.number().int().min(0).optional(),
      unnatural: z.number().int().min(0).optional(),
      dropBond: z.boolean().optional(),
      disorder: z.boolean().optional(),
    }),
  ),
});
export type DeltaGreenCreation = z.output<typeof deltaGreenCreationSchema>;
/**
 * The creation wizard of Mroczny Graal (extended edition, printed pp. 14-18, 25): six dice over the Archetypes, a Taint and one item of equipment for every
 * die. The fan sheets use the same block without the lists they have no rules for. Only names, numbers and page numbers are data here.
 * Labels: `group.<archetype id>` (the sheet's own), `creation.item.<item id>`, `creation.taint.<taint id>`.
 */
export const graalCreationSchema = z.object({
  kind: z.literal('graal'),
  /** Printed page where the dice are shared out. */
  page: z.number().int().positive(),
  /** The sheet's fields the wizard writes to; a sheet with no Taint or no equipment box leaves them out and the wizard skips that step. */
  fields: z.object({ name: ident, description: ident, taint: ident.optional(), taintLevel: ident.optional(), equipment: ident.optional() }),
  /** The dice to share out (six, p. 14). */
  dice: z.number().int().positive(),
  /** The most dice of one Archetype at the start (three, p. 14). */
  perArchetype: z.number().int().positive(),
  archetypes: z
    .array(
      z.object({
        /** The number field of the dice. */
        id: ident,
        /** The text field with the Archetype's own name (the universal sheet). */
        name: ident.optional(),
        /** What one die of this Archetype can be turned into (p. 18). */
        items: z.array(ident).optional(),
      }),
    )
    .min(1),
  /** The Taints to pick from (p. 16). */
  taints: z.array(ident).optional(),
});
export type GraalCreation = z.output<typeof graalCreationSchema>;

/**
 * The creation wizard of Mage: The Ascension (Polish 2nd-edition handbook, pp. 86-87, 138-139): Attributes and Abilities by priorities, Backgrounds, Spheres
 * and freebie points. The groups are the `group` of the sheet's own fields, in the order of the template.
 */
export const mageCreationSchema = z.object({
  kind: z.literal('mage'),
  /** Printed page of the summary of the steps. */
  page: z.number().int().positive(),
  fields: z.object({
    name: ident,
    nature: ident,
    demeanor: ident,
    essence: ident,
    tradition: ident,
    /** The choice field with the Tradition's Sphere; its value is the Sphere's id without `spherePrefix`. */
    affinity: ident,
    arete: ident,
    willpower: ident,
    quintessence: ident,
    backgrounds: ident,
    backgroundName: ident,
    backgroundRating: ident,
    foci: ident,
    focusSphere: ident,
    focusItem: ident,
  }),
  /** Other text fields of the first step, in this order. */
  text: z.array(ident),
  /** The Traditions with the Sphere they teach (p. 138); without `sphere` the player chooses it. */
  traditions: z.array(z.object({ id: ident, sphere: ident.optional() })),
  /** The Essences (p. 138). */
  essences: z.array(ident),
  /** The highest Arete the book advises at the start (p. 87); advice, not a limit. */
  areteAdvised: z.object({ max: z.number().int().positive(), page: z.number().int().positive() }),
  /** Points of the first, the second and the third group (on top of the dot every Attribute has). */
  attributePoints: z.array(z.number().int().positive()).length(3),
  abilityPoints: z.array(z.number().int().positive()).length(3),
  /** The most dots of an Ability before the freebie points. */
  abilityMax: z.number().int().positive(),
  backgroundPoints: z.number().int().positive(),
  /** The list of `suggestions` with the Backgrounds. */
  backgroundList: ident,
  /** The Background whose rating is the starting Quintessence. */
  avatar: ident,
  spherePoints: z.number().int().positive(),
  /** Dots given in the Tradition's Sphere on top of the points. */
  affinityDots: z.number().int().positive(),
  sphereMax: z.number().int().positive(),
  spherePrefix: z.string(),
  freebies: z.object({
    points: z.number().int().positive(),
    /** The cost of one dot. */
    attribute: z.number().int().positive(),
    ability: z.number().int().positive(),
    background: z.number().int().positive(),
    sphere: z.number().int().positive(),
    arete: z.number().int().positive(),
    willpower: z.number().int().positive(),
    /** How many points of Quintessence one freebie point buys. */
    quintessence: z.number().int().positive(),
  }),
});
export type MageCreation = z.output<typeof mageCreationSchema>;

/**
 * The creation wizard of Call of Cthulhu 7th edition (Polish Keeper's Book, pp. 34-50): rolled characteristics, the changes of the age, an occupation with its
 * skills and points, the interests and the backstory.
 */
export const cocCreationSchema = z.object({
  kind: z.literal('coc7'),
  /** Printed page of the first step. */
  page: z.number().int().positive(),
  fields: z.object({
    name: ident,
    occupation: ident,
    age: ident,
    luck: ident,
    app: ident,
    edu: ident,
    int: ident,
    credit: ident,
    mythos: ident,
    /** The table of additional skills and its columns. */
    extraSkills: z.object({ table: ident, kind: ident, name: ident, base: ident, value: ident }),
  }),
  /** Text fields asked for next to the name and in the backstory (p. 43), in this order. */
  text: z.array(ident),
  backstory: z.array(ident),
  /** Points that start full: the field and the one it copies. */
  start: z.record(ident, ident),
  /** How the characteristics are rolled: `dice` d6 plus `plus`, times `factor`. */
  rolls: z.array(z.object({ dice: z.number().int().positive(), plus: z.number().int().min(0), stats: z.array(ident).min(1) })).min(1),
  factor: z.number().int().positive(),
  statMax: z.number().int().positive(),
  /** The changes of an age (p. 36): `points` shared out over `share`, `app` and `edu` taken off, `eduChecks` improvement checks. */
  ages: z
    .array(
      z.object({
        from: z.number().int().positive(),
        to: z.number().int().positive(),
        points: z.number().int().min(0),
        share: z.array(ident),
        app: z.number().int().min(0),
        edu: z.number().int().min(0),
        eduChecks: z.number().int().min(0),
        luckRolls: z.number().int().positive(),
      }),
    )
    .min(1),
  /** Interest points: INT times this. */
  interest: z.number().int().positive(),
  skillMax: z.number().int().positive(),
  /** Broad skills that can be taken again with another specialisation: the kind in the table → the field with the same base value. */
  extras: z.record(ident, ident),
  /** The occupations (pp. 44-45). `points`: the ways to count the points, each a map of characteristic → times. */
  occupations: z
    .array(
      z.object({
        id: ident,
        /** The person names it (an occupation agreed with the Keeper, p. 44). */
        own: z.boolean().optional(),
        /** A field, or `+<kind>#occ` for a second specialisation; `about` names a specialisation the book gives. */
        skills: z.array(z.object({ skill: z.string(), about: ident.optional() })),
        /** `count` skills out of `from`; without `from` any skill. */
        picks: z.array(z.object({ count: z.number().int().positive(), from: z.array(ident).optional() })),
        credit: z.tuple([z.number().int().min(0), z.number().int().min(0)]),
        points: z.array(z.record(ident, z.number().int().positive())).min(1),
      }),
    )
    .min(1),
});
export type CocCreation = z.output<typeof cocCreationSchema>;

/** An amount of starting equipment: `base` things (1 when left out) plus as many as `dice` Combat Dice give (Fallout, p. 29). */
const foAmount = { base: z.number().int().min(0).max(200).optional(), dice: z.number().int().min(1).max(20).optional() };
const foEntry = z.union([
  z.object({ item: ident, ...foAmount }).strict(),
  /** Ammunition for the weapon picked in this choice of the kit. */
  z.object({ ammoFor: ident, ...foAmount }).strict(),
  /** Ammunition for a weapon of this skill the character already has (p. 80). */
  z.object({ ammoOwned: ident, ...foAmount }).strict(),
]);
const foChoice = z.object({ id: ident, options: z.array(z.array(foEntry).min(1)).min(2) });
const foPart = z.enum(['head', 'torso', 'arm1', 'arm2', 'leg1', 'leg2']);
const foResist = z.object({ phys: z.number().int().min(0).max(20).default(0), energy: z.number().int().min(0).max(20).default(0), rad: z.number().int().min(0).max(20).default(0) });

/**
 * The creation wizard of Fallout 2D20 (Polish edition, printed pp. 51-81): an origin with its traits, attributes by points, specialised skills and skill points,
 * a perk, and a kit of equipment. Only names, numbers and page numbers are data here; the hints in the labels are in the project's own words. Labels:
 * `creation.origin|trait|perk|kit|item|trinket|choice|effect|quality|ammo.<id>` (`.hint` where it has an effect, `.note` for an item).
 */
export const falloutCreationSchema = z.object({
  kind: z.literal('fallout'),
  /** Printed page of the summary of the steps. */
  page: z.number().int().positive(),
  fields: z.object({ name: ident, origin: ident, originTrait: ident, level: ident, caps: ident }),
  /** Attributes (p. 59): all start at `base`, one can be lowered to `min` for a point, none is raised above `max` (an origin may say otherwise). */
  attributes: z.array(ident).length(7),
  base: z.number().int().positive(),
  min: z.number().int().positive(),
  max: z.number().int().positive(),
  points: z.number().int().positive(),
  /** The ready sets of p. 59; they come to the same as the points. */
  arrays: z.array(z.array(z.number().int().positive()).length(7)),
  /** Specialised skills (p. 59): how many, the level they start at; then `skillPoints` plus the attribute `skillAttribute`, and no skill above `skillMax`. */
  specs: z.number().int().positive(),
  specLevel: z.number().int().positive(),
  skillPoints: z.number().int().positive(),
  skillAttribute: ident,
  skillMax: z.number().int().positive(),
  origins: z
    .array(
      z.object({
        id: ident,
        page: z.number().int().positive(),
        /** What the origin adds to an attribute, and the highest value it allows. */
        add: z.record(ident, z.number().int()).optional(),
        max: z.record(ident, z.number().int().positive()).optional(),
        /** More specialised skills; with `from`, at least one of the character's must be on that list. */
        specs: z.object({ count: z.number().int().positive(), from: z.array(ident).min(1).optional() }).optional(),
        /** Two traits of the list, or one trait and one more perk (p. 55). */
        traits: z.boolean().optional(),
        kits: z.array(ident).min(1),
      }),
    )
    .min(1),
  traits: z.array(
    z.object({
      id: ident,
      specs: z.number().int().positive().optional(),
      /** This many different attributes of the player's choice go up by one. */
      attributes: z.number().int().positive().optional(),
      /** Values written to fields of the sheet: a number, or `true` for a checkbox. */
      set: z.record(ident, z.union([z.number(), z.literal(true)])).optional(),
    }),
  ),
  /** The perks open to a new character; `needs` are attributes. */
  perks: z
    .array(
      z.object({
        id: ident,
        page: z.number().int().positive(),
        needs: z.record(ident, z.number().int().positive()).optional(),
        not: ident.optional(),
        /** What it adds to number fields of the sheet, and to the resistance of every part of the body. */
        add: z.record(ident, z.number().int()).optional(),
        resist: foResist.partial().optional(),
      }),
    )
    .min(1),
  items: z.record(
    ident,
    z.object({
      /** In pounds; left out below one pound. */
      weight: z.number().min(0).max(500).optional(),
      ammo: z.literal(true).optional(),
      weapon: z
        .object({
          skill: ident,
          dice: z.number().int().positive().max(40),
          type: z.enum(['physical', 'energy', 'radiation', 'poison']),
          effects: z.array(ident).optional(),
          rate: z.number().int().min(0).max(10).optional(),
          range: z.enum(['c', 'm', 'l', 'x']).optional(),
          qualities: z.array(ident).optional(),
          ammo: ident.optional(),
        })
        .optional(),
      /** Thrown away when used: counted among the equipment, not in the row of the weapon. */
      thrown: z.literal(true).optional(),
      armor: foResist.extend({ parts: z.array(foPart).optional(), side: z.enum(['arm', 'leg']).optional() }).optional(),
      /** What it adds to number fields of the sheet (a plating that lowers the carry weight). */
      add: z.record(ident, z.number().int()).optional(),
    }),
  ),
  /** What everybody has, whatever the kit (the unarmed attack). */
  always: z.array(ident),
  kits: z.array(
    z.object({ id: ident, page: z.number().int().positive(), items: z.array(foEntry), choices: z.array(foChoice).default([]), trinket: z.boolean().default(false), caps: z.number().int().min(0).default(0) }),
  ),
  /** What a specialised skill brings (p. 80). */
  specGear: z.array(z.object({ skill: ident, items: z.array(foEntry).default([]), choice: foChoice.optional(), capsDice: z.number().int().positive().optional() })),
  trinkets: z.array(ident).length(20),
  tables: z.object({
    weapons: z.object({ table: ident, name: ident, skill: ident, dice: ident, effects: ident, type: ident, rate: ident, range: ident, qualities: ident, ammo: ident, weight: ident }),
    ammo: z.object({ table: ident, name: ident, count: ident }),
    gear: z.object({ table: ident, name: ident, count: ident, weight: ident, note: ident }),
    perks: z.object({ table: ident, name: ident, rank: ident, effect: ident }),
  }),
});
export type FalloutCreation = z.output<typeof falloutCreationSchema>;
export type FalloutEntry = z.output<typeof foEntry>;

export const anyCreationSchema = z.discriminatedUnion('kind', [
  creationSchema,
  archetypeCreationSchema,
  obscureCreationSchema,
  keplerCreationSchema,
  ironAngelsCreationSchema,
  ironAngelsVehicleCreationSchema,
  deltaGreenCreationSchema,
  graalCreationSchema,
  mageCreationSchema,
  cocCreationSchema,
  falloutCreationSchema,
]);

/**
 * What the roll bar of an Iron Angels sheet reads (handbook pp. 26, 32-37): the field with the Power Die of an Attribute (an option id ending in its
 * number of sides, `k8`), the Attributes whose skills cost mental damage when pushed, the skills the Armour Die goes with (the helmet icon of the
 * printed sheet) and the two Cortex adds, the PR that adds dice to Charisma, the armour points of the Defence Roll, the damage boxes a push
 * marks, the table of talents and which talent allows a second push of an Attribute's skills, and the table of weapons whose modifier a roll can add.
 */
export const ironAngelsSheetSchema = z.object({
  power: z.record(ident, ident),
  mental: z.array(ident),
  armorSkills: z.array(ident),
  cortexSkills: z.array(ident),
  cortex: ident,
  recognition: ident,
  recognitionSkills: z.array(ident),
  armorPoints: ident,
  damage: z.object({ physical: ident, mental: ident }),
  talents: z.object({ table: ident, column: ident }),
  /** No longer read (pushes have no limit); kept so that older templates still load. */
  doublePush: z.record(ident, ident).optional(),
  /** The helmet skills that take the Armour Die only with an active HoloCom (Marksmanship, Perception; p. 32). */
  holoComSkills: z.array(ident).optional(),
  /** `damage`: the Base Damage column, for the damage of an attack in the log (p. 44). */
  weapons: z.object({ table: ident, name: ident, mod: ident, damage: ident.optional() }),
  /** Determination Points (optional rule, p. 28): the field, and a roll may spend one for an automatic success. */
  determination: ident.optional(),
  /** The Critical Threshold of the physical and the mental side (pp. 45-46): number fields the sheet raises by one for every damage past the Resilience. */
  critical: z.object({ physical: ident, mental: ident }).optional(),
});
export type IronAngelsSheet = z.output<typeof ironAngelsSheetSchema>;

/**
 * What the roll bar of an Iron Angels vehicle reads (pp. 54-59): the two digits of the AI level (the d6 of an autonomous test, the bonus d6 a pilot
 * gets in Assist), the levels the AI lost to critical errors (each takes one off both digits until repaired, p. 56), the armour (the d6 of the
 * vehicle's defence), the hull and its damage boxes, and the weapons table (name and modifier columns; the count and the Hull points a row takes,
 * which the bar adds up against the Hull, p. 58).
 */
export const ironAngelsVehicleSchema = z.object({
  ai: z.object({ auto: ident, assist: ident }),
  aiLoss: ident,
  armor: ident,
  hull: ident,
  hullDamage: ident,
  weapons: z.object({ table: ident, name: ident, mod: ident, damage: ident.optional(), count: ident.optional(), points: ident.optional() }),
  /** The altitude zone of a flying vehicle (p. 58), for the damage of a crash. */
  altitude: ident.optional(),
});
export type IronAngelsVehicle = z.output<typeof ironAngelsVehicleSchema>;

/**
 * What the roll bar of a Fallout 2D20 sheet reads (pp. 13-29): the skills with their usual attribute, the checkbox of the specialisation and the computed target
 * number; the attribute Luck and the Luck points left; what overload adds to the difficulty of tests of `overload.attributes` (p. 48); the Combat Dice a
 * high Strength adds in close combat (`melee`) and the skills it counts for; the table of weapons, whose skill column picks one of the target numbers.
 */
export const falloutSheetSchema = z.object({
  luck: ident,
  luckPoints: ident,
  skills: z.array(z.object({ skill: ident, attribute: ident, spec: ident, target: ident })).min(1),
  overload: z.object({ field: ident, attributes: z.array(ident).min(1) }).optional(),
  melee: z.object({ field: ident, skills: z.array(ident).min(1) }),
  /** The table a hit is rolled on: the parts of a body or of a robot (p. 28, p. 56). */
  locations: z.enum(['human', 'robot']),
  weapons: z.object({ table: ident, name: ident, skill: ident, dice: ident, effects: ident, type: ident, rate: ident }),
});
export type FalloutSheet = z.output<typeof falloutSheetSchema>;

/**
 * A kind of Condition on a Year Zero sheet whose Conditions are not all alike (Vaesen. Mityczne istoty, pp. 24, 40): the Attributes it
 * takes a die from, the three boxes (a die each, in the book's order) and the box of Exhaustion that comes after them. A push ticks
 * a box of the kind of the Attribute that was rolled; a sheet with no such list has the Loop's four Conditions that count for every roll.
 */
export const conditionKindSchema = z.object({
  id: ident,
  attributes: z.array(ident).min(1),
  fields: z.array(ident).length(3),
  exhausted: ident,
});
export type ConditionKind = z.output<typeof conditionKindSchema>;

export const templateSchema = z.object({
  id: z.string().min(1),
  system: ident,
  variant: ident,
  version: z.number().int().positive(),
  rules: z.string().optional(),
  /**
   * The sheet is of a kind that a campaign has one of for all its members (a headquarters, a ship): the game master puts their own
   * card of this kind into the campaign and every member of it edits it. The name of the kind is the label `shared.name`.
   */
  shared: ident.optional(),
  /** Year Zero: Conditions of kinds (see `conditionKindSchema`). */
  conditions: z.array(conditionKindSchema).min(1).optional(),
  /**
   * How rolls work on this sheet: `percentile` (d100 against a value), `pool` (d10 against a difficulty), `graal`
   * (Mroczny Graal: the d6 of an Archetype; the number fields with `roll: true` are the Archetypes) or `yearzero`
   * (Tajemnice Pętli and Powodzi: Attribute + skill dice, sixes are successes; `pool: attribute` and `pool: ability` dots) or `obscure`
   * (OBSCURE: 2d6 plus Energy and Fear dice, see `obscure.ts`; the fields `pe` and `pl` are the Energy and Fear Points).
   */
  roll: z.enum(['percentile', 'pool', 'graal', 'yearzero', 'obscure', 'kepler', 'ironangels', 'fallout']).optional(),
  /**
   * Whose rules read a `percentile` sheet's rolls: absent for Call of Cthulhu 7th ed. (levels of success, bonus dice, push, Luck, development by a
   * roll over the skill), `dg` for Delta Green (one success level, criticals on doubles, a ±20/±40 modifier instead of bonus dice, the tick of a skill
   * goes on after a failure and the development adds 1D4). Only with `roll: "percentile"`.
   */
  percentileRules: z.enum(['dg']).optional(),
  /** Iron Angels: what the roll bar reads from the sheet (see `ironAngelsSheetSchema`). */
  ironangels: ironAngelsSheetSchema.optional(),
  /** Iron Angels: the vehicle sheet (see `ironAngelsVehicleSchema`). */
  ironangelsVehicle: ironAngelsVehicleSchema.optional(),
  /** Fallout 2D20: what the roll bar reads from the sheet (see `falloutSheetSchema`). */
  fallout: falloutSheetSchema.optional(),
  /** The creation wizard, when the sheet has one. */
  creation: anyCreationSchema.optional(),
  /**
   * Rolls of a `pool` sheet that are always made of the same traits (Initiative): a button on the roll bar rolls the attribute and the ability
   * against `difficulty`, or against the value of the number field `difficultyFrom` when the sheet has one (so that the table can change it).
   * Label: `preset.<id>`.
   */
  /**
   * Lists of names offered while typing in a text field or a text column with `suggest` (Mage: the archetypes of Nature and Demeanor, the
   * Backgrounds). Labels `suggest.<list>.<item>` are what is offered, and what is stored when picked: a name in the language of the sheet.
   */
  suggestions: z.record(ident, z.array(ident).min(1)).optional(),
  /**
   * The experience calculator: what the next dot of a trait costs. `cost` = the current rating times `per`, or `first` when the trait has none
   * yet; a Sphere named by the choice field `affinity.field` (its value is the Sphere's id without `affinity.prefix`) costs `affinity.per`
   * instead. `freebies` are the costs of a dot in free points at creation. Buying adds the cost to `spent`. Labels `xp.<group id>`.
   */
  xp: z
    .object({
      spent: ident,
      available: ident,
      groups: z
        .array(
          z.object({
            id: ident,
            fields: z.array(ident).min(1),
            per: z.number().int().positive(),
            first: z.number().int().positive().optional(),
            freebie: z.number().int().positive().optional(),
            affinity: z.object({ field: ident, prefix: z.string(), per: z.number().int().positive() }).optional(),
          }),
        )
        .min(1),
    })
    .optional(),
  /**
   * Points by questions at the end of a game (Vaesen: experience of a character, development points of the Headquarters). A button beside the
   * number field `pool` opens a window with the questions (labels `adv.<id>`, title `adv.title`, hint `adv.hint`, the book's page in `page`); the
   * answers are not stored, *Accept* adds one point per "yes" to `pool`. The same is the MCP tool `accept_advancement`. See `advancement.ts`.
   */
  advancement: z
    .object({
      pool: ident,
      questions: z.array(ident).min(1).max(20),
      page: z.number().int().positive().optional(),
      /**
       * Spending the pool (Vaesen p. 25): `cost` points raise one of `skills` by one (never past the field's `max`) or buy a talent, a new row of
       * the table `talents.table` with its name and description. Not an MCP tool: MCP fills a sheet in, the player plays. See `advancement.ts`.
       */
      spend: z
        .object({
          cost: z.number().int().positive(),
          skills: z.array(ident).min(1),
          talents: z.object({ table: ident, name: ident, description: ident }).optional(),
        })
        .optional(),
    })
    .optional(),
  /**
   * The regeneration roll after a Mystery (Vaesen p. 88): for each kind of the template's `conditions` that has a Gift or a Flaw not yet permanent,
   * roll the dice of the kind's attributes; each success removes a Flaw or makes a Gift permanent (the player picks); the Flaws left become
   * permanent and the Gifts left are lost. `gifts` and `flaws` name the tables and their columns (`kind` holds the id of a kind of `conditions`,
   * `permanent` is a tick column). Not an MCP tool (see `advancement.spend`). See `regeneration.ts`.
   */
  regeneration: z
    .object({
      page: z.number().int().positive().optional(),
      gifts: z.object({ table: ident, name: ident, kind: ident, permanent: ident }),
      flaws: z.object({ table: ident, name: ident, kind: ident, permanent: ident }),
    })
    .optional(),
  presets: z
    .array(z.object({ id: ident, attribute: ident, ability: ident.optional(), difficulty: z.number().int().min(2).max(10).default(6), difficultyFrom: ident.optional() }))
    .optional(),
  sections: z.array(sectionSchema).min(1),
});

export const systemSchema = z.object({
  id: ident,
  name: z.record(z.string(), z.string()),
  variants: z
    .array(
      z.object({
        id: ident,
        file: z.string().min(1),
        name: z.record(z.string(), z.string()),
      }),
    )
    .min(1),
});

export type Field = z.output<typeof fieldSchema>;
export type NumberField = z.output<typeof numberField>;
export type SkillField = z.output<typeof skillField>;
export type DotsField = z.output<typeof dotsField>;
export type ComputedField = z.output<typeof computedField>;
export type TugField = z.output<typeof tugField>;
export type LevelsField = z.output<typeof levelsField>;
export type TableField = z.output<typeof tableField>;
export type AfterlifeField = z.output<typeof afterlifeField>;
export type HealthField = z.output<typeof healthField>;
export type TableColumn = z.output<typeof tableColumn>;
export type FixedRow = z.output<typeof fixedRow>;
export type Section = z.output<typeof sectionSchema>;
export type Template = z.output<typeof templateSchema>;
export type SystemDef = z.output<typeof systemSchema>;

export type Locale = 'pl' | 'en';
export const LOCALES: Locale[] = ['pl', 'en'];

/** Flat label dictionary: field id -> text, `section.<id>`, `<table>.<column>`. */
export type Labels = Record<string, string>;
