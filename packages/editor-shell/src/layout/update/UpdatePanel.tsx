import { useState } from 'react';
import { currentDesktopBridge, type GithubReleaseInfoLike } from '../../app/desktop-bridge.ts';

export interface UpdatePanelProps {
  onLog: (text: string, level?: 'info' | 'error') => void;
}

/** 桌面软件 GitHub Releases 自动更新：检查 → 下载当前平台安装包 → 安装并重启。 */
export function UpdatePanel(props: UpdatePanelProps) {
  const [info, setInfo] = useState<GithubReleaseInfoLike | null>(null);
  const [downloaded, setDownloaded] = useState<{ filePath: string; size: number; sha256: string } | null>(null);
  const [busy, setBusy] = useState<'check' | 'download' | null>(null);
  const [error, setError] = useState('');
  const bridge = currentDesktopBridge();

  const check = async () => {
    if (!bridge?.checkGithubRelease) {
      props.onLog('GitHub Release 自动更新仅在桌面版可用', 'error');
      return;
    }
    setBusy('check');
    setError('');
    try {
      const result = await bridge.checkGithubRelease();
      setInfo(result);
      setDownloaded(null);
      if (result) {
        props.onLog(result.updateAvailable
          ? `发现 GitHub Release 新版本 ${result.version}（当前 ${result.currentVersion}）· 安装包 ${result.asset?.name || '无'}`
          : `当前已是最新版本 ${result.currentVersion}`);
      }
    } catch (err) {
      setError(String(err));
      props.onLog(`检查 GitHub 更新失败: ${String(err)}`, 'error');
    } finally { setBusy(null); }
  };

  const download = async () => {
    if (!bridge?.downloadGithubRelease) return;
    setBusy('download');
    setError('');
    try {
      const result = await bridge.downloadGithubRelease();
      if (!result) { props.onLog('没有可下载的新版本'); return; }
      setDownloaded(result);
      props.onLog(`已下载最新安装包 ${result.filePath}（${(result.size / 1024 / 1024).toFixed(1)} MB · sha256 ${result.sha256.slice(0, 12)}…）`);
    } catch (err) {
      setError(String(err));
      props.onLog(`下载更新失败: ${String(err)}`, 'error');
    } finally { setBusy(null); }
  };

  const install = async () => {
    if (!downloaded || !bridge?.installGithubRelease) return;
    try {
      await bridge.installGithubRelease(downloaded.filePath);
      props.onLog('正在安装 GitHub Release 最新版本并退出旧版…');
    } catch (err) {
      setError(String(err));
      props.onLog(`安装更新失败: ${String(err)}`, 'error');
    }
  };

  return (
    <div className="update-panel" data-update-panel>
      <p className="update-intro">软件启动后自动检查 GitHub Releases，也可手动检查并拉取当前平台最新安装包。</p>
      <div className="update-actions">
        <button type="button" data-update-check disabled={busy !== null || !bridge?.checkGithubRelease} onClick={() => void check()}>
          {busy === 'check' ? '检查中…' : '检查 GitHub Releases'}
        </button>
        <button type="button" data-update-download disabled={busy !== null || !info?.updateAvailable || !info.asset} onClick={() => void download()}>
          {busy === 'download' ? '下载中…' : '拉取最新安装包'}
        </button>
        <button type="button" data-update-install disabled={!downloaded} onClick={() => void install()}>安装并重启</button>
      </div>
      {error && <p className="update-error">{error}</p>}
      {info && (
        <div className="update-card" data-update-info>
          <div><strong>当前版本</strong> {info.currentVersion}</div>
          <div><strong>最新版本</strong> {info.version} {info.updateAvailable ? '（可更新）' : '（已是最新）'}</div>
          <div><strong>发布名称</strong> {info.name}</div>
          <div><strong>发布时间</strong> {info.publishedAt || '—'}</div>
          <div><strong>安装包</strong> {info.asset ? `${info.asset.name}（${(info.asset.size / 1024 / 1024).toFixed(1)} MB）` : '该 Release 无当前平台安装包'}</div>
          <details><summary>更新说明</summary><pre>{info.notes || '（无）'}</pre></details>
          <a href={info.url} target="_blank" rel="noreferrer">在 GitHub 查看 Release</a>
        </div>
      )}
      {downloaded && <p className="update-ready" data-update-ready>已就绪：{downloaded.filePath} · sha256 {downloaded.sha256}</p>}
    </div>
  );
}
