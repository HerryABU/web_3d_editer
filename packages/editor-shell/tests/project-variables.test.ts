import test from 'node:test';
import assert from 'node:assert/strict';
import { createProject, createBlock, withVariable, type FormulaBlock, type StateTextBlock, type TextboxBlock } from '@web3d/project-model';
import { blockVariableNames, collectProjectVariables, projectScope } from '../src/app/project-variables.ts';
import { FORMULA_PRESETS } from '../src/app/formula-presets.ts';
import { analyzeFormula } from '@web3d/formula-core';

test('project variable discovery covers formulas, state text and dynamic textboxes', () => {
  const formula: FormulaBlock = { ...(createBlock('formula', 'b_f') as FormulaBlock), source: '√(a^2 + b^2) + log(x)' };
  const state: StateTextBlock = {
    id: 'b_s', type: 'stateText',
    states: [
      { id: 's1', label: '高', when: 'score >= 90', text: '优秀 {score}' },
      { id: 's2', label: '低', when: '', text: '加油 {name}' },
    ],
  };
  const textbox: TextboxBlock = { ...(createBlock('textbox', 'b_t') as TextboxBlock), dynamic: true, text: '共 {count} 人' };
  assert.deepEqual(blockVariableNames(formula), ['a', 'b', 'x']);
  assert.deepEqual(blockVariableNames(state), ['score', 'name']);
  assert.deepEqual(blockVariableNames(textbox), ['count']);

  const project = createProject({ mode: 'document' });
  const pages = [{ ...project.pages[0], blocks: [formula, state, textbox] }];
  assert.deepEqual(collectProjectVariables(pages), ['a', 'b', 'x', 'score', 'name', 'count']);
});

test('projectScope keeps only finite numeric variables and every preset parses to LaTeX', () => {
  const project = withVariable(withVariable(createProject({ mode: 'document' }), 'a', 3), 'b', 4);
  assert.deepEqual(projectScope(project), { a: 3, b: 4 });
  for (const preset of FORMULA_PRESETS) {
    const analysis = analyzeFormula(preset.source, { a: 3, b: 4, c: 1, r: 2, g: 9.8, t: 2, A: 1, ω: 1, φ: 0 });
    assert.equal(analysis.syntaxError, undefined, `${preset.id} parses`);
    assert.ok(analysis.latex.length > 0, `${preset.id} has latex`);
    assert.equal(typeof analysis.value, 'number', `${preset.id} evaluates`);
  }
  assert.equal(analyzeFormula(FORMULA_PRESETS[0].source, { a: 3, b: 4 }).value, 5);
});
