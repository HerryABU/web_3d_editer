import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join, resolve, sep } from 'node:path';
import { createNativeRuntime, type NativeRuntime } from '../../../native-bridge/src/index.ts';
import { createCodeIntelKernel, type CodeIntelKernel } from '../main/code-intel-kernel.ts';

/**
 * 服务器处理模式的 HTTP 内核服务（非 WASM，服务器原生计算）：
 * - POST /api/kernel/tokenize  → 服务器端 Rust/C++ .node 原生词法与 AST 交叉校验
 * - POST /api/kernel/generate  → 服务器端 C++ .node emitHtmlAst 代码生成 + Rust 词法高亮
 * - POST /api/kernel/reemit    → 服务器端 Rust 词法 + C++ emitTokens 重生成
 * - GET  /api/kernel/health    → 服务器内核信息（原生层版本、WASM 产物可用性）
 * - GET  /wasm/*.wasm          → 提供用户处理模式（浏览器 WASM）所需的 Rust/C++ WASM 二进制
 * - GET  /*                    → 托管编辑器前端静态资源（浏览器直接访问即可使用三种模式）
 */

export interface KernelHttpServerOptions {
  /** 前端构建产物目录（含 index.html），缺省不提供页面托管仅提供 API 与 wasm */
  editorDistDir?: string;
  /** 非 WASM 原生扩展目录（内含 win32-x64/rust-core.node 等） */
  nativeRoot?: string;
  /** Rust/C++ WASM 二进制目录（缺省为 nativeRoot/wasm） */
  wasmDir?: string;
  /** 预创建的代码智能内核（测试或共享桌面内核实例时可注入） */
  kernel?: CodeIntelKernel;
  /** 最大请求体字节数，默认 256MB */
  maxBodyBytes?: number;
  /** 主机地址，默认 127.0.0.1；独立服务器可传 0.0.0.0 */
  host?: string;
  /** 监听端口，0 表示系统分配空闲端口 */
  port?: number;
}

export interface RunningKernelHttpServer {
  host: string;
  port: number;
  url: string;
  kernel: CodeIntelKernel;
  nativeRoot: string;
  wasmDir: string;
  editorDistDir: string | null;
  close(): Promise<void>;
}

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.cjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.wasm': 'application/wasm',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.map': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/plain; charset=utf-8',
};

function setCors(res: ServerResponse): void {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, HEAD, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Requested-With');
  res.setHeader('Access-Control-Max-Age', '86400');
}

/** 将 TypedArray 字段转为普通数组，避免 JSON.stringify(Uint32Array) 变成 {"0":..} 索引对象。 */
function plainTypedArrays<T extends Record<string, unknown>>(obj: T): Record<string, unknown> {
  const out: Record<string, unknown> = { ...obj };
  for (const [k, v] of Object.entries(obj)) {
    if (ArrayBuffer.isView(v) && !(v instanceof DataView)) {
      out[k] = Array.from(v as unknown as ArrayLike<number>);
    }
  }
  return out;
}

function sendJson(res: ServerResponse, status: number, body: unknown, extraHeaders: Record<string, string> = {}): void {
  const text = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(text),
    'Cache-Control': 'no-store',
    ...extraHeaders,
  });
  res.end(text);
}

function sendBytes(res: ServerResponse, status: number, data: Uint8Array | string, contentType: string, extra: Record<string, string> = {}): void {
  res.writeHead(status, { 'Content-Type': contentType, 'Cache-Control': 'no-cache', ...extra });
  res.end(data);
}

