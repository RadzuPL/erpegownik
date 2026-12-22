import type { Values } from './compute';
import { combatAmount } from './fallout';
import type { FalloutCreation, FalloutEntry, Template } from './schema';

/**
 * The creation of a Fallout 2D20 character (Polish edition, printed pp. 51-81): the arithmetic of the wizard, apart from the screen, so that it is tested and
 * the browser only draws it. The numbers come from the template (`creation`, kind `fallout`).
 */

export interface FalloutChoice {
  origin: string;
  /** A survivor's traits (two, or one and a second perk; p. 55). */
  traits: string[];
  /** The attributes as bought with points, before what the origin and a trait add. */
  attributes: Record<string, number>;
  /** The attributes a trait raises by one. */
  raised: string[];
  specs: string[];
  /** Skill points put into each skill, on top of the level a specialisation starts at. */
  skills: Record<string, number>;
  perks: string[];
  kit: string;
  /** Which option is taken, by the key of the choice (`kit:<id>`, `spec:<skill>`). */
  options: Record<string, number>;
  /** The side a single armour piece is worn on, by the id of the item. */
  sides: Record<string, 1 | 2>;
  /** The faces of the Combat Dice rolled for the amounts, by the key of the entry (`foAmounts`), and the d20s of the extra caps. */
  dice: Record<string, number[]>;
  trinket: string;
}

export type FalloutProblem = 'origin' | 'traits' | 'attribute_range' | 'attribute_points' | 'raised' | 'specs' | 'skill_range' | 'skill_points' | 'perks' | 'kit' | 'options' | 'dice';

export function falloutCreation(t: Template): FalloutCreation | undefined {
  return t.creation?.kind === 'fallout' ? t.creation : undefined;
}

export const foOrigin = (c: FalloutCreation, choice: Pick<FalloutChoice, 'origin'>) => c.origins.find((o) => o.id === choice.origin);

const pickedTraits = (c: FalloutCreation, choice: FalloutChoice) => (foOrigin(c, choice)?.traits ? c.traits.filter((x) => choice.traits.includes(x.id)) : []);

/** Points of attributes still to spend: raising costs one, lowering below the base gives one back (p. 59). */
export function foAttributePointsLeft(c: FalloutCreation, choice: FalloutChoice): number {
  return c.points - c.attributes.reduce((n, id) => n + (choice.attributes[id] ?? c.base) - c.base, 0);
}

/** The highest an attribute can be: the origin's limit, else the common one. */
export const foAttributeMax = (c: FalloutCreation, choice: FalloutChoice, id: string): number => foOrigin(c, choice)?.max?.[id] ?? c.max;

/** An attribute with what the origin and a trait add. */
export function foAttribute(c: FalloutCreation, choice: FalloutChoice, id: string): number {
  return (choice.attributes[id] ?? c.base) + (foOrigin(c, choice)?.add?.[id] ?? 0) + (foRaises(c, choice) > 0 && choice.raised.includes(id) ? 1 : 0);
}

/** How many attributes a trait lets the player raise by one. */
export const foRaises = (c: FalloutCreation, choice: FalloutChoice): number => pickedTraits(c, choice).reduce((n, x) => n + (x.attributes ?? 0), 0);

export const foSpecCount = (c: FalloutCreation, choice: FalloutChoice): number =>
  c.specs + (foOrigin(c, choice)?.specs?.count ?? 0) + pickedTraits(c, choice).reduce((n, x) => n + (x.specs ?? 0), 0);

export const foSkill = (c: FalloutCreation, choice: FalloutChoice, id: string): number => (choice.specs.includes(id) ? c.specLevel : 0) + (choice.skills[id] ?? 0);

export const foSkillPointsLeft = (c: FalloutCreation, choice: FalloutChoice): number =>
  c.skillPoints + foAttribute(c, choice, c.skillAttribute) - Object.values(choice.skills).reduce((a, b) => a + b, 0);

/** One perk; a survivor with a single trait has two (p. 55). */
export const foPerkCount = (c: FalloutCreation, choice: FalloutChoice): number => (foOrigin(c, choice)?.traits && choice.traits.length === 1 ? 2 : 1);

