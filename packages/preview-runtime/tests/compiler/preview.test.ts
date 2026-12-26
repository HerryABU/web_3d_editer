import test from 'node:test';
import assert from 'node:assert/strict';
import { compileGeneratedCode, initCompiler, mapRuntimeError, buildPreviewHtml, resolveCompilerWasmURL } from '../../src/index.ts';

test('compiles generated TypeScript to ESM JavaScript via esbuild-wasm', async () => {
  await initCompiler();
  const result = await compileGeneratedCode("import * as THREE from 'three';\nconst radius: number = 1;\nconst mesh = new THREE.Mesh();\n");
  assert.doesNotMatch(result.js, /: number/);
  assert.match(result.js, /import \* as THREE from "three"/);
  assert.equal(result.lineCount, 3);
});

test('maps runtime error line back to originating node via source map', () => {
  const mapped = mapRuntimeError(
    'boom',
    'at main.mjs:12:3',
    [{ generatedLine: 8, nodeId: 'n_sphere' }, { generatedLine: 11, nodeId: 'n_body' }],
  );
  assert.equal(mapped.generatedLine, 12);
  assert.equal(mapped.nodeId, 'n_body');
});

test('builds sandboxed iframe document with engine import map', () => {
  const doc = buildPreviewHtml('threejs', 'console.log("ok");');
  assert.match(doc.html, /"three":"\.\/vendor\/three\.mjs"/);
  assert.match(doc.html, /<canvas id="render-canvas">/);
  assert.match(doc.html, /console\.log\("ok"\)/);
  assert.ok(doc.lineOffset > 5);
});

test('injects optional overlay markup after the render canvas and keeps error lines aligned', () => {
  const plain = buildPreviewHtml('threejs', 'console.log(1);');
  assert.doesNotMatch(plain.html, /id="studio-overlay"/);
  const overlay = '<div id="studio-overlay">\n  <span>HUD</span>\n</div>';
  const doc = buildPreviewHtml('threejs', 'console.log(1);', overlay);
  assert.match(doc.html, /<canvas id="render-canvas"><\/canvas>\n<div id="studio-overlay">\n  <span>HUD<\/span>\n<\/div>\n<script>/);
  assert.match(doc.html, /"three":"\.\/vendor\/three\.mjs"/);
  assert.equal(doc.lineOffset, plain.lineOffset + 2);
});

test('resolves compiler wasm relative to the editor page for http and file bases', () => {
  assert.equal(resolveCompilerWasmURL('http://127.0.0.1:5173/'), 'http://127.0.0.1:5173/vendor/esbuild.wasm');
  assert.equal(resolveCompilerWasmURL('file:///C:/app/resources/editor/index.html'), 'file:///C:/app/resources/editor/vendor/esbuild.wasm');
});