function readBody(req: IncomingMessage, maxBytes: number): Promise<string> {
  return new Promise((resolvePromise, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    req.on('data', (chunk: Buffer) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error(`请求体超过上限 ${maxBytes} 字节`));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolvePromise(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

/** 防止路径穿越：解析结果必须落在 root 目录内。 */
function safeJoinInside(root: string, relativePath: string): string | null {
  const full = resolve(root, '.' + relativePath.replace(/\\/g, '/'));
  const rootNorm = resolve(root);
  if (full !== rootNorm && !full.startsWith(rootNorm + sep)) return null;
  return full;
}

export async function startKernelHttpServer(options: KernelHttpServerOptions = {}): Promise<RunningKernelHttpServer> {
  const nativeRoot = resolve(options.nativeRoot || join(process.cwd(), 'native'));
  const wasmDir = resolve(options.wasmDir || join(nativeRoot, 'wasm'));
  const editorDistDir = options.editorDistDir ? resolve(options.editorDistDir) : null;
  const maxBodyBytes = Math.max(1024 * 1024, options.maxBodyBytes || 256 * 1024 * 1024);
  const runtime: NativeRuntime = createNativeRuntime({ loader: { nativeRoot } });
  const kernel = options.kernel || createCodeIntelKernel(runtime);

  function nativeLayerSummary(): string[] {
    return runtime.describe().filter((l) => l.loaded).map((l) => `${l.name}=${l.version ?? 'loaded'}`);
  }

  const server: Server = createServer(async (req, res) => {
    setCors(res);
    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }
    const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
    const pathname = decodeURIComponent(reqUrl.pathname);

    try {
      if (req.method === 'GET' && (pathname === '/api/kernel/health' || pathname === '/api/health')) {
        const wasmFiles = ['rust-core.wasm', 'cpp-render.wasm'];
        const wasmPresent = wasmFiles.filter((f) => existsSync(join(wasmDir, f)));
        sendJson(res, 200, {
          ok: true,
          mode: 'server-server-native',
          engine: 'server-native-non-wasm',
          nativeLayers: nativeLayerSummary(),
          describe: runtime.describe(),
          wasmAvailable: wasmPresent.length === wasmFiles.length,
          wasmFilesPresent: wasmPresent,
          node: process.version,
          pid: process.pid,
        });
        return;
      }

      if (req.method === 'POST' && pathname.startsWith('/api/kernel/')) {
        const raw = await readBody(req, maxBodyBytes);
        let body: Record<string, unknown>;
        try {
          body = raw ? JSON.parse(raw) as Record<string, unknown> : {};
        } catch {
          sendJson(res, 400, { error: '请求体不是合法 JSON' });
          return;
        }
        const sub = pathname.slice('/api/kernel/'.length);
        const t0 = performance.now();
        if (sub === 'tokenize') {
          if (typeof body.source !== 'string') {
            sendJson(res, 400, { error: 'tokenize 需要字符串 source' });
            return;
          }
          const lang = typeof body.languageOrPath === 'string' ? body.languageOrPath : 'auto';
          const maxTokens = typeof body.maxTokens === 'number' && Number.isFinite(body.maxTokens) ? body.maxTokens : undefined;
          const result = kernel.tokenize(body.source, lang, maxTokens);
          // 明确标注这是服务器端非 WASM 原生计算（区别于客户端 WASM 与桌面本机）
          result.kernel.nativeLayers = [...result.kernel.nativeLayers.filter((l) => l.includes('=')), 'server-native-non-wasm'];
          sendJson(res, 200, { ...plainTypedArrays(result as unknown as Record<string, unknown>), serverElapsedMs: performance.now() - t0 }, { 'X-Web3D-Compute-Target': 'server-native-non-wasm' });
          return;
        }
        if (sub === 'generate') {
          const result = kernel.generateHtml({
            source: typeof body.source === 'string' ? body.source : '',
            root: (body.root as Parameters<typeof kernel.generateHtml>[0]['root']) || undefined,
            fragment: typeof body.fragment === 'boolean' ? body.fragment : undefined,
            options: (body.options as Parameters<typeof kernel.generateHtml>[0]['options']) || {},
          });
          result.kernel.nativeLayers = [...result.kernel.nativeLayers.filter((l) => l.includes('=')), 'server-native-non-wasm'];
          sendJson(res, 200, { ...plainTypedArrays(result as unknown as Record<string, unknown>), highlight: plainTypedArrays(result.highlight as unknown as Record<string, unknown>), serverElapsedMs: performance.now() - t0 }, { 'X-Web3D-Compute-Target': 'server-native-non-wasm' });
          return;
        }
        if (sub === 'reemit') {
          if (typeof body.source !== 'string') {
            sendJson(res, 400, { error: 'reemit 需要字符串 source' });
            return;
          }
          const lang = typeof body.languageOrPath === 'string' ? body.languageOrPath : 'auto';
          const mode = typeof body.mode === 'number' ? body.mode : 0;
          const result = kernel.reemit(body.source, lang, mode);
          sendJson(res, 200, {
            ...result,
            nativeLayers: [...result.nativeLayers.filter((l) => l.includes('=')), 'server-native-non-wasm'],
            executionMode: 'server-server-native',
            serverElapsedMs: performance.now() - t0,
          }, { 'X-Web3D-Compute-Target': 'server-native-non-wasm' });
          return;
        }
        sendJson(res, 404, { error: `未知的内核接口: ${pathname}` });
        return;
      }

      if (req.method === 'GET' || req.method === 'HEAD') {
        // WASM 二进制路由：优先 wasmDir（安装包 resources/native/wasm），其次 editorDistDir/wasm
        if (pathname.startsWith('/wasm/') && pathname.endsWith('.wasm')) {
          const name = pathname.slice('/wasm/'.length);
          if (!name.includes('/') && !name.includes('\\')) {
            for (const base of [wasmDir, editorDistDir ? join(editorDistDir, 'wasm') : null]) {
              if (!base) continue;
              const fp = safeJoinInside(base, '/' + name);
              if (fp && existsSync(fp) && statSync(fp).isFile()) {
                const bytes = readFileSync(fp);
                res.writeHead(200, {
                  'Content-Type': 'application/wasm',
                  'Content-Length': bytes.length,
                  'Cache-Control': 'no-cache',
                });
                res.end(req.method === 'HEAD' ? undefined : bytes);
                return;
              }
            }
          }
          sendJson(res, 404, { error: `WASM 文件不存在: ${name}` });
          return;
        }

        if (editorDistDir) {
          const rel = pathname === '/' ? '/index.html' : pathname;
          let filePath = safeJoinInside(editorDistDir, rel);
          if (filePath && existsSync(filePath) && statSync(filePath).isDirectory()) filePath = join(filePath, 'index.html');
          // SPA fallback：非资源扩展名路径回退 index.html
          if (filePath && (!existsSync(filePath) || !statSync(filePath).isFile())) {
            if (!extname(rel)) filePath = safeJoinInside(editorDistDir, '/index.html');
          }
          if (filePath && existsSync(filePath) && statSync(filePath).isFile()) {
            const ext = extname(filePath).toLowerCase();
            const mime = MIME_TYPES[ext] || 'application/octet-stream';
            const bytes = readFileSync(filePath);
            res.writeHead(200, { 'Content-Type': mime, 'Content-Length': bytes.length, 'Cache-Control': 'no-cache' });
            res.end(req.method === 'HEAD' ? undefined : bytes);
            return;
          }
        }
        sendJson(res, 404, { error: `资源不存在: ${pathname}` });
        return;
      }

      sendJson(res, 405, { error: 'Method Not Allowed' });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (!res.headersSent) sendJson(res, 500, { error: msg });
      else try { res.end(); } catch { /* ignore */ }
    }
  });

  const host = options.host || '127.0.0.1';
  const port = options.port ?? 0;

  await new Promise<void>((resolveListen, rejectListen) => {
    const onError = (err: Error) => rejectListen(err);
    server.once('error', onError);
    server.listen(port, host, () => {
      server.off('error', onError);
      resolveListen();
    });
  });

  const addr = server.address();
  const actualPort = typeof addr === 'object' && addr ? addr.port : port;
  const url = `http://${host === '0.0.0.0' || host === '::' ? '127.0.0.1' : host}:${actualPort}`;

  return {
    host,
    port: actualPort,
    url,
    kernel,
    nativeRoot,
    wasmDir,
    editorDistDir,
    close: () => new Promise<void>((resolveClose) => {
      server.close(() => resolveClose());
      // 主动断开 keep-alive 空闲连接，确保 close 立即完成
      if ('closeAllConnections' in server) (server as unknown as { closeAllConnections(): void }).closeAllConnections();
    }),
  };
}
