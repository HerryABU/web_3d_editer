import test from 'node:test';
import assert from 'node:assert/strict';
import { generateCode } from '../../src/index.ts';
import { sampleGraph } from '../fixtures/graphs.ts';
import { threeSampleSnapshot } from './three-sample.ts';

test('acceptance 2: generated TS matches byte-identical CI snapshot', async () => {
  const result = await generateCode(sampleGraph('threejs'));
  assert.equal(result.code, threeSampleSnapshot);
});
