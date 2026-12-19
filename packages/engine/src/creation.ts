import type { Values } from './compute';
import { OBSCURE_MAX_SUPPLY, parseSupplyDice } from './obscure';
import type { ArchetypeCreation, Creation, IronAngelsCreation, KeplerCreation, ObscureCreation, Template } from './schema';

/**
 * The creation wizard of the Year Zero sheets (Tajemnice Pętli p. 61, Tajemnice Powodzi p. 61): the arithmetic of the steps, apart from the screen,
 * so that the rules are tested and the browser only draws them. The numbers come from the template (`creation`).
 */

export interface CreationLayout {
  attributes: string[];
  skills: Array<{ id: string; attribute: string }>;
}

/** The Attributes and the skills of the sheet, in the order of the template. */
export function creationLayout(t: Template): CreationLayout {
  const flat = t.sections.flatMap((s) => s.fields);
  return {
    attributes: flat.filter((f) => (f.type === 'dots' || f.type === 'number') && f.pool === 'attribute').map((f) => f.id),
    skills: flat.flatMap((f) => ((f.type === 'dots' || f.type === 'number') && f.pool === 'ability' && f.defaultAttribute ? [{ id: f.id, attribute: f.defaultAttribute }] : [])),
  };
}

export interface CreationChoice {
  /** The id of the Type. */
  type: string;
  age: number;
  /** Dots of every Attribute. */
  attributes: Record<string, number>;
  /** Dots of the skills (a missing one is 0). */
  skills: Record<string, number>;
}

/** How many points go to the Attributes: the age in the Loop, a fixed number in the Flood (p. 61 of both books). */
export function attributeBudget(t: Template, age: number): number {
  const c = t.creation;
  if (c?.kind !== 'yearzero') return 0;
  return c.attributePoints === 'age' ? age : c.attributePoints;
}

/** The most dots a skill can get at creation: the key skills of the Type up to `keySkillMax`, the others up to `otherSkillMax` (p. 61). */
export function skillCap(t: Template, type: string, skill: string): number {
  const c = t.creation;
  if (c?.kind !== 'yearzero') return 0;
  const ty = c.types.find((x) => x.id === type);
  if (!ty) return 0;
  return ty.keySkills.includes(skill) ? c.keySkillMax : c.otherSkillMax;
}

export type CreationProblem = 'type' | 'age' | 'attribute_range' | 'attribute_points' | 'skill_range' | 'skill_points';

/** What is still wrong with the choices; empty when the character can be made. */
export function creationProblems(t: Template, choice: CreationChoice): CreationProblem[] {
  const c = t.creation;
  if (c?.kind !== 'yearzero') return ['type'];
  const out: CreationProblem[] = [];
  const layout = creationLayout(t);
  if (!c.types.some((x) => x.id === choice.type)) out.push('type');
  if (!Number.isInteger(choice.age) || choice.age < c.age.min || choice.age > c.age.max) out.push('age');
  const attr = layout.attributes.map((id) => choice.attributes[id] ?? 0);
  if (attr.some((n) => !Number.isInteger(n) || n < c.attributeMin || n > c.attributeMax)) out.push('attribute_range');
  if (attr.reduce((a, b) => a + b, 0) !== attributeBudget(t, choice.age)) out.push('attribute_points');
  const skills = layout.skills.map((s) => choice.skills[s.id] ?? 0);
  if (skills.some((n, i) => !Number.isInteger(n) || n < 0 || n > skillCap(t, choice.type, layout.skills[i]!.id))) out.push('skill_range');
  if (skills.reduce((a, b) => a + b, 0) !== c.skillPoints) out.push('skill_points');
  return out;
}

export interface CreationExtras {
  name?: string;
  /** The Type as the player will read it (its name in the language of the sheet). */
  typeLabel: string;
  item?: string;
  /** The short texts of the last step, by field id. */
  text?: Record<string, string>;
}

/** The values of the new sheet: only what was chosen (a skill with no dots is not stored). Luck and the like are worked out by the sheet. */
export function creationValues(t: Template, choice: CreationChoice, extras: CreationExtras): Values {
  const c = t.creation;
  if (c?.kind !== 'yearzero') return {};
  const layout = creationLayout(t);
  const v: Values = {};
  const put = (id: string, value: string | undefined) => {
    const s = (value ?? '').trim();
    if (s) v[id] = s;
  };
  put(c.fields.name, extras.name);
  put(c.fields.type, extras.typeLabel);
  put(c.fields.item, extras.item);
  v[c.fields.age] = choice.age;
  for (const id of layout.attributes) v[id] = choice.attributes[id] ?? c.attributeMin;
  for (const s of layout.skills) if ((choice.skills[s.id] ?? 0) > 0) v[s.id] = choice.skills[s.id];
  for (const [id, text] of Object.entries(extras.text ?? {})) if (c.text.includes(id)) put(id, text);
  return v;
}

