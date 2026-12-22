import { builtins, evaluate, ExprError, parseExpr, type EvalEnv, type Fn, type Val } from './expr';
import { getRuleFunctions } from './rules';
import type { Field, Template } from './schema';

/** What is stored for a character: field id -> user-entered value (only inputs, never derived values). */
export type Values = Record<string, unknown>;

export interface RowInput {
  /** Cells typed by the user (for editable rows). */
  values?: Record<string, unknown>;
  /** Id of a template-defined fixed row. */
  fixedId?: string;
}

/** The kinds of damage a box of a `health` field can show, in the order a click goes round them: 1 bashing, 2 lethal, 3 aggravated. */
export const HEALTH_STATES = 3;
export const HEALTH_MARKS = ['', '/', 'X', '*'] as const;

/** The boxes of a `health` field: always `levels` numbers 0-3, whatever is stored (a shorter list is padded with empty boxes). */
export function healthBoxes(raw: unknown, levels: number): number[] {
  const list = Array.isArray(raw) ? raw : [];
  return Array.from({ length: levels }, (_, i) => {
    const v = list[i];
    return typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= HEALTH_STATES ? v : 0;
  });
}

/** Key under which the temporary dots of a trait (a `dots` field with `temp`) are stored. */
export const tempKey = (traitId: string): string => `${traitId}_temp`;

/** The most temporary dots a trait can be given for a scene. */
export const MAX_TEMP_DOTS = 5;

const numOrNull = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

export const halfOf = (v: Val): number | null => (typeof v === 'number' ? Math.floor(v / 2) : null);
export const fifthOf = (v: Val): number | null => (typeof v === 'number' ? Math.floor(v / 5) : null);

/**
 * Resolves values of one card.
 *
 * Rule for number/skill fields: user value, otherwise `formula`, otherwise `base`, otherwise null.
 * Only inputs are persisted, so derived numbers always follow the current characteristics.
 */
/** An extra skill of a table of skills, as the sheet lists it. */
export interface ExtraSkill {
  /** `<table id>:<row id>`: what a weapon stores when it is set to use this skill. */
  ref: string;
  /** The kind picked ("fighting"), or '' when none. */
  prefix: string;
  name: string;
  /** Typed value, else the base; null when neither is filled in. */
  value: Val;
  /** A skill a weapon can be used with: of a combat kind, or of no kind at all. */
  combat: boolean;
}

/** `<table id>:<row id>`, the way a row of an extra skills table is pointed at. */
export const isExtraRef = (s: string): boolean => /^[a-z][a-z0-9_]*:[A-Za-z0-9]{1,16}$/.test(s);

export class CardEvaluator {
  private readonly fields = new Map<string, Field>();
  private readonly fns: Record<string, Fn>;
  private readonly memo = new Map<string, Val>();
  private readonly stack = new Set<string>();

  constructor(
    readonly template: Template,
    readonly values: Values,
  ) {
    for (const s of template.sections) {
      for (const f of s.fields) {
        this.fields.set(f.id, f);
        // the second value of a `tug` is a number like any other as far as formulas are concerned
        if (f.type === 'tug') this.fields.set(f.other, { type: 'number', id: f.other, min: 0, max: f.max });
      }
    }
    this.fns = { ...builtins, ...getRuleFunctions(template.rules) };
  }

  private readonly lookupFn = (name: string): Fn | undefined => (name === 'sum' ? this.sumFn : this.fns[name]);

  /** `sum("gear", "weight", "count")`: the numbers of a column of a table added up, each times the number in the third one (1 when it is empty or not given). */
  private readonly sumFn: Fn = ([table, col, times]) => {
    const rows = typeof table === 'string' && Array.isArray(this.values[table]) ? (this.values[table] as Array<Record<string, unknown>>) : [];
    if (typeof col !== 'string') return 0;
    const total = rows.reduce((n, r) => n + (numOrNull(r[col]) ?? 0) * (typeof times === 'string' ? (numOrNull(r[times]) ?? 1) : 1), 0);
    // weights are typed with a decimal part at most: no 0.30000000000000004
    return Math.round(total * 100) / 100;
  };

  private cardEnv(): EvalEnv {
    return { get: (name) => this.value(name), fn: this.lookupFn };
  }

  private evalFormula(src: string, env: EvalEnv = this.cardEnv()): Val {
    return evaluate(parseExpr(src), env);
  }

  field(id: string): Field | undefined {
    return this.fields.get(id);
  }

  /** Resolved value of a field (what the card shows and what other formulas see). */
  value(id: string): Val {
    const cached = this.memo.get(id);
    if (cached !== undefined) return cached;
    if (this.stack.has(id)) throw new ExprError(`Circular reference: ${id}`);
    this.stack.add(id);
    try {
      const v = this.compute(id);
      this.memo.set(id, v);
      return v;
    } finally {
      this.stack.delete(id);
    }
  }

  private compute(id: string): Val {
    const f = this.fields.get(id);
    if (!f) throw new ExprError(`Unknown identifier "${id}"`);
    switch (f.type) {
      case 'text':
      case 'textarea': {
        const v = this.values[id];
        return typeof v === 'string' ? v : '';
      }
      case 'checkbox':
        return this.values[id] === true;
      case 'computed':
        return this.evalFormula(f.formula);
      case 'number':
      case 'skill':
      case 'tug':
      case 'dots': {
        const user = numOrNull(this.values[id]);
        return user !== null ? user : this.defaultValue(id);
      }
      case 'afterlife': {
        const v = this.values[id];
        return typeof v === 'string' ? v : v === true;
      }
      case 'health': {
        // the deepest box that is marked, whatever its kind: what the wound penalty is worked out from
        const boxes = healthBoxes(this.values[id], f.levels);
        return boxes.reduce((deepest, state, i) => (state > 0 ? i + 1 : deepest), 0);
      }
      case 'table':
      case 'levels':
        return null;
    }
  }

