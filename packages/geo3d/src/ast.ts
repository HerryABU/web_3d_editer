/**
 * 精确数学表达式 AST：
 * - 数值节点以有理数 (n/d, BigInt 字符串) 保存，0.1 + 0.2 在 AST 层精确等于 3/10；
 * - 所有运算通过递归下降解析并折叠常量，避免字符串拼接与浮点误差进入底层表达；
 * - 支持求值、符号求导、规范序列化与 JS 代码生成，供 3D 投放图形的动画内核使用。
 */

export interface Rat {
  n: string;
  d: string;
}

export type Expr =
  | { kind: 'num'; value: Rat }
  | { kind: 'sym'; name: string }
  | { kind: 'unary'; op: '-' | '+'; arg: Expr }
  | { kind: 'binary'; op: '+' | '-' | '*' | '/' | '^'; left: Expr; right: Expr }
  | { kind: 'call'; name: string; args: Expr[] };

export const FUNCTIONS: Record<string, { arity: number; js: string; derivative?: (args: Expr[]) => Expr }> = {
  sin: { arity: 1, js: 'Math.sin', derivative: ([a]) => call('cos', [a]) },
  cos: { arity: 1, js: 'Math.cos', derivative: ([a]) => unary('-', call('sin', [a])) },
  tan: { arity: 1, js: 'Math.tan', derivative: ([a]) => div(num(1), pow(call('cos', [a]), num(2))) },
  sqrt: { arity: 1, js: 'Math.sqrt', derivative: ([a]) => div(num(1), mul(num(2), call('sqrt', [a]))) },
  abs: { arity: 1, js: 'Math.abs' },
  exp: { arity: 1, js: 'Math.exp', derivative: ([a]) => call('exp', [a]) },
  ln: { arity: 1, js: 'Math.log', derivative: ([a]) => div(num(1), a) },
  log: { arity: 1, js: 'Math.log10', derivative: ([a]) => div(num(1), mul(a, call('ln', [num(10)]))) },
  floor: { arity: 1, js: 'Math.floor' },
  ceil: { arity: 1, js: 'Math.ceil' },
  sign: { arity: 1, js: 'Math.sign' },
  min: { arity: 2, js: 'Math.min' },
  max: { arity: 2, js: 'Math.max' },
  pow: { arity: 2, js: 'Math.pow' },
  atan2: { arity: 2, js: 'Math.atan2' },
};

export const CONSTANTS: Record<string, Rat> = {
  pi: { n: '31415926535897932384626433832795028841971693993751', d: '10000000000000000000000000000000000000000000000000' },
  e: { n: '27182818284590452353602874713526624977572470936999', d: '10000000000000000000000000000000000000000000000000' },
};

export function num(n: bigint | number | string, d: bigint | number | string = 1n): Expr {
  let bn = typeof n === 'bigint' ? n : BigInt(n);
  let bd = typeof d === 'bigint' ? d : BigInt(d);
  if (bd === 0n) throw new Error('有理数分母不能为 0');
  if (bd < 0n) { bn = -bn; bd = -bd; }
  const g = gcd(bn, bd);
  return { kind: 'num', value: { n: (bn / g).toString(), d: (bd / g).toString() } };
}

export function sym(name: string): Expr {
  return { kind: 'sym', name };
}

/** 把有限十进制数值无损转为精确有理数 AST（避免 BigInt(8.314) 抛错）。 */
export function numFromNumber(value: number): Expr {
  if (!Number.isFinite(value)) throw new Error(`无法将 ${value} 转为精确有理数`);
  return parseExpr(String(value));
}

export function unary(op: '-' | '+', arg: Expr): Expr {
  if (op === '+') return arg;
  if (arg.kind === 'num') return num(-BigInt(arg.value.n), BigInt(arg.value.d));
  if (arg.kind === 'unary' && arg.op === '-') return arg.arg;
  return { kind: 'unary', op: '-', arg };
}

export function add(left: Expr, right: Expr): Expr {
  if (left.kind === 'num' && right.kind === 'num') {
    const ln = BigInt(left.value.n), ld = BigInt(left.value.d);
    const rn = BigInt(right.value.n), rd = BigInt(right.value.d);
    return num(ln * rd + rn * ld, ld * rd);
  }
  if (left.kind === 'num' && left.value.n === '0') return right;
  if (right.kind === 'num' && right.value.n === '0') return left;
  return { kind: 'binary', op: '+', left, right };
}

