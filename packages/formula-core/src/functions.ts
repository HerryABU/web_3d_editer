export const CONSTANTS: Record<string, number> = {
  pi: Math.PI,
  'π': Math.PI,
  e: Math.E,
  tau: Math.PI * 2,
  'τ': Math.PI * 2,
};

export const CONSTANT_LATEX: Record<string, string> = {
  pi: '\\pi',
  'π': '\\pi',
  e: 'e',
  tau: '\\tau',
  'τ': '\\tau',
};

export interface FunctionSpec {
  minArgs: number;
  maxArgs: number;
  fn: (...args: number[]) => number;
}

export const FUNCTIONS: Record<string, FunctionSpec> = {
  sqrt: { minArgs: 1, maxArgs: 1, fn: (x) => Math.sqrt(x) },
  cbrt: { minArgs: 1, maxArgs: 1, fn: (x) => Math.cbrt(x) },
  root: { minArgs: 2, maxArgs: 2, fn: (n, x) => (n === 0 ? NaN : Math.sign(x) * Math.pow(Math.abs(x), 1 / n)) },
  abs: { minArgs: 1, maxArgs: 1, fn: (x) => Math.abs(x) },
  ln: { minArgs: 1, maxArgs: 1, fn: (x) => Math.log(x) },
  log: { minArgs: 1, maxArgs: 2, fn: (x, base = 10) => Math.log(x) / Math.log(base) },
  lg: { minArgs: 1, maxArgs: 1, fn: (x) => Math.log10(x) },
  exp: { minArgs: 1, maxArgs: 1, fn: (x) => Math.exp(x) },
  sin: { minArgs: 1, maxArgs: 1, fn: (x) => Math.sin(x) },
  cos: { minArgs: 1, maxArgs: 1, fn: (x) => Math.cos(x) },
  tan: { minArgs: 1, maxArgs: 1, fn: (x) => Math.tan(x) },
  asin: { minArgs: 1, maxArgs: 1, fn: (x) => Math.asin(x) },
  acos: { minArgs: 1, maxArgs: 1, fn: (x) => Math.acos(x) },
  atan: { minArgs: 1, maxArgs: 1, fn: (x) => Math.atan(x) },
  sinh: { minArgs: 1, maxArgs: 1, fn: (x) => Math.sinh(x) },
  cosh: { minArgs: 1, maxArgs: 1, fn: (x) => Math.cosh(x) },
  tanh: { minArgs: 1, maxArgs: 1, fn: (x) => Math.tanh(x) },
  floor: { minArgs: 1, maxArgs: 1, fn: (x) => Math.floor(x) },
  ceil: { minArgs: 1, maxArgs: 1, fn: (x) => Math.ceil(x) },
  round: { minArgs: 1, maxArgs: 2, fn: (x, digits = 0) => {
    const scale = 10 ** digits;
    return Math.round(x * scale) / scale;
  } },
  sign: { minArgs: 1, maxArgs: 1, fn: (x) => Math.sign(x) },
  pow: { minArgs: 2, maxArgs: 2, fn: (a, b) => a ** b },
  mod: { minArgs: 2, maxArgs: 2, fn: (a, b) => a % b },
  hypot: { minArgs: 2, maxArgs: 8, fn: (...args) => Math.hypot(...args) },
  min: { minArgs: 1, maxArgs: 8, fn: (...args) => Math.min(...args) },
  max: { minArgs: 1, maxArgs: 8, fn: (...args) => Math.max(...args) },
};

export const FUNCTION_LATEX: Record<string, string> = {
  sqrt: '\\sqrt', cbrt: '\\sqrt[3]', abs: 'abs', ln: '\\ln', lg: '\\lg',
  exp: '\\exp', sin: '\\sin', cos: '\\cos', tan: '\\tan',
  asin: '\\arcsin', acos: '\\arccos', atan: '\\arctan',
  sinh: '\\sinh', cosh: '\\cosh', tanh: '\\tanh',
  floor: '\\lfloor', ceil: '\\lceil', min: '\\min', max: '\\max',
};
