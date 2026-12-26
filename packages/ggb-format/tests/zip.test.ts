import test from 'node:test';
import assert from 'node:assert/strict';
import { buildZipArchive, crc32, looksLikeZip, readZipEntries, readZipText } from '../src/index.ts';

const decoder = new TextDecoder();

test('zip：打包后能读回 store 与 deflate 条目，CRC 一致', async () => {
  const repetitive = 'GeoGebra 构造 '.repeat(300);
  const bytes = await buildZipArchive([
    { path: 'geogebra.xml', data: '<geogebra/>', compress: false },
    { path: 'notes.txt', data: repetitive },
    { path: 'geogebra_thumbnail.png', data: new Uint8Array([0x89, 0x50, 0x4e, 0x47]) },
  ]);
  assert.equal(looksLikeZip(bytes), true);
  const entries = await readZipEntries(bytes);
  assert.deepEqual([...entries.keys()], ['geogebra.xml', 'notes.txt', 'geogebra_thumbnail.png']);
  assert.equal(decoder.decode(entries.get('geogebra.xml')), '<geogebra/>');
  assert.equal(decoder.decode(entries.get('notes.txt')), repetitive);
  assert.deepEqual([...entries.get('geogebra_thumbnail.png')!], [0x89, 0x50, 0x4e, 0x47]);
  assert.equal(crc32(entries.get('notes.txt')!), crc32(new TextEncoder().encode(repetitive)));
});

test('zip：压缩条目小于原文，相同输入字节稳定', async () => {
  const big = '0123456789abcdef'.repeat(200);
  const first = await buildZipArchive([{ path: 'a.txt', data: big }]);
  const second = await buildZipArchive([{ path: 'a.txt', data: big }]);
  assert.deepEqual([...first], [...second]);
  assert.ok(first.length < big.length, 'deflate 应显著减小重复文本体积');
  assert.equal(await readZipText(first, 'a.txt'), big);
  assert.equal(await readZipText(first, 'missing.txt'), null);
});

test('zip：非 ZIP 字节报错', async () => {
  await assert.rejects(() => readZipEntries(new Uint8Array([1, 2, 3])), /不是有效的 ZIP/);
  assert.equal(looksLikeZip(new Uint8Array([0x50, 0x4b])), false);
});
