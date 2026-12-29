import {
  add, derivative as geoDerivative, div, evalExpr, mul, num, numFromNumber, pow, serializeExpr, sym,
  type Expr, type Rat,
} from '@web3d/geo3d';

/** 多元单项式键：按变量名排序的 "name^exp" 序列，空串代表常数 1。 */
export type MonomialKey = string;
export type Polynomial = Map<MonomialKey, Rat>;

function ratOf(value: Rat | Expr): Rat {
  if ('n' in value) return value;
  if (value.kind === 'num') return value.value;
  throw new Error('系数不是有理数');
}

export type { Rat };

function ratExpr(value: Rat): Expr {
  return num(BigInt(value.n), BigInt(value.d));
}

function variableKey(name: string, exponent: number): string {
  return exponent === 0 ? '' : exponent === 1 ? name : `${name}^${exponent}`;
}

function parseKey(key: MonomialKey): Array<[string, number]> {
  if (!key) return [];
  return key.split('*').map((part) => {
    const [name, exp] = part.split('^');
    return [name, exp ? Number(exp) : 1] as [string, number];
  });
}

function normalizeKey(parts: Array<[string, number]>): MonomialKey {
  return parts.filter(([, exp]) => exp > 0).sort(([a], [b]) => a.localeCompare(b))
    .map(([name, exp]) => variableKey(name, exp)).join('*');
}

function addRat(a: Rat, b: Rat): Rat {
  const ln = BigInt(a.n), ld = BigInt(a.d), rn = BigInt(b.n), rd = BigInt(b.d);
  return ratOf(num(ln * rd + rn * ld, ld * rd));
}

function mulRat(a: Rat, b: Rat): Rat {
  return ratOf(num(BigInt(a.n) * BigInt(b.n), BigInt(a.d) * BigInt(b.d)));
}

function isZero(r: Rat): boolean {
  return BigInt(r.n) === 0n;
}

function polyAddInto(target: Polynomial, key: MonomialKey, coeff: Rat): void {
  if (isZero(coeff)) return;
  const existing = target.get(key);
  const next = existing ? addRat(existing, coeff) : coeff;
  if (isZero(next)) target.delete(key);
  else target.set(key, next);
}

export function polyZero(): Polynomial {
  return new Map();
}

export function polyConst(value: Rat | number): Polynomial {
  const r = typeof value === 'number' ? ratOf(numFromNumber(value)) : value;
  const out: Polynomial = new Map();
  if (!isZero(r)) out.set('', r);
  return out;
}

export function polyAdd(a: Polynomial, b: Polynomial): Polynomial {
  const out = new Map(a);
  for (const [key, coeff] of b) polyAddInto(out, key, coeff);
  return out;
}

export function polySub(a: Polynomial, b: Polynomial): Polynomial {
  const out = new Map(a);
  for (const [key, coeff] of b) polyAddInto(out, key, { n: (-BigInt(coeff.n)).toString(), d: coeff.d });
  return out;
}

export function polyMul(a: Polynomial, b: Polynomial): Polynomial {
  const out: Polynomial = new Map();
  for (const [ka, ca] of a) {
    const pa = parseKey(ka);
    for (const [kb, cb] of b) {
      const pb = parseKey(kb);
      const merged = new Map<string, number>(pa);
      for (const [name, exp] of pb) merged.set(name, (merged.get(name) || 0) + exp);
      polyAddInto(out, normalizeKey([...merged]), mulRat(ca, cb));
    }
  }
  return out;
}

export function polyScale(a: Polynomial, factor: Rat): Polynomial {
  const out: Polynomial = new Map();
  for (const [key, coeff] of a) polyAddInto(out, key, mulRat(coeff, factor));
  return out;
}

/** 将有理数系数表达式展开为规范多项式（含 sin/cos 等函数调用的项保留为独立变量）。 */
export function exprToPolynomial(expr: Expr): Polynomial {
  switch (expr.kind) {
    case 'num': return polyConst(expr.value);
    case 'sym': {
      const out: Polynomial = new Map();
      out.set(expr.name, { n: '1', d: '1' });
      return out;
    }
    case 'unary': {
      const p = exprToPolynomial(expr.arg);
      return expr.op === '-' ? polyScale(p, { n: '-1', d: '1' }) : p;
    }
    case 'binary': {
      const l = exprToPolynomial(expr.left);
      const r = exprToPolynomial(expr.right);
      if (expr.op === '+') return polyAdd(l, r);
      if (expr.op === '-') return polySub(l, r);
      if (expr.op === '*') return polyMul(l, r);
      if (expr.op === '/') {
        if (r.size === 1 && r.has('')) return polyScale(l, ratOf({ n: (BigInt(r.get('')!.d)).toString(), d: (BigInt(r.get('')!.n)).toString() } as Rat));
        throw new Error('分母含变量，无法展开为多项式');
      }
      if (expr.op === '^') {
        if (expr.right.kind !== 'num' || expr.right.value.d !== '1' || BigInt(expr.right.value.n) < 0n) {
          throw new Error('仅支持非负整数次幂的多项式展开');
        }
        const times = Number(BigInt(expr.right.value.n));
        let result = polyConst(1);
        for (let i = 0; i < times; i += 1) result = polyMul(result, l);
        return result;
      }
      throw new Error(`不支持的多项式运算：${expr.op}`);
    }
    case 'call': {
      const out: Polynomial = new Map();
      out.set(serializeExpr(expr), { n: '1', d: '1' });
      return out;
    }
  }
}