// ---------------------------------------------------------------------------------------------------------------------------------
// Archetypes and age groups (Vaesen. Mityczne istoty, printed pp. 17-35)

export interface ArchetypeChoice {
  archetype: string;
  /** The id of the age group. */
  age: string;
  attributes: Record<string, number>;
  skills: Record<string, number>;
  /** Resources the player ends with: the archetype's lowest, plus one for every skill point put into it (p. 22). */
  resources: number;
}

const archetypeOf = (t: Template, id: string) => (t.creation?.kind === 'archetype' ? t.creation.archetypes.find((a) => a.id === id) : undefined);
const ageOf = (t: Template, id: string) => (t.creation?.kind === 'archetype' ? t.creation.ages.find((a) => a.id === id) : undefined);

/** The most an Attribute can have at creation: the archetype's best Attribute one more than the others (p. 20). */
export function archetypeAttributeCap(t: Template, archetype: string, attribute: string): number {
  const c = t.creation;
  if (c?.kind !== 'archetype') return 0;
  return archetypeOf(t, archetype)?.bestAttribute === attribute ? c.bestAttributeMax : c.attributeMax;
}

/** The most a skill can have at creation: the archetype's best skill one more than the others (p. 21). */
export function archetypeSkillCap(t: Template, archetype: string, skill: string): number {
  const c = t.creation;
  if (c?.kind !== 'archetype') return 0;
  return archetypeOf(t, archetype)?.bestSkill === skill ? c.bestSkillMax : c.skillMax;
}

export function archetypeAttributeBudget(t: Template, age: string): number {
  return ageOf(t, age)?.attributePoints ?? 0;
}

/** The points that go to the skills and to raising the Resources together (p. 21, p. 22). */
export function archetypeSkillBudget(t: Template, age: string): number {
  return ageOf(t, age)?.skillPoints ?? 0;
}

export type ArchetypeProblem = 'archetype' | 'age' | 'attribute_range' | 'attribute_points' | 'skill_range' | 'resources_range' | 'skill_points';

/** What is still wrong with the choices; empty when the character can be made. */
export function archetypeProblems(t: Template, choice: ArchetypeChoice): ArchetypeProblem[] {
  const c = t.creation;
  if (c?.kind !== 'archetype') return ['archetype'];
  const out: ArchetypeProblem[] = [];
  const arch = archetypeOf(t, choice.archetype);
  if (!arch) out.push('archetype');
  if (!ageOf(t, choice.age)) out.push('age');
  const layout = creationLayout(t);
  const attr = layout.attributes.map((id) => choice.attributes[id] ?? 0);
  if (attr.some((n, i) => !Number.isInteger(n) || n < c.attributeMin || n > archetypeAttributeCap(t, choice.archetype, layout.attributes[i]!))) out.push('attribute_range');
  if (attr.reduce((a, b) => a + b, 0) !== archetypeAttributeBudget(t, choice.age)) out.push('attribute_points');
  const skills = layout.skills.map((s) => choice.skills[s.id] ?? 0);
  if (skills.some((n, i) => !Number.isInteger(n) || n < 0 || n > archetypeSkillCap(t, choice.archetype, layout.skills[i]!.id))) out.push('skill_range');
  if (arch && (!Number.isInteger(choice.resources) || choice.resources < arch.resources.min || choice.resources > arch.resources.max)) out.push('resources_range');
  const spent = skills.reduce((a, b) => a + b, 0) + (arch ? choice.resources - arch.resources.min : 0);
  if (spent !== archetypeSkillBudget(t, choice.age)) out.push('skill_points');
  return out;
}

export interface ArchetypeExtras {
  name?: string;
  /** The archetype and the age group as the player will read them (in the language of the sheet). */
  archetypeLabel: string;
  ageLabel: string;
  talent?: string;
  /** The talent's description, written beside its name when the sheet keeps talents in a table. */
  talentDesc?: string;
  /** The short texts of the last step, by field id. */
  text?: Record<string, string>;
}

/** The values of the new sheet: only what was chosen (a skill with no points is not stored). */
export function archetypeValues(t: Template, choice: ArchetypeChoice, extras: ArchetypeExtras): Values {
  const c = t.creation;
  if (c?.kind !== 'archetype') return {};
  const layout = creationLayout(t);
  const v: Values = {};
  const put = (id: string, value: string | undefined) => {
    const s = (value ?? '').trim();
    if (s) v[id] = s;
  };
  put(c.fields.name, extras.name);
  put(c.fields.archetype, extras.archetypeLabel);
  put(c.fields.age, extras.ageLabel);
  // the talent goes into a table when the sheet keeps its talents as one (Vaesen, template version 3): a row with the name and the description
  const talentField = t.sections.flatMap((sec) => sec.fields).find((f) => f.id === c.fields.talent);
  if (talentField?.type === 'table') {
    const nameCol = talentField.columns.find((col) => col.type === 'text');
    const descCol = talentField.columns.find((col) => col.type === 'textarea');
    const name = (extras.talent ?? '').trim();
    const desc = (extras.talentDesc ?? '').trim();
    if (name && nameCol) v[c.fields.talent] = [{ [nameCol.id]: name, ...(desc && descCol ? { [descCol.id]: desc } : {}) }];
  } else put(c.fields.talent, extras.talent);
  v[c.fields.resources] = choice.resources;
  for (const id of layout.attributes) v[id] = choice.attributes[id] ?? c.attributeMin;
  for (const s of layout.skills) if ((choice.skills[s.id] ?? 0) > 0) v[s.id] = choice.skills[s.id];
  for (const [id, text] of Object.entries(extras.text ?? {})) if (c.text.includes(id)) put(id, text);
  return v;
}

