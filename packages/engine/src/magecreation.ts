import type { Values } from './compute';
import type { MageCreation, Template } from './schema';

/**
 * The creation of a mage (Polish 2nd-edition handbook, pp. 86-87, 138-139): the arithmetic of the wizard, apart from the screen, so that it is tested and the
 * browser only draws it. The numbers come from the template (`creation`, kind `mage`). The dots bought with freebie points are kept apart from the ones of the
 * earlier steps, so that going back to a step never changes what a freebie point paid for.
 */

export interface MageGroup {
  id: string;
  fields: string[];
}

export interface MageLayout {
  attributes: MageGroup[];
  abilities: MageGroup[];
  spheres: string[];
}

export interface MageChoice {
  /** The groups of Attributes, then of Abilities, from the one with the most points to the one with the fewest. */
  attributeOrder: string[];
  abilityOrder: string[];
  /** Dots put on Attributes (above the one everybody has), Abilities and Spheres (without the Tradition's own dot), by field id. */
  dots: Record<string, number>;
  /** Backgrounds by the id of the suggestion. */
  backgrounds: Record<string, number>;
  /** The Tradition's Sphere, without the prefix. */
  affinity: string;
  /** Dots bought with freebie points, by field id (Attributes, Abilities, Spheres, Arete, Willpower). */
  bought: Record<string, number>;
  boughtBackgrounds: Record<string, number>;
  /** Freebie points turned into Quintessence. */
  boughtQuintessence: number;
}

export type MageProblem = 'affinity' | 'attributes' | 'abilities' | 'backgrounds' | 'spheres' | 'freebies' | 'range' | 'arete';

export function mageCreation(t: Template): MageCreation | undefined {
  return t.creation?.kind === 'mage' ? t.creation : undefined;
}

const flat = (t: Template) => t.sections.flatMap((s) => s.fields);

function groupsOf(t: Template, pool: 'attribute' | 'ability'): MageGroup[] {
  const out: MageGroup[] = [];
  for (const f of flat(t)) {
    if (f.type !== 'dots' || f.pool !== pool || !f.group) continue;
    const g = out.find((x) => x.id === f.group);
    if (g) g.fields.push(f.id);
    else out.push({ id: f.group, fields: [f.id] });
  }
  return out;
}

/** The groups of Attributes and Abilities and the Spheres, in the order of the template. */
export function mageLayout(t: Template): MageLayout {
  const c = mageCreation(t);
  const aff = flat(t).find((f) => f.id === c?.fields.affinity);
  const spheres = c && aff?.type === 'text' ? (aff.options ?? []).map((o) => c.spherePrefix + o) : [];
  return { attributes: groupsOf(t, 'attribute'), abilities: groupsOf(t, 'ability'), spheres };
}

const baseOf = (t: Template, id: string): number => {
  const f = flat(t).find((x) => x.id === id);
  return f?.type === 'dots' || f?.type === 'number' ? (f.base ?? f.min ?? 0) : 0;
};
const maxOf = (t: Template, id: string): number => {
  const f = flat(t).find((x) => x.id === id);
  return f?.type === 'dots' || f?.type === 'number' ? (f.max ?? 5) : 5;
};

/** The points left in a group; negative when too many are spent. */
export function mageGroupLeft(t: Template, choice: MageChoice, kind: 'attributes' | 'abilities', group: string): number {
  const c = mageCreation(t)!;
  const [order, points] = kind === 'attributes' ? [choice.attributeOrder, c.attributePoints] : [choice.abilityOrder, c.abilityPoints];
  const fields = mageLayout(t)[kind].find((g) => g.id === group)?.fields ?? [];
  return (points[order.indexOf(group)] ?? 0) - fields.reduce((n, id) => n + (choice.dots[id] ?? 0), 0);
}

export const mageBackgroundsLeft = (t: Template, choice: MageChoice): number =>
  mageCreation(t)!.backgroundPoints - Object.values(choice.backgrounds).reduce((a, b) => a + b, 0);

export const mageSpheresLeft = (t: Template, choice: MageChoice): number =>
  mageCreation(t)!.spherePoints - mageLayout(t).spheres.reduce((n, id) => n + (choice.dots[id] ?? 0), 0);

