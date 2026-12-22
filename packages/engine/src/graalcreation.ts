import type { Values } from './compute';
import type { GraalCreation, Template } from './schema';

/**
 * The creation of a Mroczny Graal character (extended edition, printed pp. 14-18): the arithmetic of the wizard, apart from the screen, so that it is tested
 * and the browser only draws it. The numbers come from the template (`creation`, kind `graal`).
 */

export interface GraalChoice {
  /** Dice of every Archetype, by the id of its field. */
  dice: Record<string, number>;
  /** The items picked for each Archetype, by the id of its field. */
  items: Record<string, string[]>;
}

export type GraalProblem = 'dice_range' | 'dice_total' | 'items';

export function graalCreation(t: Template): GraalCreation | undefined {
  return t.creation?.kind === 'graal' ? t.creation : undefined;
}

/** Whether the sheet's Archetypes have lists of starting equipment (the fan sheets have none). */
export const graalHasItems = (c: GraalCreation): boolean => c.archetypes.some((a) => a.items && a.items.length > 0);

/** What is still wrong with the choices; empty when the character can be made. */
export function graalProblems(t: Template, choice: GraalChoice): GraalProblem[] {
  const c = graalCreation(t);
  if (!c) return ['dice_total'];
  const out: GraalProblem[] = [];
  const dice = c.archetypes.map((a) => choice.dice[a.id] ?? 0);
  if (dice.some((n) => !Number.isInteger(n) || n < 0 || n > c.perArchetype)) out.push('dice_range');
  if (dice.reduce((a, b) => a + b, 0) !== c.dice) out.push('dice_total');
  // one item for every die of the Archetype, from its own list (p. 18)
  const wrong = c.archetypes.some((a, i) => {
    const picked = choice.items[a.id] ?? [];
    if (!a.items) return picked.length > 0;
    return picked.length !== dice[i] || new Set(picked).size !== picked.length || picked.some((x) => !a.items!.includes(x));
  });
  if (wrong) out.push('items');
  return out;
}

export interface GraalExtras {
  name?: string;
  description?: string;
  /** The Taint as the player will read it; empty for a character with none (an optional rule, p. 25). */
  taint?: string;
  /** The Archetypes' own names, by the id of the dice field (the universal sheet). */
  names?: Record<string, string>;
  /** The name of an item in the language of the sheet. */
  itemText(id: string): string;
}

/** The values of the new sheet: only what was chosen. A Taint starts at level 1 (p. 19). */
export function graalValues(t: Template, choice: GraalChoice, extras: GraalExtras): Values {
  const c = graalCreation(t);
  if (!c) return {};
  const v: Values = {};
  const put = (id: string | undefined, value: string | undefined) => {
    const s = (value ?? '').trim();
    if (id && s) v[id] = s;
  };
  put(c.fields.name, extras.name);
  put(c.fields.description, extras.description);
  put(c.fields.taint, extras.taint);
  if (c.fields.taintLevel && c.fields.taint && v[c.fields.taint] !== undefined) v[c.fields.taintLevel] = 1;
  for (const a of c.archetypes) {
    v[a.id] = choice.dice[a.id] ?? 0;
    put(a.name, extras.names?.[a.id]);
  }
  put(c.fields.equipment, c.archetypes.flatMap((a) => (choice.items[a.id] ?? []).map((x) => extras.itemText(x))).join('\n'));
  return v;
}
