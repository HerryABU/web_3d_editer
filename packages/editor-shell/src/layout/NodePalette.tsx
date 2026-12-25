import type { TemplateDescriptor } from '@web3d/graph-model';
import { t } from '../app/localization.ts';

export interface NodePaletteProps {
  templates: TemplateDescriptor[];
}

export function NodePalette({ templates }: NodePaletteProps) {
  const categories = [...new Set(templates.map((item) => item.category))];
  return (
    <aside className="node-palette">
      <div className="panel-title">{t('ui.palette')}</div>
      {categories.map((category) => (
        <section key={category} className="palette-group">
          <div className="palette-category">{t(`ui.category.${category}`)}</div>
          {templates.filter((item) => item.category === category).map((item) => (
            <div
              key={item.id}
              className="palette-item"
              draggable
              onDragStart={(e) => e.dataTransfer.setData('application/x-web3d-node', item.id)}
              title={`${item.id} · ${item.license}`}
            >
              <span>{t(item.labelKey)}</span>
              <span className="palette-license">{item.license}</span>
            </div>
          ))}
        </section>
      ))}
    </aside>
  );
}
