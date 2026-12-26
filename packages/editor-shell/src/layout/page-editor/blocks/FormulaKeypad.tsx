import { FORMULA_KEYPAD, type FormulaKey } from '@web3d/formula-core';

export interface FormulaKeypadProps {
  onKey: (key: FormulaKey) => void;
}

/**
 * 卡西欧风格公式键盘：√、x²、xʸ、分数、log、ln、三角函数、常数与数字运算符，
 * 点击即把自然书写模板插入到公式输入框光标处。
 */
export function FormulaKeypad({ onKey }: FormulaKeypadProps) {
  return (
    <div className="formula-keypad" role="group" aria-label="公式键盘">
      {FORMULA_KEYPAD.map((key) => (
        <button
          key={key.id}
          type="button"
          className={`formula-key tone-${key.tone}`}
          data-key={key.id}
          title={key.title}
          onMouseDown={(event) => event.preventDefault()}
          onClick={(event) => {
            event.stopPropagation();
            onKey(key);
          }}
        >
          {key.label}
        </button>
      ))}
    </div>
  );
}
