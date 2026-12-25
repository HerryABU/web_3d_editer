import assert from 'node:assert/strict';
import test from 'node:test';
import { computeReorderIndex, dropPositionFromPointer } from '../src/layout/dnd.ts';

const ids = ['a', 'b', 'c', 'd'];

test('dropPositionFromPointer splits an element into upper (before) and lower (after) halves', () => {
  const rect = { top: 100, height: 40 };
  assert.equal(dropPositionFromPointer(105, rect), 'before');
  assert.equal(dropPositionFromPointer(119, rect), 'before');
  assert.equal(dropPositionFromPointer(120, rect), 'after');
  assert.equal(dropPositionFromPointer(139, rect), 'after');
});

test('computeReorderIndex handles dragging forward (from < target)', () => {
  assert.equal(computeReorderIndex(ids, 'a', 'c', 'before'), 1); // [b, a, c, d]
  assert.equal(computeReorderIndex(ids, 'a', 'c', 'after'), 2);  // [b, c, a, d]
  assert.equal(computeReorderIndex(ids, 'a', 'd', 'after'), 3);  // [b, c, d, a]
});

test('computeReorderIndex handles dragging backward (from > target)', () => {
  assert.equal(computeReorderIndex(ids, 'd', 'a', 'before'), 0); // [d, a, b, c]
  assert.equal(computeReorderIndex(ids, 'd', 'a', 'after'), 1);  // [a, d, b, c]
  assert.equal(computeReorderIndex(ids, 'c', 'a', 'after'), 1);  // [a, c, b, d]
});

test('computeReorderIndex returns null for no-op or unknown ids', () => {
  assert.equal(computeReorderIndex(ids, 'b', 'b', 'before'), null);
  assert.equal(computeReorderIndex(ids, 'a', 'b', 'before'), null); // already directly before b
  assert.equal(computeReorderIndex(ids, 'b', 'a', 'after'), null);  // already directly after a
  assert.equal(computeReorderIndex(ids, 'x', 'b', 'before'), null);
  assert.equal(computeReorderIndex(ids, 'a', 'x', 'before'), null);
});

test('computed indices reproduce the expected order when applied like reorderBlock', () => {
  const apply = (dragged: string, target: string, position: 'before' | 'after') => {
    const to = computeReorderIndex(ids, dragged, target, position);
    if (to === null) return ids;
    const next = [...ids];
    const [moved] = next.splice(next.indexOf(dragged), 1);
    next.splice(to, 0, moved);
    return next;
  };
  assert.deepEqual(apply('a', 'b', 'after'), ['b', 'a', 'c', 'd']);
  assert.deepEqual(apply('b', 'd', 'before'), ['a', 'c', 'b', 'd']);
  assert.deepEqual(apply('d', 'b', 'after'), ['a', 'b', 'd', 'c']);
});