export function sub(left: Expr, right: Expr): Expr {
  return add(left, unary('-', right));
}

function isOne(expr: Expr): boolean {
  return expr.kind === 'num' && expr.value.n === expr.value.d;
}

export function mul(left: Expr, right: Expr): Expr {
  if (left.kind === 'num' && right.kind === 'num') {
    return num(BigInt(left.value.n) * BigInt(right.value.n), BigInt(left.value.d) * BigInt(right.value.d));
  }
  if ((left.kind === 'num' && left.value.n === '0') || (right.kind === 'num' && right.value.n === '0')) return num(0);
  if (left.kind === 'num' && isOne(left)) return right;
  if (right.kind === 'num' && isOne(right)) return left;
  return { kind: 'binary', op: '*', left, right };
}

export function div(left: Expr, right: Expr): Expr {
  if (left.kind === 'num' && right.kind === 'num') {
    const rn = BigInt(right.value.n);
    if (rn === 0n) throw new Error('表达式除以 0');
    return num(BigInt(left.value.n) * BigInt(right.value.d), BigInt(left.value.d) * rn);
  }
  if (left.kind === 'num' && left.value.n === '0') return num(0);
  if (right.kind === 'num' && isOne(right)) return left;
  return { kind: 'binary', op: '/', left, right };
}

export function pow(base: Expr, exponent: Expr): Expr {
  if (exponent.kind === 'num' && exponent.value.d === '1') {
    const k = BigInt(exponent.value.n);
    if (k === 0n) return num(1);
    if (k === 1n) return base;
    if (base.kind === 'num') {
      return k > 0n
        ? num(BigInt(base.value.n) ** k, BigInt(base.value.d) ** k)
        : num(BigInt(base.value.d) ** (-k), BigInt(base.value.n) ** (-k));
    }
    return { kind: 'binary', op: '^', left: base, right: exponent };
  }
  if (base.kind === 'num' && exponent.kind === 'num') return num(0);
  return { kind: 'binary', op: '^', left: base, right: exponent };
}

export function call(name: string, args: Expr[]): Expr {
  const fn = FUNCTIONS[name];
  if (!fn) throw new Error(`未知数学函数：${name}`);
  if (args.length !== fn.arity) throw new Error(`函数 ${name} 需要 ${fn.arity} 个参数，实际 ${args.length} 个`);
  return { kind: 'call', name, args };
}

function gcd(a: bigint, b: bigint): bigint {
  a = a < 0n ? -a : a;
  b = b < 0n ? -b : b;
  while (b !== 0n) { const t = a % b; a = b; b = t; }
  return a || 1n;
}

class Parser {
  private pos = 0;
  constructor(private readonly source: string) {}

  parse(): Expr {
    const result = this.parseAdd();
    this.skipSpaces();
    if (this.pos !== this.source.length) throw new Error(`表达式多余字符：${this.source.slice(this.pos)}`);
    return result;
  }

  private skipSpaces(): void {
    while (this.pos < this.source.length && /\s/.test(this.source[this.pos])) this.pos += 1;
  }

  private peek(): string {
    return this.source[this.pos] || '';
  }

  private parseAdd(): Expr {
    let left = this.parseMul();
    for (;;) {
      this.skipSpaces();
      const op = this.peek();
      if (op !== '+' && op !== '-') break;
      this.pos += 1;
      const right = this.parseMul();
      left = op === '+' ? add(left, right) : sub(left, right);
    }
    return left;
  }

  private parseMul(): Expr {
    let left = this.parsePower();
    for (;;) {
      this.skipSpaces();
      const op = this.peek();
      if (op !== '*' && op !== '/' && op !== '·' && op !== '×') break;
      this.pos += 1;
      const right = this.parsePower();
      left = op === '/' ? div(left, right) : mul(left, right);
    }
    return left;
  }

  private parsePower(): Expr {
    const base = this.parseUnary();
    this.skipSpaces();
    if (this.peek() !== '^') return base;
    this.pos += 1;
    return pow(base, this.parsePower());
  }

  private parseUnary(): Expr {
    this.skipSpaces();
    const op = this.peek();
    if (op === '-' || op === '+') {
      this.pos += 1;
      return unary(op, this.parseUnary());
    }
    return this.parsePrimary();
  }

