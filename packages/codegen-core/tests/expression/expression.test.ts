import test from 'node:test';
import assert from 'node:assert/strict';
import { preprocessExpression, symbolicDerivative, ExpressionError } from '../../src/expression/index.ts';

test('converts sin(t) * 2 to pure Math expression', () => {
  const result = preprocessExpression('sin(t) * 2');
  assert.equal(result.js, 'Math.sin(t) * 2');
  assert.equal(result.isConstant, false);
});

test('handles precedence, power and math constants', () => {
  assert.equal(preprocessExpression('a + b * c').js, 'a + b * c');
  assert.equal(preprocessExpression('(a + b) * c').js, '(a + b) * c');
  assert.equal(preprocessExpression('x ^ 2 + 1').js, 'x ** 2 + 1');
  assert.equal(preprocessExpression('sqrt(PI)').js, 'Math.sqrt(Math.PI)');
  assert.equal(preprocessExpression('2 * sin(t + 1)').js, '2 * Math.sin(t + 1)');
});

test('constant folding via Algebrite', () => {
  const result = preprocessExpression('2 + 3 * 4');
  assert.equal(result.js, '14');
  assert.equal(result.isConstant, true);
});

test('blocks unsafe identifiers and eval', () => {
  assert.throws(() => preprocessExpression('eval("1")'), ExpressionError);
  assert.throws(() => preprocessExpression('window.alert(1)'), ExpressionError);
});

test('symbolic derivative uses Algebrite at generation time', () => {
  assert.equal(symbolicDerivative('x ^ 2', 'x'), '2 * x');
});