/** Whether the character meets the requirements of a perk. */
export function foPerkOpen(c: FalloutCreation, choice: FalloutChoice, id: string): boolean {
  const perk = c.perks.find((p) => p.id === id);
  if (!perk || (perk.not && choice.perks.includes(perk.not))) return false;
  return Object.entries(perk.needs ?? {}).every(([a, n]) => foAttribute(c, choice, a) >= n);
}

/** The choices of equipment the character has to make: those of the kit, then those of the specialised skills. */
export function foChoices(c: FalloutCreation, choice: FalloutChoice): Array<{ key: string; id: string; options: FalloutEntry[][] }> {
  const kit = c.kits.find((k) => k.id === choice.kit);
  return [
    ...(kit?.choices ?? []).map((x) => ({ key: `kit:${x.id}`, id: x.id, options: x.options })),
    ...c.specGear.flatMap((g) => (g.choice && choice.specs.includes(g.skill) ? [{ key: `spec:${g.skill}`, id: g.choice.id, options: g.choice.options }] : [])),
  ];
}

export interface FalloutThing {
  /** Where it comes from; also the key of the dice rolled for its amount. */
  key: string;
  item: string;
  base: number;
  dice: number;
  /** The clothes and armour of the kit are worn; what a specialisation brings is carried. */
  worn: boolean;
}

/** Everything the character starts with, as far as it is chosen, in the order of the kit. */
export function foThings(c: FalloutCreation, choice: FalloutChoice): FalloutThing[] {
  const kit = c.kits.find((k) => k.id === choice.kit);
  const picked = (key: string): number => choice.options[key] ?? -1;
  const out: FalloutThing[] = [];
  const add = (key: string, list: FalloutEntry[], worn: boolean) =>
    list.forEach((e, i) => {
      let item: string | undefined;
      if ('item' in e) item = e.item;
      else if ('ammoFor' in e) {
        const option = kit?.choices.find((x) => x.id === e.ammoFor)?.options[picked(`kit:${e.ammoFor}`)];
        item = option?.map((o) => ('item' in o ? c.items[o.item]?.weapon?.ammo : undefined)).find(Boolean);
      } else item = out.map((o) => c.items[o.item]?.weapon).find((w) => w?.skill === e.ammoOwned && w.ammo)?.ammo;
      if (item) out.push({ key: `${key}:${i}`, item, base: e.base ?? (e.dice ? 0 : 1), dice: e.dice ?? 0, worn });
    });
  add('kit', kit?.items ?? [], true);
  for (const x of kit?.choices ?? []) add(`kit:${x.id}`, x.options[picked(`kit:${x.id}`)] ?? [], true);
  for (const g of c.specGear) {
    if (!choice.specs.includes(g.skill)) continue;
    add(`spec:${g.skill}`, g.items, false);
    if (g.choice) add(`spec:${g.skill}:pick`, g.choice.options[picked(`spec:${g.skill}`)] ?? [], false);
  }
  return out;
}

/** The d20s of extra caps a specialised skill brings (Barter, p. 80), by the key of their dice. */
export const foCapsDice = (c: FalloutCreation, choice: FalloutChoice): Array<{ key: string; dice: number }> =>
  c.specGear.flatMap((g) => (g.capsDice && choice.specs.includes(g.skill) ? [{ key: `caps:${g.skill}`, dice: g.capsDice }] : []));

/** What has to be rolled for the amounts: the key, how many dice and with how many sides. */
export const foAmounts = (c: FalloutCreation, choice: FalloutChoice): Array<{ key: string; dice: number; sides: 6 | 20 }> => [
  ...foThings(c, choice).filter((x) => x.dice > 0).map((x) => ({ key: x.key, dice: x.dice, sides: 6 as const })),
  ...foCapsDice(c, choice).map((x) => ({ ...x, sides: 20 as const })),
];

export const foCount = (x: FalloutThing, choice: FalloutChoice): number => combatAmount(x.base, choice.dice[x.key] ?? []);

export function foCaps(c: FalloutCreation, choice: FalloutChoice): number {
  const kit = c.kits.find((k) => k.id === choice.kit);
  return (kit?.caps ?? 0) + foCapsDice(c, choice).reduce((n, x) => n + (choice.dice[x.key] ?? []).reduce((a, b) => a + b, 0), 0);
}

const distinct = (list: string[]): boolean => new Set(list).size === list.length;