export function polynomialToExpr(poly: Polynomial): Expr {
  let result = num(0);
  for (const [key, coeff] of [...poly.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    let term = ratExpr(coeff);
    for (const [name, exp] of parseKey(key)) {
      term = mul(term, exp === 1 ? sym(name) : pow(sym(name), num(exp)));
    }
    result = add(result, term);
  }
  return result;
}

/** 展开并合并同类项（精确有理数系数）。 */
export function expandExpr(expr: Expr): Expr {
  return polynomialToExpr(exprToPolynomial(expr));
}

/** 对指定变量求符号导数并化简。 */
export function simplifyDerivative(expr: Expr, variable: string): Expr {
  return simplifyExpr(geoDerivative(expr, variable));
}

/** 化简表达式：可多项式化的走精确展开，否则递归化简子表达式。 */
export function simplifyExpr(expr: Expr): Expr {
  try {
    return polynomialToExpr(exprToPolynomial(expr));
  } catch {
    if (expr.kind === 'unary') return { ...expr, arg: simplifyExpr(expr.arg) };
    if (expr.kind === 'binary') return { ...expr, left: simplifyExpr(expr.left), right: simplifyExpr(expr.right) };
    if (expr.kind === 'call') return { ...expr, args: expr.args.map(simplifyExpr) };
    return expr;
  }
}

export function polyDerivative(poly: Polynomial, variable: string): Polynomial {
  const out: Polynomial = new Map();
  for (const [key, coeff] of poly) {
    const parts = parseKey(key);
    const entry = parts.find(([name]) => name === variable);
    if (!entry) continue;
    const [name, exp] = entry;
    const nextCoeff = mulRat(coeff, ratOf(num(exp)));
    const rest = parts.filter(([n]) => n !== name).map(([n, e]) => [n, e] as [string, number]);
    if (exp > 1) rest.push([name, exp - 1]);
    polyAddInto(out, normalizeKey(rest), nextCoeff);
  }
  return out;
}

export function polyIntegrate(poly: Polynomial, variable: string): Polynomial {
  const out: Polynomial = new Map();
  for (const [key, coeff] of poly) {
    const parts = parseKey(key);
    const entry = parts.find(([name]) => name === variable);
    if (!entry) {
      polyAddInto(out, normalizeKey([...parts, [variable, 1]]), coeff);
      continue;
    }
    const [name, exp] = entry;
    const rest = parts.filter(([n]) => n !== name).map(([n, e]) => [n, e] as [string, number]);
    rest.push([name, exp + 1]);
    polyAddInto(out, normalizeKey(rest), ratOf(div(ratExpr(coeff), num(exp + 1))));
  }
  return out;
}

export function polyDegree(poly: Polynomial, variable: string): number {
  let max = 0;
  for (const key of poly.keys()) {
    for (const [name, exp] of parseKey(key)) if (name === variable) max = Math.max(max, exp);
  }
  return max;
}

export function polyEval(poly: Polynomial, bindings: Record<string, number>): number {
  return evalExpr(polynomialToExpr(poly), bindings);
}

/** 提取单变量多项式系数（从 0 次到最高次），系数必须是纯有理数。 */
export function univariateCoefficients(poly: Polynomial, variable: string): Rat[] | null {
  const degree = polyDegree(poly, variable);
  const coeffs: Rat[] = Array.from({ length: degree + 1 }, () => ({ n: '0', d: '1' }));
  for (const [key, coeff] of poly) {
    const parts = parseKey(key);
    const exp = parts.find(([name]) => name === variable)?.[1] ?? 0;
    const others = parts.filter(([name]) => name !== variable);
    if (others.length > 0) return null;
    coeffs[exp] = addRat(coeffs[exp], coeff);
  }
  return coeffs;
}
