import type { EngineId } from '@web3d/graph-model';
import { importMapForEngine } from './importmap.ts';

export interface PreviewDocument {
  html: string;
  lineOffset: number;
}

function escapeClosingScript(code: string): string {
  return code.replace(/<\/script/gi, '<\\/script');
}

export function buildPreviewHtml(engine: EngineId, compiledJs: string, overlayHtml = ''): PreviewDocument {
  const importMap = JSON.stringify({ imports: importMapForEngine(engine) });
  const prefix = `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<style>
  html, body { margin: 0; width: 100%; height: 100%; overflow: hidden; background: #0f111a; }
  #render-canvas { width: 100%; height: 100%; display: block; outline: none; }
</style>
<script type="importmap">${importMap}</script>
</head>
<body>
<canvas id="render-canvas"></canvas>
${overlayHtml}
<script>
  window.addEventListener('error', (event) => {
    parent.postMessage({ type: 'preview-error', message: event.message, stack: event.error && event.error.stack || '' }, '*');
  });
  window.addEventListener('unhandledrejection', (event) => {
    const reason = event.reason || {};
    parent.postMessage({ type: 'preview-error', message: String(reason.message || reason), stack: String(reason.stack || '') }, '*');
  });
</script>
<script type="module">
`;
  const lineOffset = prefix.split('\n').length;
  const html = prefix + escapeClosingScript(compiledJs) + '\n</script>\n</body>\n</html>';
  return { html, lineOffset };
}