/** The rating of a trait before the freebie points: the printed dot, the dots of the steps and, in the Tradition's Sphere, the free one. */
export function mageBase(t: Template, choice: MageChoice, id: string): number {
  const c = mageCreation(t)!;
  return baseOf(t, id) + (choice.dots[id] ?? 0) + (choice.affinity !== '' && id === c.spherePrefix + choice.affinity ? c.affinityDots : 0);
}

/** The rating the sheet will have. */
export const mageRating = (t: Template, choice: MageChoice, id: string): number => mageBase(t, choice, id) + (choice.bought[id] ?? 0);

/** The highest rating a trait can have when the character is made: a Sphere has its own limit (p. 87), the others the one of the sheet. */
export const mageCap = (t: Template, id: string): number => (mageLayout(t).spheres.includes(id) ? mageCreation(t)!.sphereMax : maxOf(t, id));

/** What one more dot of a trait costs in freebie points. */
export function mageFreebieCost(t: Template, id: string): number {
  const c = mageCreation(t)!;
  const l = mageLayout(t);
  if (id === c.fields.arete) return c.freebies.arete;
  if (id === c.fields.willpower) return c.freebies.willpower;
  if (l.spheres.includes(id)) return c.freebies.sphere;
  return l.attributes.some((g) => g.fields.includes(id)) ? c.freebies.attribute : c.freebies.ability;
}

export function mageFreebiesLeft(t: Template, choice: MageChoice): number {
  const c = mageCreation(t)!;
  const traits = Object.entries(choice.bought).reduce((n, [id, dots]) => n + dots * mageFreebieCost(t, id), 0);
  const backgrounds = Object.values(choice.boughtBackgrounds).reduce((a, b) => a + b, 0) * c.freebies.background;
  return c.freebies.points - traits - backgrounds - choice.boughtQuintessence;
}

const backgroundRating = (choice: MageChoice, id: string): number => (choice.backgrounds[id] ?? 0) + (choice.boughtBackgrounds[id] ?? 0);

const quintessenceField = (t: Template) => {
  const f = flat(t).find((x) => x.id === mageCreation(t)!.fields.quintessence);
  return f?.type === 'tug' ? f.max : 20;
};

/** The starting Quintessence: the Avatar (p. 87) and what the freebie points bought. */
export const mageQuintessence = (t: Template, choice: MageChoice): number =>
  backgroundRating(choice, mageCreation(t)!.avatar) + choice.boughtQuintessence * mageCreation(t)!.freebies.quintessence;

/** The Spheres above Arete, which the book does not allow (p. 87): Arete has to be bought up, or the dots moved. */
export const mageAboveArete = (t: Template, choice: MageChoice): string[] => {
  const arete = mageRating(t, choice, mageCreation(t)!.fields.arete);
  return mageLayout(t).spheres.filter((id) => mageRating(t, choice, id) > arete);
};

