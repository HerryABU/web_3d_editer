/** GeoGebra Script → `ggbApplet` JavaScript 转译与静态调用分析。 */

export interface TranspileResult {
  js: string;
  calls: string[];
  warnings: string[];
}

const COMMAND_METHODS: Record<string, string> = {
  SetValue: 'setValue',
  SetCoords: 'setCoords',
  SetColor: 'setColor',
  SetVisible: 'setVisible',
  ShowObject: 'setVisible',
  HideObject: 'hideObject',
  SetCaption: 'setCaption',
  SetLabelMode: 'setLabelMode',
  ShowLabel: 'showLabel',
  SetPointSize: 'setPointSize',
  SetLineThickness: 'setLineThickness',
  SetSliderMin: 'setSliderMin',
  SetSliderMax: 'setSliderMax',
  SetFixed: 'setFixed',
  StartAnimation: 'startAnimation',
  SetAnimationOn: 'setAnimationOn',
  SetAnimationOff: 'setAnimationOff',
  UpdateConstruction: 'updateConstruction',
  EvalCommand: 'evalCommand',
  DeleteObject: 'deleteObject',
  SetBackgroundColor: 'setBackgroundColor',
};

/** 将顶层语句按换行或分号切开，忽略引号与括号内的分隔符。 */
export function splitStatements(code: string): string[] {
  const statements: string[] = [];
  let buffer = '';
  let quote: string | null = null;
  let depth = 0;
  for (let i = 0; i < code.length; i += 1) {
    const ch = code[i];
    if (quote) {
      buffer += ch;
      if (ch === '\\' && i + 1 < code.length) {
        buffer += code[i + 1];
        i += 1;
      } else if (ch === quote) {
        quote = null;
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      buffer += ch;
      continue;
    }
    if (ch === '[' || ch === '(' || ch === '{') {
      depth += 1;
      buffer += ch;
      continue;
    }
    if (ch === ']' || ch === ')' || ch === '}') {
      depth = Math.max(0, depth - 1);
      buffer += ch;
      continue;
    }
    if ((ch === '\n' || ch === ';') && depth === 0) {
      if (buffer.trim()) statements.push(buffer.trim());
      buffer = '';
      continue;
    }
    buffer += ch;
  }
  if (buffer.trim()) statements.push(buffer.trim());
  return statements;
}

/** 按逗号切分 GeoGebra 命令参数，尊重引号与成对括号。 */
export function splitArguments(text: string): string[] {
  const args: string[] = [];
  let buffer = '';
  let quote: string | null = null;
  let depth = 0;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quote) {
      buffer += ch;
      if (ch === '\\' && i + 1 < text.length) {
        buffer += text[i + 1];
        i += 1;
      } else if (ch === quote) {
        quote = null;
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      buffer += ch;
      continue;
    }
    if (ch === '[' || ch === '(' || ch === '{') {
      depth += 1;
      buffer += ch;
      continue;
    }
    if (ch === ']' || ch === ')' || ch === '}') {
      depth = Math.max(0, depth - 1);
      buffer += ch;
      continue;
    }
    if (ch === ',' && depth === 0) {
      args.push(buffer.trim());
      buffer = '';
      continue;
    }
    buffer += ch;
  }
  if (buffer.trim()) args.push(buffer.trim());
  return args;
}

function jsStringLiteral(text: string): string {
  return JSON.stringify(text);
}

function isLiteral(arg: string): boolean {
  return /^"(?:[^"\\]|\\.)*"$/.test(arg)
    || /^'(?:[^'\\]|\\.)*'$/.test(arg)
    || /^(?:true|false|null)$/.test(arg)
    || /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(arg);
}

/** 把 GeoGebra 变量引用替换为 `ggbApplet.getValue("x")`，常量 π 替换为 Math.PI。 */
function translateExpression(expr: string, labels: ReadonlySet<string>): string {
  let result = expr.replace(/\bπ\b/g, 'Math.PI');
  const names = new Set<string>();
  const pattern = /[\p{L}_][\p{L}\p{N}_]*/gu;
  for (const match of result.matchAll(pattern)) {
    const name = match[0];
    const after = result.slice((match.index ?? 0) + name.length);
    if (after.startsWith('(')) continue;
    if (labels.has(name) || /^[a-z]$/u.test(name)) names.add(name);
  }
  for (const name of names) {
    result = result.replace(new RegExp(`(?<![\\p{L}\\p{N}_.])${escapeRegExp(name)}(?![\\p{L}\\p{N}_])`, 'gu'), (hit, offset: number, whole: string) => {
      const before = whole[Number(offset) - 1];
      const after = whole[Number(offset) + hit.length];
      if (before === '.' || after === '(') return hit;
      return `ggbApplet.getValue(${jsStringLiteral(name)})`;
    });
  }
  return result;
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function translateArgument(arg: string, index: number, labels: ReadonlySet<string>): string {
  if (isLiteral(arg)) return arg.replace(/^'(.*)'$/s, (_whole, inner: string) => jsStringLiteral(inner));
  if (/^[\p{L}_][\p{L}\p{N}_]*$/u.test(arg)) {
    // 命令第一个参数通常是对象标签，其它位置才解析为数值表达式
    return index === 0 ? jsStringLiteral(arg) : translateExpression(arg, labels);
  }
  return translateExpression(arg, labels);
}

/** 提取 JS 源码里调用的 `ggbApplet.*` 方法。 */
export function analyzeJsCalls(code: string): string[] {
  const calls = new Set<string>();
  for (const match of code.matchAll(/\bggb(?:Applet)?\.([A-Za-z_][A-Za-z0-9_]*)\s*\(/g)) {
    calls.add(`ggbApplet.${match[1]}`);
  }
  return [...calls].sort();
}

/**
 * 将 GeoGebra Script（如 `SetValue[a, 5]`）转译为可在 `ggbApplet` 运行时执行的 JS。
 * 未识别的命令保留为 `ggbApplet.evalCommand(...)` 并记录警告，避免静默丢失行为。
 */
export function transpileGgbScript(code: string, labels: ReadonlySet<string> = new Set()): TranspileResult {
  const lines: string[] = [];
  const calls = new Set<string>();
  const warnings: string[] = [];
  const statements = splitStatements(code);

  for (const statement of statements) {
    if (statement.startsWith('//')) continue;
    const command = /^([A-Za-z_][A-Za-z0-9_]*)\s*\[([\s\S]*)\]$/.exec(statement);
    if (!command) {
      lines.push(`ggbApplet.evalCommand(${jsStringLiteral(statement)});`);
      calls.add('ggbApplet.evalCommand');
      warnings.push(`无法识别的 GeoGebra 语句，已降级为 evalCommand：${statement.slice(0, 80)}`);
      continue;
    }
    const name = command[1];
    const args = splitArguments(command[2]).map((arg, index) => translateArgument(arg, index, labels));
    const method = COMMAND_METHODS[name];
    if (!method) {
      lines.push(`ggbApplet.evalCommand(${jsStringLiteral(statement)});`);
      calls.add('ggbApplet.evalCommand');
      warnings.push(`GeoGebra 命令 ${name} 未直接映射，已降级为 evalCommand`);
      continue;
    }
    calls.add(`ggbApplet.${method}`);
    lines.push(`ggbApplet.${method}(${args.join(', ')});`);
  }

  return { js: lines.join('\n'), calls: [...calls].sort(), warnings };
}