/** What is still wrong with the choices; empty when the character can be made. */
export function falloutProblems(t: Template, choice: FalloutChoice): FalloutProblem[] {
  const c = falloutCreation(t);
  const origin = c && foOrigin(c, choice);
  if (!c || !origin) return ['origin'];
  const out: FalloutProblem[] = [];
  const skillIds = (t.fallout?.skills ?? []).map((k) => k.skill);
  if (origin.traits ? choice.traits.length < 1 || choice.traits.length > 2 || !distinct(choice.traits) || choice.traits.some((x) => !c.traits.some((y) => y.id === x)) : choice.traits.length > 0) out.push('traits');
  if (
    Object.keys(choice.attributes).some((id) => !c.attributes.includes(id)) ||
    c.attributes.some((id) => {
      const bought = choice.attributes[id] ?? c.base;
      return !Number.isInteger(bought) || bought < c.min || bought > c.max || foAttribute(c, choice, id) > foAttributeMax(c, choice, id);
    })
  )
    out.push('attribute_range');
  if (foAttributePointsLeft(c, choice) !== 0) out.push('attribute_points');
  if (choice.raised.length !== foRaises(c, choice) || !distinct(choice.raised) || choice.raised.some((id) => !c.attributes.includes(id))) out.push('raised');
  const from = origin.specs?.from;
  if (choice.specs.length !== foSpecCount(c, choice) || !distinct(choice.specs) || choice.specs.some((id) => !skillIds.includes(id)) || (from && !choice.specs.some((id) => from.includes(id)))) out.push('specs');
  if (Object.entries(choice.skills).some(([id, n]) => !skillIds.includes(id) || !Number.isInteger(n) || n < 0 || foSkill(c, choice, id) > c.skillMax)) out.push('skill_range');
  if (foSkillPointsLeft(c, choice) !== 0) out.push('skill_points');
  if (choice.perks.length !== foPerkCount(c, choice) || !distinct(choice.perks) || choice.perks.some((id) => !foPerkOpen(c, choice, id))) out.push('perks');
  if (!origin.kits.includes(choice.kit)) out.push('kit');
  if (foChoices(c, choice).some((x) => !x.options[choice.options[x.key] ?? -1])) out.push('options');
  if (foAmounts(c, choice).some((x) => choice.dice[x.key]?.length !== x.dice || choice.dice[x.key]!.some((n) => !Number.isInteger(n) || n < 1 || n > x.sides))) out.push('dice');
  return out;
}

export interface FalloutExtras {
  name: string;
  /** A label of the sheet in its language; undefined when there is none. */
  text(key: string): string | undefined;
}

