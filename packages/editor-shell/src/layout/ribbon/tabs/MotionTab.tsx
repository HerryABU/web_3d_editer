import { useState } from 'react';
import { MOTION_COMMAND_CATALOG } from '../../../app/motion-commands.ts';
import type { OfficeRibbonActions } from '../types.ts';

/** 一句话动作命令全集：MOTION_COMMAND_CATALOG 的每一项均出现在选项卡里。 */
export function MotionTab(props: { actions: OfficeRibbonActions }) {
  const [input, setInput] = useState('');
  const run = (text: string) => props.actions.onRunMotion(text);
  return (
    <div className="ribbon-groups">
      <div className="ribbon-group ribbon-group-grow">
        <span className="ribbon-group-title">一句话动作命令（自动生成行为蓝图与代码）</span>
        <div className="ribbon-group-row">
          <input
            className="motion-command-input" data-motion-input
            value={input} placeholder="如：让球体做圆周运动 / 让立方体碰撞翻转"
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); run(input); } }}
          />
          <button className="ribbon-command accent" data-motion-run onClick={() => run(input)}>生成行为代码</button>
        </div>
        <div className="ribbon-command-grid">
          {MOTION_COMMAND_CATALOG.map((command) => (
            <button
              key={command.kind}
              className="ribbon-command"
              data-motion-kind={command.kind}
              title={`${command.summary}（示例：${command.example}）`}
              onClick={() => { setInput(command.example); run(command.example); }}
            >
              <span className="ribbon-command-icon">{command.icon}</span>
              <span>{command.label}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="ribbon-group">
        <span className="ribbon-group-title">蓝图</span>
        <div className="ribbon-group-row">
          <button className="ribbon-command" onClick={props.actions.onCreateBlueprint}>+ 新建蓝图</button>
          <button className="ribbon-command" onClick={() => props.actions.onOpenDrawer('blueprints')}>打开蓝图编辑器 →</button>
        </div>
      </div>
    </div>
  );
}
