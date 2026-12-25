export function reactDocumentAppFile(): string {
  return `import { useEffect, useState } from 'react';
import { PAGES, PROJECT } from './content';
import { BlockView } from './blocks/BlockView';

type ViewMode = 'slide' | 'doc';

export default function App() {
  const [index, setIndex] = useState(0);
  const [view, setView] = useState<ViewMode>('slide');
  const page = PAGES[index] || PAGES[0];
  const total = PAGES.length;

  const go = (target: number, scroll = false) => {
    const clamped = Math.max(0, Math.min(total - 1, target));
    setIndex(clamped);
    if (scroll) {
      const el = document.getElementById('page-' + PAGES[clamped].id);
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const act = (action: string, targetPageId?: string) => {
    if (action === 'next') go(index + 1, view === 'doc');
    else if (action === 'prev') go(index - 1, view === 'doc');
    else if (action === 'restart') {
      go(0, view === 'doc');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else if (action === 'jump' && targetPageId) {
      const found = PAGES.findIndex((p) => p.id === targetPageId);
      if (found >= 0) go(found, view === 'doc');
    }
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (view !== 'slide') return;
      if (event.key === 'ArrowRight' || event.key === 'PageDown') go(index + 1);
      if (event.key === 'ArrowLeft' || event.key === 'PageUp') go(index - 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [view, index, total]);

  useEffect(() => {
    if (view !== 'doc') return;
    const el = document.getElementById('page-' + PAGES[index]?.id);
    if (el) el.scrollIntoView({ block: 'start' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view]);

  return (
    <div className="doc-root">
      <header className="doc-header">
        <span className="doc-brand">{PROJECT.name}</span>
        <span className="doc-counter">
          {String(index + 1).padStart(2, '0')} / {String(total).padStart(2, '0')}
        </span>
        <div className="doc-switch">
          <button className={view === 'slide' ? 'active' : ''} onClick={() => setView('slide')}>幻灯片</button>
          <button className={view === 'doc' ? 'active' : ''} onClick={() => setView('doc')}>文档</button>
        </div>
      </header>
      {view === 'slide' ? (
        <main className="slide-stage">
          <article className="slide-sheet" key={page.id}>
            <p className="eyebrow">SLIDE {String(index + 1).padStart(2, '0')}</p>
            <h1>{page.title}</h1>
            {page.subtitle ? <p className="subtitle">{page.subtitle}</p> : null}
            <BlockView blocks={page.blocks} onAction={act} />
          </article>
          <div className="slide-controls">
            <button disabled={index === 0} onClick={() => go(index - 1)}>← 上一页</button>
            <div className="slide-dots">
              {PAGES.map((item, i) => <i key={item.id} className={i === index ? 'active' : ''} />)}
            </div>
            <button disabled={index === total - 1} onClick={() => go(index + 1)}>下一页 →</button>
          </div>
        </main>
      ) : (
        <main className="doc-layout">
          <aside className="doc-outline">
            {PAGES.map((item, i) => (
              <a key={item.id} href={'#page-' + item.id} onClick={(event) => { event.preventDefault(); go(i, true); }}>
                {item.title}
              </a>
            ))}
          </aside>
          <article className="doc-paper">
            {PAGES.map((item, i) => (
              <section className="doc-section" id={'page-' + item.id} key={item.id}>
                <p className="eyebrow">DOC {String(i + 1).padStart(2, '0')}</p>
                <h1>{item.title}</h1>
                {item.subtitle ? <p className="subtitle">{item.subtitle}</p> : null}
                <BlockView blocks={item.blocks} onAction={act} />
              </section>
            ))}
          </article>
        </main>
      )}
    </div>
  );
}
`;
}
