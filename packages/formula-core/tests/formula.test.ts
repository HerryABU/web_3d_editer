import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FORMULA_KEYPAD, analyzeFormula, applyFormulaKey, evaluateStateText, formulaVariables,
  parseFormula, renderTemplate, sourceToLatex,
} from '../src/index.ts';

test('natural formulas evaluate with sqrt, log, fractions, implicit multiplication and constants', () => {
  assert.equal(analyzeFormula('√(9) + log(100) + 2/3').value?.toFixed(4), '5.6667');
  assert.equal(analyzeFormula('√9 + log(100)').value, 5);
  assert.equal(analyzeFormula('2π + 3(4 - 1)').value, 2 * Math.PI + 9);
  assert.equal(analyzeFormula('ln(e^2)').value, 2);
  assert.equal(analyzeFormula('2^3^2').value, 512);
  assert.equal(analyzeFormula('10 × 2 ÷ 4 − 1').value, 4);
  assert.equal(analyzeFormula('3² + 2³').value, 17);
});

test('formula analysis converts natural input into LaTeX for rendering', () => {
  const analysis = analyzeFormula('√(9) + log(100) + (a + b)/2');
  assert.equal(analysis.syntaxError, undefined);
  assert.deepEqual(analysis.variables, ['a', 'b']);
  assert.match(analysis.latex, /\\sqrt\{9\}/);
  assert.match(analysis.latex, /\\log_\{10\}\\left\(100\\right\)/);
  assert.match(analysis.latex, /\\frac\{a \+ b\}\{2\}/);
  assert.equal(analysis.value, undefined);
  assert.match(analysis.valueError || '', /缺少变量：a、b/);

  const scoped = analyzeFormula('√(a^2 + b^2)', { a: 3, b: 4 });
  assert.equal(scoped.value, 5);
  assert.equal(scoped.display, '5');
  assert.match(sourceToLatex('x^2 + 1/2'), /x\^\{2\} \+ \\frac\{1\}\{2\}/);
  assert.match(sourceToLatex('a - (b - c)'), /a - \\left\(b - c\\right\)/);
});

test('syntax and evaluation errors are reported in readable Chinese', () => {
  assert.equal(analyzeFormula('').syntaxError, '公式不能为空');
  assert.match(analyzeFormula('2 +').syntaxError || '', /公式不完整/);
  assert.match(analyzeFormula('(1 + 2').syntaxError || '', /缺少右括号/);
  assert.match(analyzeFormula('foo(2)').syntaxError || '', /未知函数/);
  assert.match(analyzeFormula('1 / 0').valueError || '', /除数不能为 0/);
  assert.match(analyzeFormula('√(-4)').valueError || '', /负数不能开平方/);
  assert.match(analyzeFormula('log(100) + 1').latex, /\\log/);
  assert.throws(() => parseFormula('2 + +'), /公式不完整/);
});

test('formula variables and dynamic templates interpolate with scope', () => {
  assert.deepEqual(formulaVariables('sqrt(x^2 + y^2) + pi'), ['x', 'y']);
  const result = renderTemplate('得分：{score}，加倍后 {score * 2}，达标：{score >= 60}', { score: 75 });
  assert.equal(result.text, '得分：75，加倍后 150，达标：是');
  assert.deepEqual(result.errors, []);
  assert.deepEqual(result.variables, ['score']);
  const missing = renderTemplate('值：{missing}', {});
  assert.equal(missing.text, '值：{missing}');
  assert.match(missing.errors[0], /缺少变量/);
});

test('state text picks the first matching condition and falls back to the default case', () => {
  const cases = [
    { label: '优秀', when: 'score >= 90', text: '优秀：{score}' },
    { label: '达标', when: 'score >= 60', text: '达标：{score}' },
    { label: '待提升', when: '', text: '继续加油：{score}' },
  ];
  assert.deepEqual(evaluateStateText(cases, { score: 95 }), { index: 0, text: '优秀：95', errors: [] });
  assert.deepEqual(evaluateStateText(cases, { score: 75 }), { index: 1, text: '达标：75', errors: [] });
  assert.deepEqual(evaluateStateText(cases, { score: 30 }), { index: 2, text: '继续加油：30', errors: [] });
  const broken = evaluateStateText([{ label: 'A', when: 'score >', text: 'A' }, { label: 'B', when: '', text: 'B {score}' }], { score: 1 });
  assert.equal(broken.index, 1);
  assert.match(broken.errors[0], /条件/);
});

test('Casio-style keypad inserts templates and places the caret inside brackets', () => {
  const sqrt = FORMULA_KEYPAD.find((key) => key.id === 'sqrt')!;
  const fraction = FORMULA_KEYPAD.find((key) => key.id === 'fraction')!;
  const log = FORMULA_KEYPAD.find((key) => key.id === 'log')!;
  const first = applyFormulaKey('', 0, 0, sqrt);
  assert.deepEqual(first, { text: '√()', caret: 2 });
  const filled = applyFormulaKey('√()', 2, 2, FORMULA_KEYPAD.find((k) => k.label === '9')!);
  assert.equal(filled.text, '√(9)');
  assert.equal(filled.caret, 3);
  const frac = applyFormulaKey('2/3', 0, 3, fraction);
  assert.deepEqual(frac, { text: '()/()', caret: 1 });
  const logged = applyFormulaKey('', 0, 0, log);
  assert.equal(logged.text, 'log()');
  assert.equal(logged.caret, 4);
  const back = applyFormulaKey('√(9)', 4, 4, FORMULA_KEYPAD.find((k) => k.action === 'backspace')!);
  assert.equal(back.text, '√(9');
  const cleared = applyFormulaKey('√(9)', 0, 4, FORMULA_KEYPAD.find((k) => k.action === 'clear')!);
  assert.deepEqual(cleared, { text: '', caret: 0 });
  assert.ok(FORMULA_KEYPAD.length >= 30);
});
