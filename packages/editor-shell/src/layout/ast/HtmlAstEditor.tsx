import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { ProjectDocument, SourceFile } from '@web3d/project-model';
import {
  importThirdPartyHtml, type HtmlAstDocument, type HtmlAstEdit, type HtmlAstNode, type ThirdPartyHtmlAsset, type ThirdPartyHtmlImport,
} from '@web3d/web-source-parser';
import { TOKEN_KIND_NAMES, type EmitHtmlOptions } from '@web3d/native-bridge/code';
import { astKernelBadge, editHtmlAstKernel, fetchExternalHtml, parseHtmlAstKernel } from '../../app/ast-kernel-client.ts';
import { downloadFile } from '../../app/download.ts';
import { currentDesktopBridge } from '../../app/desktop-bridge.ts';
import { KernelModeBar } from '../../app/KernelModeBar.tsx';
import { getKernelModeState, subscribeKernelMode } from '../../app/kernel-mode.ts';
import {
  generateHtmlCodeClient, reemitCodeClient, tokenizeCodeClient,
  type CodeIntelligence, type GenerateCodeResult,
} from '../../app/code-intel-client.ts';
import { projectFromThirdPartyHtml } from '../../app/third-party-import.ts';
import { AstTree } from './ast-tree.tsx';
import { NodeInspector } from './node-inspector.tsx';
import {
  buildAstBreadcrumbs, CodeSurface, KernelDiagnosticsView, mappingAtOffset,
  mappingForNodeId, offsetToLineCol, outlineBreadcrumbsAt, ProblemsView, SourceFilesExplorer, SymbolOutlineView,
  TokenStreamView, WorkbenchFrame,
  type BreadcrumbItem, type CodeRevealRequest, type ExplorerImportSummary, type ProblemItem, type WorkbenchTab,
} from '../workbench/index.ts';
import { offsetAtLineCol, tokenAtOffset } from '../workbench/token-helpers.ts';
import {
  buildBoundedImportAssets, inferImportCategory, normalizeDirRelativePath, pickClientEntryPath,
} from './import-helpers.ts';

export interface HtmlAstEditorProps {
  project: ProjectDocument;
  onChangeSourceFiles: (files: SourceFile[]) => void;
  onLoadProject: (project: ProjectDocument) => void;
  onLog: (text: string, level?: 'info' | 'error') => void;
  onClose?: () => void;
}

const PREVIEW_LIMIT = 1_500_000;
const TEXTAREA_LIMIT = 400_000;
const IMPORT_SINGLE_FILE_LIMIT = 64 * 1024 * 1024;
const FULL_FILE_TAB_LIMIT = 60;

function isFragmentHtml(source: string): boolean {
  return !/<\s*(!doctype|html\b)/i.test(source);
}

function pathLabel(path: string): string {
  return path.split('/').pop() || path;
}

/** 在 HTML AST 索引中查找包含 offset 的最深节点（点击源码反选 AST 节点）。 */
export function findAstNodeAtOffset(doc: HtmlAstDocument, offset: number): HtmlAstNode | null {
  let best: HtmlAstNode | null = null;
  let bestSize = Infinity;
  for (const node of doc.index.values()) {
    if (node.kind !== 'element' && node.kind !== 'text' && node.kind !== 'comment' && node.kind !== 'doctype') continue;
    if (node.range.end < node.range.start) continue;
    if (node.range.start <= offset && offset <= node.range.end) {
      const size = node.range.end - node.range.start;
      if (size < bestSize || (size === bestSize && node.depth > (best?.depth ?? -1))) {
        best = node;
        bestSize = size;
      }
    }
  }
  return best;
}

type CenterMode = 'source' | 'generated' | 'reemit' | 'preview';

