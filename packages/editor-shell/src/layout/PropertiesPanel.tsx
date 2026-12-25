import type { NodeInstance, TemplateDescriptor } from '@web3d/graph-model';
import { t } from '../app/localization.ts';

export interface PropertiesPanelProps {
  node: NodeInstance | null;
  template: TemplateDescriptor | null;
  engine: string;
  onChange: (key: string, value: string | number | boolean) => void;
}

export function PropertiesPanel({ node, template, engine, onChange }: PropertiesPanelProps) {
  if (!node || !template) {
    return <aside className="properties-panel"><div className="panel-title">{t('ui.properties')}</div><div className="empty-hint">选中节点以编辑参数</div></aside>;
  }
  return (
    <aside className="properties-panel">
      <div className="panel-title">{t('ui.properties')}</div>
      <div className="prop-header">
        <strong>{t(template.labelKey)}</strong>
        <code>{node.id}</code>
      </div>
      <div className="prop-meta">
        <span>{t('ui.engine')}: {template.engine === 'all' ? engine : template.engine}</span>
        <span>{t('ui.license')}: {template.license}</span>
        <span>模板版本: {template.version}</span>
      </div>
      {Object.entries(template.configSchema).map(([key, schema]) => {
        const value = node.config[key] ?? schema.default;
        return (
          <label className="prop-field" key={key}>
            <span>{key}{schema.type === 'expression' ? ' (Expression)' : ''}</span>
            {schema.type === 'boolean' ? (
              <input type="checkbox" checked={Boolean(value)} onChange={(e) => onChange(key, e.target.checked)} />
            ) : schema.type === 'select' ? (
              <select value={String(value)} onChange={(e) => onChange(key, e.target.value)}>
                {schema.options?.map((opt) => <option key={opt} value={opt}>{opt}</option>)}
              </select>
            ) : (
              <input
                type={schema.type === 'number' ? 'number' : 'text'}
                value={String(value)}
                step="any"
                onChange={(e) => onChange(key, schema.type === 'number' ? Number(e.target.value) : e.target.value)}
              />
            )}
          </label>
        );
      })}
    </aside>
  );
}
