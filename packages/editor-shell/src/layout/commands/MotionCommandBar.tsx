import { useState } from 'react';
import type { SceneDocument } from '@web3d/scene-model';
import { MOTION_COMMAND_CATALOG, type MotionCommandDescriptor } from '../../app/motion-commands.ts';

export interface MotionCommandFeedback {
  ok: boolean;
  message: string;
}

export interface MotionCommandBarProps {
  scene: SceneDocument;
  selectedEntityId: string | null;
  /** 执行命令（解析 + 挂行为蓝图 + 提交历史）；返回是否成功与展示给用户的说明。 */
  onRun: (input: string) => MotionCommandFeedback;
}

/**
 * 傻瓜式「一句话动作命令」工具栏：输入中文命令或点一个动作快捷按钮，
 * 立刻给场景中的对象挂上行为蓝图并生成对应引擎（Three.js / Babylon.js / PlayCanvas 模板）代码。
 */
export function MotionCommandBar(props: MotionCommandBarProps) {
  const [input, setInput] = useState('');
  const [feedback, setFeedback] = useState<MotionCommandFeedback | null>(null);

  const run = (text: string) => {
    const result = props.onRun(text);
    setFeedback(result);
  };

  const runExample = (command: MotionCommandDescriptor) => {
    setInput(command.example);
    run(command.example);
  };

  return (
    <section className="motion-command-bar" aria-label="动作命令">
      <span className="motion-command-title">⚡ 动作命令</span>
      <input
        className="motion-command-input"
        value={input}
        placeholder="输入一句命令，如：让球体做圆周运动 / 让立方体碰撞翻转"
        aria-label="动作命令输入"
        onChange={(event) => { setInput(event.target.value); setFeedback(null); }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            run(input);
          }
        }}
      />
      <button className="primary" onClick={() => run(input)}>生成行为代码</button>
      <div className="motion-command-chips">
        {MOTION_COMMAND_CATALOG.map((command) => (
          <button
            key={command.kind}
            className="chip-button"
            title={`${command.summary}（示例：${command.example}）`}
            onClick={() => runExample(command)}
          >
            {command.icon} {command.label}
          </button>
        ))}
      </div>
      {feedback && (
        <span className={`motion-command-feedback ${feedback.ok ? 'ok' : 'error'}`}>
          {feedback.ok ? '✓ ' : '✗ '}{feedback.message}
        </span>
      )}
    </section>
  );
}
