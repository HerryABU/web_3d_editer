import { useState } from 'react';
import {
  GEO3D_CATALOG, compileGeo3d, defaultParameters, findGeo3dPreset, makeGeo3dSpec,
} from '@web3d/geo3d';
import type { SceneDocument } from '@web3d/scene-model';

export interface Geo3dDropBarProps {
  scene: SceneDocument;
  playing: boolean;
  elapsed: number;
  onDrop: (presetId: string, overrides: Record<string, number>) => void;
  onTogglePlay: () => void;
  onSeek: (elapsed: number) => void;
}

/** GeoGebra 式「投放图形」工具条：选预设 → 调参数 → 投放 → 播放精确参数动画。 */
export function Geo3dDropBar(props: Geo3dDropBarProps) {
  const [presetId, setPresetId] = useState(GEO3D_CATALOG[0].id);
  const [overrides, setOverrides] = useState<Record<string, number>>({});
  const preset = findGeo3dPreset(presetId) || GEO3D_CATALOG[0];
  const params = { ...defaultParameters(preset), ...overrides };
  let compiled = null;
  try { compiled = compileGeo3d(makeGeo3dSpec(preset.id, params)); } catch { compiled = null; }
  const geoCount = Object.values(props.scene.entities).filter((entity) => entity.components.geo3d).length;

  return (
    <div className="geo3d-drop-bar" data-geo3d-bar>
      <div className="geo3d-drop-row">
        <span className="geo3d-drop-title">投放图形（GeoGebra 式）</span>
        <select data-geo3d-preset value={preset.id} onChange={(e) => { setPresetId(e.target.value); setOverrides({}); }}>
          {GEO3D_CATALOG.map((item) => (
            <option key={item.id} value={item.id}>{item.icon} {item.label} · {item.category}</option>
          ))}
        </select>
        <button type="button" data-geo3d-drop onClick={() => props.onDrop(preset.id, params)}>＋ 投放</button>
        <span className="geo3d-drop-count">{geoCount} 个参数图形</span>
      </div>
      {preset.parameters.length > 0 && (
        <div className="geo3d-drop-row geo3d-params">
          {preset.parameters.map((param) => (
            <label key={param.name} className="geo3d-param">
              <span>{param.label}</span>
              <input
                type="range"
                data-geo3d-param={param.name}
                min={param.min} max={param.max} step={param.step} value={params[param.name]}
                onChange={(e) => setOverrides((prev) => ({ ...prev, [param.name]: Number(e.target.value) }))}
              />
              <output>{params[param.name]}</output>
            </label>
          ))}
        </div>
      )}
      <div className="geo3d-drop-row geo3d-anim">
        <button type="button" data-geo3d-play onClick={props.onTogglePlay}>{props.playing ? '⏸ 暂停动画' : '▶ 播放动画'}</button>
        <label className="geo3d-param">
          <span>时间轴</span>
          <input
            type="range" data-geo3d-time min={0} max={20} step={0.05} value={Math.min(20, props.elapsed)}
            onChange={(e) => props.onSeek(Number(e.target.value))}
          />
          <output>{props.elapsed.toFixed(2)}s</output>
        </label>
        {compiled && (
          <code className="geo3d-ast" title={preset.summary}>
            AST {compiled.nodeCount} 节点 · ({compiled.canonical.x}, {compiled.canonical.y}, {compiled.canonical.z})
          </code>
        )}
      </div>
    </div>
  );
}