/** 第三方 HTML / DOM 工作台：Rust 词法 + C++ AST 生成 + Node/V8 AST 校验 + VS Code 风格高亮与可视化。 */
export function HtmlAstEditor(props: HtmlAstEditorProps) {
  const [files, setFiles] = useState<SourceFile[]>(() => props.project.sourceFiles?.length
    ? props.project.sourceFiles
    : [{ path: 'index.html', content: '<!DOCTYPE html>\n<html lang="zh-CN"><head><meta charset="UTF-8"><title>空白页</title></head><body><div id="app"></div></body></html>' }]);
  const [activePath, setActivePath] = useState<string>(() => props.project.sourceFiles?.[0]?.path || 'index.html');
  const [doc, setDoc] = useState<HtmlAstDocument | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [imported, setImported] = useState<ThirdPartyHtmlImport | null>(null);
  const [busy, setBusy] = useState(false);
  const [url, setUrl] = useState('');
  const [domText, setDomText] = useState('');
  const [showDomPaste, setShowDomPaste] = useState(false);
  const [fullSource, setFullSource] = useState(false);
  const [editSource, setEditSource] = useState(false);
  const [centerMode, setCenterMode] = useState<CenterMode>('source');

  const [intel, setIntel] = useState<CodeIntelligence | null>(null);
  const [cursorOffset, setCursorOffset] = useState(0);
  const [sourceSel, setSourceSel] = useState<{ start: number; end: number } | null>(null);
  const [sourceReveal, setSourceReveal] = useState<CodeRevealRequest | null>(null);

  const [genResult, setGenResult] = useState<GenerateCodeResult | null>(null);
  const [genBusy, setGenBusy] = useState(false);
  const [genMinify, setGenMinify] = useState(false);
  const [genIndent, setGenIndent] = useState(2);
  const [genPreserveComments, setGenPreserveComments] = useState(true);
  const [genReveal, setGenReveal] = useState<CodeRevealRequest | null>(null);
  const [genSelId, setGenSelId] = useState<string | null>(null);

  const [includeGit, setIncludeGit] = useState(true);
  const [includeNodeModules, setIncludeNodeModules] = useState(true);
  const [includeDotFiles, setIncludeDotFiles] = useState(true);
  const [dirPathText, setDirPathText] = useState('');
  const [folderSummary, setFolderSummary] = useState<ExplorerImportSummary | null>(null);
  const [fileCategories, setFileCategories] = useState<Record<string, string>>({});
  const [openPaths, setOpenPaths] = useState<string[]>(() => [props.project.sourceFiles?.[0]?.path || 'index.html']);
  const [bottomOpen, setBottomOpen] = useState(false);
  const [bottomTab, setBottomTab] = useState('problems');

  const [reemitMode, setReemitMode] = useState(0);
  const [reemitResult, setReemitResult] = useState<{ code: string; engine: string; highlight: CodeIntelligence } | null>(null);
  const [reemitBusy, setReemitBusy] = useState(false);

  const tickRef = useRef(1);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const dirInputRef = useRef<HTMLInputElement | null>(null);
  const activeFile = files.find((file) => file.path === activePath) || files[0] || null;
  const activeContent = activeFile?.content || '';
  const isHtml = /\.html?$/i.test(activeFile?.path || '');

  useEffect(() => {
    if (props.project.sourceFiles?.length && props.project.sourceFiles !== files) {
      setFiles(props.project.sourceFiles);
    }
  }, [props.project.sourceFiles]);

  const rebuild = useCallback(async (source: string, fragment: boolean) => {
    setBusy(true);
    try {
      const parsed = await parseHtmlAstKernel(source, fragment);
      setDoc(parsed);
      setSelectedId((prev) => (prev && parsed.index.has(prev) ? prev : parsed.root.children[0]?.id || null));
    } catch (err) {
      props.onLog(`AST 解析失败: ${String(err)}`, 'error');
    } finally {
      setBusy(false);
    }
  }, [props.onLog]);

  useEffect(() => {
    if (!isHtml) { setDoc(null); return; }
    void rebuild(activeContent, isFragmentHtml(activeContent));
  }, [activePath, activeContent, isHtml, rebuild]);

  // 三执行模式（桌面原生 / 服务器·用户处理 WASM / 服务器·服务器处理原生）：切换模式自动按新内核重算
  const execMode = useSyncExternalStore(subscribeKernelMode, () => getKernelModeState().mode, () => getKernelModeState().mode);

  // Rust/C++/Node 三层词法与结构分析（防抖合并连续输入）
  const [intelCtx, setIntelCtx] = useState<{ mode: string; source: string } | null>(null);
  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(() => {
      void tokenizeCodeClient(activeContent, activePath || 'auto').then((res) => {
        if (!cancelled) {
          setIntel(res);
          setIntelCtx({ mode: execMode, source: activeContent });
        }
      });
    }, 90);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [activeContent, activePath, execMode]);

  // 只有 intel 确由「当前执行模式 + 当前源码」算出后才对外暴露模式与计数，杜绝过渡态旧结果冒充新模式
  const intelReady = Boolean(intel && intelCtx && intelCtx.mode === execMode && intelCtx.source === activeContent);

  useEffect(() => {
    setOpenPaths((prev) => (prev.includes(activePath) ? prev : [...prev, activePath].slice(-80)));
  }, [activePath]);

  const commitFiles = (next: SourceFile[]) => {
    setFiles(next);
    props.onChangeSourceFiles(next);
  };

  const openSourceFile = (path: string) => {
    setActivePath(path);
    setCenterMode('source');
    setSourceSel(null);
  };

  const applyImportedAssets = async (
    rawAssets: ThirdPartyHtmlAsset[],
    options: { categories?: Record<string, string>; summary?: ExplorerImportSummary | null } = {},
  ) => {
    const map = new Map<string, string>();
    for (const a of rawAssets) map.set(a.path.replace(/\\/g, '/'), a.content);
    const nextFiles: SourceFile[] = Array.from(map.entries()).map(([path, content]) => ({ path, content }));
    if (nextFiles.length === 0) {
      if (options.summary) setFolderSummary(options.summary);
      props.onLog('所选范围内没有可导入的文本文件（可能均为二进制或被开关过滤）', 'error');
      return;
    }
    const categories = options.categories || {};
    const gitCount = nextFiles.filter((f) => (categories[f.path] || inferImportCategory(f.path)) === 'git').length;
    const nmCount = nextFiles.filter((f) => (categories[f.path] || inferImportCategory(f.path)) === 'node_modules').length;
    const dotCount = nextFiles.filter((f) => (categories[f.path] || inferImportCategory(f.path)) === 'dot').length;
    const specialNote = `（.git ${gitCount} · node_modules ${nmCount} · . 开头 ${dotCount}）`;
    const entryPath = pickClientEntryPath(nextFiles.map((f) => f.path));

    if (entryPath) {
      const entryFile = nextFiles.find((f) => f.path === entryPath)!;
      try {
        const bounded = buildBoundedImportAssets(nextFiles, entryPath);
        const result = importThirdPartyHtml(bounded, { entryPath, fragment: isFragmentHtml(entryFile.content) });
        setImported(result);
        commitFiles(nextFiles);
        setActivePath(result.entryPath);
        setCenterMode('source');
        const parsed = await parseHtmlAstKernel(result.ast.source, result.ast.mode === 'fragment');
        setDoc(parsed);
        setSelectedId(parsed.root.children[0]?.id || null);
        props.onLog(`文件夹/多文件导入：${result.entryPath} · 共 ${nextFiles.length} 个源码文件 ${specialNote} · ${result.stats.htmlNodes} AST 节点 · ${result.editableBlocks.length} 可编辑块 · ${astKernelBadge(parsed)}`);
        return;
      } catch (err) {
        props.onLog(`画布块抽取回退为纯文件浏览：${String(err)}`, 'error');
      }
    }

    // 没有 HTML 入口（例如直接选择 .git、node_modules 或纯代码目录）也完整导入全部文件供浏览
    setImported(null);
    commitFiles(nextFiles);
    setDoc(null);
    setSelectedId(null);
    setActivePath(nextFiles[0].path);
    setCenterMode('source');
    props.onLog(`已导入 ${nextFiles.length} 个文本文件 ${specialNote}（未包含 HTML 入口，已开启全文件浏览与 Token 词法分析）`);
  };

  const applyDirectoryPayload = async (raw: unknown) => {
    const res = raw as {
      rootDir?: string; rootName?: string;
      files?: Array<{ path: string; content: string }>;
      categories?: Record<string, string>;
      stats?: Record<string, number>;
    } | null;
    if (!res || !Array.isArray(res.files)) return;
    const s = res.stats || {};
    const summary: ExplorerImportSummary = {
      rootName: res.rootName || res.rootDir || '文件夹',
      importedFiles: s.importedFiles ?? res.files.length,
      gitFiles: s.gitFiles ?? 0,
      nodeModulesFiles: s.nodeModulesFiles ?? 0,
      dotFiles: s.dotFiles ?? 0,
      skippedBinary: s.skippedBinary ?? 0,
      skippedTooLarge: s.skippedTooLarge ?? 0,
      skippedBudget: s.skippedBudget ?? 0,
      prunedByFilter: s.prunedByFilter ?? 0,
    };
    setFolderSummary(summary);
    setFileCategories(res.categories || {});
    await applyImportedAssets(res.files, { categories: res.categories, summary });
  };

  const handleImportDirButton = async () => {
    const bridge = currentDesktopBridge();
    if (bridge?.pickSourceDirectory) {
      setBusy(true);
      try {
        const res = await bridge.pickSourceDirectory({ includeGit, includeNodeModules, includeDotFiles });
        if (res) await applyDirectoryPayload(res);
      } catch (err) {
        props.onLog(`原生文件夹导入失败: ${String(err)}`, 'error');
      } finally {
        setBusy(false);
      }
      return;
    }
    dirInputRef.current?.click();
  };

  const importDirectoryByPath = async (dirPath: string) => {
    const bridge = currentDesktopBridge();
    if (!bridge?.readSourceDirectory) {
      props.onLog('当前环境不支持主进程按路径导入（请使用「网页选目录」按钮）', 'error');
      return;
    }
    setBusy(true);
    try {
      const res = await bridge.readSourceDirectory(dirPath, { includeGit, includeNodeModules, includeDotFiles });
      if (res) await applyDirectoryPayload(res);
    } catch (err) {
      props.onLog(`按路径导入文件夹失败: ${String(err)}`, 'error');
    } finally {
      setBusy(false);
    }
  };

  const applyAstEdit = async (edit: HtmlAstEdit) => {
    if (!doc) return;
    setBusy(true);
    try {
      const result = await editHtmlAstKernel(doc.source, edit, doc.mode === 'fragment');
      setDoc(result.ast);
      const next = files.map((file) => (file.path === activePath ? { ...file, content: result.source } : file));
      commitFiles(next);
      setSelectedId(result.ast.index.has(selectedId || '') ? selectedId : result.ast.root.children[0]?.id || null);
      props.onLog(`AST 编辑：${result.description}（${result.cppApplied ? 'C++ 补丁 + ' : ''}${astKernelBadge(result.ast)}）`);
    } catch (err) {
      props.onLog(`AST 编辑失败: ${String(err)}`, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleFiles = async (list: FileList | null, fromDir = false) => {
    if (!list || list.length === 0) return;
    setBusy(true);
    try {
      const assets: ThirdPartyHtmlAsset[] = [];
      const categories: Record<string, string> = {};
      let skippedBinary = 0;
      let skippedTooLarge = 0;
      for (const file of Array.from(list)) {
        const rel = fromDir
          ? normalizeDirRelativePath(file.webkitRelativePath || file.name, true)
          : file.name;
        if (file.size > IMPORT_SINGLE_FILE_LIMIT) { skippedTooLarge += 1; continue; }
        const probe = new Uint8Array(await file.slice(0, 8192).arrayBuffer());
        if (probe.includes(0)) { skippedBinary += 1; continue; }
        const content = await file.text();
        const cleanPath = rel.replace(/\\/g, '/');
        const existingIdx = assets.findIndex((a) => a.path === cleanPath);
        if (existingIdx >= 0) assets[existingIdx] = { path: cleanPath, content };
        else assets.push({ path: cleanPath, content });
        categories[cleanPath] = inferImportCategory(cleanPath);
      }
      const countCat = (c: string) => Object.values(categories).filter((v) => v === c).length;
      const summary: ExplorerImportSummary = {
        rootName: fromDir ? '网页目录选择' : undefined,
        importedFiles: assets.length,
        gitFiles: countCat('git'),
        nodeModulesFiles: countCat('node_modules'),
        dotFiles: countCat('dot'),
        skippedBinary,
        skippedTooLarge,
      };
      setFolderSummary(summary);
      setFileCategories(categories);
      await applyImportedAssets(assets, { categories, summary });
    } catch (err) {
      props.onLog(`导入失败: ${String(err)}`, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handlePasteDom = async () => {
    const source = domText.trim();
    if (!source) return;
    setBusy(true);
    try {
      const asset: ThirdPartyHtmlAsset = { path: 'dom-capture.html', content: source };
      const result = importThirdPartyHtml([asset], { fragment: isFragmentHtml(source) });
      setImported(result);
      commitFiles([{ path: asset.path, content: source }]);
      setActivePath(asset.path);
      setCenterMode('source');
      const parsed = await parseHtmlAstKernel(source, result.ast.mode === 'fragment');
      setDoc(parsed);
      setSelectedId(parsed.root.children[0]?.id || null);
      props.onLog(`DOM 抓取内容已 AST 化：${parsed.stats.nodes} 节点 · ${parsed.stats.maxDepth} 层 · ${astKernelBadge(parsed)}`);
    } catch (err) {
      props.onLog(`DOM 解析失败: ${String(err)}`, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleFetchUrl = async () => {
    const target = url.trim();
    if (!target) return;
    setBusy(true);
    try {
      const fetched = await fetchExternalHtml(target);
      setUrl(fetched.finalUrl);
      const asset: ThirdPartyHtmlAsset = { path: `remote-${new URL(fetched.finalUrl).hostname}.html`, content: fetched.html };
      const result = importThirdPartyHtml([asset], { fragment: isFragmentHtml(fetched.html) });
      setImported(result);
      commitFiles([{ path: asset.path, content: fetched.html }]);
      setActivePath(asset.path);
      setCenterMode('source');
      const parsed = await parseHtmlAstKernel(fetched.html, result.ast.mode === 'fragment');
      setDoc(parsed);
      setSelectedId(parsed.root.children[0]?.id || null);
      props.onLog(`已拉取外源 DOM：${fetched.finalUrl} · ${(fetched.bytes / 1024).toFixed(1)} KB · ${parsed.stats.nodes} AST 节点`);
    } catch (err) {
      props.onLog(`拉取 URL 失败: ${String(err)}`, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleMapToCanvas = () => {
    if (!doc) return;
    const result = imported && imported.ast.source === doc.source
      ? imported
      : importThirdPartyHtml([{ path: activePath, content: doc.source }], { fragment: doc.mode === 'fragment' });
    const mapped = projectFromThirdPartyHtml(result, { framework: props.project.framework, engine: props.project.scene.engine });
    props.onLoadProject(mapped);
    props.onLog(`已映射到 16:9 画布：${mapped.pages.length} 页 / ${mapped.pages.reduce((n, p) => n + p.blocks.length, 0)} 个可编辑块，原始源码同步保留`);
  };

  const selectedNode = doc && selectedId ? doc.index.get(selectedId) || null : null;
  const previewHtml = useMemo(() => {
    if (!isHtml || activeContent.length > PREVIEW_LIMIT) return null;
    return activeContent;
  }, [activeContent, isHtml]);

  const emitOptions: EmitHtmlOptions = useMemo(() => ({
    minify: genMinify,
    pretty: !genMinify,
    indent: ' '.repeat(genIndent),
    preserveComments: genPreserveComments,
  }), [genMinify, genIndent, genPreserveComments]);

  const runGenerate = useCallback(async () => {
    if (!activeContent) return;
    setGenBusy(true);
    try {
      const result = await generateHtmlCodeClient({
        source: activeContent,
        root: isHtml ? doc?.root : null,
        fragment: isFragmentHtml(activeContent),
        options: emitOptions,
      });
      setGenResult(result);
      props.onLog(`C++ AST 生成代码：${result.code.length} 字符 · ${result.kernel.engine} · 往返${result.verification.roundTripOk ? '通过' : '不一致'}`);
    } catch (err) {
      props.onLog(`代码生成失败: ${String(err)}`, 'error');
    } finally {
      setGenBusy(false);
    }
  }, [activeContent, doc, isHtml, emitOptions, props.onLog]);

  useEffect(() => {
    if (centerMode !== 'generated' || !isHtml) return;
    void runGenerate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [centerMode, activeContent, emitOptions]);

  // AST 选中节点 → 生成代码映射区间联动
  useEffect(() => {
    if (centerMode !== 'generated' || !genResult || !selectedId) return;
    const m = mappingForNodeId(genResult.mappings, selectedId);
    setGenSelId(m ? selectedId : null);
    if (m) {
      tickRef.current += 1;
      setGenReveal({ start: m.start, end: m.end, tick: tickRef.current });
    }
  }, [selectedId, centerMode, genResult]);

  const runReemit = useCallback(async () => {
    setReemitBusy(true);
    try {
      const res = await reemitCodeClient(activeContent, activePath, reemitMode);
      const highlight = await tokenizeCodeClient(res.code, activePath);
      setReemitResult({ code: res.code, engine: res.engine, highlight });
      props.onLog(`Token 重排完成：${res.code.length} 字符 · ${res.engine}`);
    } finally {
      setReemitBusy(false);
    }
  }, [activeContent, activePath, reemitMode, props.onLog]);

  useEffect(() => {
    if (centerMode !== 'reemit') return;
    void runReemit();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [centerMode, reemitMode, activeContent]);

  const revealSource = (start: number, end: number, highlight = true) => {
    tickRef.current += 1;
    if (highlight) setSourceSel({ start, end: Math.max(start + 1, end) });
    setSourceReveal({ start, end: Math.max(start, end), tick: tickRef.current });
  };

  const handleSelectAstNode = (id: string) => {
    setSelectedId(id);
    const node = doc?.index.get(id);
    if (!node) return;
    if (centerMode === 'source') {
      revealSource(node.range.start, Math.max(node.range.start + 1, node.range.end), node.range.end > node.range.start);
    } else if (centerMode !== 'generated') {
      setCenterMode('source');
      revealSource(node.range.start, Math.max(node.range.start + 1, node.range.end), node.range.end > node.range.start);
    }
  };

  const handleSourceOffsetClick = (offset: number) => {
    setCursorOffset(offset);
    if (doc && !editSource) {
      const hit = findAstNodeAtOffset(doc, offset);
      if (hit) {
        setSelectedId(hit.id);
        setSourceSel({ start: hit.range.start, end: Math.max(hit.range.start + 1, hit.range.end) });
        return;
      }
    }
    const t = intel ? tokenAtOffset(intel.tokens, offset) : null;
    if (t) setSourceSel({ start: t.start, end: t.end });
  };

  const genMapping = genResult && selectedId ? mappingForNodeId(genResult.mappings, selectedId) : null;
  const handleGeneratedOffsetClick = (offset: number) => {
    setCursorOffset(offset);
    if (!genResult) return;
    const m = mappingAtOffset(genResult.mappings, offset);
    if (m && doc?.index.has(m.id)) {
      setSelectedId(m.id);
      setGenSelId(m.id);
    }
  };

  const breadcrumbs: BreadcrumbItem[] = useMemo(() => {
    if (centerMode === 'preview') return [];
    if (doc && selectedId && (centerMode === 'generated' || centerMode === 'source')) return buildAstBreadcrumbs(doc.index, selectedId);
    if (intel && centerMode !== 'generated') return outlineBreadcrumbsAt(intel.outline, cursorOffset);
    return [];
  }, [centerMode, doc, selectedId, intel, cursorOffset]);

  const handleBreadcrumbClick = (b: BreadcrumbItem) => {
    if (typeof b.id === 'string' && doc?.index.has(b.id)) {
      setSelectedId(b.id);
      if (centerMode === 'generated') return; // 选中节点联动 effect 会滚动生成代码到对应 mapping
    }
    if (centerMode !== 'source') setCenterMode('source');
    revealSource(b.start, b.end, true);
  };

  const applyGeneratedToSource = () => {
    if (!genResult || !activeFile) return;
    const next = files.map((f) => (f.path === activePath ? { ...f, content: genResult.code } : f));
    commitFiles(next);
    setCenterMode('source');
    props.onLog('已将 C++ 生成的 HTML 代码应用到原始源码');
  };

  const cursorToken = intel && cursorOffset >= 0 ? tokenAtOffset(intel.tokens, cursorOffset) : null;
  const displaySource = fullSource || activeContent.length <= TEXTAREA_LIMIT
    ? activeContent
    : activeContent.slice(0, TEXTAREA_LIMIT);

  const tabFiles = useMemo(() => {
    if (files.length <= FULL_FILE_TAB_LIMIT) return files;
    const openSet = new Set(openPaths);
    return files.filter((f, i) => i < 20 || openSet.has(f.path));
  }, [files, openPaths]);

  const tabs: WorkbenchTab[] = useMemo(() => [
    ...tabFiles.map((file) => ({
      id: `src:${file.path}`,
      label: pathLabel(file.path),
      kind: 'file' as const,
      dataValue: file.path,
      dirty: Boolean(doc && file.path === activePath && file.content !== doc.source),
    })),
    { id: 'generated', label: 'AST 生成代码', kind: 'view' as const, badge: genResult ? (genResult.verification.roundTripOk ? '✓' : '!') : undefined },
    { id: 'reemit', label: 'Token 重排', kind: 'view' as const },
    { id: 'preview', label: '实时预览', kind: 'view' as const },
  ], [tabFiles, doc, activePath, genResult]);

  const problems: ProblemItem[] = useMemo(() => {
    if (intel) return intel.diagnostics;
    if (doc) return doc.diagnostics.map((d) => ({ code: d.code, message: d.message, line: d.line, col: d.col, start: d.start, end: d.end, severity: d.severity || 'warning' as const, source: 'parse5-html5' }));
    return [];
  }, [intel, doc]);
  const errorCount = useMemo(() => problems.filter((p) => p.severity === 'error').length, [problems]);
  const warningCount = useMemo(() => problems.filter((p) => p.severity === 'warning').length, [problems]);
  const openProblemsPanel = useCallback(() => {
    setBottomTab('problems');
    setBottomOpen(true);
  }, []);

  const activeTabId = centerMode === 'source' ? `src:${activePath}` : centerMode;

  const sidebars: Record<string, React.ReactNode> = {
    files: (
      <SourceFilesExplorer
        files={files}
        activePath={activePath}
        categories={fileCategories}
        summary={folderSummary}
        onOpenFile={openSourceFile}
      />
    ),
    ast: doc ? (
      <div className="wb-side-tree-fill" data-ast-tree-pane>
        <AstTree doc={doc} selectedId={selectedId} onSelect={handleSelectAstNode} />
      </div>
    ) : (
      <SymbolOutlineView
        symbols={intel?.outline || []}
        activeOffset={cursorOffset}
        onSelect={(item) => revealSource(item.start, item.end, true)}
        emptyHint="非 HTML 文件：展示 Token 符号大纲"
      />
    ),
    outline: (
      <SymbolOutlineView
        symbols={intel?.outline || []}
        activeOffset={cursorOffset}
        onSelect={(item) => {
          setSourceSel({ start: item.selectionStart, end: item.selectionEnd });
          if (centerMode !== 'source') setCenterMode('source');
          revealSource(item.selectionStart, item.selectionEnd, false);
        }}
      />
    ),
    layers: intel ? (
      <div className="wb-kernel-view">
        <KernelDiagnosticsView
          intel={intel}
          astBadge={doc ? astKernelBadge(doc) : null}
          onJump={(line, col) => {
            const off = offsetAtLineCol(intel.lineStarts, line - 1, col - 1, activeContent.length);
            if (centerMode !== 'source') setCenterMode('source');
            revealSource(off, off + 1, true);
          }}
        />
      </div>
    ) : <div className="wb-empty-hint">正在加载三层内核状态…</div>,
  };

  return (
    <div className="ast-editor wb-host-fill" data-ast-editor>
      <WorkbenchFrame
        title="HTML AST 代码工作台"
        subtitle={activePath}
        frameDataAttr="data-ast-workbench"
        onClose={props.onClose}
        toolbar={(
          <div className="wb-toolbar-stack">
            <div className="ast-toolbar">
              <input ref={fileInputRef} type="file" multiple accept=".html,.htm,.css,.js,.mjs,.json,.svg" hidden
                data-ast-file-input onChange={(e) => { void handleFiles(e.target.files); e.target.value = ''; }} />
              <input ref={dirInputRef} type="file" multiple hidden {...({ webkitdirectory: '' } as Record<string, string>)}
                data-ast-dir-input onChange={(e) => { void handleFiles(e.target.files, true); e.target.value = ''; }} />
              <button type="button" data-ast-import-file disabled={busy} onClick={() => fileInputRef.current?.click()}>导入 HTML / 多文件</button>
              <button type="button" data-ast-import-dir disabled={busy} onClick={() => void handleImportDirButton()} title="打开系统文件夹选择框（桌面端读取真实目录，默认包含 .git / node_modules / 点开头条目）">导入文件夹</button>
              <button type="button" data-ast-toggle-paste onClick={() => setShowDomPaste((v) => !v)}>{showDomPaste ? '收起 DOM 抓取' : '粘贴 DOM / URL 拉取'}</button>
              <button type="button" data-ast-map-canvas disabled={!doc} onClick={handleMapToCanvas}>映射到 16:9 画布</button>
              <button type="button" data-ast-export-json disabled={!doc} onClick={() => {
                if (!doc) return;
                downloadFile(`${activePath}.ast.json`, JSON.stringify({ source: doc.source, nodes: [...doc.index.values()], diagnostics: doc.diagnostics }, null, 2), 'application/json');
                props.onLog(`已导出 AST JSON（${doc.stats.nodes} 节点）`);
              }}>导出 AST JSON</button>
              <span className="wb-toolbar-sep" />
              {centerMode === 'source' && (
                <button type="button" data-ast-toggle-edit onClick={() => setEditSource((v) => !v)}>
                  {editSource ? '✦ 切换高亮浏览' : '✎ 编辑源码'}
                </button>
              )}
              <button type="button" onClick={() => setCenterMode('generated')} className={centerMode === 'generated' ? 'active' : ''}>C++ AST 生成</button>
              {activeContent.length > TEXTAREA_LIMIT && (
                <button type="button" onClick={() => setFullSource((v) => !v)}>{fullSource ? '仅显示前 400 KB' : '编辑完整源码'}</button>
              )}
            </div>
            <KernelModeBar compact />
            <div className="wb-folder-opts" data-ast-folder-opts>
              <span>文件夹导入选项：</span>
              <label><input type="checkbox" data-ast-include-git checked={includeGit} onChange={(e) => setIncludeGit(e.target.checked)} /> 包含 .git</label>
              <label><input type="checkbox" data-ast-include-node-modules checked={includeNodeModules} onChange={(e) => setIncludeNodeModules(e.target.checked)} /> 包含 node_modules</label>
              <label><input type="checkbox" data-ast-include-dot-files checked={includeDotFiles} onChange={(e) => setIncludeDotFiles(e.target.checked)} /> 包含 . 开头目录/文件</label>
              <button type="button" className="wb-inline-btn" data-ast-import-dir-web disabled={busy} onClick={() => dirInputRef.current?.click()} title="浏览器 webkitdirectory 方式选目录">网页选目录</button>
            </div>
            <div className="wb-dir-path-row">
              <input
                data-ast-dir-path-input
                placeholder="或输入/粘贴文件夹绝对路径（如 C:\\Users\\...\\dumps 或含 .git 的项目目录）…"
                value={dirPathText}
                onChange={(e) => setDirPathText(e.target.value)}
              />
              <button type="button" data-ast-dir-path-load disabled={busy || !dirPathText.trim()} onClick={() => void importDirectoryByPath(dirPathText.trim())}>按路径导入文件夹</button>
            </div>
            {showDomPaste && (
              <div className="ast-dom-bar">
                <div className="ast-field-row">
                  <input data-ast-url placeholder="https://example.com/page.html" value={url} onChange={(e) => setUrl(e.target.value)} />
                  <button type="button" data-ast-fetch-url disabled={busy || !url.trim()} onClick={() => void handleFetchUrl()}>主进程拉取 DOM</button>
                </div>
                <div className="ast-field-row">
                  <textarea data-ast-dom-paste rows={2} placeholder="粘贴 document.documentElement.outerHTML 或任意 DOM 片段…" value={domText} onChange={(e) => setDomText(e.target.value)} />
                  <button type="button" data-ast-parse-dom disabled={busy || !domText.trim()} onClick={() => void handlePasteDom()}>AST 化 DOM</button>
                </div>
              </div>
            )}
            <div className="ast-status" data-ast-status>
              {doc ? (
                <>
                  <span>{astKernelBadge(doc)}</span>
                  <span>·</span>
                  <span>{doc.stats.nodes} 节点 / {doc.stats.maxDepth} 层 / {(doc.stats.bytes / 1024).toFixed(1)} KB / {doc.stats.parseMs.toFixed(0)} ms</span>
                  {doc.diagnostics.length > 0 && <span className="ast-warn">· 容错提示 {doc.diagnostics.length}</span>}
                  {problems.length > 0 && (
                    <button type="button" className="wb-inline-btn" data-ast-open-problems onClick={openProblemsPanel}>
                      查看 {errorCount} 错误 / {warningCount} 警告 →
                    </button>
                  )}
                  {imported?.stats.truncatedBlocks && <span className="ast-warn">· 画布块抽取已限制在 {imported.editableBlocks.length} 个</span>}
                </>
              ) : <span>{isHtml ? 'AST 内核解析中…' : `资源文件（${activePath}）· Token 词法与代码智能已启用`}</span>}
            </div>
          </div>
        )}
        activityItems={[
          { id: 'ast', label: doc ? 'AST 树' : '符号', icon: '<>', badge: doc ? (doc.stats.nodes > 999 ? '999+' : doc.stats.nodes) : undefined },
          { id: 'files', label: '文件资源管理器', icon: '🗂', badge: files.length > 1 ? files.length : undefined },
          { id: 'outline', label: '大纲', icon: '≡', badge: intel?.outline.length || undefined },
          { id: 'layers', label: '内核', icon: '⚙' },
        ]}
        defaultActivity="ast"
        sidebars={sidebars}
        sidebarTitles={{ ast: 'DOM AST 节点树', files: '文件资源管理器（含 .git / node_modules）', outline: '代码符号大纲（Token 驱动）', layers: '三层内核交叉校验' }}
        tabs={tabs}
        activeTab={activeTabId}
        onTabChange={(id) => {
          if (id.startsWith('src:')) {
            setActivePath(id.slice(4));
            setCenterMode('source');
            setSourceSel(null);
          } else setCenterMode(id as CenterMode);
        }}
        tabDataAttrName="data-ast-file"
        breadcrumbs={breadcrumbs}
        onBreadcrumbClick={handleBreadcrumbClick}
        bottomTabs={[
          { id: 'problems', label: '问题', badge: problems.length > 0 ? problems.length : undefined },
          { id: 'tokens', label: 'Token 流与词法分布', badge: intel?.tokenCount },
          { id: 'kernel', label: '三层交叉校验', badge: intel && intel.diagnostics.length > 0 ? intel.diagnostics.length : undefined },
          { id: 'preview', label: '实时预览' },
        ]}
        defaultBottomOpen={false}
        bottomOpen={bottomOpen}
        onBottomOpenChange={setBottomOpen}
        activeBottom={bottomTab}
        onBottomChange={setBottomTab}
        bottomPanels={{
          problems: (
            <ProblemsView
              items={problems}
              onJump={(item) => {
                const fallbackStart = intel ? offsetAtLineCol(intel.lineStarts, item.line - 1, item.col - 1, activeContent.length) : 0;
                const s = Math.max(0, Math.min(activeContent.length, item.start ?? fallbackStart));
                const e = Math.max(s + 1, Math.min(activeContent.length, item.end ?? s + 1));
                if (centerMode !== 'source') setCenterMode('source');
                revealSource(s, e, true);
                setCursorOffset(s);
              }}
              truncatedNote={problems.length >= 400 ? '仅显示前 400 条问题，其余可修复后自动刷新或在源码中查看行级波浪线' : undefined}
            />
          ),
          tokens: intel ? (
            <TokenStreamView
              intel={intel}
              source={activeContent}
              cursorOffset={cursorOffset}
              onInspectRange={(s, e) => { setCenterMode('source'); revealSource(s, e, true); setCursorOffset(s); }}
            />
          ) : <div className="wb-empty-hint">正在词法分析…</div>,
          kernel: (
            <KernelDiagnosticsView
              intel={intel}
              astBadge={doc ? astKernelBadge(doc) : null}
              extraInfo={[
                { label: 'HTML AST 节点数', value: doc ? String(doc.stats.nodes) : '—' },
                { label: 'AST 解析引擎', value: doc ? astKernelBadge(doc) : '未启用' },
              ]}
              onJump={(line, col) => {
                const off = offsetAtLineCol(intel?.lineStarts || new Uint32Array([0]), line - 1, col - 1, activeContent.length);
                setCenterMode('source');
                revealSource(off, off + 1, true);
              }}
            />
          ),
          preview: previewHtml
            ? <iframe className="wb-preview-frame" data-ast-preview-bottom title="第三方 HTML 底部预览" srcDoc={previewHtml} />
            : <div className="wb-empty-hint">{isHtml ? '文件过大或非 HTML，暂略过内嵌预览' : '非 HTML 资源文件无内嵌预览'}</div>,
        }}
        secondarySidebar={(
          <div className="wb-inspector-wrap">
            <NodeInspector node={selectedNode} onEdit={(edit) => void applyAstEdit(edit)} />
            {selectedNode && doc && (
              <div className="wb-side-section">
                <div className="wb-side-mini-title">节点源码映射</div>
                <div className="wb-kv"><span>源码区间</span><strong>{selectedNode.range.start}..{selectedNode.range.end}</strong></div>
                <div className="wb-kv"><span>生成映射</span><strong>{genResult ? (mappingForNodeId(genResult.mappings, selectedNode.id) ? `${mappingForNodeId(genResult.mappings, selectedNode.id)!.start}..${mappingForNodeId(genResult.mappings, selectedNode.id)!.end}` : '未生成') : '点「AST 生成代码」查看'}</strong></div>
                <button type="button" className="wb-inline-btn" onClick={() => { setCenterMode('source'); revealSource(selectedNode.range.start, selectedNode.range.end); }}>在源码中定位</button>
              </div>
            )}
          </div>
        )}
        secondaryTitle="节点检查器"
        defaultSecondaryOpen
        statusLeft={(
          <>
            <button type="button" className="wb-status-btn wb-diag-status" data-ast-problems-badge onClick={openProblemsPanel} title="错误与警告（点击打开问题面板）">
              <span className="err-pill">✗ {errorCount}</span>
              <span className="warn-pill">⚠ {warningCount}</span>
            </button>
            <span className="wb-status-item">{doc ? astKernelBadge(doc) : 'Token 模式'}</span>
            <span className="wb-status-item" data-ast-exec-mode data-exec-mode={intelReady ? execMode : 'pending'} data-exec-ready={intelReady ? 'true' : 'false'} data-token-count={intelReady && intel ? intel.tokenCount : ''} title={intelReady ? intel?.kernel.nativeLayers.join(' + ') : '正在按当前模式重算'}>{execMode === 'desktop-native' ? '桌面模式 · 非 WASM' : execMode === 'server-client-wasm' ? '服务器 · 用户处理 WASM' : '服务器 · 服务器处理非 WASM'} · {intelReady && intel ? (intel.kernel.nativeLayers.filter((s) => s.startsWith('rust') || s.startsWith('cpp') || s.startsWith('server') || s.startsWith('ts-fallback')).join(' · ') + ` · ${intel.tokenCount} tokens`) : '正在重算…'}</span>
          </>
        )}
        statusRight={(
          <>
            <span className="wb-status-item">{offsetToLineCol(intel?.lineStarts || new Uint32Array([0]), Math.max(0, cursorOffset)).line}:{offsetToLineCol(intel?.lineStarts || new Uint32Array([0]), Math.max(0, cursorOffset)).col}</span>
            {cursorToken && <span className="wb-status-item">Token: {TOKEN_KIND_NAMES[cursorToken.kind] || cursorToken.kind}</span>}
            <span className="wb-status-item">{intel && intelReady ? `${intel.tokenCount} tokens · ${intel.lineCount} 行` : '解析中…'}</span>
            <span className="wb-status-item">UTF-8 · {intel?.language.toUpperCase() || 'HTML'}</span>
          </>
        )}
      >
        {centerMode === 'source' && (
          <CodeSurface
            source={editSource && !fullSource ? displaySource : activeContent}
            intel={intel}
            diagnostics={problems}
            editable={editSource}
            inputDataAttr="data-ast-source"
            onChangeSource={(next) => {
              if (!activeFile) return;
              if (!fullSource && activeContent.length > TEXTAREA_LIMIT) {
                props.onLog(`文件较大（>${Math.round(TEXTAREA_LIMIT / 1000)}KB），请先点击「编辑完整源码」再编辑`, 'error');
                return;
              }
              const updated = files.map((file) => (file.path === activePath ? { ...file, content: next } : file));
              commitFiles(updated);
            }}
            selection={sourceSel}
            selectionClassName="wb-hl-range"
            reveal={sourceReveal}
            cursorOffset={cursorOffset}
            onCursorOffsetChange={setCursorOffset}
            onOffsetClick={handleSourceOffsetClick}
          />
        )}

        {centerMode === 'generated' && (
          <div className="wb-gen-layout" data-ast-generated-pane>
            <div className="wb-gen-subbar">
              <button type="button" className="primary" data-ast-run-generate disabled={genBusy || !isHtml} onClick={() => void runGenerate()}>
                {genBusy ? '生成中…' : '↻ C++ 重新生成'}
              </button>
              <label><input type="checkbox" data-ast-gen-minify checked={genMinify} onChange={(e) => setGenMinify(e.target.checked)} /> 压缩 Minify</label>
              <label>缩进
                <select value={genIndent} onChange={(e) => setGenIndent(Number(e.target.value))}>
                  <option value={0}>0</option><option value={2}>2</option><option value={4}>4</option>
                </select>
              </label>
              <label><input type="checkbox" checked={genPreserveComments} onChange={(e) => setGenPreserveComments(e.target.checked)} /> 保留注释</label>
              {genResult && (
                <span className={`wb-gen-badge ${genResult.verification.roundTripOk ? 'ok' : 'bad'}`} data-ast-gen-roundtrip>
                  {genResult.verification.roundTripOk ? `✓ 往返一致（元素 ${genResult.verification.sourceElements}→${genResult.verification.generatedElements}）` : `✗ 元素不一致（${genResult.verification.sourceElements}→${genResult.verification.generatedElements}）`}
                </span>
              )}
              <span className="wb-gen-mapping-info">
                {genResult ? `${genResult.kernel.engine} · 生成 ${genResult.kernel.emitMs.toFixed(1)}ms · 校验 ${genResult.kernel.verifyMs.toFixed(1)}ms · ${genResult.mappings.length} 节点映射` : ''}
                {genSelId && genMapping ? ` · 选中映射 [${genMapping.start}..${genMapping.end}]` : ''}
              </span>
              <button type="button" data-ast-apply-generated disabled={!genResult} onClick={applyGeneratedToSource}>应用到源码</button>
              <button type="button" disabled={!genResult} onClick={() => {
                if (genResult) void navigator.clipboard?.writeText(genResult.code).then(() => props.onLog('生成代码已复制到剪贴板'));
              }}>复制</button>
              <button type="button" data-ast-download-generated disabled={!genResult} onClick={() => {
                if (genResult) downloadFile(pathLabel(activePath) || 'generated.html', genResult.code, 'text/html');
              }}>下载 HTML</button>
            </div>
            {genResult ? (
              <CodeSurface
                source={genResult.code}
                intel={genResult.highlight}
                selection={genMapping ? { start: genMapping.start, end: genMapping.end } : null}
                selectionClassName="wb-hl-mapping"
                reveal={genReveal}
                cursorOffset={cursorOffset}
                onCursorOffsetChange={setCursorOffset}
                onOffsetClick={handleGeneratedOffsetClick}
                surfaceDataAttr="generated-code"
              />
            ) : (
              <div className="wb-empty-hint">{isHtml ? '正在调用 C++ 代码生成内核…' : '仅 HTML 文件支持 AST 代码生成；请切换到 .html 文件'}</div>
            )}
          </div>
        )}

        {centerMode === 'reemit' && (
          <div className="wb-gen-layout" data-ast-reemit-pane>
            <div className="wb-gen-subbar">
              <span>C++ Token 流重排模式：</span>
              {[
                { m: 0, label: '压缩（去注释，保 ASI 换行）' },
                { m: 1, label: '压缩（保留注释）' },
                { m: 2, label: '按原文空白重排' },
              ].map((item) => (
                <button key={item.m} type="button" className={reemitMode === item.m ? 'primary' : ''} onClick={() => setReemitMode(item.m)}>{item.label}</button>
              ))}
              <span className="wb-gen-mapping-info">{reemitResult ? `引擎 ${reemitResult.engine} · 重排后 ${reemitResult.code.length} 字符` : ''}</span>
              <button type="button" disabled={!reemitResult} onClick={() => {
                if (!reemitResult || !activeFile) return;
                commitFiles(files.map((f) => (f.path === activePath ? { ...f, content: reemitResult.code } : f)));
                setCenterMode('source');
              }}>应用重排到源码</button>
            </div>
            <div className="wb-split-2">
              <CodeSurface source={activeContent} intel={intel} surfaceDataAttr="reemit-original" />
              <CodeSurface source={reemitResult?.code || ''} intel={reemitResult?.highlight || null} surfaceDataAttr="reemit-output" />
            </div>
          </div>
        )}

        {centerMode === 'preview' && (
          <div className="wb-preview-pane">
            <div className="wb-preview-head"><span>实时预览 · {activePath}</span><span>修改源码或 AST 后自动刷新</span></div>
            {previewHtml ? (
              <iframe className="wb-preview-frame" data-ast-preview title="第三方 HTML 预览" srcDoc={previewHtml} />
            ) : (
              <div className="wb-empty-hint">{isHtml ? '文件超过 1.5 MB，跳过内嵌预览以保持界面流畅' : '非 HTML 资源文件（随项目源码保留）'}</div>
            )}
          </div>
        )}
      </WorkbenchFrame>
    </div>
  );
}
