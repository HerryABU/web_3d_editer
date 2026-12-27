import { parseHtml } from '@web3d/web-source-parser';

/** 借助鲁棒 HTML 解析器把 Vite 编译后的 dist 文件内联为可直接在 iframe srcdoc 中预览的单页 HTML。 */
export function inlineCompiledHtml(files: readonly { path: string; content: string }[]): string | null {
  const index = files.find((file) => file.path === 'index.html');
  if (!index) return null;
  const byPath = new Map(files.map((file) => [file.path.replace(/^\.\//, ''), file.content]));
  const doc = parseHtml(index.content);
  const replacements: Array<{ start: number; end: number; text: string }> = [];

  for (const script of doc.scripts) {
    const src = script.attrs.src?.replace(/^\//, '');
    if (src && byPath.has(src)) {
      replacements.push({ start: script.start, end: script.end, text: `<script type="module">\n${byPath.get(src)}\n</script>` });
    }
  }
  for (const link of doc.links) {
    const href = link.attrs.href?.replace(/^\//, '');
    if (href && href.endsWith('.css') && byPath.has(href)) {
      replacements.push({ start: link.start, end: link.end, text: `<style>\n${byPath.get(href)}\n</style>` });
    }
  }
  let html = index.content;
  for (const item of replacements.sort((a, b) => b.start - a.start)) {
    html = html.slice(0, item.start) + item.text + html.slice(item.end);
  }
  return html;
}
