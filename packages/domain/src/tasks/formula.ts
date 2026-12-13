/**
 * Safe formula engine for task custom fields. Pure expression evaluator — no
 * access to JS scope, `eval`, prototypes, or I/O. Supports numbers, strings,
 * booleans, `[Field Name]` references, arithmetic, comparisons, logical
 * operators, and a bounded function set (IF/AND/OR/NOT/COALESCE/CONCAT/LEN/
 * UPPER/LOWER/ROUND/NOW/DATE_DIFF/IS_OVERDUE).
 */
export type FormulaValue = number | string | boolean | null;

export interface FormulaEvalResult {
  ok: boolean;
  value?: FormulaValue;
  error?: string;
}

type Token =
  | { t: 'num'; v: number }
  | { t: 'str'; v: string }
  | { t: 'ident'; v: string }
  | { t: 'field'; v: string }
  | { t: 'op'; v: string }
  | { t: 'lparen' }
  | { t: 'rparen' }
  | { t: 'comma' };

const OPERATORS = ['<=', '>=', '!=', '=', '<', '>', '+', '-', '*', '/'];

function tokenize(input: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < input.length) {
    const c = input[i]!;
    if (c === ' ' || c === '\t' || c === '\n' || c === '\r') {
      i++;
      continue;
    }
    if (c === '(') {
      tokens.push({ t: 'lparen' });
      i++;
      continue;
    }
    if (c === ')') {
      tokens.push({ t: 'rparen' });
      i++;
      continue;
    }
    if (c === ',') {
      tokens.push({ t: 'comma' });
      i++;
      continue;
    }
    if (c === '[') {
      const end = input.indexOf(']', i);
      if (end < 0) throw new Error('Unterminated field reference');
      tokens.push({ t: 'field', v: input.slice(i + 1, end).trim() });
      i = end + 1;
      continue;
    }
    if (c === '"' || c === "'") {
      const end = input.indexOf(c, i + 1);
      if (end < 0) throw new Error('Unterminated string');
      tokens.push({ t: 'str', v: input.slice(i + 1, end) });
      i = end + 1;
      continue;
    }
    const twoChar = input.slice(i, i + 2);
    const matchedOp = OPERATORS.find((op) => (op.length === 2 ? twoChar === op : c === op));
    if (matchedOp) {
      tokens.push({ t: 'op', v: matchedOp });
      i += matchedOp.length;
      continue;
    }
    if (/[0-9.]/.test(c)) {
      let j = i;
      while (j < input.length && /[0-9.]/.test(input[j]!)) j++;
      tokens.push({ t: 'num', v: Number(input.slice(i, j)) });
      i = j;
      continue;
    }
    if (/[A-Za-z_]/.test(c)) {
      let j = i;
      while (j < input.length && /[A-Za-z0-9_]/.test(input[j]!)) j++;
      tokens.push({ t: 'ident', v: input.slice(i, j) });
      i = j;
      continue;
    }
    throw new Error(`Unexpected character "${c}"`);
  }
  return tokens;
}

class Parser {
  private pos = 0;
  constructor(
    private tokens: Token[],
    private fields: Record<string, FormulaValue>,
  ) {}

  private peek(): Token | undefined {
    return this.tokens[this.pos];
  }

  private next(): Token | undefined {
    return this.tokens[this.pos++];
  }

  parse(): FormulaValue {
    const value = this.parseComparison();
    if (this.pos < this.tokens.length) throw new Error('Unexpected trailing tokens');
    return value;
  }

  private parseComparison(): FormulaValue {
    let left = this.parseAdditive();
    while (this.peek()?.t === 'op' && ['<', '>', '<=', '>=', '=', '!='].includes((this.peek() as { v: string }).v)) {
      const op = (this.next() as { v: string }).v;
      const right = this.parseAdditive();
      left = compare(op, left, right);
    }
    return left;
  }

  private parseAdditive(): FormulaValue {
    let left = this.parseMultiplicative();
    while (this.peek()?.t === 'op' && ['+', '-'].includes((this.peek() as { v: string }).v)) {
      const op = (this.next() as { v: string }).v;
      const right = this.parseMultiplicative();
      if (op === '+') {
        left =
          typeof left === 'string' || typeof right === 'string'
            ? `${stringify(left)}${stringify(right)}`
            : num(left) + num(right);
      } else {
        left = num(left) - num(right);
      }
    }
    return left;
  }

