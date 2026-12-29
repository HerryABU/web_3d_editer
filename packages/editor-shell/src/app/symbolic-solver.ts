import {
  emitKernelBundle, findSymbolFormula, solveEquation, SYMBOL_FORMULA_CATALOG,
} from '@web3d/symbol-core';

export interface SymbolicCommandResult {
  ok: boolean;
  message: string;
}

function parseBindings(tokens: string[]): Record<string, number> {
  const bindings: Record<string, number> = {};
  for (const token of tokens) {
    const match = /^([A-Za-z_][A-Za-z0-9_]*)=(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)$/.exec(token);
    if (match) bindings[match[1]] = Number(match[2]);
  }
  return bindings;
}

/**
 * 符号计算控制台命令：
 * - `/solve <公式ID或等式> [for x] [a=1 b=2]`：精确求解（一次/二次给出有理数解）
 * - `/kernel <表达式>`：从同一精确 AST 生成 C++ / Rust / NodeJS 三端内核代码并给出指纹
 * - `/formulas [math|physics|chemistry]`：列出内置公式库
 */
export function runSymbolicCommand(input: string): SymbolicCommandResult | null {
  const text = input.replace(/^[/／]\s*/, '').trim();
  if (/^(solve|求解)\b/i.test(text)) {
    const rest = text.replace(/^(solve|求解)\s*/i, '').trim();
    const tokens = rest.split(/\s+/);
    const known = findSymbolFormula(tokens[0]);
    const bindings = parseBindings(tokens.slice(1));
    let lhs: string, rhs: string, target: string;
    if (known) {
      const [left, right] = known.equation.split('=');
      lhs = left.trim(); rhs = right.trim(); target = known.target;
      const forMatch = /\b(?:for|变量|未知数)\s+([A-Za-z_][A-Za-z0-9_]*)/i.exec(rest);
      if (forMatch) target = forMatch[1];
    } else {
      const eqIndex = rest.indexOf('=');
      if (eqIndex < 0) return { ok: false, message: '公式格式：/solve F=m*a m=12 a=4 或 /solve x^2-5*x+6=0' };
      lhs = rest.slice(0, eqIndex).trim();
      const rhsPart = rest.slice(eqIndex + 1).trim();
      const forMatch = /\b(?:for|变量|未知数)\s+([A-Za-z_][A-Za-z0-9_]*)/i.exec(rhsPart);
      target = forMatch ? forMatch[1] : 'x';
      rhs = rhsPart.replace(forMatch ? forMatch[0] : '', '').trim() || '0';
      Object.assign(bindings, parseBindings(rhsPart.split(/\s+/)));
    }
    const result = solveEquation(lhs, rhs, target, bindings);
    if (!result.ok) return { ok: false, message: `符号求解失败：${result.error}` };
    const label = known ? `${known.label}（${known.equation}）` : `${lhs} = ${rhs}`;
    return {
      ok: true,
      message: `符号求解 ${label} → ${target} ∈ {${result.solutions.join(', ')}} [${result.kind}] · ${result.derivation}`,
    };
  }
  if (/^(kernel|内核|kernel-code)\b/i.test(text)) {
    const expr = text.replace(/^(kernel|内核|kernel-code)\s*/i, '').trim();
    if (!expr) return { ok: false, message: '用法：/kernel m*v^2/2' };
    try {
      const bundle = emitKernelBundle(expr, { functionName: 'evaluateFormula' });
      return {
        ok: true,
        message: `精确 AST ${bundle.astNodeCount} 节点 · 指纹 ${bundle.fingerprint} · 规范式 ${bundle.canonical}\n`
          + `[C++17] ${bundle.cpp.code.trim().split('\n').slice(-2).join(' ')}\n`
          + `[Rust]  ${bundle.rust.code.trim().split('\n').slice(-2).join(' ')}\n`
          + `[Node]  ${bundle.node.code.trim().split('\n').slice(-2).join(' ')}`,
      };
    } catch (err) {
      return { ok: false, message: `内核代码生成失败：${String(err)}` };
    }
  }
  if (/^(formulas?|公式库)\b/i.test(text)) {
    const category = /math|数学|physics|物理|chemistry|化学/i.exec(text)?.[0].toLowerCase();
    const filter = category?.startsWith('m') ? 'math' : category?.startsWith('p') ? 'physics' : category?.startsWith('c') ? 'chemistry' : null;
    const list = SYMBOL_FORMULA_CATALOG.filter((item) => !filter || item.category === filter);
    return {
      ok: true,
      message: `内置符号公式库（${list.length}/${SYMBOL_FORMULA_CATALOG.length}）：` + list.map((item) => `${item.id}[${item.label}]`).join('、'),
    };
  }
  return null;
}
