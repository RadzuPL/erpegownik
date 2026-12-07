import type { Values } from './compute';

/**
 * Values written for an older version of a template, brought to the current one. The database is moved once by a migration
 * (`apps/server/src/db.ts`, which does the same in SQL); this is for what comes from outside it, a card file exported before the change.
 * Only what a template renamed or reshaped is touched; everything else passes as it is (and through `sanitizeValues` after).
 */
export function upgradeValues(templateId: string, fromVersion: number, input: Values): Values {
  let v: Values = { ...input };
  if (templateId === 'mage-handbook' && fromVersion < 4) v = mageTo4(v);
  return v;
}

/**
 * Mage, template version 4: the seven tick boxes of health (`hl_1` … `hl_7`) became one track whose boxes know the kind of damage, and the one
 * number of experience became earned / spent. A ticked box becomes a box of lethal damage (`X`): the old sheet did not say the kind, and lethal is
 * the ordinary damage of the handbook. The old experience becomes the experience earned with nothing spent, so the sheet shows the same number
 * as available.
 */
function mageTo4(v: Values): Values {
  const ticks = [1, 2, 3, 4, 5, 6, 7].map((n) => v[`hl_${n}`] === true);
  for (let n = 1; n <= 7; n++) delete v[`hl_${n}`];
  if (ticks.some(Boolean) && !Array.isArray(v['health'])) {
    const boxes = ticks.map((t) => (t ? 2 : 0));
    while (boxes.length > 0 && boxes[boxes.length - 1] === 0) boxes.pop();
    v['health'] = boxes;
  }
  if (typeof v['experience'] === 'number' && v['xp_total'] === undefined) v['xp_total'] = v['experience'];
  delete v['experience'];
  return v;
}
