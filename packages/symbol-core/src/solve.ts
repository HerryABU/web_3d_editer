import {
  add, derivative as geoDerivative, div, evalExpr, mul, num, numFromNumber, parseExpr, pow, serializeExpr, sub, sym,
  type Expr, type Rat,
} from '@web3d/geo3d';
import { exprToPolynomial, univariateCoefficients } from './polynomial.ts';

export interface SolveResult {
  ok: boolean;
  kind: 'exact' | 'numeric' | 'identity' | 'none';
  solutions: string[];
  derivation: string;
  error?: string;
}

function substitute(expr: Expr, bindings: Record<string, number>): Expr {
  switch (expr.kind) {
    case 'num': return expr;
    case 'sym': return bindings[expr.name] !== undefined ? numFromNumber(bindings[expr.name]) : expr;
    case 'unary': return { ...expr, arg: substitute(expr.arg, bindings) };
    case 'binary': return { ...expr, left: substitute(expr.left, bindings), right: substitute(expr.right, bindings) };
    case 'call': return { ...expr, args: expr.args.map((arg) => substitute(arg, bindings)) };
  }
}

function ratNumber(r: Rat): number {
  return Number(BigInt(r.n)) / Number(BigInt(r.d));
}

function ratioString(r: Rat): string {
  return BigInt(r.d) === 1n ? r.n : `${r.n}/${r.d}`;
}

function numericRoots(evaluate: (x: number) => number, min = -100, max = 100): number[] {
  const roots: number[] = [];
  const steps = 2000;
  let prevX = min;
  let prevY = evaluate(prevX);
  if (Math.abs(prevY) < 1e-9) roots.push(prevX);
  for (let i = 1; i <= steps; i += 1) {
    const x = min + (max - min) * (i / steps);
    const y = evaluate(x);
    if (Math.abs(y) < 1e-9) roots.push(x);
    else if (prevY * y < 0) {
      let lo = prevX, hi = x, flo = prevY;
      for (let k = 0; k < 60; k += 1) {
        const mid = (lo + hi) / 2;
        const fm = evaluate(mid);
        if (Math.abs(fm) < 1e-12) { lo = hi = mid; break; }
        if (flo * fm <= 0) hi = mid;
        else { lo = mid; flo = fm; }
      }
      roots.push((lo + hi) / 2);
    }
    prevX = x;
    prevY = y;
  }
  return [...new Set(roots.map((r) => Math.round(r * 1e9) / 1e9))].sort((a, b) => a - b);
}

/**
 * 解方程 lhs = rhs（精确有理数多项式优先，三次及以上用二分 + 牛顿精修）。
 * bindings 中可传入已知变量数值，未绑定变量保留为符号或进入数值扫描。
 */
export function solveEquation(
  lhsSource: string,
  rhsSource: string,
  variable: string,
  bindings: Record<string, number> = {},
): SolveResult {
  try {
    const lhs = substitute(parseExpr(lhsSource), bindings);
    const rhs = substitute(parseExpr(rhsSource), bindings);
    const diff = sub(lhs, rhs);
    const polynomial = exprToPolynomial(diff);
    const coeffs = univariateCoefficients(polynomial, variable);
    if (!coeffs) {
      const values = numericRoots((x) => evalExpr(diff, { ...bindings, [variable]: x }));
      return values.length
        ? { ok: true, kind: 'numeric', solutions: values.map(String), derivation: '含非多项式子式，采用区间二分求实根' }
        : { ok: true, kind: 'none', solutions: [], derivation: '在区间 [-100, 100] 内未发现实根' };
    }
    const degree = coeffs.length - 1;
    const c = [...coeffs].reverse(); // c[0] 为最高次项
    const isZero = (r: Rat) => BigInt(r.n) === 0n;
    while (c.length > 1 && isZero(c[0])) c.shift();
    const deg = c.length - 1;
    if (deg === 0) {
      return isZero(c[0])
        ? { ok: true, kind: 'identity', solutions: ['任意实数'], derivation: '等式两边恒等' }
        : { ok: true, kind: 'none', solutions: [], derivation: '出现矛盾常数等式，无解' };
    }
    if (deg === 1) {
      const [a, b] = c;
      const x = div(num(-BigInt(b.n), BigInt(b.d)), num(BigInt(a.n), BigInt(a.d)));
      return {
        ok: true, kind: 'exact', solutions: [serializeExpr(x)],
        derivation: `一次方程 ${ratioString(a)}·${variable} + ${ratioString(b)} = 0，精确解`,
      };
    }
    if (deg === 2) {
      const [a, b, cc] = c;
      const aN = BigInt(a.n), aD = BigInt(a.d);
      const bN = BigInt(b.n), bD = BigInt(b.d);
      const cN = BigInt(cc.n), cD = BigInt(cc.d);
      const discExpr = sub(mul(num(bN, bD), num(bN, bD)), mul(num(4), mul(num(aN, aD), num(cN, cD))));
      const discriminant = ratNumber(discExpr.kind === 'num' ? discExpr.value : { n: '0', d: '1' });
      if (discriminant < 0) {
        return { ok: true, kind: 'none', solutions: [], derivation: `判别式 Δ=${discriminant} < 0，无实数解` };
      }
      const sqrtD = Math.sqrt(discriminant);
      const denom = 2 * ratNumber(a);
      const r1 = (-ratNumber(b) - sqrtD) / denom;
      const r2 = (-ratNumber(b) + sqrtD) / denom;
      const exact = Number.isInteger(sqrtD)
        ? [
          serializeExpr(div(sub(num(-BigInt(b.n), BigInt(b.d)), num(Math.round(sqrtD))), num(2n * aN, aD))),
          serializeExpr(div(add(num(-BigInt(b.n), BigInt(b.d)), num(Math.round(sqrtD))), num(2n * aN, aD))),
        ]
        : null;
      return {
        ok: true,
        kind: exact ? 'exact' : 'numeric',
        solutions: exact || [String(Math.round(r1 * 1e12) / 1e12), String(Math.round(r2 * 1e12) / 1e12)],
        derivation: `二次方程判别式 Δ=${discriminant}，求根公式`,
      };
    }
    const roots = numericRoots((x) => evalExpr(diff, { ...bindings, [variable]: x }));
    return roots.length
      ? { ok: true, kind: 'numeric', solutions: roots.map(String), derivation: `${deg} 次多项式，采用区间二分求实根` }
      : { ok: true, kind: 'none', solutions: [], derivation: '在区间 [-100, 100] 内未发现实根' };
  } catch (err) {
    return { ok: false, kind: 'none', solutions: [], derivation: '', error: err instanceof Error ? err.message : String(err) };
  }
}

/** 对表达式求导并输出规范字符串。 */
export function symbolicDerivative(source: string, variable: string): string {
  return serializeExpr(geoDerivative(parseExpr(source), variable));
}

/** 对表达式代入变量值并求值。 */
export function evaluateExpression(source: string, bindings: Record<string, number> = {}): number {
  return evalExpr(parseExpr(source), bindings);
}

/** 通用表达式结构构造辅助（供公式库与符号引擎复用）。 */
export function buildSymbolicSquareSum(a: string, b: string): string {
  return serializeExpr(add(pow(sym(a), num(2)), pow(sym(b), num(2))));
}
