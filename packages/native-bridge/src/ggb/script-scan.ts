import type { GgbScriptHit } from './types.ts';

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

export function decodeGgbXmlEntities(input: string): string {
  return input.replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g, (_whole, entity: string) => {
    if (ENTITIES[entity]) return ENTITIES[entity];
    const code = entity.startsWith('#x') || entity.startsWith('#X')
      ? Number.parseInt(entity.slice(2), 16)
      : Number.parseInt(entity.slice(1), 10);
    return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : _whole;
  });
}

function attrInTag(tag: string, name: string): string | undefined {
  const match = new RegExp(`\\b${name}="([^"]*)"`).exec(tag);
  return match ? decodeGgbXmlEntities(match[1]) : undefined;
}

/** 纯 TS 对象脚本扫描，语义与 rust-core.ggbScriptScan 一致。 */
export function ggbScriptScanFallback(xml: string): GgbScriptHit[] {
  const hits: GgbScriptHit[] = [];
  let pos = 0;
  while (pos < xml.length) {
    const start = xml.indexOf('<element', pos);
    if (start < 0) break;
    const endRel = xml.indexOf('</element>', start);
    if (endRel < 0) break;
    const end = endRel + '</element>'.length;
    const block = xml.slice(start, end);
    const openTag = block.slice(0, block.indexOf('>') + 1);
    const label = attrInTag(openTag, 'label');
    if (label) {
      const ggbStart = block.indexOf('<ggbscript');
      if (ggbStart >= 0) {
        const tag = block.slice(ggbStart, block.indexOf('>', ggbStart) + 1);
        const click = attrInTag(tag, 'val');
        const update = attrInTag(tag, 'onUpdate');
        if (click?.trim()) hits.push({ label, trigger: 'click', language: 'geogebra-script', code: click });
        if (update?.trim()) hits.push({ label, trigger: 'update', language: 'geogebra-script', code: update });
      }
      const jsStart = block.indexOf('<javascript');
      if (jsStart >= 0) {
        const tag = block.slice(jsStart, block.indexOf('>', jsStart) + 1);
        const code = attrInTag(tag, 'val');
        if (code?.trim()) hits.push({ label, trigger: 'click', language: 'javascript', code });
      }
    }
    pos = end;
  }
  return hits;
}
