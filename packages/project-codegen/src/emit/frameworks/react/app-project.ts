export function reactProjectAppFile(): string {
  return `import { useEffect, useState } from 'react';
import { PAGES, PROJECT } from './content';
import { BlockView } from './blocks/BlockView';

export default function App() {
  const [index, setIndex] = useState(0);
  const page = PAGES[index] || PAGES[0];

  const go = (target: number) => {
    setIndex(Math.max(0, Math.min(PAGES.length - 1, target)));
  };

  const act = (action: string, targetPageId?: string) => {
    if (action === 'next') go(index + 1);
    else if (action === 'prev') go(index - 1);
    else if (action === 'restart') go(0);
    else if (action === 'jump' && targetPageId) {
      const found = PAGES.findIndex((p) => p.id === targetPageId);
      if (found >= 0) go(found);
    }
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'ArrowRight') setIndex((i) => Math.min(PAGES.length - 1, i + 1));
      if (event.key === 'ArrowLeft') setIndex((i) => Math.max(0, i - 1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div className="project-shell">
      <header className="project-nav">
        <span className="project-brand">{PROJECT.name}</span>
        <nav className="project-tabs">
          {PAGES.map((item, i) => (
            <button key={item.id} className={i === index ? 'active' : ''} onClick={() => go(i)}>
              {item.title}
            </button>
          ))}
        </nav>
      </header>
      <main className="project-stage">
        <article className="project-card" key={page.id}>
          <p className="eyebrow">
            {String(index + 1).padStart(2, '0')} / {String(PAGES.length).padStart(2, '0')}
          </p>
          <h1>{page.title}</h1>
          {page.subtitle ? <p className="subtitle">{page.subtitle}</p> : null}
          <BlockView blocks={page.blocks} onAction={act} />
        </article>
      </main>
      <footer className="project-pager">
        <button disabled={index === 0} onClick={() => go(index - 1)}>上一页</button>
        <span>{page.title}</span>
        <button disabled={index === PAGES.length - 1} onClick={() => go(index + 1)}>下一页</button>
      </footer>
    </div>
  );
}
`;
}