  private parsePrimary(): Expr {
    this.skipSpaces();
    const ch = this.peek();
    if (ch === '(') {
      this.pos += 1;
      const inner = this.parseAdd();
      this.skipSpaces();
      if (this.peek() !== ')') throw new Error('缺少右括号 )');
      this.pos += 1;
      return inner;
    }
    const numMatch = /^\d+(?:\.\d*)?(?:[eE][+-]?\d+)?/.exec(this.source.slice(this.pos));
    if (numMatch) {
      this.pos += numMatch[0].length;
      const raw = numMatch[0];
      const [mantissa, exponentRaw] = raw.split(/[eE]/);
      const exponent = exponentRaw ? Number(exponentRaw) : 0;
      const dot = mantissa.indexOf('.');
      const digits = dot >= 0 ? mantissa.replace('.', '') : mantissa;
      const scale = dot >= 0 ? mantissa.length - dot - 1 : 0;
      const shift = exponent - scale;
      const integer = BigInt(digits);
      return shift >= 0 ? num(integer * 10n ** BigInt(shift)) : num(integer, 10n ** BigInt(-shift));
    }
    const identMatch = /^[A-Za-z_][A-Za-z0-9_]*/.exec(this.source.slice(this.pos));
    if (identMatch) {
      const name = identMatch[0];
      this.pos += name.length;
      this.skipSpaces();
      if (this.peek() === '(') {
        this.pos += 1;
        const args: Expr[] = [];
        this.skipSpaces();
        if (this.peek() !== ')') {
          for (;;) {
            args.push(this.parseAdd());
            this.skipSpaces();
            if (this.peek() !== ',') break;
            this.pos += 1;
          }
        }
        if (this.peek() !== ')') throw new Error(`函数 ${name} 缺少右括号 )`);
        this.pos += 1;
        return call(name, args);
      }
      return CONSTANTS[name] ? num(CONSTANTS[name].n, CONSTANTS[name].d) : sym(name);
    }
    throw new Error(`无法解析表达式字符：${ch || '(结尾)'}`);
  }
}

/** 解析数学表达式为精确 AST（含常量折叠与有理数化简）。 */
export function parseExpr(source: string): Expr {
  return new Parser(source).parse();
}

export interface ExprValidation {
  ok: boolean;
  ast?: Expr;
  canonical?: string;
  variables?: string[];
  error?: string;
}

