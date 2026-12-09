import type { Field, Template } from './schema';
import { HEALTH_STATES, isExtraRef, MAX_TEMP_DOTS, tempKey, type Values } from './compute';
import { GHOST_KINDS, ghostKeys, parseSupplyDice } from './obscure';

export const LIMITS = {
  text: 500,
  name: 60,
  textarea: 20_000,
  /** A longer text in a row of a table (a description of a merit). */
  rowText: 5_000,
  tableRows: 100,
  numberMin: 0,
  numberMax: 9999,
} as const;

export interface SanitizeResult {
  values: Values;
  errors: string[];
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

function cleanNumber(raw: unknown, f: { min?: number; max?: number }): number | null | undefined {
  if (raw === null || raw === undefined || raw === '') return null;
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return undefined;
  const lo = f.min ?? LIMITS.numberMin;
  const hi = f.max ?? LIMITS.numberMax;
  return Math.min(hi, Math.max(lo, Math.round(raw)));
}

/**
 * Keeps only inputs the template knows about, with the right types and sane limits.
 * Derived values are never stored. Unknown keys are dropped; wrong types are reported as errors.
 */
export function sanitizeValues(template: Template, input: unknown): SanitizeResult {
  const errors: string[] = [];
  const values: Values = {};
  if (!isObject(input)) return { values, errors: ['values must be an object'] };

  const take = (f: Field) => {
    if (f.type === 'tug') {
      // Two numbers on one line: together they never take more than the line. A value that would is cut to what is left.
      const a = cleanNumber(input[f.id], { min: 0, max: f.max });
      const b = cleanNumber(input[f.other], { min: 0, max: f.max });
      if (a === undefined) errors.push(`${f.id}: expected a number`);
      if (b === undefined) errors.push(`${f.other}: expected a number`);
      const first = typeof a === 'number' ? a : 0;
      if (typeof a === 'number' && a > 0) values[f.id] = a;
      if (typeof b === 'number') {
        const cut = Math.min(b, f.max - first);
        if (cut > 0) values[f.other] = cut;
      }
      return;
    }
    // a field shown in a second place keeps nothing of its own: the field it mirrors is stored
    if (f.type === 'text' && f.mirror) return;
    const raw = input[f.id];
    if (raw === undefined || raw === null) return;
    switch (f.type) {
      case 'levels': {
        if (!Array.isArray(raw)) return void errors.push(`${f.id}: expected a list`);
        if (raw.length > f.max) return void errors.push(`${f.id}: too many levels (max ${f.max})`);
        const texts: string[] = [];
        for (const t of raw) {
          if (t !== null && t !== undefined && typeof t !== 'string') return void errors.push(`${f.id}: expected texts`);
          if (typeof t === 'string' && t.length > LIMITS.rowText) return void errors.push(`${f.id}: a text is too long (max ${LIMITS.rowText})`);
          texts.push(t ?? '');
        }
        while (texts.length > 0 && texts[texts.length - 1] === '') texts.pop();
        if (texts.length > 0) values[f.id] = texts;
        return;
      }
      case 'text':
      case 'textarea': {
        if (typeof raw !== 'string') return void errors.push(`${f.id}: expected text`);
        const max = f.type === 'text' ? LIMITS.text : LIMITS.textarea;
        if (raw.length > max) return void errors.push(`${f.id}: too long (max ${max})`);
        if (f.type === 'text' && f.options && raw !== '' && !f.options.includes(raw)) return void errors.push(`${f.id}: not one of the choices`);
        if (raw !== '') values[f.id] = raw;
        return;
      }
      case 'checkbox': {
        if (typeof raw !== 'boolean') return void errors.push(`${f.id}: expected true/false`);
        if (raw) values[f.id] = true;
        return;
      }
      case 'number':
      case 'skill': {
        const n = cleanNumber(raw, f.type === 'number' ? f : {});
        if (n === undefined) return void errors.push(`${f.id}: expected a number`);
        if (n !== null) values[f.id] = n;
        return;
      }
      case 'dots': {
        const n = cleanNumber(raw, { min: f.min ?? 0, max: f.max ?? 5 });
        if (n === undefined) return void errors.push(`${f.id}: expected a number`);
        if (n !== null) values[f.id] = n;
        return;
      }
      case 'afterlife': {
        if (f.part === 'switch') {
          if (typeof raw !== 'boolean') return void errors.push(`${f.id}: expected true/false`);
          if (raw) values[f.id] = true;
          return;
        }
        // the ghost: which kind is active, and the ticks of the actions (only a set tick is stored)
        if (typeof raw !== 'string' || !(GHOST_KINDS as readonly string[]).includes(raw)) return void errors.push(`${f.id}: expected one of ${GHOST_KINDS.join(', ')}`);
        values[f.id] = raw;
        return;
      }
      case 'health': {
        if (!Array.isArray(raw)) return void errors.push(`${f.id}: expected a list`);
        if (raw.length > f.levels) return void errors.push(`${f.id}: too many boxes (max ${f.levels})`);
        const boxes: number[] = [];
        for (const b of raw) {
          if (b === null || b === undefined) boxes.push(0);
          else if (typeof b === 'number' && Number.isInteger(b) && b >= 0 && b <= HEALTH_STATES) boxes.push(b);
          else return void errors.push(`${f.id}: expected numbers 0-${HEALTH_STATES} (0 empty, 1 bashing, 2 lethal, 3 aggravated)`);
        }
        while (boxes.length > 0 && boxes[boxes.length - 1] === 0) boxes.pop();
        if (boxes.length > 0) values[f.id] = boxes;
        return;
      }
      case 'computed':
        return;
      case 'table': {
        if (!Array.isArray(raw)) return void errors.push(`${f.id}: expected a list`);
        if (raw.length > LIMITS.tableRows) return void errors.push(`${f.id}: too many rows (max ${LIMITS.tableRows})`);
        const rows: Array<Record<string, string | number>> = [];
        for (const r of raw) {
          if (!isObject(r)) {
            errors.push(`${f.id}: row must be an object`);
            continue;
          }
          const row: Record<string, string | number> = {};
          for (const c of f.columns) {
            const cell = r[c.id];
            if (cell === undefined || cell === null || cell === '') continue;
            if (c.type === 'supply') {
              // how many boxes there are, how many of them are used and the dice they were rolled with
              const total = cleanNumber(cell, { min: 1, max: c.max ?? 12 });
              if (total === undefined) errors.push(`${f.id}.${c.id}: expected a number`);
              else if (total !== null) {
                row[c.id] = total;
                const used = cleanNumber(r[`${c.id}_used`], { min: 0, max: total });
                if (used === undefined) errors.push(`${f.id}.${c.id}_used: expected a number`);
                else if (used !== null && used > 0) row[`${c.id}_used`] = used;
                const dice = r[`${c.id}_dice`];
                if (typeof dice === 'string' && parseSupplyDice(dice)) row[`${c.id}_dice`] = dice;
              }
              continue;
            }
            if (c.type === 'text') {
              if (typeof cell !== 'string' || cell.length > LIMITS.text) errors.push(`${f.id}.${c.id}: invalid text`);
              else row[c.id] = cell;
            } else if (c.type === 'select' || c.type === 'choice') {
              if (typeof cell !== 'string' || !(c.options.includes(cell) || (c.type === 'select' && c.plus && isExtraRef(cell)))) errors.push(`${f.id}.${c.id}: not one of the choices`);
              else row[c.id] = cell;
            } else if (c.type === 'textarea') {
              if (typeof cell !== 'string' || cell.length > LIMITS.rowText) errors.push(`${f.id}.${c.id}: invalid text (max ${LIMITS.rowText})`);
              else row[c.id] = cell;
            } else if (c.type === 'checkbox') {
              if (cell === true || cell === 1) row[c.id] = 1;
              else if (cell !== false && cell !== 0) errors.push(`${f.id}.${c.id}: expected true/false`);
            } else if (c.type === 'dots') {
              const n = cleanNumber(cell, { min: 0, max: c.max ?? 5 });
              if (n === undefined) errors.push(`${f.id}.${c.id}: expected a number`);
              else if (n !== null) row[c.id] = n;
            } else if (c.type === 'number') {
              const n = cleanNumber(cell, { min: c.min, max: c.max });
              if (n === undefined) errors.push(`${f.id}.${c.id}: expected a number`);
              else if (n !== null) row[c.id] = n;
            }
          }
          if (f.rowIds && Object.keys(row).length > 0) {
            const id = r['_id'];
            if (typeof id === 'string' && /^[A-Za-z0-9]{1,16}$/.test(id)) row['_id'] = id;
          }
          if (Object.keys(row).length > 0) rows.push(row);
        }
        if (rows.length > 0) values[f.id] = rows;
        return;
      }
    }
  };

  for (const s of template.sections) for (const f of s.fields) take(f);

  // The text next to a skill that has one (which language, which science...)
  for (const s of template.sections) {
    for (const f of s.fields) {
      if (f.type !== 'skill' || !f.named) continue;
      const raw = input[nameKey(f.id)];
      if (raw === undefined || raw === null || raw === '') continue;
      if (typeof raw !== 'string' || raw.length > LIMITS.name) errors.push(`${nameKey(f.id)}: invalid text`);
      else values[nameKey(f.id)] = raw;
    }
  }

  // Temporary dots of a trait live next to it, under `<id>_temp`; only a number above 0 is stored.
  for (const s of template.sections) {
    for (const f of s.fields) {
      if (f.type !== 'dots' || !f.temp) continue;
      const raw = input[tempKey(f.id)];
      if (raw === undefined || raw === null || raw === '') continue;
      const n = cleanNumber(raw, { min: 0, max: MAX_TEMP_DOTS });
      if (n === undefined) errors.push(`${tempKey(f.id)}: expected a number`);
      else if (n !== null && n > 0) values[tempKey(f.id)] = n;
    }
  }

  // Ticks of the development phase live next to their skill, under `<id>_used`; only a set tick is stored.
  for (const s of template.sections) {
    for (const f of s.fields) {
      if (!((f.type === 'skill' || f.type === 'text' || f.type === 'textarea') && f.mark)) continue;
      const raw = input[usedKey(f.id)];
      if (raw === undefined || raw === null) continue;
      if (typeof raw !== 'boolean') errors.push(`${usedKey(f.id)}: expected true/false`);
      else if (raw) values[usedKey(f.id)] = true;
    }
  }
  // The ticks of a ghost's actions live next to it, under `<id>_<kind>_<n>`; only a set tick is stored.
  for (const s of template.sections) {
    for (const f of s.fields) {
      if (f.type !== 'afterlife' || f.part !== 'ghost') continue;
      for (const key of ghostKeys(f.id)) {
        const raw = input[key];
        if (raw === undefined || raw === null) continue;
        if (typeof raw !== 'boolean') errors.push(`${key}: expected true/false`);
        else if (raw) values[key] = true;
      }
    }
  }
  return { values, errors };
}

/** Key under which the text next to a `named` skill is stored. */
export const nameKey = (skillId: string): string => `${skillId}_name`;

/** Key under which the "used with success" tick of a skill is stored. */
export const usedKey = (skillId: string): string => `${skillId}_used`;

/** Display name of a character: the "name" field if the template has one. */
export function characterName(values: Values): string {
  const n = values['name'];
  return typeof n === 'string' ? n.trim().slice(0, 200) : '';
}
