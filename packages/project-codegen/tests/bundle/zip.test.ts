import test from 'node:test';
import assert from 'node:assert/strict';
import { buildZip, crc32 } from '../../src/index.ts';

function u16(view: DataView, offset: number): number {
  return view.getUint16(offset, true);
}
function u32(view: DataView, offset: number): number {
  return view.getUint32(offset, true);
}

function readZip(bytes: Uint8Array): { name: string; content: string; crc: number }[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const decoder = new TextDecoder();
  // locate end-of-central-directory
  let eocd = -1;
  for (let i = bytes.length - 22; i >= 0; i -= 1) {
    if (u32(view, i) === 0x06054b50) { eocd = i; break; }
  }
  assert.ok(eocd >= 0, 'EOCD not found');
  const count = u16(view, eocd + 10);
  let offset = u32(view, eocd + 16);
  const entries: { name: string; content: string; crc: number }[] = [];
  for (let i = 0; i < count; i += 1) {
    assert.equal(u32(view, offset), 0x02014b50);
    const crc = u32(view, offset + 16);
    const size = u32(view, offset + 24);
    const nameLength = u16(view, offset + 28);
    const extraLength = u16(view, offset + 30);
    const commentLength = u16(view, offset + 32);
    const localOffset = u32(view, offset + 42);
    const name = decoder.decode(bytes.subarray(offset + 46, offset + 46 + nameLength));
    assert.equal(u32(view, localOffset), 0x04034b50);
    const localName = u16(view, localOffset + 26);
    const localData = bytes.subarray(localOffset + 30 + localName, localOffset + 30 + localName + size);
    assert.equal(crc32(localData), crc, `crc mismatch for ${name}`);
    entries.push({ name, content: decoder.decode(localData), crc });
    offset += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}

test('crc32 matches known vectors', () => {
  assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926);
  assert.equal(crc32(new Uint8Array()), 0);
});

test('buildZip stores files and central directory is readable back', () => {
  const files = [
    { path: 'src/App.tsx', content: 'export default function App() { return null; }\n' },
    { path: 'package.json', content: '{"name":"demo"}\n' },
    { path: 'docs/中文说明.md', content: '中文内容内容\n' },
  ];
  const zip = buildZip(files);
  assert.deepEqual(Array.from(zip.subarray(0, 4)), [0x50, 0x4b, 0x03, 0x04]);
  const entries = readZip(zip);
  assert.deepEqual(entries.map((e) => e.name), ['docs/中文说明.md', 'package.json', 'src/App.tsx']);
  for (const original of files) {
    const stored = entries.find((e) => e.name === original.path);
    assert.ok(stored);
    assert.equal(stored!.content, original.content);
  }
});

test('buildZip is deterministic regardless of input order', () => {
  const a = buildZip([{ path: 'b.txt', content: 'B' }, { path: 'a.txt', content: 'A' }]);
  const b = buildZip([{ path: 'a.txt', content: 'A' }, { path: 'b.txt', content: 'B' }]);
  assert.deepEqual(Array.from(a), Array.from(b));
});

test('buildZip handles empty archives', () => {
  const zip = buildZip([]);
  assert.equal(zip.length, 22);
  assert.deepEqual(readZip(zip), []);
});