  /** The temporary dots a trait has for the scene (a `dots` field with `temp`), 0 when it has none. */
  tempDots(id: string): number {
    const f = this.fields.get(id);
    if (!f || f.type !== 'dots' || !f.temp) return 0;
    return numOrNull(this.values[tempKey(id)]) ?? 0;
  }

  /** What counts in a dice pool: the rating and the temporary dots on top of it. */
  effectiveDots(id: string): number {
    const v = this.value(id);
    return (typeof v === 'number' ? v : 0) + this.tempDots(id);
  }

  /** Value the field would have without user input (formula or base). Used as placeholder. */
  defaultValue(id: string): Val {
    const f = this.fields.get(id);
    if (!f || (f.type !== 'number' && f.type !== 'skill' && f.type !== 'dots')) return null;
    if (f.formula) return this.evalFormula(f.formula);
    return f.base ?? null;
  }

  /** True when the user replaced a formula-driven value. */
  isOverridden(id: string): boolean {
    const f = this.fields.get(id);
    if (!f || (f.type !== 'number' && f.type !== 'skill' && f.type !== 'dots')) return false;
    return Boolean(f.formula) && numOrNull(this.values[id]) !== null;
  }

  /** The extra skills of a table with `skills`: what the player added, with the value each has now. */
  extraSkills(tableId: string): ExtraSkill[] {
    const table = this.fields.get(tableId);
    if (!table || table.type !== 'table' || !table.skills) return [];
    const cfg = table.skills;
    const rows = Array.isArray(this.values[tableId]) ? (this.values[tableId] as Array<Record<string, unknown>>) : [];
    const out: ExtraSkill[] = [];
    for (const r of rows) {
      const rowId = typeof r['_id'] === 'string' ? r['_id'] : '';
      if (!rowId) continue;
      const typed = numOrNull(r[cfg.value]);
      const base = numOrNull(r[cfg.base]);
      const prefix = typeof r[cfg.prefix] === 'string' ? (r[cfg.prefix] as string) : '';
      out.push({
        ref: `${tableId}:${rowId}`,
        prefix,
        name: typeof r[cfg.name] === 'string' ? (r[cfg.name] as string).trim() : '',
        value: typed ?? base,
        combat: prefix === '' || cfg.combat.includes(prefix),
      });
    }
    return out;
  }

  /** The value of an extra skill picked by its `<table>:<row id>`; null when it is gone or has no value. */
  extraValue(ref: string): Val {
    const [tableId = ''] = ref.split(':');
    return this.extraSkills(tableId).find((s) => s.ref === ref)?.value ?? null;
  }

  /** Resolved cells of one table row. */
  row(tableId: string, input: RowInput): Record<string, Val> {
    const table = this.fields.get(tableId);
    if (!table || table.type !== 'table') throw new ExprError(`Unknown table "${tableId}"`);
    const fixed = input.fixedId ? table.fixedRows?.find((r) => r.id === input.fixedId) : undefined;
    const cols = new Map(table.columns.map((c) => [c.id, c]));
    const memo = new Map<string, Val>();
    const stack = new Set<string>();

    const cell = (colId: string): Val => {
      const cached = memo.get(colId);
      if (cached !== undefined) return cached;
      if (stack.has(colId)) throw new ExprError(`Circular reference in table "${tableId}": ${colId}`);
      stack.add(colId);
      try {
        const col = cols.get(colId)!;
        const fx = fixed?.cells[colId];
        const typed = input.values?.[colId];
        let v: Val;
        if (fx?.formula) v = this.evalFormula(fx.formula, env);
        else if (fx?.textKey) v = fx.textKey;
        else if (col.type === 'computed') v = this.evalFormula(col.formula, env);
        else if (col.type === 'text' || col.type === 'textarea') v = typeof typed === 'string' ? typed : '';
        else if (col.type === 'dots' || col.type === 'checkbox' || col.type === 'supply') v = numOrNull(typed);
        else if (col.type === 'select') v = typeof typed === 'string' && (col.options.includes(typed) || (col.plus && isExtraRef(typed))) ? typed : '';
        else if (col.type === 'choice') v = typeof typed === 'string' && col.options.includes(typed) ? typed : '';
        else {
          const user = numOrNull(typed);
          if (user !== null) v = user;
          else if (col.from) {
            // the value of the field that was picked in the row
            const picked = cell(col.from);
            v = typeof picked === 'string' ? (isExtraRef(picked) ? this.extraValue(picked) : this.fields.has(picked) ? this.value(picked) : null) : null;
          } else v = col.formula ? this.evalFormula(col.formula, env) : null;
        }
        memo.set(colId, v);
        return v;
      } finally {
        stack.delete(colId);
      }
    };

    const env: EvalEnv = {
      get: (name) => (cols.has(name) ? cell(name) : this.value(name)),
      fn: this.lookupFn,
    };

    return Object.fromEntries(table.columns.map((c) => [c.id, cell(c.id)]));
  }
}