/** The creation block of a Year Zero sheet with Types (the Loop and the Flood); undefined for any other kind. */
export function yearZeroCreation(t: Template): Creation | undefined {
  return t.creation?.kind === 'yearzero' ? t.creation : undefined;
}

/** The creation block of a sheet built on archetypes (Vaesen); undefined for any other kind. */
export function archetypeCreation(t: Template): ArchetypeCreation | undefined {
  return t.creation?.kind === 'archetype' ? t.creation : undefined;
}

// ---------------------------------------------------------------------------------------------------------------------------------
// OBSCURE (Polish edition, printed pp. 15-16)

export interface ObscureChoice {
  /** What the die for the Energy Points showed (the Energy Points are the base plus it). */
  energyDie: number;
  /** What the die for the number of flashbacks per session showed. */
  flashbackDie: number;
  /** The equipment picked: the category of the creation block, the name as it will be written and the modifier, when it has one. */
  items: Array<{ category: string; name: string; mod?: number; /** The boxes of its supply (rolled or typed) and the dice that were rolled for it, if any. */ supply?: number; supplyDice?: string }>;
}

export type ObscureProblem = 'energy_die' | 'flashback_die' | 'items';

const obscureBlock = (t: Template): ObscureCreation | undefined => (t.creation?.kind === 'obscure' ? t.creation : undefined);

/** The Energy Points a character starts with, which are also its maximum (p. 15). */
export function obscureEnergy(t: Template, energyDie: number): number {
  const c = obscureBlock(t);
  return c ? c.energy.base + energyDie : 0;
}

/** What is still wrong with the choices; empty when the character can be made. */
export function obscureProblems(t: Template, choice: ObscureChoice): ObscureProblem[] {
  const c = obscureBlock(t);
  if (!c) return ['energy_die'];
  const out: ObscureProblem[] = [];
  if (!Number.isInteger(choice.energyDie) || choice.energyDie < 1 || choice.energyDie > c.energy.die) out.push('energy_die');
  if (!Number.isInteger(choice.flashbackDie) || choice.flashbackDie < 1 || choice.flashbackDie > c.flashbacks.die) out.push('flashback_die');
  // six items at the start (p. 15), never more; fewer are allowed because a scenario can bring a list of its own (p. 16)
  const known = new Set(c.equipment.map((e) => e.id));
  if (choice.items.length > c.startItems || choice.items.some((i) => !known.has(i.category) || i.name.trim() === '')) out.push('items');
  if (choice.items.some((i) => (i.supply !== undefined && (!Number.isInteger(i.supply) || i.supply < 1 || i.supply > OBSCURE_MAX_SUPPLY)) || (i.supplyDice !== undefined && !parseSupplyDice(i.supplyDice)))) out.push('items');
  return out;
}

export interface ObscureExtras {
  name?: string;
  occupation?: string;
  age?: number;
  phobia?: string;
  /** The short texts of the first step (the history and the agenda), by field id. */
  text?: Record<string, string>;
}

/** The values of the new sheet: only what was chosen. The equipment goes to the tables of its categories, one row each. */
export function obscureValues(t: Template, choice: ObscureChoice, extras: ObscureExtras): Values {
  const c = obscureBlock(t);
  if (!c) return {};
  const v: Values = {};
  const put = (id: string, value: string | undefined) => {
    const s = (value ?? '').trim();
    if (s) v[id] = s;
  };
  put(c.fields.name, extras.name);
  put(c.fields.occupation, extras.occupation);
  put(c.fields.phobia, extras.phobia);
  if (typeof extras.age === 'number' && Number.isFinite(extras.age) && extras.age > 0) v[c.fields.age] = Math.round(extras.age);
  for (const [id, text] of Object.entries(extras.text ?? {})) if (c.text.includes(id)) put(id, text);
  const energy = obscureEnergy(t, choice.energyDie);
  v[c.fields.pe] = energy;
  v[c.fields.peMax] = energy;
  v[c.fields.flashbacks] = choice.flashbackDie;
  for (const cat of c.equipment) {
    const rows = choice.items
      .filter((i) => i.category === cat.id && i.name.trim() !== '')
      .map((i) => ({
        [cat.name]: i.name.trim(),
        ...(cat.mod && typeof i.mod === 'number' ? { [cat.mod]: i.mod } : {}),
        ...(cat.supply && typeof i.supply === 'number' ? { [cat.supply]: i.supply, ...(i.supplyDice ? { [`${cat.supply}_dice`]: i.supplyDice } : {}) } : {}),
      }));
    if (rows.length > 0) v[cat.table] = rows;
  }
  return v;
}

