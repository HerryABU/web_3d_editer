export function reactDemoAppFile(): string {
  return `import { useState } from 'react';
import { PAGES, PROJECT } from './content';
import { BlockView } from './blocks/BlockView';

export default function App() {
  const page = PAGES[0];
  const [replay, setReplay] = useState(0);
  const [hint, setHint] = useState('');

  const act = (action: string, targetPageId?: string) => {
    if (action === 'restart') {
      setReplay((n) => n + 1);
      setHint('演示已重新播放');
    } else if (action === 'next' || action === 'prev' || action === 'jump') {
      const target = PAGES.find((p) => p.id === targetPageId) || PAGES[PAGES.length - 1];
      if (target) setHint('已定位到：' + target.title);
    }
  };

  return (
    <div className="demo-shell">
      <section className="demo-hero" key={replay}>
        <p className="demo-brand">{PROJECT.name}</p>
        <h1>{page.title}</h1>
        {page.subtitle ? <p className="subtitle">{page.subtitle}</p> : null}
        <BlockView blocks={page.blocks} onAction={act} />
        {hint ? <p className="demo-hint">{hint}</p> : null}
      </section>
      <div className="demo-corner">3D DEMO · {PROJECT.framework.toUpperCase()}</div>
    </div>
  );
}
`;
}
