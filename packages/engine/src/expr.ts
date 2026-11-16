/**
 * Tiny, safe expression language used by templates (no eval, no property access).
 *
 * Values: numbers, strings, booleans and null (= "no value yet").
 * Arithmetic and comparisons propagate null, so an empty characteristic gives an empty derived value.
 */

export class ExprError extends Error {}

export type Val = number | string | boolean | null;

type BinOp = '+' | '-' | '*' | '/' | '%' | '<' | '<=' | '>' | '>=' | '==' | '!=' | '&&' | '||';

export type Node =
  | { t: 'num'; v: number }
  | { t: 'str'; v: string }
  | { t: 'id'; name: string }
  | { t: 'un'; op: '-' | '!'; a: Node }
  | { t: 'bin'; op: BinOp; a: Node; b: Node }
  | { t: 'call'; fn: string; args: Node[] };

interface Token {
  k: 'num' | 'id' | 'str' | 'op';
  v: string;
}

const TOKEN_RE =
  /\s*(?:(\d+(?:\.\d+)?)|([A-Za-z_][A-Za-z0-9_]*)|"((?:[^"\\]|\\.)*)"|(<=|>=|==|!=|&&|\|\||[-+*/%()<>!,]))/y;

function tokenize(src: string): Token[] {
  const out: Token[] = [];
  let pos = 0;
  for (;;) {
    if (/^\s*$/.test(src.slice(pos))) break;
    TOKEN_RE.lastIndex = pos;
    const m = TOKEN_RE.exec(src);
    if (!m) throw new ExprError(`Unexpected character at position ${pos} in "${src}"`);
    pos = TOKEN_RE.lastIndex;
    if (m[1] !== undefined) out.push({ k: 'num', v: m[1] });
    else if (m[2] !== undefined) out.push({ k: 'id', v: m[2] });
    else if (m[3] !== undefined) out.push({ k: 'str', v: m[3].replace(/\\(.)/g, '$1') });
    else out.push({ k: 'op', v: m[4] as string });
  }
  return out;
}

class Parser {
  private i = 0;
  constructor(
    private readonly toks: Token[],
    private readonly src: string,
  ) {}

  parse(): Node {
    if (this.toks.length === 0) throw new ExprError('Empty expression');
    const n = this.or();
    if (this.i < this.toks.length) throw new ExprError(`Unexpected "${this.toks[this.i]!.v}" in "${this.src}"`);
    return n;
  }

  private peekOp(...ops: string[]): string | null {
    const t = this.toks[this.i];
    return t && t.k === 'op' && ops.includes(t.v) ? t.v : null;
  }

  private or(): Node {
    let a = this.and();
    while (this.peekOp('||')) {
      this.i++;
      a = { t: 'bin', op: '||', a, b: this.and() };
    }
    return a;
  }

  private and(): Node {
    let a = this.cmp();
    while (this.peekOp('&&')) {
      this.i++;
      a = { t: 'bin', op: '&&', a, b: this.cmp() };
    }
    return a;
  }

  private cmp(): Node {
    const a = this.add();
    const op = this.peekOp('<', '<=', '>', '>=', '==', '!=');
    if (op) {
      this.i++;
      return { t: 'bin', op: op as BinOp, a, b: this.add() };
    }
    return a;
  }

  private add(): Node {
    let a = this.mul();
    for (let op = this.peekOp('+', '-'); op; op = this.peekOp('+', '-')) {
      this.i++;
      a = { t: 'bin', op: op as BinOp, a, b: this.mul() };
    }
    return a;
  }

  private mul(): Node {
    let a = this.unary();
    for (let op = this.peekOp('*', '/', '%'); op; op = this.peekOp('*', '/', '%')) {
      this.i++;
      a = { t: 'bin', op: op as BinOp, a, b: this.unary() };
    }
    return a;
  }

  private unary(): Node {
    const op = this.peekOp('-', '!');
    if (op) {
      this.i++;
      return { t: 'un', op: op as '-' | '!', a: this.unary() };
    }
    return this.primary();
  }

