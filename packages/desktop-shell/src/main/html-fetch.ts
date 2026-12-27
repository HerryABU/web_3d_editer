import { net } from 'electron';

export interface FetchedHtml {
  html: string;
  finalUrl: string;
  status: number;
  bytes: number;
}

const MAX_BYTES = 25 * 1024 * 1024;
const TIMEOUT_MS = 20_000;

/** 主进程直连拉取任意外源 HTML（绕过渲染进程 CORS），供 AST 内核解析。 */
export async function fetchUrlHtml(url: string): Promise<FetchedHtml> {
  let parsed: URL;
  try { parsed = new URL(url); }
  catch { throw new Error('无效的 URL'); }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('仅支持 http/https 地址');
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await net.fetch(parsed.toString(), {
      signal: controller.signal,
      redirect: 'follow',
      headers: { 'user-agent': 'Web3D-Studio-AST-Importer/0.1 (+AGPL-3.0)' },
    });
    if (!response.ok) throw new Error(`HTTP ${response.status} ${response.statusText}`);
    const buffer = Buffer.from(await response.arrayBuffer());
    if (buffer.byteLength > MAX_BYTES) throw new Error(`外源 HTML 超过 ${MAX_BYTES / 1024 / 1024} MB 上限`);
    const contentType = response.headers.get('content-type') || '';
    const charset = /charset=([^;\s]+)/i.exec(contentType)?.[1]?.toLowerCase();
    let html: string;
    if (charset && /^(gbk|gb2312|gb18030|big5|latin1|iso-8859-1)$/i.test(charset)) {
      try { html = new TextDecoder(charset).decode(buffer); }
      catch { html = buffer.toString('utf8'); }
    } else {
      html = buffer.toString('utf8');
      // 简单 UTF-8 合法性检测：出现大量替换字符且含 GBK meta 时按 GB18030 重解
      const metaCharset = /charset=["']?(gbk|gb2312|gb18030)/i.exec(html.slice(0, 4096))?.[1];
      if (metaCharset && (html.match(/\uFFFD/g) || []).length > 8) {
        try { html = new TextDecoder(metaCharset).decode(buffer); } catch { /* 保留 UTF-8 */ }
      }
    }
    return { html, finalUrl: response.url || parsed.toString(), status: response.status, bytes: buffer.byteLength };
  } finally {
    clearTimeout(timer);
  }
}