/** The dice a suggested item's supply is rolled with: its own (a camera takes pictures: 2d6), else the ones of the column (a battery: d6 half hours); none when the category has no supply. */
export function obscureSupplyDice(t: Template, categoryId: string, itemId?: string): string | undefined {
  const c = obscureBlock(t);
  const cat = c?.equipment.find((e) => e.id === categoryId);
  if (!c || !cat?.supply) return undefined;
  const own = cat.items.find((i) => i.id === itemId)?.supply;
  if (own) return own;
  for (const sec of t.sections) {
    for (const f of sec.fields) {
      if (f.type !== 'table' || f.id !== cat.table) continue;
      const col = f.columns.find((x) => x.id === cat.supply);
      if (col?.type === 'supply') return col.dice;
    }
  }
  return undefined;
}

/** The tables of the book that the equipment is rolled on (a die per column of the table, p. 16), in the order of the template. */
export function obscureEquipmentGroups(t: Template): string[] {
  const c = obscureBlock(t);
  return [...new Set((c?.equipment ?? []).map((e) => e.group).filter((g): g is string => !!g))];
}

/**
 * What two dice give on a table of the book: `a` is the die for the left column, `b` the one for the right (1-6 each). Two items, left one first; the
 * category says where each goes on the sheet.
 */
export function obscureEquipmentRoll(t: Template, group: string, a: number, b: number): Array<{ category: string; itemId: string; mod?: number }> {
  const c = obscureBlock(t);
  if (!c || ![a, b].every((d) => Number.isInteger(d) && d >= 1 && d <= 6)) throw new Error('bad equipment dice');
  const out: Array<{ category: string; itemId: string; mod?: number }> = [];
  for (const [col, n] of [['a', a], ['b', b]] as const) {
    for (const cat of c.equipment) {
      if (cat.group !== group) continue;
      const it = cat.items.find((i) => i.roll && i.roll[0] === col && i.roll[1] === n);
      if (it) out.push({ category: cat.id, itemId: it.id, ...(it.mod !== undefined ? { mod: it.mod } : {}) });
    }
  }
  return out;
}

/** The creation block of OBSCURE; undefined for any other kind. */
export function obscureCreation(t: Template): ObscureCreation | undefined {
  return obscureBlock(t);
}

// ---------------------------------------------------------------------------------------------------------------------------------
// Kepler (a homebrew system: the author's creation text and the printed sheet)

export interface KeplerChoice {
  archetype: string;
  /** The traits picked (ids). */
  traits: string[];
  /** The skills outside the archetype that are written into a place of the sheet and bought (the extra skills of the list). */
  bought: string[];
  /** The free points put on each skill, by id (a printed skill or an extra one). */
  points: Record<string, number>;
  /** The place (0-based) of each extra skill in play, by id: the ones of the archetype and the bought ones. */
  slots: Record<string, number>;
}

export type KeplerProblem = 'archetype' | 'traits' | 'excluded' | 'points' | 'level' | 'slots';

const keplerBlock = (t: Template): KeplerCreation | undefined => (t.creation?.kind === 'kepler' ? t.creation : undefined);

/** The creation block of Kepler; undefined for any other kind. */
export function keplerCreation(t: Template): KeplerCreation | undefined {
  return keplerBlock(t);
}

const baseOf = (t: Template, id: string): number => {
  for (const sec of t.sections) {
    for (const f of sec.fields) if (f.id === id && f.type === 'dots') return f.base ?? f.min ?? 0;
  }
  return 0;
};

/** The ids of the skills that have a line of their own on the sheet (the basic, combat and advanced ones), in the order of the template. */
export function keplerPrintedSkills(t: Template): string[] {
  const c = keplerBlock(t);
  if (!c) return [];
  const places = new Set(c.slots.map((s) => s.level));
  return t.sections.flatMap((s) => s.fields).filter((f) => f.type === 'dots' && !places.has(f.id)).map((f) => f.id);
}

/** The extra skills the archetype asks for (the ones the sheet has no line for): they need a place. */
export function keplerArchetypeExtras(t: Template, archetype: string): string[] {
  const c = keplerBlock(t);
  const a = c?.archetypes.find((x) => x.id === archetype);
  return c && a ? a.skills.filter((s) => c.extraSkills.includes(s)) : [];
}

/** The level printed in a place of the sheet for extra skills. */
export function keplerSlotBase(t: Template, index: number): number {
  const c = keplerBlock(t);
  const slot = c?.slots[index];
  return slot ? baseOf(t, slot.level) : 0;
}

/** Every extra skill in play: the archetype's, then the bought ones. */
function extrasInPlay(t: Template, choice: KeplerChoice): string[] {
  return [...keplerArchetypeExtras(t, choice.archetype), ...choice.bought];
}

