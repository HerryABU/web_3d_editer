const REACT_BLOCK_VIEW = `import { useEffect, useReducer } from 'react';
import katex from 'katex';
import 'katex/dist/katex.min.css';
import type { FormulaBlock, Scene3dBlock, ShapeBlock, StateTextBlock, TextBlock } from '../content';
import {
  evaluateFormula, evaluateStateText, getScope, renderTemplate, setVariable, subscribeScope, usedVariables,
} from '../dynamic';

export interface BlockViewProps {
  blocks: TextBlock[];
  onAction: (action: string, targetPageId?: string) => void;
}

function FormulaView({ block }: { block: FormulaBlock }) {
  const result = evaluateFormula(block.source, block.precision);
  let html = '';
  try {
    html = katex.renderToString(block.latex || block.source, { throwOnError: false, strict: false });
  } catch {
    html = '';
  }
  return (
    <div className="blk-formula">
      {block.caption ? <span className="blk-formula-caption">{block.caption}</span> : null}
      <span className="blk-formula-math" dangerouslySetInnerHTML={{ __html: html }} />
      {block.showValue && result.display ? <span className="blk-formula-value">= {result.display}</span> : null}
      {block.showValue && result.error ? <span className="blk-formula-error">{result.error}</span> : null}
    </div>
  );
}

function StateTextView({ block }: { block: StateTextBlock }) {
  const result = evaluateStateText(block.states);
  const state = result.index >= 0 ? block.states[result.index] : null;
  return (
    <div className="blk-state-text">
      <span className="blk-state-badge">{state?.label || '状态'}</span>
      <span className="blk-state-output">{result.text}</span>
      {result.errors.map((error, index) => <span key={index} className="blk-formula-error">{error}</span>)}
    </div>
  );
}

function ShapeView({ block }: { block: ShapeBlock }) {
  const width = Math.max(5, Math.min(100, Number.isFinite(block.width) ? block.width : 100));
  const height = Math.max(2, Math.min(180, Number.isFinite(block.height) ? block.height : 8));
  return (
    <div className={'blk-shape blk-shape-' + block.shape + ' tone-' + block.tone + ' align-' + block.align}>
      <div className="blk-shape-piece" style={{ width: width + '%', height: height + 'px' }}>
        {block.shape !== 'line' && block.label ? <span className="blk-shape-label">{block.label}</span> : null}
      </div>
    </div>
  );
}

function SceneView({ block }: { block: Scene3dBlock }) {
  const height = Math.max(160, Math.min(560, block.height || 280));
  return (
    <div className="blk-scene3d" style={{ height }}>
      <div className="blk-scene3d-stage">
        <div className="blk-cube">
          <span className="cube-face front" /><span className="cube-face back" />
          <span className="cube-face left" /><span className="cube-face right" />
          <span className="cube-face top" /><span className="cube-face bottom" />
        </div>
      </div>
      <div className="blk-scene3d-meta">
        <strong>{block.title || '3D 演示'}</strong>
        <span>{block.caption}</span>
      </div>
    </div>
  );
}

function DataDock({ names }: { names: string[] }) {
  const scope = getScope();
  return (
    <div className="blk-vars">
      <span className="blk-vars-title">动态变量</span>
      {names.map((name) => (
        <label key={name} className="blk-var">
          <span>{name}</span>
          <input
            type="number"
            step="any"
            value={scope[name] === undefined ? '' : scope[name]}
            onChange={(event) => {
              const next = Number(event.target.value);
              if (event.target.value !== '' && Number.isFinite(next)) setVariable(name, next);
            }}
          />
        </label>
      ))}
    </div>
  );
}

export function BlockView({ blocks, onAction }: BlockViewProps) {
  const [, bump] = useReducer((count: number) => count + 1, 0);
  useEffect(() => subscribeScope(() => bump()), []);
  const names = usedVariables(blocks as unknown as Array<Record<string, unknown>>);
  return (
    <div className="blk-wrap">
      {names.length > 0 ? <DataDock names={names} /> : null}
      <div className="blocks">
        {blocks.map((block) => {
          switch (block.type) {
            case 'heading':
              return <h2 key={block.id} className={'blk-heading level-' + block.level}>{block.text}</h2>;
            case 'paragraph':
              return <p key={block.id} className="blk-paragraph">{block.text}</p>;
            case 'textbox':
              return (
                <div key={block.id} className="blk-textbox">
                  {block.title ? <strong>{block.title}</strong> : null}
                  <p>{block.dynamic ? renderTemplate(block.text).text : block.text}</p>
                </div>
              );
            case 'shape':
              return <ShapeView key={block.id} block={block} />;
            case 'bullets':
              return (
                <ul key={block.id} className="blk-bullets">
                  {block.items.map((item, index) => <li key={index}>{item}</li>)}
                </ul>
              );
            case 'callout':
              return <div key={block.id} className={'blk-callout tone-' + block.tone}>{block.text}</div>;
            case 'stat':
              return (
                <div key={block.id} className="blk-stat">
                  <span>{block.label}</span>
                  <strong>{block.value}</strong>
                </div>
              );
            case 'button':
              return (
                <button key={block.id} className="blk-button" onClick={() => onAction(block.action, block.targetPageId)}>
                  {block.label}
                </button>
              );
            case 'formula':
              return <FormulaView key={block.id} block={block} />;
            case 'stateText':
              return <StateTextView key={block.id} block={block} />;
            case 'scene3d':
              return <SceneView key={block.id} block={block} />;
            default:
              return null;
          }
        })}
      </div>
    </div>
  );
}
`;

export function reactMainFile(useScene: boolean): string {
  const sceneImport = useScene ? "import './scene';\n" : '';
  return `${sceneImport}import { createRoot } from 'react-dom/client';
import App from './App';
import './styles.css';

const container = document.getElementById('app');
if (!container) throw new Error('Missing #app container');
createRoot(container).render(<App />);
`;
}

export function reactBlockViewFile(): string {
  return REACT_BLOCK_VIEW;
}
