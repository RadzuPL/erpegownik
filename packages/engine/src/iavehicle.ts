import type { Values } from './compute';
import type { IronAngelsVehicle, IronAngelsVehicleCreation, Template } from './schema';

/**
 * Iron Angels vehicles (handbook pp. 54-59): the arithmetic of the creation wizard (a model of p. 58 and a weapon configuration whose cost is not above
 * the Hull points, p. 58) and of the roll bar (the Hull points the weapons table takes). The numbers are in the template (`creation`, kind
 * `ironangels-vehicle`); this file only adds them up and says what is wrong.
 */

export function iaVehicleCreation(t: Template): IronAngelsVehicleCreation | undefined {
  return t.creation?.kind === 'ironangels-vehicle' ? t.creation : undefined;
}

/** What the wizard chose: the model, how many of each vehicle weapon, and the name of the SQUAD. */
export interface IavChoice {
  model: string;
  weapons: Record<string, number>;
  squad: string;
}

export type IavProblem = { code: 'model' } | { code: 'points'; used: number; max: number } | { code: 'fits'; weapon: string };

/** The weapons a model takes (p. 59, the column of compatible vehicles), in the order of the book. */
export function iavFits(c: IronAngelsVehicleCreation, model: string): IronAngelsVehicleCreation['vehicleWeapons'] {
  return c.vehicleWeapons.filter((w) => w.fits.includes(model));
}

/** The Hull points the chosen weapons take: each weapon its cost, a rocket by the piece (p. 58). */
export function iavPoints(c: IronAngelsVehicleCreation, weapons: Record<string, number>): number {
  return c.vehicleWeapons.reduce((sum, w) => sum + w.cost * Math.max(0, Math.round(weapons[w.id] ?? 0)), 0);
}

/** Everything that keeps the vehicle from being made; empty when it can be. */
export function iavProblems(c: IronAngelsVehicleCreation, choice: IavChoice): IavProblem[] {
  const model = c.models.find((m) => m.id === choice.model);
  if (!model) return [{ code: 'model' }];
  const out: IavProblem[] = [];
  for (const w of c.vehicleWeapons) if ((choice.weapons[w.id] ?? 0) > 0 && !w.fits.includes(model.id)) out.push({ code: 'fits', weapon: w.id });
  const used = iavPoints(c, choice.weapons);
  if (used > model.hull) out.push({ code: 'points', used, max: model.hull });
  return out;
}

/**
 * The values the wizard writes into a blank vehicle sheet: the technical data of the model (a dash of the book stays empty), its name, its kind, and one
 * row per chosen weapon with its count and the Hull points it takes. `label` gives the names in the language of the sheet; `decimal` is the decimal mark
 * of the mass and the length (they are text fields, like the lines of the printed sheet).
 */
export function iavValues(c: IronAngelsVehicleCreation, choice: IavChoice, x: { label(key: string): string; decimal: string }): Values {
  const model = c.models.find((m) => m.id === choice.model);
  if (!model) return {};
  const f = c.fields;
  const num = (n: number) => String(n).replace('.', x.decimal);
  const v: Values = {
    [f.model]: x.label(`creation.model.${model.id}`),
    [f.kind]: model.kind,
    [f.crew]: model.crew,
    [f.hull]: model.hull,
    [f.aiAuto]: model.ai[0],
    [f.aiAssist]: model.ai[1],
    [f.mass]: num(model.mass),
    [f.length]: num(model.length),
    [f.speed]: x.label(`creation.model.${model.id}.speed`),
  };
  if (model.armor !== undefined) v[f.armor] = model.armor;
  if (model.powerCore !== undefined) v[f.powerCore] = model.powerCore;
  const squad = choice.squad.trim();
  if (squad) v[f.squad] = squad;
  const w = c.weapons;
  const rows: Array<Record<string, unknown>> = [];
  for (const it of c.vehicleWeapons) {
    const n = Math.max(0, Math.round(choice.weapons[it.id] ?? 0));
    if (n === 0 || !it.fits.includes(model.id)) continue;
    rows.push({
      [w.name]: x.label(`creation.vweapon.${it.id}`),
      [w.dmg]: it.dmg,
      [w.mod]: it.mod,
      [w.range]: it.range,
      [w.count]: n,
      [w.points]: it.cost * n,
      [w.traits]: x.label(`creation.vweapon.${it.id}.traits`),
    });
  }
  if (rows.length > 0) v[w.table] = rows as Values[string];
  return v;
}

/** The Hull points the weapons table of a sheet takes: the sum of its points column (nothing when the template names none). */
export function iavPointsUsed(cfg: IronAngelsVehicle, values: Values): number {
  const rows = values[cfg.weapons.table];
  if (!cfg.weapons.points || !Array.isArray(rows)) return 0;
  const col = cfg.weapons.points;
  return (rows as Array<Record<string, unknown>>).reduce((sum, r) => sum + (typeof r[col] === 'number' ? (r[col] as number) : 0), 0);
}
