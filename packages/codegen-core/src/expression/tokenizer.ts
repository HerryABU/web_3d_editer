export type Token =
  | { kind: 'number'; value: string }
  | { kind: 'ident'; value: string }
  | { kind: 'op'; value: string }
  | { kind: 'eof' };

export class ExpressionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ExpressionError';
  }
}

export function tokenize(input: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < input.length) {
    const ch = input[i];
    if (/\s/.test(ch)) { i++; continue; }
    if (/[0-9.]/.test(ch)) {
      let end = i;
      while (end < input.length && /[0-9.]/.test(input[end])) end++;
      if (end < input.length && (input[end] === 'e' || input[end] === 'E')) {
        end++;
        if (end < input.length && (input[end] === '+' || input[end] === '-')) end++;
        while (end < input.length && /[0-9]/.test(input[end])) end++;
      }
      const value = input.slice(i, end);
      if (!/^(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(value)) {
        throw new ExpressionError(`Invalid numeric literal "${value}"`);
      }
      tokens.push({ kind: 'number', value });
      i = end;
      continue;
    }
    if (/[A-Za-z_]/.test(ch)) {
      let end = i;
      while (end < input.length && /[A-Za-z0-9_]/.test(input[end])) end++;
      tokens.push({ kind: 'ident', value: input.slice(i, end) });
      i = end;
      continue;
    }
    if ('+-*/^(),'.includes(ch)) {
      tokens.push({ kind: 'op', value: ch });
      i++;
      continue;
    }
    throw new ExpressionError(`Unsupported character "${ch}" in expression`);
  }
  tokens.push({ kind: 'eof' });
  return tokens;
}