  private parseMultiplicative(): FormulaValue {
    let left = this.parsePrimary();
    while (this.peek()?.t === 'op' && ['*', '/'].includes((this.peek() as { v: string }).v)) {
      const op = (this.next() as { v: string }).v;
      const right = this.parsePrimary();
      left = op === '*' ? num(left) * num(right) : num(left) / num(right);
    }
    return left;
  }

  private parsePrimary(): FormulaValue {
    const token = this.next();
    if (!token) throw new Error('Unexpected end of expression');
    switch (token.t) {
      case 'num':
        return token.v;
      case 'str':
        return token.v;
      case 'field':
        return Object.hasOwn(this.fields, token.v) ? this.fields[token.v]! : null;
      case 'lparen': {
        const value = this.parseComparison();
        if (this.next()?.t !== 'rparen') throw new Error('Expected )');
        return value;
      }
      case 'ident': {
        const upper = token.v.toUpperCase();
        if (upper === 'TRUE') return true;
        if (upper === 'FALSE') return false;
        if (this.peek()?.t === 'lparen') return this.parseFunction(upper);
        // Bare identifier treated as a field reference for convenience.
        return Object.hasOwn(this.fields, token.v) ? this.fields[token.v]! : null;
      }
      default:
        throw new Error(`Unexpected token ${token.t}`);
    }
  }

  private parseFunction(name: string): FormulaValue {
    this.next(); // consume lparen
    const args: FormulaValue[] = [];
    if (this.peek()?.t !== 'rparen') {
      args.push(this.parseComparison());
      while (this.peek()?.t === 'comma') {
        this.next();
        args.push(this.parseComparison());
      }
    }
    if (this.next()?.t !== 'rparen') throw new Error('Expected ) after arguments');
    return callFunction(name, args);
  }
}

function truthy(v: FormulaValue): boolean {
  if (typeof v === 'boolean') return v;
  if (typeof v === 'number') return v !== 0;
  if (typeof v === 'string') return v.length > 0;
  return false;
}

function num(v: FormulaValue): number {
  if (typeof v === 'number') return v;
  if (typeof v === 'string' && v.trim() !== '' && !Number.isNaN(Number(v))) return Number(v);
  if (typeof v === 'boolean') return v ? 1 : 0;
  return 0;
}

function stringify(v: FormulaValue): string {
  if (v === null) return '';
  return String(v);
}

function compare(op: string, a: FormulaValue, b: FormulaValue): boolean {
  if (op === '=') return a === b || num(a) === num(b);
  if (op === '!=') return !(a === b || num(a) === num(b));
  const x = num(a);
  const y = num(b);
  switch (op) {
    case '<':
      return x < y;
    case '>':
      return x > y;
    case '<=':
      return x <= y;
    case '>=':
      return x >= y;
    default:
      throw new Error(`Unknown comparison ${op}`);
  }
}

function callFunction(name: string, args: FormulaValue[]): FormulaValue {
  switch (name) {
    case 'IF':
      return truthy(args[0] ?? null) ? (args[1] ?? null) : (args[2] ?? null);
    case 'AND':
      return args.every((a) => truthy(a));
    case 'OR':
      return args.some((a) => truthy(a));
    case 'NOT':
      return !truthy(args[0] ?? null);
    case 'COALESCE':
      return args.find((a) => a !== null && a !== '' && a !== undefined) ?? null;
    case 'CONCAT':
      return args.map(stringify).join('');
    case 'LEN':
      return stringify(args[0] ?? null).length;
    case 'UPPER':
      return stringify(args[0] ?? null).toUpperCase();
    case 'LOWER':
      return stringify(args[0] ?? null).toLowerCase();
    case 'ROUND': {
      const factor = 10 ** num(args[1] ?? 0);
      return Math.round(num(args[0] ?? null) * factor) / factor;
    }
    case 'NOW':
      return new Date().toISOString();
    case 'DATE_DIFF': {
      const a = Date.parse(stringify(args[0] ?? null));
      const b = Date.parse(stringify(args[1] ?? null));
      if (Number.isNaN(a) || Number.isNaN(b)) return null;
      return Math.round((a - b) / 86_400_000);
    }
    case 'IS_OVERDUE': {
      const due = Date.parse(stringify(args[0] ?? null));
      if (Number.isNaN(due)) return false;
      return due < Date.now();
    }
    default:
      throw new Error(`Unknown function ${name}`);
  }
}

export function evaluateFormula(
  expression: string,
  fields: Record<string, FormulaValue> = {},
): FormulaEvalResult {
  try {
    const tokens = tokenize(expression);
    if (tokens.length === 0) return { ok: true, value: null };
    const value = new Parser(tokens, fields).parse();
    return { ok: true, value };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}
