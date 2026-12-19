import type { Values } from './compute';

/**
 * Values written for an older version of a template, brought to the current one. The database is moved once by a migration
 * (`apps/server/src/db.ts`, which does the same in SQL); this is for what comes from outside it, a card file exported before the change.
 * Only what a template renamed or reshaped is touched; everything else passes as it is (and through `sanitizeValues` after).
 */
export function upgradeValues(templateId: string, fromVersion: number, input: Values): Values {
  return upgradeCard(templateId, fromVersion, input).values;
}

/** A text that a newer layout has no box for, kept as a note of the sheet (title and text). */
export interface UpgradeNote {
  title: string;
  body: string;
}

/** Like `upgradeValues`, with the texts that became notes of the sheet (the import adds them to the notes of the file). */
export function upgradeCard(templateId: string, fromVersion: number, input: Values): { values: Values; notes: UpgradeNote[] } {
  let v: Values = { ...input };
  const notes: UpgradeNote[] = [];
  if (templateId === 'mage-handbook' && fromVersion < 4) v = mageTo4(v);
  if (templateId === 'mage-handbook' && fromVersion < 5) v = mageTo5(v, notes);
  if (templateId === 'mage-handbook' && fromVersion < 6) v = mageTo6(v);
  if (templateId === 'deltagreen-agent' && fromVersion < 2) v = deltaGreenTo2(v, notes);
  if (templateId === 'vaesen-character' && fromVersion < 3) v = vaesenTo3(v, notes);
  return { values: v, notes };
}

const ROW_TEXT = 5_000;
const TABLE_ROWS = 100;
const filled = (x: unknown): x is string => typeof x === 'string' && x.trim() !== '';

/**
 * Mage, template version 5 (migration 29 does the same in SQL): the Avatar box of the history became a row of the Backgrounds (an existing
 * row named Awatar with no description gets the text, else a new row), and the box "Foci: notes" went because the table of foci holds them.
 * A text with no place (too long for a row, a full table, the foci notes) becomes a note, so nothing is lost.
 */
function mageTo5(v: Values, notes: UpgradeNote[]): Values {
  const foci = v['foci'];
  if (filled(foci)) notes.push({ title: 'Rekwizyty (notatki z karty)', body: foci });
  const avatar = v['avatar_desc'];
  delete v['foci'];
  delete v['avatar_desc'];
  if (!filled(avatar)) return v;
  const rows = Array.isArray(v['backgrounds']) ? [...(v['backgrounds'] as Array<Record<string, unknown>>)] : [];
  const at = rows.findIndex(
    (r) => r && typeof r === 'object' && typeof r['bg_name'] === 'string' && ['awatar', 'avatar'].includes(r['bg_name'].trim().toLowerCase()) && !filled(r['bg_description']),
  );
  if (avatar.length > ROW_TEXT || (at < 0 && rows.length >= TABLE_ROWS)) {
    notes.push({ title: 'Awatar (z karty)', body: avatar });
    return v;
  }
  if (at >= 0) rows[at] = { ...rows[at], bg_description: avatar };
  else rows.push({ bg_name: 'Awatar', bg_description: avatar });
  // (version 6 renames it to the handbook's "Avatar", below)
  v['backgrounds'] = rows as Values[string];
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

/** Mage, template version 6 (migration 30 does the same in SQL): the Background is spelled as in the handbook, "Avatar". */
function mageTo6(v: Values): Values {
  if (!Array.isArray(v['backgrounds'])) return v;
  v['backgrounds'] = (v['backgrounds'] as unknown[]).map((r) =>
    r && typeof r === 'object' && typeof (r as Record<string, unknown>)['bg_name'] === 'string' && ((r as Record<string, unknown>)['bg_name'] as string).trim().toLowerCase() === 'awatar'
      ? { ...(r as Record<string, unknown>), bg_name: 'Avatar' }
      : r,
  );
  return v;
}

const AREA_TEXT = 20_000;

/**
 * Delta Green, template version 2 (migration 31 does the same in SQL): "adapted" is the word after three ticked boxes, so a ticked "adapted"
 * ticks the three; the box "Why the Agent was recruited" was the hint under 17. Personal details and notes, so its text goes at the end of 17
 * (a note when both do not fit); the box "Player" went, its text becomes a note.
 */
function deltaGreenTo2(v: Values, notes: UpgradeNote[]): Values {
  for (const kind of ['violence', 'helpless']) {
    if (v[`${kind}_adapted`] === true) for (const n of [1, 2, 3]) v[`${kind}_${n}`] = true;
    delete v[`${kind}_adapted`];
  }
  const player = v['player'];
  if (filled(player)) notes.push({ title: 'Gracz (z karty)', body: player });
  delete v['player'];
  const why = v['recruitment'];
  delete v['recruitment'];
  if (filled(why)) {
    const details = typeof v['details'] === 'string' ? v['details'] : '';
    if (details.length + 2 + why.length > AREA_TEXT) notes.push({ title: 'Dlaczego Agent został zwerbowany (z karty)', body: why });
    else v['details'] = details.trim() === '' ? why : `${details}\n\n${why}`;
  }
  return v;
}

/** The longest name in a row of the Vaesen tables (a text cell). */
const CELL_TEXT = 500;

/**
 * Vaesen character, template version 3 (migration 33 does the same in SQL): Talents and Advantages were one box of text each and are tables
 * now, one row per line of the old text (`talent_name`, `adv_name`). Gifts and Flaws became two tables with a kind, a skill, a modifier and a
 * permanent tick, which the old box did not say: its text becomes a note. A text with more than 100 lines, or a line longer than a cell, is also
 * kept whole as a note. The Availability of gear and weapons went (it is read from the handbook when the thing is bought).
 */
function vaesenTo3(v: Values, notes: UpgradeNote[]): Values {
  for (const [field, col, title] of [
    ['talents', 'talent_name', 'Talenty (z karty)'],
    ['advantages', 'adv_name', 'Przewagi (z karty)'],
  ] as const) {
    const text = v[field];
    if (Array.isArray(text)) continue;
    if (typeof text !== 'string') {
      delete v[field];
      continue;
    }
    const lines = text.split('\n').map((l) => l.replace(/\r/g, '').trim()).filter((l) => l !== '');
    if (filled(text) && (lines.length > TABLE_ROWS || lines.some((l) => l.length > CELL_TEXT))) notes.push({ title, body: text });
    v[field] = lines.slice(0, TABLE_ROWS).map((l) => ({ [col]: l.slice(0, CELL_TEXT) })) as Values[string];
  }
  const gf = v['gifts_flaws'];
  if (filled(gf)) notes.push({ title: 'Dary i Skazy (z karty)', body: gf });
  delete v['gifts_flaws'];
  for (const [table, col] of [
    ['gear', 'gear_avail'],
    ['weapons', 'weapon_avail'],
  ] as const) {
    const rows = v[table];
    if (Array.isArray(rows)) v[table] = (rows as Array<Record<string, unknown>>).map((r) => Object.fromEntries(Object.entries(r ?? {}).filter(([k]) => k !== col))) as Values[string];
  }
  return v;
}
