import type { BinaryOperator, ExprNode, UnaryOperator } from './ast.ts';
import { CONSTANT_LATEX, FUNCTION_LATEX } from './functions.ts';

const PRECEDENCE: Record<BinaryOperator, number> = {
  '||': 1, '&&': 2,
  '==': 3, '!=': 3, '<': 3, '<=': 3, '>': 3, '>=': 3,
  '+': 4, '-': 4,
  '*': 5, '/': 5, '%': 5,
  '^': 7,
};
const ATOM = 9;

const BINARY_LATEX: Record<Exclude<BinaryOperator, '/' | '^'>, string> = {
  '+': '+', '-': '-', '*': '\\cdot ', '%': '\\bmod ', '||': '\\lor ', '&&': '\\land ',
  '==': '=', '!=': '\\ne ', '<': '\\lt ', '<=': '\\le ', '>': '\\gt ', '>=': '\\ge ',
};

const UNARY_PREFIX: Record<Exclude<UnaryOperator, 'sqrt'>, string> = {
  '-': '-', '+': '+', '!': '\\neg ',
};

function escapeLatexText(text: string): string {
  return text.replace(/[\\{}$&#^_%~]/g, (ch) => `\\${ch}`);
}

function variableLatex(name: string): string {
  if (Object.prototype.hasOwnProperty.call(CONSTANT_LATEX, name)) return CONSTANT_LATEX[name];
  if (/^[A-Za-z]$/.test(name)) return name;
  if (/^[A-Za-z]+$/.test(name)) return `\\mathit{${name}}`;
  if (/^[A-Za-z][A-Za-z0-9_]*$/.test(name)) return `\\mathrm{${escapeLatexText(name)}}`;
  return `\\text{${escapeLatexText(name)}}`;
}

function wrap(latex: string, needsParens: boolean): string {
  return needsParens ? `\\left(${latex}\\right)` : latex;
}

function callLatex(name: string, args: ExprNode[]): string {
  const arg = (index: number) => renderLatex(args[index], 0);
  if (name === 'sqrt' && args.length === 1) return `\\sqrt{${arg(0)}}`;
  if (name === 'cbrt' && args.length === 1) return `\\sqrt[3]{${arg(0)}}`;
  if (name === 'root' && args.length === 2) return `\\sqrt[${arg(0)}]{${arg(1)}}`;
  if (name === 'abs' && args.length === 1) return `\\left|${arg(0)}\\right|`;
  if (name === 'ln' && args.length === 1) return `\\ln\\left(${arg(0)}\\right)`;
  if ((name === 'log' || name === 'lg') && args.length >= 1) {
    const base = name === 'lg' ? '10' : args.length === 2 ? arg(1) : '10';
    return `\\log_{${base}}\\left(${arg(0)}\\right)`;
  }
  if (name === 'exp' && args.length === 1) return `e^{${arg(0)}}`;
  if (name === 'pow' && args.length === 2) return `{${arg(0)}}^{${arg(1)}}`;
  if (name === 'floor' && args.length === 1) return `\\left\\lfloor ${arg(0)} \\right\\rfloor`;
  if (name === 'ceil' && args.length === 1) return `\\left\\lceil ${arg(0)} \\right\\rceil`;
  const command = FUNCTION_LATEX[name] || `\\operatorname{${escapeLatexText(name)}}`;
  return `${command}\\left(${args.map((_, index) => arg(index)).join(', ')}\\right)`;
}

/** 把公式 AST 转为标准 LaTeX（分数用 \frac、根号用 \sqrt、对数用 \log_{底}）。 */
export function renderLatex(node: ExprNode, parentPrecedence = 0): string {
  switch (node.kind) {
    case 'number':
      return String(node.value);
    case 'variable':
      return variableLatex(node.name);
    case 'unary': {
      if (node.operator === 'sqrt') {
        const inner = renderLatex(node.operand, 0);
        return `\\sqrt{${inner}}`;
      }
      const precedence = 6;
      const inner = renderLatex(node.operand, precedence);
      const needsParens = node.operand.kind === 'binary' && PRECEDENCE[node.operand.operator] < precedence;
      return wrap(`${UNARY_PREFIX[node.operator]}${inner}`, needsParens);
    }
    case 'call':
      return callLatex(node.name, node.args);
    case 'binary': {
      if (node.operator === '/') return `\\frac{${renderLatex(node.left, 0)}}{${renderLatex(node.right, 0)}}`;
      if (node.operator === '^') {
        const baseNode = node.left;
        const basePrec = baseNode.kind === 'binary' ? PRECEDENCE[baseNode.operator] : baseNode.kind === 'unary' ? 6 : ATOM;
        const base = renderLatex(baseNode, 8);
        const needsParens = baseNode.kind === 'binary' || baseNode.kind === 'unary' || basePrec < 8;
        return `${wrap(base, needsParens)}^{${renderLatex(node.right, 0)}}`;
      }
      const precedence = PRECEDENCE[node.operator];
      const leftNode = node.left;
      const rightNode = node.right;
      const leftNeedsParens = leftNode.kind === 'binary' && PRECEDENCE[leftNode.operator] < precedence;
      const rightNeedsParens = rightNode.kind === 'binary'
        && (PRECEDENCE[rightNode.operator] < precedence
          || (PRECEDENCE[rightNode.operator] === precedence && node.operator === '-'));
      const left = wrap(renderLatex(leftNode, precedence), leftNeedsParens);
      const right = wrap(renderLatex(rightNode, precedence), rightNeedsParens);
      return `${left} ${BINARY_LATEX[node.operator as Exclude<BinaryOperator, '/' | '^'>]} ${right}`;
    }
  }
}
