import type { Ast } from './parser.ts';

const mathConstants: Record<string, string> = {
  pi: 'Math.PI',
  PI: 'Math.PI',
  e: 'Math.E',
  tau: '2 * Math.PI',
};

function precedence(ast: Ast): number {
  switch (ast.kind) {
    case 'number':
    case 'ident':
    case 'call':
      return 5;
    case 'unary':
      return 4;
    case 'binary':
      if (ast.op === '^') return 3;
      if (ast.op === '*' || ast.op === '/') return 2;
      return 1;
  }
}

function emit(ast: Ast, parentPrec: number, side: 'left' | 'right' | 'root'): string {
  const prec = precedence(ast);
  let text = '';
  switch (ast.kind) {
    case 'number':
      text = ast.value;
      break;
    case 'ident':
      text = mathConstants[ast.name] || ast.name;
      break;
    case 'unary':
      text = `${ast.op}${emit(ast.operand, 4, 'right')}`;
      break;
    case 'call': {
      const args = ast.args.map((a) => emit(a, 0, 'root')).join(', ');
      if (ast.name === 'pow') text = `Math.pow(${args})`;
      else if (ast.name === 'ln') text = `Math.log(${args})`;
      else text = `Math.${ast.name}(${args})`;
      break;
    }
    case 'binary': {
      const op = ast.op === '^' ? '**' : ast.op;
      const left = emit(ast.left, ast.op === '^' ? 3 : prec, 'left');
      const right = emit(ast.right, ast.op === '^' ? 3 : prec, 'right');
      text = `${left} ${op} ${right}`;
      break;
    }
  }
  const needParens =
    parentPrec > prec ||
    (parentPrec === prec && side === 'right' && ast.kind === 'binary' && (ast.op === '-' || ast.op === '/'));
  return needParens ? `(${text})` : text;
}

export function emitJavaScript(ast: Ast): string {
  return emit(ast, 0, 'root');
}