/** The values of the new sheet: only what was chosen or rolled; everything the sheet works out by itself is left to it. */
export function falloutValues(t: Template, choice: FalloutChoice, extras: FalloutExtras): Values {
  const c = falloutCreation(t);
  const origin = c && foOrigin(c, choice);
  if (!c || !origin || !t.fallout) return {};
  const label = (key: string) => extras.text(key) ?? key;
  const words = (kind: string, ids: string[] | undefined) => (ids ?? []).map((id) => label(`creation.${kind}.${id}`)).join(', ');
  const v: Values = {};
  const plus = (id: string, n: number) => {
    v[id] = (typeof v[id] === 'number' ? (v[id] as number) : 0) + n;
  };
  if (extras.name.trim()) v[c.fields.name] = extras.name.trim();
  v[c.fields.origin] = label(`creation.origin.${origin.id}`);
  v[c.fields.level] = 1;
  const traits = pickedTraits(c, choice);
  v[c.fields.originTrait] = [
    ...(origin.traits ? [] : [`${label(`creation.origin.${origin.id}.trait`)}: ${label(`creation.origin.${origin.id}.hint`)}`]),
    ...traits.map((x) => `${label(`creation.trait.${x.id}`)}: ${label(`creation.trait.${x.id}.hint`)}`),
  ].join('\n');
  for (const x of traits) for (const [id, value] of Object.entries(x.set ?? {})) v[id] = value;
  for (const id of c.attributes) v[id] = foAttribute(c, choice, id);
  for (const k of t.fallout.skills) {
    const level = foSkill(c, choice, k.skill);
    if (level > 0) v[k.skill] = level;
    if (choice.specs.includes(k.skill)) v[k.spec] = true;
  }

  const resist = { phys: 0, energy: 0, rad: 0 };
  const perks = c.perks.filter((p) => choice.perks.includes(p.id));
  for (const p of perks) {
    for (const [id, n] of Object.entries(p.add ?? {})) plus(id, n);
    for (const k of ['phys', 'energy', 'rad'] as const) resist[k] += p.resist?.[k] ?? 0;
  }
  const { weapons: wt, ammo: at, gear: gt, perks: pt } = c.tables;
  v[pt.table] = perks.map((p) => ({ [pt.name]: label(`creation.perk.${p.id}`), [pt.rank]: 1, [pt.effect]: label(`creation.perk.${p.id}.hint`) }));

  const things = foThings(c, choice);
  const weapons: Array<Record<string, unknown>> = [];
  const ammo = new Map<string, number>();
  const gear = new Map<string, number>();
  // in one place the better of the clothes and the armour counts, they do not add up (p. 130)
  const parts: Record<string, { phys: number; energy: number; rad: number }> = {};
  const weaponRow = (id: string) => {
    const item = c.items[id];
    const w = item?.weapon;
    const target = t.fallout!.skills.find((k) => k.skill === w?.skill)?.target;
    if (!w || !target) return;
    const row: Record<string, unknown> = { [wt.name]: label(`creation.item.${id}`), [wt.skill]: target, [wt.dice]: w.dice, [wt.type]: w.type };
    if (w.effects) row[wt.effects] = words('effect', w.effects);
    if (w.rate !== undefined) row[wt.rate] = w.rate;
    if (w.range) row[wt.range] = w.range;
    if (w.qualities) row[wt.qualities] = words('quality', w.qualities);
    if (w.ammo) row[wt.ammo] = label(`creation.item.${w.ammo}`);
    if (item.weight && !item.thrown) row[wt.weight] = item.weight;
    weapons.push(row);
  };
  for (const id of c.always) weaponRow(id);
  for (const x of things) {
    const item = c.items[x.item];
    if (!item) continue;
    const n = foCount(x, choice);
    if (item.ammo) ammo.set(x.item, (ammo.get(x.item) ?? 0) + n);
    else {
      if (item.weapon) weaponRow(x.item);
      if (!item.weapon || item.thrown) gear.set(x.item, (gear.get(x.item) ?? 0) + n);
    }
    for (const [id, d] of Object.entries(item.add ?? {})) plus(id, d);
    if (item.armor && x.worn) {
      const where = item.armor.side ? [`${item.armor.side}${choice.sides[x.item] ?? 1}`] : (item.armor.parts ?? []);
      for (const part of where) {
        const now = (parts[part] ??= { phys: 0, energy: 0, rad: 0 });
        for (const k of ['phys', 'energy', 'rad'] as const) now[k] = Math.max(now[k], item.armor[k]);
      }
    }
  }
  for (const part of ['head', 'torso', 'arm1', 'arm2', 'leg1', 'leg2']) {
    for (const k of ['phys', 'energy', 'rad'] as const) {
      const n = (parts[part]?.[k] ?? 0) + resist[k];
      if (n > 0) v[`${part}_${k}`] = n;
    }
  }
  if (weapons.length > 0) v[wt.table] = weapons;
  if (ammo.size > 0) v[at.table] = [...ammo].map(([id, n]) => ({ [at.name]: label(`creation.item.${id}`), [at.count]: n }));
  const gearRows: Array<Record<string, unknown>> = [...gear].map(([id, n]) => {
    const note = extras.text(`creation.item.${id}.note`);
    const side = c.items[id]?.armor?.side;
    const name = label(`creation.item.${id}`) + (side ? ` (${label(`creation.place.${side}${choice.sides[id] ?? 1}`)})` : '');
    return { [gt.name]: name, [gt.count]: n, ...(c.items[id]?.weight ? { [gt.weight]: c.items[id]!.weight } : {}), ...(note ? { [gt.note]: note } : {}) };
  });
  if (c.kits.find((k) => k.id === choice.kit)?.trinket && choice.trinket.trim()) {
    const note = extras.text('creation.trinket.note');
    gearRows.push({ [gt.name]: choice.trinket.trim(), [gt.count]: 1, ...(note ? { [gt.note]: note } : {}) });
  }
  if (gearRows.length > 0) v[gt.table] = gearRows;
  const caps = foCaps(c, choice);
  if (caps > 0) v[c.fields.caps] = caps;
  return v;
}