  private primary(): Node {
    const t = this.toks[this.i];
    if (!t) throw new ExprError(`Unexpected end of expression "${this.src}"`);
    this.i++;
    if (t.k === 'num') return { t: 'num', v: Number(t.v) };
    if (t.k === 'str') return { t: 'str', v: t.v };
    if (t.k === 'id') {
      if (this.peekOp('(')) {
        this.i++;
        const args: Node[] = [];
        if (!this.peekOp(')')) {
          for (;;) {
            args.push(this.or());
            if (this.peekOp(',')) {
              this.i++;
              continue;
            }
            break;
          }
        }
        if (!this.peekOp(')')) throw new ExprError(`Missing ")" in "${this.src}"`);
        this.i++;
        return { t: 'call', fn: t.v, args };
      }
      return { t: 'id', name: t.v };
    }
    if (t.v === '(') {
      const n = this.or();
      if (!this.peekOp(')')) throw new ExprError(`Missing ")" in "${this.src}"`);
      this.i++;
      return n;
    }
    throw new ExprError(`Unexpected "${t.v}" in "${this.src}"`);
  }
}

const parseCache = new Map<string, Node>();

export function parseExpr(src: string): Node {
  let n = parseCache.get(src);
  if (!n) {
    n = new Parser(tokenize(src), src).parse();
    parseCache.set(src, n);
  }
  return n;
}

export interface EvalEnv {
  get(name: string): Val;
  fn(name: string): ((args: Val[]) => Val) | undefined;
}

const truthy = (v: Val): boolean => v !== null && v !== false && v !== 0 && v !== '';

export function evaluate(n: Node, env: EvalEnv): Val {
  switch (n.t) {
    case 'num':
    case 'str':
      return n.v;
    case 'id':
      return env.get(n.name);
    case 'un': {
      const a = evaluate(n.a, env);
      if (n.op === '!') return a === null ? null : !truthy(a);
      if (a === null) return null;
      if (typeof a !== 'number') throw new ExprError('Unary "-" needs a number');
      return -a;
    }
    case 'bin': {
      if (n.op === '&&') return truthy(evaluate(n.a, env)) && truthy(evaluate(n.b, env));
      if (n.op === '||') return truthy(evaluate(n.a, env)) || truthy(evaluate(n.b, env));
      const a = evaluate(n.a, env);
      const b = evaluate(n.b, env);
      if (a === null || b === null) return null;
      if (n.op === '==') return a === b;
      if (n.op === '!=') return a !== b;
      if (typeof a !== 'number' || typeof b !== 'number') {
        throw new ExprError(`Operator "${n.op}" needs numbers`);
      }
      switch (n.op) {
        case '+':
          return a + b;
        case '-':
          return a - b;
        case '*':
          return a * b;
        case '/':
          return b === 0 ? null : a / b;
        case '%':
          return b === 0 ? null : a % b;
        case '<':
          return a < b;
        case '<=':
          return a <= b;
        case '>':
          return a > b;
        case '>=':
          return a >= b;
      }
      throw new ExprError(`Unknown operator ${n.op}`);
    }
    case 'call': {
      if (n.fn === 'if') {
        if (n.args.length !== 3) throw new ExprError('if() needs 3 arguments');
        const c = evaluate(n.args[0]!, env);
        if (c === null) return null;
        return evaluate(truthy(c) ? n.args[1]! : n.args[2]!, env);
      }
      const f = env.fn(n.fn);
      if (!f) throw new ExprError(`Unknown function "${n.fn}"`);
      return f(n.args.map((a) => evaluate(a, env)));
    }
  }
}

/** Collects identifiers and function names used in an expression (for template validation). */
export function collectNames(n: Node, ids: Set<string> = new Set(), fns: Set<string> = new Set()) {
  switch (n.t) {
    case 'id':
      ids.add(n.name);
      break;
    case 'un':
      collectNames(n.a, ids, fns);
      break;
    case 'bin':
      collectNames(n.a, ids, fns);
      collectNames(n.b, ids, fns);
      break;
    case 'call':
      fns.add(n.fn);
      n.args.forEach((a) => collectNames(a, ids, fns));
      break;
    default:
      break;
  }
  return { ids, fns };
}

export type Fn = (args: Val[]) => Val;

const num = (v: Val | undefined): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

const unary =
  (f: (x: number) => number): Fn =>
  ([a]) => {
    const x = num(a);
    return x === null ? null : f(x);
  };

export const builtins: Record<string, Fn> = {
  floor: unary(Math.floor),
  ceil: unary(Math.ceil),
  round: unary(Math.round),
  abs: unary(Math.abs),
  min: (args) => {
    const xs = args.map(num);
    return xs.some((x) => x === null) ? null : Math.min(...(xs as number[]));
  },
  max: (args) => {
    const xs = args.map(num);
    return xs.some((x) => x === null) ? null : Math.max(...(xs as number[]));
  },
  coalesce: (args) => args.find((a) => a !== null && a !== undefined) ?? null,
};
