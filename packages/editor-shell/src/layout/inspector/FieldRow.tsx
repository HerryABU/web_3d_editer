export interface FieldRowProps {
  label: string;
  value: string | number | boolean;
  type?: 'number' | 'text' | 'color' | 'select' | 'boolean';
  options?: string[];
  step?: number;
  onChange: (value: string | number | boolean) => void;
}

export function FieldRow({ label, value, type = 'text', options, step = 0.1, onChange }: FieldRowProps) {
  return (
    <label className="inspector-field">
      <span>{label}</span>
      {type === 'boolean' ? (
        <input type="checkbox" checked={Boolean(value)} onChange={(e) => onChange(e.target.checked)} />
      ) : type === 'select' ? (
        <select value={String(value)} onChange={(e) => onChange(e.target.value)}>
          {options?.map((opt) => <option key={opt} value={opt}>{opt}</option>)}
        </select>
      ) : (
        <input
          type={type === 'number' ? 'number' : type === 'color' ? 'color' : 'text'}
          value={String(value)}
          step={step}
          onChange={(e) => onChange(type === 'number' ? Number(e.target.value) : e.target.value)}
        />
      )}
    </label>
  );
}