/** What is wrong with the `creation` block of a template (see `validate.ts`): ids that point at nothing. */
export function falloutCreationErrors(t: Template): string[] {
  const c = falloutCreation(t);
  if (!c) return [];
  const errors: string[] = [];
  if (!t.fallout) return ['creation "fallout" needs the block "fallout"'];
  const flat = t.sections.flatMap((s) => s.fields);
  const typeOf = (id: string) => flat.find((f) => f.id === id)?.type;
  const skills = new Set(t.fallout.skills.map((k) => k.skill));
  const attributes = new Set(c.attributes);
  const fail = (where: string, id: string) => errors.push(`creation.${where}: unknown "${id}"`);
  for (const [role, id] of Object.entries(c.fields)) if (!typeOf(id)) fail(`fields.${role}`, id);
  for (const id of c.attributes) if (typeOf(id) !== 'number') fail('attributes', id);
  if (!attributes.has(c.skillAttribute)) fail('skillAttribute', c.skillAttribute);
  for (const a of c.arrays) if (a.reduce((n, x) => n + x - c.base, 0) !== c.points) errors.push(`creation.arrays: ${a.join(', ')} does not come to the points`);
  const numbers = (where: string, add: Record<string, number> | undefined) => Object.keys(add ?? {}).forEach((id) => typeOf(id) !== 'number' && fail(where, id));
  for (const o of c.origins) {
    for (const id of [...Object.keys(o.add ?? {}), ...Object.keys(o.max ?? {})]) if (!attributes.has(id)) fail(`origins.${o.id}`, id);
    for (const id of o.specs?.from ?? []) if (!skills.has(id)) fail(`origins.${o.id}.specs`, id);
    for (const id of o.kits) if (!c.kits.some((k) => k.id === id)) fail(`origins.${o.id}.kits`, id);
  }
  for (const x of c.traits) for (const [id, value] of Object.entries(x.set ?? {})) if (typeOf(id) !== (value === true ? 'checkbox' : 'number')) fail(`traits.${x.id}`, id);
  for (const p of c.perks) {
    for (const id of Object.keys(p.needs ?? {})) if (!attributes.has(id)) fail(`perks.${p.id}`, id);
    if (p.not && !c.perks.some((x) => x.id === p.not)) fail(`perks.${p.id}.not`, p.not);
    numbers(`perks.${p.id}.add`, p.add);
  }
  for (const [id, item] of Object.entries(c.items)) {
    if (item.weapon && !skills.has(item.weapon.skill)) fail(`items.${id}`, item.weapon.skill);
    if (item.weapon?.ammo && !c.items[item.weapon.ammo]?.ammo) fail(`items.${id}.ammo`, item.weapon.ammo);
    numbers(`items.${id}.add`, item.add);
  }
  const entries = (where: string, list: FalloutEntry[], choices: Array<{ id: string }> = []) => {
    for (const e of list) {
      if ('item' in e && !c.items[e.item]) fail(where, e.item);
      if ('ammoFor' in e && !choices.some((x) => x.id === e.ammoFor)) fail(where, e.ammoFor);
      if ('ammoOwned' in e && !skills.has(e.ammoOwned)) fail(where, e.ammoOwned);
    }
  };
  for (const id of c.always) if (!c.items[id]?.weapon) fail('always', id);
  for (const k of c.kits) {
    entries(`kits.${k.id}`, k.items, k.choices);
    for (const x of k.choices) for (const o of x.options) entries(`kits.${k.id}.${x.id}`, o);
  }
  for (const g of c.specGear) {
    if (!skills.has(g.skill)) fail('specGear', g.skill);
    entries(`specGear.${g.skill}`, g.items);
    for (const o of g.choice?.options ?? []) entries(`specGear.${g.skill}`, o);
  }
  for (const [name, table] of Object.entries(c.tables)) {
    const { table: id, ...columns } = table;
    const f = flat.find((x) => x.id === id);
    if (f?.type !== 'table') fail(`tables.${name}`, id);
    else for (const col of Object.values(columns)) if (!f.columns.some((x) => x.id === col)) fail(`tables.${name}`, col);
  }
  return errors;
}
