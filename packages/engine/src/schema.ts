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
const textField = z.object({ type: z.literal('text'), id: ident, group, defaultFrom: z.literal('account_name').optional(), mark: z.boolean().optional() });
const textareaField = z.object({ type: z.literal('textarea'), id: ident, group, rows: z.number().int().positive().optional(), mark: z.boolean().optional() });
const checkboxField = z.object({ type: z.literal('checkbox'), id: ident, group });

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
  /** A button next to the field rolls a percentile test against its value (needs `roll: "percentile"` on the template); on a `roll: "graal"` template it is an Archetype and rolls a Graal test. */
  roll: z.boolean().optional(),
  test: testKind,
  /** Can be picked as a part of a dice pool (a `roll: "yearzero"` sheet that keeps its Attributes and skills as numbers). */
  pool: z.enum(['attribute', 'ability']).optional(),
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
  min: z.number().int().min(0).optional(),
  base: z.number().optional(),
  formula: formula.optional(),
  shape: z.enum(['dot', 'box']).optional(),
  /** Can be picked as a part of a dice pool (needs `roll: "pool"` on the template). */
  pool: z.enum(['attribute', 'ability']).optional(),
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

/** Read-only derived value. */
const computedField = z.object({
  type: z.literal('computed'),
  id: ident,
  group,
  formula,
  format: z.enum(['number', 'dice']).optional(),
  thresholds: z.boolean().optional(),
  /** A button next to the value rolls a percentile test against it (like on `number`). */
  roll: z.boolean().optional(),
  test: testKind,
});

/** What every column has: its id and, optionally, its share of the width of the table in per cent (give it to all of them). */
const col = { id: ident, width: z.number().int().min(5).max(95).optional() };

const tableColumn = z.discriminatedUnion('type', [
  z.object({ type: z.literal('text'), ...col }),
  z.object({
    type: z.literal('number'),
    ...col,
    formula: formula.optional(),
    /** The value comes from the field picked in this `select` column of the same row, unless a number is typed. */
    from: ident.optional(),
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
  tableField,
]);

export const sectionSchema = z.object({
  id: ident,
  /** Sections with the same `tab` are shown together on one tab; without it the section is its own tab. */
  tab: ident.optional(),
  /** Shown next to the section before it on a wide screen (Attributes and skills with the Conditions); below it on a narrow one. */
  beside: z.boolean().optional(),
  /** The people of the same campaign or session, who are not the game master, may read this section of the card (the basics: who the character is). Nothing else of the card is shown to them. */
  public: z.boolean().optional(),
  /** `tabs`: every `group` of the section is a small tab of its own (the nine Spheres of a mage, each with its texts). */
  layout: z.enum(['grid', 'skills', 'stack', 'tabs']).default('grid'),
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
export const anyCreationSchema = z.discriminatedUnion('kind', [creationSchema, archetypeCreationSchema]);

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
   * (Tajemnice Pętli and Powodzi: Attribute + skill dice, sixes are successes; `pool: attribute` and `pool: ability` dots).
   */
  roll: z.enum(['percentile', 'pool', 'graal', 'yearzero']).optional(),
  /** The creation wizard, when the sheet has one. */
  creation: anyCreationSchema.optional(),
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
export type TableColumn = z.output<typeof tableColumn>;
export type FixedRow = z.output<typeof fixedRow>;
export type Section = z.output<typeof sectionSchema>;
export type Template = z.output<typeof templateSchema>;
export type SystemDef = z.output<typeof systemSchema>;

export type Locale = 'pl' | 'en';
export const LOCALES: Locale[] = ['pl', 'en'];

/** Flat label dictionary: field id -> text, `section.<id>`, `<table>.<column>`. */
export type Labels = Record<string, string>;
