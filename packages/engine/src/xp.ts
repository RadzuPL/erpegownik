import type { CardEvaluator } from './compute';
import type { Template } from './schema';

/** What the next dot of a trait costs, in experience and in free points (the `xp` block of a template). */
export interface XpPrice {
  field: string;
  group: string;
  /** The rating now and after buying. */
  from: number;
  to: number;
  /** Experience for the next dot; null when the trait is at its maximum. */
  xp: number | null;
  /** Free points for the next dot, when the template gives a price. */
  freebie: number | null;
  /** The next dot is of the Sphere of the Tradition (the cheaper price). */
  affinity: boolean;
}

/** The traits the calculator offers, in the order of the template's groups. */
export function xpTraits(template: Template): Array<{ group: string; field: string }> {
  return (template.xp?.groups ?? []).flatMap((g) => g.fields.map((field) => ({ group: g.id, field })));
}

/**
 * The price of the next dot. Experience: the current rating times the group's `per` (the Sphere of the Tradition `affinity.per`), or `first`
 * for a trait that has no dot yet. A trait already at the maximum of its field costs nothing more: it cannot be bought.
 */
export function xpPrice(template: Template, ev: CardEvaluator, field: string): XpPrice | null {
  const group = template.xp?.groups.find((g) => g.fields.includes(field));
  const f = ev.field(field);
  if (!group || !f || (f.type !== 'dots' && f.type !== 'number')) return null;
  const v = ev.value(field);
  const from = typeof v === 'number' ? v : 0;
  const max = f.max ?? (f.type === 'dots' ? 5 : Infinity);
  const affinityValue = group.affinity ? ev.value(group.affinity.field) : '';
  const affinity = !!group.affinity && typeof affinityValue === 'string' && affinityValue !== '' && group.affinity.prefix + affinityValue === field;
  if (from >= max) return { field, group: group.id, from, to: from, xp: null, freebie: null, affinity };
  const per = affinity ? group.affinity!.per : group.per;
  const xp = from === 0 && group.first !== undefined ? group.first : from * per;
  return { field, group: group.id, from, to: from + 1, xp: Math.max(xp, 1), freebie: group.freebie ?? null, affinity };
}
