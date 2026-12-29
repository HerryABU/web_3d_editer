import { FUNCTIONS, parseExpr, serializeExpr, toJsExpr, type Expr } from '@web3d/geo3d';

export type SymbolKernelLanguage = 'cpp' | 'rust' | 'node';

export interface SymbolCodegenOptions {
  functionName?: string;
  /** 自由变量列表；省略时按表达式中出现的变量排序 */
  arguments?: string[];
  /** 在生成代码里附带 AST 指纹注释，便于跨内核一致性核对 */
  includeFingerprint?: boolean;
}

export interface SymbolCodegenResult {
  language: SymbolKernelLanguage;
  functionName: string;
  arguments: string[];
  canonical: string;
  fingerprint: string;
  astNodeCount: number;
  code: string;
}

/** FNV-1a 32 位哈希（与 Rust/C++ 内核的哈希口径一致）。 */
export function astFingerprint(canonical: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < canonical.length; i += 1) {
    hash ^= canonical.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

export function collectVariables(expr: Expr): string[] {
  const found = new Set<string>();
  const walk = (node: Expr) => {
    if (node.kind === 'sym') found.add(node.name);
    else if (node.kind === 'unary') walk(node.arg);
    else if (node.kind === 'binary') { walk(node.left); walk(node.right); }
    else if (node.kind === 'call') node.args.forEach(walk);
  };
  walk(expr);
  return [...found].sort();
}

function countNodes(expr: Expr): number {
  if (expr.kind === 'num' || expr.kind === 'sym') return 1;
  if (expr.kind === 'unary') return 1 + countNodes(expr.arg);
  if (expr.kind === 'binary') return 1 + countNodes(expr.left) + countNodes(expr.right);
  return 1 + expr.args.reduce((sum, arg) => sum + countNodes(arg), 0);
}

/** 幂运算按目标内核发射正确语法（C++ std::pow / Rust powf / Node **）。 */
function emitExpression(expr: Expr, language: SymbolKernelLanguage): string {
  const mathPrefix = language === 'cpp' ? 'std::' : language === 'rust' ? 'f64::' : 'Math.';
  const walk = (node: Expr): string => {
    switch (node.kind) {
      case 'num': return `(${BigInt(node.value.n)}.0 / ${BigInt(node.value.d)}.0)`;
      case 'sym': return node.name;
      case 'unary': return `(-${walk(node.arg)})`;
      case 'binary': {
        const left = walk(node.left), right = walk(node.right);
        if (node.op === '^') {
          if (language === 'cpp') return `std::pow(${left}, ${right})`;
          if (language === 'rust') return `f64::powf(${left}, ${right})`;
          return `(${left} ** ${right})`;
        }
        return `(${left} ${node.op} ${right})`;
      }
      case 'call': return `${mathPrefix}${FUNCTIONS[node.name].js.slice(5)}(${node.args.map(walk).join(', ')})`;
    }
  };
  return walk(expr);
}

/** 从同一精确 AST 生成 C++17 / Rust / NodeJS 函数源码，保证三端公式语义一致。 */
export function emitSymbolKernel(
  source: string,
  language: SymbolKernelLanguage,
  options: SymbolCodegenOptions = {},
): SymbolCodegenResult {
  const expr = parseExpr(source);
  const canonical = serializeExpr(expr);
  const fingerprint = astFingerprint(canonical);
  const functionName = options.functionName || 'evaluateFormula';
  const args = options.arguments?.length ? [...options.arguments] : collectVariables(expr);
  const body = emitExpression(expr, language);
  const comment = options.includeFingerprint === false ? '' : `// AST ${fingerprint} | ${canonical}\n`;
  let code: string;
  if (language === 'cpp') {
    const params = args.map((name) => `double ${name}`).join(', ');
    code = `${comment}#include <cmath>\n\ndouble ${functionName}(${params}) {\n  return ${body};\n}\n`;
  } else if (language === 'rust') {
    const params = args.map((name) => `${name}: f64`).join(', ');
    code = `${comment}pub fn ${functionName}(${params}) -> f64 {\n    ${body}\n}\n`;
  } else {
    const params = args.join(', ');
    code = `${comment}export function ${functionName}(${params}) {\n  return ${toJsExpr(expr)};\n}\n`;
  }
  return { language, functionName, arguments: args, canonical, fingerprint, astNodeCount: countNodes(expr), code };
}
