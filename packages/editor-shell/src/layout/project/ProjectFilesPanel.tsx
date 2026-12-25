import { useEffect, useState } from 'react';
import type { GeneratedProject } from '@web3d/project-codegen';

export interface ProjectFilesPanelProps {
  result: GeneratedProject | null;
  error: string | null;
  blocked: boolean;
  compiling: boolean;
  onExport: () => void;
}

function fileSize(content: string): string {
  const bytes = new TextEncoder().encode(content).length;
  return bytes < 1024 ? `${bytes} B` : `${(bytes / 1024).toFixed(1)} KB`;
}

const MODE_LABEL: Record<string, string> = { project: '项目模式', demo: '小演示', game: '游戏模式', document: '文档 · 幻灯片' };
const FRAMEWORK_LABEL: Record<string, string> = { react: 'React 19', vue: 'Vue 3' };

/** 底栏「项目文件」页签：实时预览导出的独立 Vite 项目文件树与内容。 */
export function ProjectFilesPanel({ result, error, blocked, compiling, onExport }: ProjectFilesPanelProps) {
  const [selectedPath, setSelectedPath] = useState<string | null>(null);

  useEffect(() => {
    if (result && selectedPath && !result.files.some((file) => file.path === selectedPath)) setSelectedPath(null);
  }, [result, selectedPath]);

  if (error) {
    return (
      <div className="project-files-body">
        <div className="project-files-error">
          <strong>{blocked ? 'EXPORT BLOCKED — 许可证白名单校验未通过' : '独立项目生成失败'}</strong>
          <pre>{error}</pre>
        </div>
      </div>
    );
  }
  if (!result) {
    return <div className="project-files-body"><div className="project-files-empty">{compiling ? '正在生成独立项目文件…' : '暂无项目文件'}</div></div>;
  }
  const selected = result.files.find((file) => file.path === selectedPath)
    || result.files.find((file) => /^src\/App\.(tsx|vue)$/.test(file.path))
    || result.files.find((file) => /^src\/game\/GameStage\.(tsx|vue)$/.test(file.path))
    || result.files[0];

  return (
    <div className="project-files-body">
      <div className="project-files-sidebar">
        <div className="project-summary">
          <span className="project-chip">{MODE_LABEL[result.mode] || result.mode}</span>
          <span className="project-chip">{FRAMEWORK_LABEL[result.framework] || result.framework}</span>
          <span className="project-chip">{result.files.length} 文件</span>
          <span className="project-chip">{(result.totalBytes / 1024).toFixed(1)} KB</span>
          <button className="primary mini" onClick={onExport} disabled={compiling}>导出 ZIP</button>
        </div>
        <div className="project-file-list">
          {result.files.map((file) => (
            <button
              key={file.path}
              className={`project-file-row ${selected && selected.path === file.path ? 'active' : ''}`}
              onClick={() => setSelectedPath(file.path)}
              title={file.path}
            >
              <span className="project-file-path">{file.path}</span>
              <span className="project-file-size">{fileSize(file.content)}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="project-file-preview">
        <div className="project-preview-head">
          <span>{selected ? selected.path : ''}</span>
          <span className="project-preview-meta">
            入口 {result.entry} · 运行时依赖 {Object.keys(result.dependencies).length} 项 · 开发依赖 {Object.keys(result.devDependencies).length} 项
            {compiling ? ' · 更新中…' : ''}
          </span>
        </div>
        <pre className="project-code">{selected ? selected.content : ''}</pre>
      </div>
    </div>
  );
}
