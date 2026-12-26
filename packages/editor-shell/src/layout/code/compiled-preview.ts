/** 把 Vite 编译后的 dist 文件内联为可直接在 iframe srcdoc 中预览的单页 HTML。 */
export function inlineCompiledHtml(files: readonly { path: string; content: string }[]): string | null {
  const index = files.find((file) => file.path === 'index.html');
  if (!index) return null;
  const byPath = new Map(files.map((file) => [file.path.replace(/^\.\//, ''), file.content]));
  let html = index.content;
  html = html.replace(/<script\b[^>]*\bsrc="([^"]+)"[^>]*><\/script>/g, (_whole, rawSrc: string) => {
    const src = rawSrc.replace(/^\//, '');
    const content = byPath.get(src);
    return content ? `<script type="module">\n${content}\n</script>` : _whole;
  });
  html = html.replace(/<link\b[^>]*\bhref="([^"]+\.css)"[^>]*\/?>/g, (_whole, rawHref: string) => {
    const href = rawHref.replace(/^\//, '');
    const content = byPath.get(href);
    return content ? `<style>\n${content}\n</style>` : _whole;
  });
  return html;
}