/** The level of every skill the character has a level in, as the sheet will show it (a skill that stays at its printed level is left out). */
export function keplerLevels(t: Template, choice: KeplerChoice): Record<string, number> {
  const c = keplerBlock(t);
  if (!c) return {};
  const a = c.archetypes.find((x) => x.id === choice.archetype);
  const raise = (id: string) => (a?.skills.includes(id) ? c.archetypeRaise : 0);
  const out: Record<string, number> = {};
  for (const id of keplerPrintedSkills(t)) out[id] = baseOf(t, id) + raise(id) + (choice.points[id] ?? 0);
  for (const id of extrasInPlay(t, choice)) {
    const slot = choice.slots[id];
    out[id] = (typeof slot === 'number' ? keplerSlotBase(t, slot) : 0) + raise(id) + (choice.points[id] ?? 0);
  }
  return out;
}

/** The free points spent: the points on the skills, plus the price of every bought extra skill. */
export function keplerSpent(t: Template, choice: KeplerChoice): number {
  const c = keplerBlock(t);
  if (!c) return 0;
  const points = Object.values(choice.points).reduce((sum, n) => sum + (Number.isFinite(n) ? n : 0), 0);
  return points + c.extraCost * choice.bought.length;
}

/** What is still wrong with the choices; empty when the character can be made. */
export function keplerProblems(t: Template, choice: KeplerChoice): KeplerProblem[] {
  const c = keplerBlock(t);
  if (!c) return ['archetype'];
  const out = new Set<KeplerProblem>();
  if (!c.archetypes.some((a) => a.id === choice.archetype)) {
    out.add('archetype');
    return [...out];
  }
  const known = new Map(c.traits.map((x) => [x.id, x]));
  if (choice.traits.length > c.traitsAtStart || new Set(choice.traits).size !== choice.traits.length || choice.traits.some((id) => !known.has(id))) out.add('traits');
  const groups = choice.traits.map((id) => known.get(id)?.group).filter((g): g is string => !!g);
  if (new Set(groups).size !== groups.length) out.add('excluded');
  const own = keplerArchetypeExtras(t, choice.archetype);
  const inPlay = extrasInPlay(t, choice);
  if (new Set(choice.bought).size !== choice.bought.length || choice.bought.some((id) => !c.extraSkills.includes(id) || own.includes(id))) out.add('slots');
  const printed = new Set(keplerPrintedSkills(t));
  const skills = new Set([...printed, ...inPlay]);
  if (Object.entries(choice.points).some(([id, n]) => !skills.has(id) || !Number.isInteger(n) || n < 0)) out.add('points');
  if (keplerSpent(t, choice) > c.freePoints) out.add('points');
  // every extra skill in play has a place of its own
  const places = inPlay.map((id) => choice.slots[id]);
  if (places.some((p) => !Number.isInteger(p) || (p as number) < 0 || (p as number) >= c.slots.length) || new Set(places).size !== places.length) out.add('slots');
  else if (Object.values(keplerLevels(t, choice)).some((n) => n > c.skillMax)) out.add('level');
  return [...out];
}

export interface KeplerExtras {
  name?: string;
  /** The name of the archetype, in the language of the sheet. */
  archetypeName?: string;
  /** What the sheet writes for the skills outside the printed lines, by id (the labels of the extra skills). */
  skillNames: Record<string, string>;
  /** The name and the effect of the traits picked, by id, in the language of the sheet. */
  traitText: Record<string, { name: string; effect: string }>;
  /** The equipment text (the base kit and the archetype's) and the weapons that go to the table. */
  equipment: string;
  weapons: Array<{ name: string; info?: string }>;
}

/** The values of the new sheet: only what was chosen. A level that is the printed one is not stored (the sheet shows it by itself). */
export function keplerValues(t: Template, choice: KeplerChoice, extras: KeplerExtras): Values {
  const c = keplerBlock(t);
  if (!c) return {};
  const v: Values = {};
  const put = (id: string, value: string | undefined) => {
    const s = (value ?? '').trim();
    if (s) v[id] = s;
  };
  put(c.fields.name, extras.name);
  put(c.fields.archetype, extras.archetypeName);
  if (c.startCredits > 0) v[c.fields.credits] = c.startCredits;
  // the modifiers of the traits: the sheet adds them to 3 (the Pain Threshold) and to Endurance (the Vitality)
  const sum = (key: 'pain' | 'vitality') => choice.traits.reduce((n, id) => n + (c.traits.find((x) => x.id === id)?.[key] ?? 0), 0);
  if (sum('pain') > 0) v[c.fields.painMod] = sum('pain');
  if (sum('vitality') > 0) v[c.fields.vitalityMod] = sum('vitality');
  put(c.fields.equipment, extras.equipment);
  const weapons = extras.weapons.filter((w) => w.name.trim() !== '');
  if (weapons.length > 0) v[c.fields.weapons] = weapons.map((w) => ({ [c.columns.weaponName]: w.name.trim(), ...(w.info?.trim() ? { [c.columns.weaponInfo]: w.info.trim() } : {}) }));
  const traits = choice.traits.map((id) => extras.traitText[id]).filter((x): x is { name: string; effect: string } => !!x);
  if (traits.length > 0) v[c.fields.traits] = traits.map((x) => ({ [c.columns.traitName]: x.name, ...(x.effect ? { [c.columns.traitEffect]: x.effect } : {}) }));
  const levels = keplerLevels(t, choice);
  for (const id of keplerPrintedSkills(t)) if (levels[id] !== undefined && levels[id] !== baseOf(t, id)) v[id] = levels[id]!;
  for (const id of extrasInPlay(t, choice)) {
    const slot = c.slots[choice.slots[id] ?? -1];
    if (!slot) continue;
    put(slot.name, extras.skillNames[id]);
    if (levels[id] !== undefined && levels[id] !== baseOf(t, slot.level)) v[slot.level] = levels[id]!;
  }
  return v;
}

