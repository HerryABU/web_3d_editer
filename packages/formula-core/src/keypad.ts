export type FormulaKeyTone = 'digit' | 'operator' | 'function' | 'variable' | 'action';

export interface FormulaKey {
  id: string;
  label: string;
  title: string;
  tone: FormulaKeyTone;
  /** 插入到输入框的文本 */
  insert?: string;
  /** 插入后光标相对插入起点的偏移；缺省停在末尾 */
  caretOffset?: number;
  action?: 'backspace' | 'clear';
}

/**
 * 卡西欧式公式键盘：按「函数 / 数字运算 / 变量 / 编辑」分区，
 * 每个键插入自然书写片段（√()、()/() 等），LaTeX 渲染由公式内核统一完成。
 */
export const FORMULA_KEYPAD: FormulaKey[] = [
  { id: 'sqrt', label: '√', title: '平方根 √( )', tone: 'function', insert: '√()', caretOffset: 2 },
  { id: 'square', label: 'x²', title: '平方 x^2', tone: 'function', insert: '^2' },
  { id: 'power', label: 'xʸ', title: '乘方 x^( )', tone: 'function', insert: '^()', caretOffset: 2 },
  { id: 'fraction', label: 'a/b', title: '分数 ( )/( )', tone: 'function', insert: '()/()', caretOffset: 1 },
  { id: 'log', label: 'log', title: '常用对数 log( )，log(x, 底)', tone: 'function', insert: 'log()', caretOffset: 4 },
  { id: 'ln', label: 'ln', title: '自然对数 ln( )', tone: 'function', insert: 'ln()', caretOffset: 3 },
  { id: 'sin', label: 'sin', title: '正弦 sin( )', tone: 'function', insert: 'sin()', caretOffset: 4 },
  { id: 'cos', label: 'cos', title: '余弦 cos( )', tone: 'function', insert: 'cos()', caretOffset: 4 },
  { id: 'tan', label: 'tan', title: '正切 tan( )', tone: 'function', insert: 'tan()', caretOffset: 4 },
  { id: 'pi', label: 'π', title: '圆周率 π', tone: 'function', insert: 'π' },
  { id: 'e', label: 'e', title: '自然常数 e', tone: 'function', insert: 'e' },
  { id: 'abs', label: '|x|', title: '绝对值 abs( )', tone: 'function', insert: 'abs()', caretOffset: 4 },
  { id: 'seven', label: '7', title: '7', tone: 'digit', insert: '7' },
  { id: 'eight', label: '8', title: '8', tone: 'digit', insert: '8' },
  { id: 'nine', label: '9', title: '9', tone: 'digit', insert: '9' },
  { id: 'divide', label: '÷', title: '除号 ÷', tone: 'operator', insert: '÷' },
  { id: 'lparen', label: '(', title: '左括号', tone: 'operator', insert: '(' },
  { id: 'rparen', label: ')', title: '右括号', tone: 'operator', insert: ')' },
  { id: 'four', label: '4', title: '4', tone: 'digit', insert: '4' },
  { id: 'five', label: '5', title: '5', tone: 'digit', insert: '5' },
  { id: 'six', label: '6', title: '6', tone: 'digit', insert: '6' },
  { id: 'multiply', label: '×', title: '乘号 ×', tone: 'operator', insert: '×' },
  { id: 'var-x', label: 'x', title: '变量 x', tone: 'variable', insert: 'x' },
  { id: 'var-y', label: 'y', title: '变量 y', tone: 'variable', insert: 'y' },
  { id: 'one', label: '1', title: '1', tone: 'digit', insert: '1' },
  { id: 'two', label: '2', title: '2', tone: 'digit', insert: '2' },
  { id: 'three', label: '3', title: '3', tone: 'digit', insert: '3' },
  { id: 'minus', label: '−', title: '减号 −', tone: 'operator', insert: '−' },
  { id: 'var-z', label: 'z', title: '变量 z', tone: 'variable', insert: 'z' },
  { id: 'var-t', label: 't', title: '变量 t', tone: 'variable', insert: 't' },
  { id: 'zero', label: '0', title: '0', tone: 'digit', insert: '0' },
  { id: 'dot', label: '.', title: '小数点', tone: 'digit', insert: '.' },
  { id: 'comma', label: ',', title: '参数分隔逗号', tone: 'operator', insert: ',' },
  { id: 'plus', label: '+', title: '加号 +', tone: 'operator', insert: '+' },
  { id: 'backspace', label: '⌫', title: '退格', tone: 'action', action: 'backspace' },
  { id: 'clear', label: 'C', title: '清空', tone: 'action', action: 'clear' },
];

export interface KeypadEditResult {
  text: string;
  caret: number;
}

/** 在指定选区应用一次键盘按键，返回新文本与光标位置（纯函数，便于测试）。 */
export function applyFormulaKey(
  text: string,
  selectionStart: number,
  selectionEnd: number,
  key: FormulaKey,
): KeypadEditResult {
  const start = Math.max(0, Math.min(text.length, Math.min(selectionStart, selectionEnd)));
  const end = Math.max(start, Math.min(text.length, Math.max(selectionStart, selectionEnd)));
  if (key.action === 'clear') return { text: '', caret: 0 };
  if (key.action === 'backspace') {
    if (start !== end) return { text: text.slice(0, start) + text.slice(end), caret: start };
    if (start === 0) return { text, caret: 0 };
    const prev = Array.from(text.slice(0, start)).slice(-1)[0] || '';
    const next = text.slice(0, start - prev.length) + text.slice(end);
    return { text: next, caret: start - prev.length };
  }
  const insert = key.insert ?? '';
  const next = text.slice(0, start) + insert + text.slice(end);
  const offset = key.caretOffset === undefined ? insert.length : Math.max(0, Math.min(insert.length, key.caretOffset));
  return { text: next, caret: start + offset };
}
