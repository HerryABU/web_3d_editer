import {
  GAME_GOAL_LABELS, describeLevelGoal,
  type GameGoal, type GameLevelConfig,
} from '@web3d/project-model';

export interface LevelConfigEditorProps {
  level: GameLevelConfig;
  onChange: (patch: Partial<GameLevelConfig>) => void;
}

function clamp(value: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, value));
}

/** 游戏模式关卡参数编辑（目标类型 / 数量 / 限时 / 场地 / 速度 / 奖励）。 */
export function LevelConfigEditor({ level, onChange }: LevelConfigEditorProps) {
  return (
    <div className="level-config">
      <div className="level-config-summary">{describeLevelGoal(level)}</div>
      <label className="pe-field">
        <span>关卡目标</span>
        <select value={level.goal} onChange={(e) => onChange({ goal: e.target.value as GameGoal })}>
          {(Object.keys(GAME_GOAL_LABELS) as GameGoal[]).map((goal) => (
            <option key={goal} value={goal}>{GAME_GOAL_LABELS[goal]}</option>
          ))}
        </select>
      </label>
      <label className="pe-field">
        <span>{level.goal === 'survive' ? '存活秒数' : '目标数量'}</span>
        <input
          type="number"
          min={1}
          max={999}
          value={level.targetCount}
          onChange={(e) => onChange({ targetCount: clamp(Math.round(Number(e.target.value)), 1, 999, level.targetCount) })}
        />
      </label>
      <label className="pe-field">
        <span>倒计时（秒，0 不限时）</span>
        <input
          type="number"
          min={0}
          max={600}
          value={level.timeLimit}
          onChange={(e) => onChange({ timeLimit: clamp(Math.round(Number(e.target.value)), 0, 600, level.timeLimit) })}
        />
      </label>
      <label className="pe-field">
        <span>场地半径</span>
        <input
          type="number"
          min={3}
          max={20}
          step={0.5}
          value={level.spawnRadius}
          onChange={(e) => onChange({ spawnRadius: clamp(Number(e.target.value), 3, 20, level.spawnRadius) })}
        />
      </label>
      <label className="pe-field">
        <span>玩家速度</span>
        <input
          type="number"
          min={1}
          max={20}
          step={0.5}
          value={level.playerSpeed}
          onChange={(e) => onChange({ playerSpeed: clamp(Number(e.target.value), 1, 20, level.playerSpeed) })}
        />
      </label>
      <label className="pe-field">
        <span>通关奖励</span>
        <input type="text" value={level.reward} onChange={(e) => onChange({ reward: e.target.value })} />
      </label>
    </div>
  );
}
