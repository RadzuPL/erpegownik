import type { Template } from './schema';

/**
 * The regeneration roll after a Mystery (Vaesen p. 88), the part that is not dice. For each kind of Conditions (physical: Physique + Precision,
 * mental: Logic + Empathy) the player rolls the dice of the kind's attributes if the character has a Gift or a Flaw of that kind that is not yet
 * permanent. Each success removes one such Flaw or makes one such Gift permanent, as the player picks. What is not picked: a Flaw becomes
 * permanent, a Gift is lost. Permanent Gifts and Flaws stay as they are. Pushing the roll or extra dice (Headquarters upgrades) are the
 * dice's business, not this.
 */

type Row = Record<string, unknown>;

export interface RegenerationKind {
  /** The id of the kind (`conditions[].id`) and its attributes, whose values together are the dice. */
  id: string;
  attributes: string[];
  dice: number;
  /** Rows not yet permanent, of this kind. */
  gifts: Array<{ id: string; name: string }>;
  flaws: Array<{ id: string; name: string }>;
}

const rowsOf = (values: Record<string, unknown>, table: string): Row[] => (Array.isArray(values[table]) ? (values[table] as Row[]) : []);
const str = (v: unknown): string => (typeof v === 'string' ? v : '');

/** The kinds that need a roll now (a Gift or a Flaw of the kind that is not permanent), with their dice. Empty without `regeneration`. */
export function regenerationKinds(template: Template, values: Record<string, unknown>): RegenerationKind[] {
  const rg = template.regeneration;
  if (!rg || !template.conditions) return [];
  const loose = (part: 'gifts' | 'flaws', kind: string) =>
    rowsOf(values, rg[part].table)
      .filter((r) => str(r[rg[part].kind]) === kind && r[rg[part].permanent] !== 1 && typeof r['_id'] === 'string')
      .map((r) => ({ id: r['_id'] as string, name: str(r[rg[part].name]).trim() }));
  return template.conditions
    .map((k) => ({
      id: k.id,
      attributes: k.attributes,
      dice: k.attributes.reduce((n, a) => n + (typeof values[a] === 'number' ? (values[a] as number) : 0), 0),
      gifts: loose('gifts', k.id),
      flaws: loose('flaws', k.id),
    }))
    .filter((k) => k.gifts.length + k.flaws.length > 0);
}

export interface RegenerationOutcome {
  /** Names, for the log and for the person: Gifts kept for good, Gifts lost, Flaws healed, Flaws that stay for good. */
  giftsKept: string[];
  giftsLost: string[];
  flawsHealed: string[];
  flawsKept: string[];
  patch: Record<string, unknown>;
}

export type RegenerationError = 'no_regeneration' | 'nothing_to_settle' | 'unknown_row' | 'too_many';

/**
 * Settles the regeneration: `successes` per kind id (what the rolls gave), `keep` the ids of the Gifts made permanent, `heal` the ids of the
 * Flaws removed. Per kind, the picks may not be more than its successes (`too_many`); only rows not yet permanent can be picked.
 */
export function settleRegeneration(
  template: Template,
  values: Record<string, unknown>,
  successes: Record<string, number>,
  keep: readonly string[],
  heal: readonly string[],
): RegenerationOutcome | { error: RegenerationError } {
  const rg = template.regeneration;
  if (!rg) return { error: 'no_regeneration' };
  const kinds = regenerationKinds(template, values);
  if (kinds.length === 0) return { error: 'nothing_to_settle' };
  for (const id of keep) if (!kinds.some((k) => k.gifts.some((g) => g.id === id))) return { error: 'unknown_row' };
  for (const id of heal) if (!kinds.some((k) => k.flaws.some((g) => g.id === id))) return { error: 'unknown_row' };
  for (const k of kinds) {
    const picked = k.gifts.filter((g) => keep.includes(g.id)).length + k.flaws.filter((f) => heal.includes(f.id)).length;
    const have = Math.max(0, Math.floor(successes[k.id] ?? 0));
    if (picked > have) return { error: 'too_many' };
  }
  const rolled = new Set(kinds.map((k) => k.id));
  const out: RegenerationOutcome = { giftsKept: [], giftsLost: [], flawsHealed: [], flawsKept: [], patch: {} };
  const settle = (part: 'gifts' | 'flaws') => {
    const c = rg[part];
    const next: Row[] = [];
    for (const r of rowsOf(values, c.table)) {
      const loose = r[c.permanent] !== 1 && rolled.has(str(r[c.kind])) && typeof r['_id'] === 'string';
      if (!loose) {
        next.push(r);
        continue;
      }
      const name = str(r[c.name]).trim();
      const picked = (part === 'gifts' ? keep : heal).includes(r['_id'] as string);
      if (part === 'gifts') {
        if (picked) {
          next.push({ ...r, [c.permanent]: 1 });
          out.giftsKept.push(name);
        } else out.giftsLost.push(name);
      } else if (picked) out.flawsHealed.push(name);
      else {
        next.push({ ...r, [c.permanent]: 1 });
        out.flawsKept.push(name);
      }
    }
    out.patch[c.table] = next;
  };
  settle('gifts');
  settle('flaws');
  return out;
}