// ---------------------------------------------------------------------------------------------------------------------------------
// Iron Angels (handbook of January 2026, "Ścieżka tworzenia Postaci", printed pp. 26-27)

/** A role of the player's own (p. 25): its name, the name of its professional skill and the Attribute that skill goes with. */
export interface IaOwnRole {
  name: string;
  skill: string;
  attribute: string;
}

export interface IaChoice {
  pr: number;
  age: number;
  service: number;
  archetype: string;
  flaw: string;
  spec: string;
  talent: string;
  /** A role of the book, or empty with `ownRole`. */
  role: string;
  ownRole?: IaOwnRole;
  /** The Power Die of every Attribute that has one: the option id (`k8`, `k10`) the coin gave. */
  power: Record<string, string>;
  attributes: Record<string, number>;
  /** The levels of the skills, the professional one under the level field of its slot; a missing one is 0. */
  skills: Record<string, number>;
  /** How many times each upgrade was taken, by upgrade id. */
  upgrades: Record<string, number>;
  /** How many of each weapon and piece of gear the character takes (a grenade can be taken more than once). */
  weapons: Record<string, number>;
  gear: Record<string, number>;
}

export type IaProblem =
  | 'pr'
  | 'age'
  | 'service'
  | 'archetype'
  | 'flaw'
  | 'spec'
  | 'talent'
  | 'role'
  | 'power'
  | 'attribute_range'
  | 'attribute_points'
  | 'skill_range'
  | 'skill_points'
  | 'professional'
  | 'upgrades'
  | 'gearport'
  | 'only';

const iaBlock = (t: Template): IronAngelsCreation | undefined => (t.creation?.kind === 'ironangels' ? t.creation : undefined);

/** The creation block of Iron Angels; undefined for any other kind. */
export function ironAngelsCreation(t: Template): IronAngelsCreation | undefined {
  return iaBlock(t);
}

/** The Attribute the professional skill of the chosen role goes with. */
export function iaRoleAttribute(t: Template, choice: Pick<IaChoice, 'role' | 'ownRole'>): string | undefined {
  const c = iaBlock(t);
  if (!c) return undefined;
  if (choice.role) return c.roles.find((r) => r.id === choice.role)?.attribute;
  return choice.ownRole && c.profSlots[choice.ownRole.attribute] ? choice.ownRole.attribute : undefined;
}

/** The highest an Attribute can start at: the main one of the specialisation up to `mainMax`, the others up to `attributeMax` (p. 27). */
export function iaAttributeCap(t: Template, spec: string, attribute: string): number {
  const c = iaBlock(t);
  if (!c) return 0;
  return c.specializations.find((s) => s.id === spec)?.main === attribute ? c.mainMax : c.attributeMax;
}

/** The lowest and highest a skill can start at (p. 27): the specialisation's three up to 4, every other one up to 2, the professional one of the role at least 2; another Attribute's professional slot stays empty. */
export function iaSkillRange(t: Template, choice: Pick<IaChoice, 'spec' | 'role' | 'ownRole'>, skill: string): { min: number; max: number } {
  const c = iaBlock(t);
  if (!c) return { min: 0, max: 0 };
  const slotOf = Object.entries(c.profSlots).find(([, s]) => s.level === skill)?.[0];
  if (slotOf !== undefined) return slotOf === iaRoleAttribute(t, choice) ? { min: c.professionalMin, max: c.professionalMax } : { min: 0, max: 0 };
  const spec = c.specializations.find((s) => s.id === choice.spec);
  return { min: 0, max: spec?.skills.includes(skill) ? c.specSkillMax : c.otherSkillMax };
}

/** The skills of the sheet in the order of the template (with the professional slots), each with its Attribute. */
export function iaSkills(t: Template): Array<{ id: string; attribute: string; professional: boolean }> {
  const c = iaBlock(t);
  if (!c) return [];
  const prof = new Set(Object.values(c.profSlots).map((s) => s.level));
  return creationLayout(t).skills.map((s) => ({ ...s, professional: prof.has(s.id) }));
}

