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
  return `import type { TextBlock } from '../content';

export interface BlockViewProps {
  blocks: TextBlock[];
  onAction: (action: string, targetPageId?: string) => void;
}

export function BlockView({ blocks, onAction }: BlockViewProps) {
  return (
    <div className="blocks">
      {blocks.map((block) => {
        switch (block.type) {
          case 'heading':
            return <h2 key={block.id} className={'blk-heading level-' + block.level}>{block.text}</h2>;
          case 'paragraph':
            return <p key={block.id} className="blk-paragraph">{block.text}</p>;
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
          default:
            return null;
        }
      })}
    </div>
  );
}
`;
}
