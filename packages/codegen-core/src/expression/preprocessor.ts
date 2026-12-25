import Algebrite from 'algebrite';
import { emitJavaScript } from './emitter.ts';
import { ExpressionParser } from './parser.ts';
import { ExpressionError, tokenize } from './tokenizer.ts';

export interface ExpressionResult {
  js: string;
  original: string;
  simplified: string | null;
  isConstant: boolean;
}

function runAlgebrite(statement: string): string | null {
  try {
    const api = Algebrite as unknown as { run?: (s: string) => string };
    return typeof api.run === 'function' ? api.run(statement).trim() : null;
  } catch {
    return null;
  }
}

/**
 * Generation-time symbolic preprocessing. Algebrite simplifies/validates the
 * expression; emitted code is pure JavaScript math with no symbol library import.
 */
export function preprocessExpression(raw: string): ExpressionResult {
  const original = raw.trim();
  if (!original) throw new ExpressionError('Empty expression');
  if (original.length > 512) throw new ExpressionError('Expression too long');
  const ast = new ExpressionParser(tokenize(original)).parse();
  const js = emitJavaScript(ast);

  const simplified = runAlgebrite(`simplify(${original})`);
  const constantValue = simplified && /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(simplified) ? simplified : null;

  return {
    js: constantValue ?? js,
    original,
    simplified: constantValue,
    isConstant: ast.kind === 'number' || constantValue !== null,
  };
}

export function symbolicDerivative(raw: string, variable: string): string {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(variable)) throw new ExpressionError('Invalid derivative variable');
  const derivative = runAlgebrite(`derivative(${raw.trim()}, ${variable})`);
  if (!derivative) throw new ExpressionError('Algebrite unavailable for symbolic derivative');
  return preprocessExpression(derivative).js;
}