/** GearPort slots the armour has with the chosen upgrades (p. 32, Cargo p. 34). */
export function iaGearPortMax(t: Template, upgrades: Record<string, number>): number {
  const c = iaBlock(t);
  if (!c) return 0;
  const cargo = c.upgrades.find((u) => u.field === c.cargo.field);
  return c.gearPort + (cargo ? (upgrades[cargo.id] ?? 0) * c.cargo.slots : 0);
}

/** GearPort slots the chosen weapons and gear take (the service pistol none). */
export function iaGearPortUsed(t: Template, choice: Pick<IaChoice, 'weapons' | 'gear'>): number {
  const c = iaBlock(t);
  if (!c) return 0;
  let n = 0;
  for (const w of c.weapons) n += (w.gearPort ?? 0) * (choice.weapons[w.id] ?? 0);
  for (const g of c.gear) n += (g.gearPort ?? 0) * (choice.gear[g.id] ?? 0);
  return n;
}

const sumOf = (r: Record<string, number>) => Object.values(r).reduce((a, b) => a + (Number.isFinite(b) ? b : 0), 0);

/** What is still wrong with the choices; empty when the character can be made. */
export function iaProblems(t: Template, choice: IaChoice): IaProblem[] {
  const c = iaBlock(t);
  if (!c) return ['pr'];
  const out: IaProblem[] = [];
  const int = (n: number) => Number.isInteger(n);
  if (!int(choice.pr) || choice.pr < c.pr.min || choice.pr > c.pr.max) out.push('pr');
  if (!int(choice.age) || choice.age < 1 || choice.age > 150) out.push('age');
  if (!int(choice.service) || choice.service < 0 || choice.service > c.serviceMax) out.push('service');
  const arch = c.archetypes.find((a) => a.id === choice.archetype);
  if (!arch) out.push('archetype');
  else if (!arch.flaws.includes(choice.flaw)) out.push('flaw');
  const spec = c.specializations.find((s) => s.id === choice.spec);
  if (!spec) out.push('spec');
  else if (!spec.talents.includes(choice.talent)) out.push('talent');
  const own = choice.ownRole;
  const roleOk = choice.role ? c.roles.some((r) => r.id === choice.role) : Boolean(own && own.name.trim() && own.skill.trim() && c.profSlots[own.attribute]);
  if (!roleOk) out.push('role');
  const powerFields = Object.keys(t.ironangels?.power ?? {});
  if (powerFields.some((a) => choice.power[a] !== c.coin.heads && choice.power[a] !== c.coin.tails)) out.push('power');
  const layout = creationLayout(t);
  const attr = layout.attributes.map((id) => choice.attributes[id] ?? 0);
  if (attr.some((n, i) => !int(n) || n < c.attributeMin || n > iaAttributeCap(t, choice.spec, layout.attributes[i]!))) out.push('attribute_range');
  if (attr.reduce((a, b) => a + b, 0) !== c.attributePoints) out.push('attribute_points');
  const skills = iaSkills(t);
  const roleAttr = iaRoleAttribute(t, choice);
  const profLevel = roleAttr ? c.profSlots[roleAttr]?.level : undefined;
  let skillBad = false;
  for (const s of skills) {
    const n = choice.skills[s.id] ?? 0;
    const r = iaSkillRange(t, choice, s.id);
    if (s.id === profLevel) {
      if (!int(n) || n < r.min || n > r.max) out.push('professional');
    } else if (!int(n) || n < r.min || n > r.max) skillBad = true;
  }
  if (skillBad) out.push('skill_range');
  if (skills.reduce((a, s) => a + (choice.skills[s.id] ?? 0), 0) !== c.skillPoints) out.push('skill_points');
  const upgradesBad = c.upgrades.some((u) => {
    const n = choice.upgrades[u.id] ?? 0;
    return !int(n) || n < 0 || n > u.max;
  });
  if (upgradesBad || sumOf(choice.upgrades) > choice.pr) out.push('upgrades');
  const counts = [...Object.values(choice.weapons), ...Object.values(choice.gear)];
  if (counts.some((n) => !int(n) || n < 0 || n > 20) || iaGearPortUsed(t, choice) > iaGearPortMax(t, choice.upgrades)) out.push('gearport');
  if (c.gear.some((g) => g.only && (choice.gear[g.id] ?? 0) > 0 && g.only !== choice.spec)) out.push('only');
  return out;
}

export interface IaExtras {
  name?: string;
  squad?: string;
  /** What the player reads, in the language of the sheet, by the label key (`creation.archetype.x`, `creation.rank.2`...). */
  label(key: string): string;
  /** The turning point as written (picked from the list or the player's own). */
  turningPoint?: string;
  goal?: string;
  /** Who each relation is, by relation id. */
  relations?: Record<string, string>;
  /** The short texts of the last step, by field id. */
  text?: Record<string, string>;
}

