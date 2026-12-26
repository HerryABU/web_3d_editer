import type { ProjectFile } from '../../../types.ts';

export function reactGameAppFile(): string {
  return `import { useState } from 'react';
import { PAGES, GOAL_LABEL, goalText, PROJECT } from './content';
import { ENTRY_LEVEL_INDEX } from './game/entry';
import { GameStage } from './game/GameStage';

const LEVELS = PAGES.filter((page) => page.kind === 'level' && page.level);

export default function App() {
  const [active, setActive] = useState<number | null>(null);
  const [runId, setRunId] = useState(0);

  if (active !== null) {
    return (
      <GameStage
        key={active + ':' + runId}
        levelIndex={active}
        hasNext={active + 1 < LEVELS.length}
        onExit={() => setActive(null)}
        onRetry={() => setRunId((n) => n + 1)}
        onNext={() => {
          setRunId((n) => n + 1);
          setActive(active + 1);
        }}
      />
    );
  }

  return (
    <div className="game-root">
      <div className="game-overlay">
        <section className="game-panel">
          <p className="game-kicker">GAME MODE · {PROJECT.framework.toUpperCase()}</p>
          <h1>{PROJECT.name}</h1>
          <p className="game-lead">已定义游戏入口：从入口关卡开始挑战，也可以任选一关。WASD / 方向键移动，完成每关目标即可通关。</p>
          <button
            className="level-launch primary game-start-entry"
            data-entry-level={ENTRY_LEVEL_INDEX}
            onClick={() => {
              setRunId((n) => n + 1);
              setActive(ENTRY_LEVEL_INDEX);
            }}
          >
            ▶ 从入口关卡开始
          </button>
          <div className="level-grid">
            {LEVELS.map((page, index) => (
              <button
                key={page.id}
                className="level-card"
                onClick={() => {
                  setRunId((n) => n + 1);
                  setActive(index);
                }}
              >
                <span className="level-index">
                  LEVEL {String(index + 1).padStart(2, '0')}
                  {index === ENTRY_LEVEL_INDEX ? <span className="level-entry">入口</span> : null}
                </span>
                <div className="level-title">{page.title}</div>
                <div className="level-meta">{page.subtitle}</div>
                {page.level ? (
                  <span className="level-goal">{GOAL_LABEL[page.level.goal]} · {goalText(page.level)}</span>
                ) : null}
                {page.level && page.level.timeLimit > 0 ? (
                  <div className="level-meta">限时 {page.level.timeLimit}s · 奖励：{page.level.reward}</div>
                ) : null}
              </button>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
`;
}

export function reactGameStageFile(): string {
  return `import { useEffect, useRef, useState } from 'react';
import { PAGES, GOAL_LABEL, goalText } from '../content';
import { createGame } from './runtime';
import type { GameSnapshot } from './core';

const LEVELS = PAGES.filter((page) => page.kind === 'level' && page.level);

export interface GameStageProps {
  levelIndex: number;
  hasNext: boolean;
  onExit: () => void;
  onRetry: () => void;
  onNext: () => void;
}

export function GameStage({ levelIndex, hasNext, onExit, onRetry, onNext }: GameStageProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [snapshot, setSnapshot] = useState<GameSnapshot | null>(null);
  const page = LEVELS[levelIndex] || LEVELS[0];
  const level = page.level!;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const game = createGame(canvas, { onUpdate: (next) => setSnapshot(next) });
    game.startLevel(levelIndex);
    return () => game.dispose();
  }, [levelIndex]);

  const status = snapshot ? snapshot.status : 'playing';
  const progress = snapshot ? snapshot.progress : 0;
  const target = level.targetCount;
  const percent = Math.max(0, Math.min(100, Math.round((progress / target) * 100)));
  const timeText = level.timeLimit > 0
    ? (snapshot ? Math.max(0, snapshot.timeLeft).toFixed(1) + 's' : level.timeLimit.toFixed(1) + 's')
    : '不限时';
  const progressText = level.goal === 'survive'
    ? Math.floor(progress) + ' / ' + target + 's'
    : progress + ' / ' + target;
  const finished = status === 'won' || status === 'lost';

  return (
    <div className="game-root">
      <canvas ref={canvasRef} className="game-canvas"></canvas>
      <div className="game-hud">
        <div className="game-hud-top">
          <div>
            <span className="game-badge">
              LEVEL {String(levelIndex + 1).padStart(2, '0')} / {String(LEVELS.length).padStart(2, '0')} · {GOAL_LABEL[level.goal]}
            </span>
            <h1 className="game-title">{page.title}</h1>
            <p className="game-subtitle">{goalText(level)}</p>
          </div>
          <div className="game-stats">
            <div className="game-stat"><span>进度</span><strong>{progressText}</strong></div>
            <div className="game-stat"><span>剩余时间</span><strong>{timeText}</strong></div>
          </div>
        </div>
        <div>
          <div className="game-meter"><i style={{ width: percent + '%' }}></i></div>
          <div className="game-controls" style={{ marginTop: 12 }}>
            <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd><span>或方向键移动</span>
          </div>
        </div>
      </div>
      {finished ? (
        <div className="game-overlay">
          <section className="game-panel game-result">
            <h2>{status === 'won' ? '关卡完成' : '挑战失败'}</h2>
            <p>{snapshot ? snapshot.message : ''}</p>
            <div className="game-actions">
              {status === 'won' && hasNext ? <button className="primary" onClick={onNext}>下一关</button> : null}
              {status === 'lost' ? <button className="primary" onClick={onRetry}>重试</button> : null}
              <button onClick={onExit}>返回关卡选择</button>
            </div>
          </section>
        </div>
      ) : null}
    </div>
  );
}
`;
}

export function reactGameFiles(): ProjectFile[] {
  return [
    { path: 'src/App.tsx', content: reactGameAppFile() },
    { path: 'src/game/GameStage.tsx', content: reactGameStageFile() },
  ];
}
