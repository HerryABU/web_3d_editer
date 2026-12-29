const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let k = 0; k < 8; k += 1) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (const byte of bytes) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** 最小的 ZIP 构造器（store 模式，支持二进制媒体），仅用于测试合成 .pptx。 */
function makeZip(files: Array<{ path: string; data: Uint8Array }>): Uint8Array {
  const enc = new TextEncoder();
  const entries = files.map((file) => ({ name: enc.encode(file.path), data: file.data, crc: crc32(file.data) }));
  const localSize = entries.reduce((sum, e) => sum + 30 + e.name.length + e.data.length, 0);
  const centralSize = entries.reduce((sum, e) => sum + 46 + e.name.length, 0);
  const out = new Uint8Array(localSize + centralSize + 22);
  const dv = new DataView(out.buffer);
  let offset = 0;
  const offsets: number[] = [];
  for (const e of entries) {
    offsets.push(offset);
    dv.setUint32(offset, 0x04034b50, true);
    dv.setUint16(offset + 4, 20, true);
    dv.setUint16(offset + 8, 0, true);
    dv.setUint32(offset + 14, e.crc, true);
    dv.setUint32(offset + 18, e.data.length, true);
    dv.setUint32(offset + 22, e.data.length, true);
    dv.setUint16(offset + 26, e.name.length, true);
    out.set(e.name, offset + 30);
    out.set(e.data, offset + 30 + e.name.length);
    offset += 30 + e.name.length + e.data.length;
  }
  const centralStart = offset;
  entries.forEach((e, i) => {
    dv.setUint32(offset, 0x02014b50, true);
    dv.setUint16(offset + 4, 20, true);
    dv.setUint16(offset + 6, 20, true);
    dv.setUint32(offset + 16, e.crc, true);
    dv.setUint32(offset + 20, e.data.length, true);
    dv.setUint32(offset + 24, e.data.length, true);
    dv.setUint16(offset + 28, e.name.length, true);
    dv.setUint32(offset + 42, offsets[i], true);
    out.set(e.name, offset + 46);
    offset += 46 + e.name.length;
  });
  dv.setUint32(offset, 0x06054b50, true);
  dv.setUint16(offset + 8, entries.length, true);
  dv.setUint16(offset + 10, entries.length, true);
  dv.setUint32(offset + 12, centralSize, true);
  dv.setUint32(offset + 16, centralStart, true);
  return out;
}

const xml = (text: string) => new TextEncoder().encode(text);
const PNG_1X1 = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x02, 0x00, 0x00, 0x00, 0x90, 0x77, 0x53,
  0xde, 0x00, 0x00, 0x00, 0x0c, 0x49, 0x44, 0x41, 0x54, 0x08, 0xd7, 0x63, 0xf8, 0xcf, 0xc0, 0x00,
  0x00, 0x03, 0x01, 0x01, 0x00, 0x18, 0xdd, 0x8d, 0xb0, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e,
  0x44, 0xae, 0x42, 0x60, 0x82,
]);

/** 构造包含标题、正文、分隔线、第二页图片的合成 .pptx，供导入测试使用。 */
export function syntheticPptx(): Uint8Array {
  return makeZip([
    {
      path: 'ppt/presentation.xml',
      data: xml(`<?xml version="1.0" encoding="UTF-8"?>
<p:presentation xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <p:sldIdLst><p:sldId id="256" r:id="rId1"/><p:sldId id="257" r:id="rId2"/></p:sldIdLst>
  <p:sldSz cx="12192000" cy="6858000"/>
</p:presentation>`),
    },
    {
      path: 'ppt/_rels/presentation.xml.rels',
      data: xml(`<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Target="slides/slide1.xml"/>
  <Relationship Id="rId2" Target="slides/slide2.xml"/>
</Relationships>`),
    },
    {
      path: 'ppt/slides/slide1.xml',
      data: xml(`<?xml version="1.0" encoding="UTF-8"?>
<p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
<p:cSld><p:spTree>
  <p:sp><p:spPr><a:xfrm><a:off x="914400" y="457200"/><a:ext cx="9144000" cy="1143000"/></a:xfrm></p:spPr>
    <p:txBody><a:p><a:r><a:rPr sz="3600"/><a:t>三维动画演示</a:t></a:r></a:p></p:txBody></p:sp>
  <p:sp><p:spPr><a:xfrm><a:off x="914400" y="2000000"/><a:ext cx="6400800" cy="1600200"/></a:xfrm></p:spPr>
    <p:txBody><a:p><a:r><a:rPr sz="1800"/><a:t>投放图形即可生成动画</a:t></a:r></a:p></p:txBody></p:sp>
  <p:sp><p:spPr><a:xfrm><a:off x="914400" y="4000000"/><a:ext cx="4000000" cy="20000"/></a:xfrm>
    <a:prstGeom prst="line"/><a:solidFill><a:srgbClr val="2563EB"/></a:solidFill></p:spPr></p:sp>
</p:spTree></p:cSld></p:sld>`),
    },
    {
      path: 'ppt/slides/slide2.xml',
      data: xml(`<?xml version="1.0" encoding="UTF-8"?>
<p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<p:cSld><p:spTree>
  <p:pic><p:spPr><a:xfrm><a:off x="6096000" y="914400"/><a:ext cx="4572000" cy="3429000"/></a:xfrm></p:spPr>
    <p:blipFill><a:blip r:embed="rId1"/></p:blipFill></p:pic>
</p:spTree></p:cSld></p:sld>`),
    },
    {
      path: 'ppt/slides/_rels/slide2.xml.rels',
      data: xml(`<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Target="../media/image1.png"/>
</Relationships>`),
    },
    { path: 'ppt/media/image1.png', data: PNG_1X1 },
  ]);
}