/** The values of the new sheet. Resilience, armour points, energy and the GearPort are worked out by the sheet's formulas. */
export function iaValues(t: Template, choice: IaChoice, x: IaExtras): Values {
  const c = iaBlock(t);
  if (!c) return {};
  const v: Values = {};
  const put = (id: string, value: string | undefined) => {
    const s = (value ?? '').trim();
    if (s) v[id] = s;
  };
  const f = c.fields;
  put(f.name, x.name);
  put(f.squad, x.squad);
  v[f.pr] = choice.pr;
  put(f.rank, x.label(`creation.rank.${Math.min(6, Math.max(1, choice.pr))}`));
  v[f.age] = choice.age;
  v[f.service] = choice.service;
  put(f.archetype, x.label(`creation.archetype.${choice.archetype}`));
  put(f.flaw, x.label(`creation.flaw.${choice.flaw}`));
  put(f.specialization, x.label(`creation.spec.${choice.spec}`));
  const role = c.roles.find((r) => r.id === choice.role);
  put(f.role, role ? x.label(`creation.role.${role.id}`) : choice.ownRole?.name);
  put(f.turningPoint, x.turningPoint);
  put(f.goal, x.goal);
  for (const [attr, field] of Object.entries(t.ironangels?.power ?? {})) if (choice.power[attr]) v[field] = choice.power[attr]!;
  const layout = creationLayout(t);
  for (const id of layout.attributes) v[id] = choice.attributes[id] ?? c.attributeMin;
  for (const s of iaSkills(t)) if ((choice.skills[s.id] ?? 0) > 0) v[s.id] = choice.skills[s.id]!;
  const roleAttr = iaRoleAttribute(t, choice);
  const slot = roleAttr ? c.profSlots[roleAttr] : undefined;
  if (slot) put(slot.name, role ? x.label(`creation.prof.${role.skill}`) : choice.ownRole?.skill);
  for (const u of c.upgrades) if ((choice.upgrades[u.id] ?? 0) > 0) v[u.field] = choice.upgrades[u.id]!;
  const tb = c.tables;
  v[tb.talents.table] = [{ [tb.talents.name]: x.label(`creation.talent.${choice.talent}`), [tb.talents.note]: x.label(`creation.talent.${choice.talent}.desc`) }];
  // one row per item, with the count in the name when there is more than one; a GearPort that is not whole (grenades take half a slot) is written in the traits,
  // because the column keeps whole numbers
  const gp = (n: number, traits: string): { gp?: number; traits: string } => {
    if (Number.isInteger(n)) return { gp: n, traits };
    const shown = String(n).replace('.', x.label('creation.decimal') === 'creation.decimal' ? '.' : x.label('creation.decimal'));
    return { traits: `${traits} (GearPort ${shown})` };
  };
  const named = (key: string, n: number) => (n > 1 ? `${x.label(key)} ×${n}` : x.label(key));
  const weaponRows: Array<Record<string, unknown>> = [];
  for (const w of c.weapons) {
    const n = choice.weapons[w.id] ?? 0;
    if (n <= 0) continue;
    const g = w.gearPort !== undefined ? gp(w.gearPort * n, x.label(`creation.weapon.${w.id}.traits`)) : { traits: x.label(`creation.weapon.${w.id}.traits`) };
    weaponRows.push({
      [tb.weapons.name]: named(`creation.weapon.${w.id}`, n),
      ...(w.damage !== undefined ? { [tb.weapons.damage]: w.damage } : {}),
      [tb.weapons.mod]: w.mod,
      ...(w.range ? { [tb.weapons.range]: w.range } : {}),
      ...(g.gp !== undefined ? { [tb.weapons.gearPort]: g.gp } : {}),
      [tb.weapons.traits]: g.traits,
    });
  }
  if (weaponRows.length > 0) v[tb.weapons.table] = weaponRows as Values[string];
  const gearRows: Array<Record<string, unknown>> = [];
  for (const it of c.gear) {
    const n = choice.gear[it.id] ?? 0;
    if (n <= 0) continue;
    const g = gp((it.gearPort ?? 0) * n, x.label(`creation.gear.${it.id}.traits`));
    gearRows.push({ [tb.gear.name]: named(`creation.gear.${it.id}`, n), ...(g.gp !== undefined ? { [tb.gear.gearPort]: g.gp } : {}), [tb.gear.note]: g.traits });
  }
  if (gearRows.length > 0) v[tb.gear.table] = gearRows as Values[string];
  const rel = c.relations.map((r) => {
    const who = (x.relations?.[r] ?? '').trim();
    return { [tb.relations.kind]: x.label(`creation.relation.${r}`), ...(who ? { [tb.relations.who]: who } : {}) };
  });
  v[tb.relations.table] = rel as Values[string];
  for (const [id, text] of Object.entries(x.text ?? {})) if (c.text.includes(id)) put(id, text);
  return v;
}
