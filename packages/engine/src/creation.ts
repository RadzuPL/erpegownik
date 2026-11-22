import type { Values } from './compute';
import type { Template } from './schema';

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
  if (!c) return 0;
  return c.attributePoints === 'age' ? age : c.attributePoints;
}

/** The most dots a skill can get at creation: the key skills of the Type up to `keySkillMax`, the others up to `otherSkillMax` (p. 61). */
export function skillCap(t: Template, type: string, skill: string): number {
  const c = t.creation;
  const ty = c?.types.find((x) => x.id === type);
  if (!c || !ty) return 0;
  return ty.keySkills.includes(skill) ? c.keySkillMax : c.otherSkillMax;
}

export type CreationProblem = 'type' | 'age' | 'attribute_range' | 'attribute_points' | 'skill_range' | 'skill_points';

/** What is still wrong with the choices; empty when the character can be made. */
export function creationProblems(t: Template, choice: CreationChoice): CreationProblem[] {
  const c = t.creation;
  if (!c) return ['type'];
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
  if (!c) return {};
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