/** What is still wrong with the choices; empty when the character can be made. Freebie points may be left unspent. */
export function mageProblems(t: Template, choice: MageChoice): MageProblem[] {
  const c = mageCreation(t);
  if (!c) return ['range'];
  const l = mageLayout(t);
  const out: MageProblem[] = [];
  if (!l.spheres.includes(c.spherePrefix + choice.affinity)) out.push('affinity');
  const isOrder = (order: string[], groups: MageGroup[]) => order.length === groups.length && groups.every((g) => order.includes(g.id));
  if (!isOrder(choice.attributeOrder, l.attributes) || l.attributes.some((g) => mageGroupLeft(t, choice, 'attributes', g.id) !== 0)) out.push('attributes');
  const abilities = l.abilities.flatMap((g) => g.fields);
  if (!isOrder(choice.abilityOrder, l.abilities) || l.abilities.some((g) => mageGroupLeft(t, choice, 'abilities', g.id) !== 0) || abilities.some((id) => (choice.dots[id] ?? 0) > c.abilityMax)) out.push('abilities');
  if (mageBackgroundsLeft(t, choice) !== 0) out.push('backgrounds');
  if (mageSpheresLeft(t, choice) !== 0) out.push('spheres');
  if (mageFreebiesLeft(t, choice) < 0) out.push('freebies');

  const traits = [...l.attributes, ...l.abilities].flatMap((g) => g.fields).concat(l.spheres, c.fields.arete, c.fields.willpower);
  const known = new Set(traits);
  const list = t.suggestions?.[c.backgroundList] ?? [];
  const col = flat(t).find((f) => f.id === c.fields.backgrounds);
  const rating = col?.type === 'table' ? col.columns.find((x) => x.id === c.fields.backgroundRating) : undefined;
  const backgroundMax = rating?.type === 'dots' ? (rating.max ?? 5) : 5;
  const counts = [choice.dots, choice.bought, choice.backgrounds, choice.boughtBackgrounds].flatMap((r) => Object.values(r)).concat(choice.boughtQuintessence);
  const bad =
    counts.some((n) => !Number.isInteger(n) || n < 0) ||
    [...Object.keys(choice.dots), ...Object.keys(choice.bought)].some((id) => !known.has(id)) ||
    [...Object.keys(choice.backgrounds), ...Object.keys(choice.boughtBackgrounds)].some((id) => !list.includes(id)) ||
    (choice.dots[c.fields.arete] ?? 0) + (choice.dots[c.fields.willpower] ?? 0) > 0 ||
    traits.some((id) => mageRating(t, choice, id) > mageCap(t, id)) ||
    list.some((id) => backgroundRating(choice, id) > backgroundMax) ||
    mageQuintessence(t, choice) > quintessenceField(t);
  if (bad) out.push('range');
  if (mageAboveArete(t, choice).length > 0) out.push('arete');
  return out;
}

export interface MageExtras {
  name?: string;
  nature?: string;
  demeanor?: string;
  essence?: string;
  tradition?: string;
  /** The other texts of the first step, by field id. */
  text?: Record<string, string>;
  /** The prop of a Sphere, by the Sphere's field id. */
  foci?: Record<string, string>;
  /** The name of a Background in the language of the sheet. */
  backgroundText(id: string): string;
}

/** The values of the new sheet: a trait that stays at its printed rating is not stored. */
export function mageValues(t: Template, choice: MageChoice, extras: MageExtras): Values {
  const c = mageCreation(t);
  if (!c) return {};
  const l = mageLayout(t);
  const v: Values = {};
  const put = (id: string, value: string | undefined) => {
    const s = (value ?? '').trim();
    if (s) v[id] = s;
  };
  put(c.fields.name, extras.name);
  put(c.fields.nature, extras.nature);
  put(c.fields.demeanor, extras.demeanor);
  put(c.fields.essence, extras.essence);
  put(c.fields.tradition, extras.tradition);
  for (const id of c.text) put(id, extras.text?.[id]);
  v[c.fields.affinity] = choice.affinity;
  for (const id of [...l.attributes, ...l.abilities].flatMap((g) => g.fields).concat(l.spheres, c.fields.arete, c.fields.willpower)) {
    const n = mageRating(t, choice, id);
    if (n !== baseOf(t, id)) v[id] = n;
  }
  const quintessence = mageQuintessence(t, choice);
  if (quintessence > 0) v[c.fields.quintessence] = quintessence;
  const backgrounds = (t.suggestions?.[c.backgroundList] ?? [])
    .filter((id) => backgroundRating(choice, id) > 0)
    .map((id) => ({ [c.fields.backgroundName]: extras.backgroundText(id), [c.fields.backgroundRating]: backgroundRating(choice, id) }));
  if (backgrounds.length > 0) v[c.fields.backgrounds] = backgrounds;
  const foci = l.spheres
    .filter((id) => mageRating(t, choice, id) > 0 && (extras.foci?.[id] ?? '').trim() !== '')
    .map((id) => ({ [c.fields.focusSphere]: id.slice(c.spherePrefix.length), [c.fields.focusItem]: extras.foci![id]!.trim() }));
  if (foci.length > 0) v[c.fields.foci] = foci;
  return v;
}