/** 解析并校验表达式中出现的自由变量，返回规范形式供底层 AST 存储。 */
export function validateExpr(source: string, allowedVariables: readonly string[] = []): ExprValidation {
  try {
    const ast = parseExpr(source);
    const allowed = new Set(allowedVariables);
    const variables = new Set<string>();
    const walk = (node: Expr) => {
      if (node.kind === 'sym') {
        variables.add(node.name);
        if (!allowed.has(node.name)) throw new Error(`未知变量：${node.name}`);
      } else if (node.kind === 'unary') walk(node.arg);
      else if (node.kind === 'binary') { walk(node.left); walk(node.right); }
      else if (node.kind === 'call') node.args.forEach(walk);
    };
    walk(ast);
    return { ok: true, ast, canonical: serializeExpr(ast), variables: [...variables] };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

/** 求值（浮点仅在最终求值阶段出现，AST 内部保持精确）。 */
export function evalExpr(expr: Expr, bindings: Record<string, number> = {}): number {
  switch (expr.kind) {
    case 'num': return Number(BigInt(expr.value.n)) / Number(BigInt(expr.value.d));
    case 'sym': {
      const value = bindings[expr.name];
      if (value === undefined) throw new Error(`变量未绑定：${expr.name}`);
      return value;
    }
    case 'unary': return expr.op === '-' ? -evalExpr(expr.arg, bindings) : evalExpr(expr.arg, bindings);
    case 'binary': {
      const a = evalExpr(expr.left, bindings);
      const b = evalExpr(expr.right, bindings);
      if (expr.op === '+') return a + b;
      if (expr.op === '-') return a - b;
      if (expr.op === '*') return a * b;
      if (expr.op === '/') return a / b;
      return a ** b;
    }
    case 'call': {
      const fn = FUNCTIONS[expr.name];
      const args = expr.args.map((arg) => evalExpr(arg, bindings));
      const impl = (Math as unknown as Record<string, (...v: number[]) => number>)[fn.js.slice(5)];
      if (!impl) throw new Error(`数学函数无求值实现：${expr.name}`);
      return impl(...args);
    }
  }
}

/** 符号求导（链式法则），用于曲线切线 / 速度向量与精确动画分析。 */
export function derivative(expr: Expr, variable: string): Expr {
  switch (expr.kind) {
    case 'num': return num(0);
    case 'sym': return expr.name === variable ? num(1) : num(0);
    case 'unary': return expr.op === '-' ? unary('-', derivative(expr.arg, variable)) : derivative(expr.arg, variable);
    case 'binary': {
      const { left, right } = expr;
      const dl = derivative(left, variable);
      const dr = derivative(right, variable);
      if (expr.op === '+') return add(dl, dr);
      if (expr.op === '-') return sub(dl, dr);
      if (expr.op === '*') return add(mul(dl, right), mul(left, dr));
      if (expr.op === '/') return div(sub(mul(dl, right), mul(left, dr)), pow(right, num(2)));
      // 常数指数幂法则：d(u^k) = k * u^(k-1)，避免引入 u'/u 造成的除零与冗余
      if (right.kind === 'num') return mul(num(BigInt(right.value.n), BigInt(right.value.d)), pow(left, sub(right, num(1))));
      // 通用幂法则：d(u^v) = u^v * (v' ln u + v u'/u)
      return mul(pow(left, right), add(mul(dr, call('ln', [left])), div(mul(right, dl), left)));
    }
    case 'call': {
      const fn = FUNCTIONS[expr.name];
      if (!fn.derivative) throw new Error(`函数 ${expr.name} 暂不支持符号求导`);
      const inner = fn.derivative(expr.args);
      return mul(inner, derivative(expr.args[0], variable));
    }
  }
}

function ratioText(value: Rat): string {
  const n = BigInt(value.n), d = BigInt(value.d);
  if (d === 1n) return n.toString();
  let denom = d;
  let twos = 0, fives = 0;
  while (denom % 2n === 0n) { denom /= 2n; twos += 1; }
  while (denom % 5n === 0n) { denom /= 5n; fives += 1; }
  if (denom === 1n && Math.max(twos, fives) <= 8) {
    const digits = Math.max(twos, fives);
    const scale = 10n ** BigInt(digits);
    const scaled = (n * scale) / d;
    const raw = scaled.toString().padStart(digits + 1, '0');
    return `${raw.slice(0, -digits)}.${raw.slice(-digits)}`;
  }
  return `${n.toString()}/${d.toString()}`;
}

/** 规范序列化（人类可读，括号保证与 AST 结构一致）。 */
export function serializeExpr(expr: Expr): string {
  switch (expr.kind) {
    case 'num': return ratioText(expr.value);
    case 'sym': return expr.name;
    case 'unary': return `(-${serializeExpr(expr.arg)})`;
    case 'binary': return `(${serializeExpr(expr.left)} ${expr.op} ${serializeExpr(expr.right)})`;
    case 'call': return `${expr.name}(${expr.args.map(serializeExpr).join(', ')})`;
  }
}

/** 生成可直接求值的 JS 表达式（Math.* 函数）。 */
export function toJsExpr(expr: Expr): string {
  switch (expr.kind) {
    case 'num': return `(${BigInt(expr.value.n)}/${BigInt(expr.value.d)})`;
    case 'sym': return expr.name;
    case 'unary': return `(-${toJsExpr(expr.arg)})`;
    case 'binary': return `(${toJsExpr(expr.left)} ${expr.op === '^' ? '**' : expr.op} ${toJsExpr(expr.right)})`;
    case 'call': return `${FUNCTIONS[expr.name].js}(${expr.args.map(toJsExpr).join(', ')})`;
  }
}

export function astNodeCount(expr: Expr): number {
  if (expr.kind === 'num' || expr.kind === 'sym') return 1;
  if (expr.kind === 'unary') return 1 + astNodeCount(expr.arg);
  if (expr.kind === 'binary') return 1 + astNodeCount(expr.left) + astNodeCount(expr.right);
  return 1 + expr.args.reduce((sum, arg) => sum + astNodeCount(arg), 0);
}
