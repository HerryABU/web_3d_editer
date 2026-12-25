/**
 * 游戏模式核心逻辑（框架无关、渲染无关，生成到独立项目的 src/game/core.ts）。
 * 包含：确定性关卡布置、玩家移动与边界约束、收集 / 抵达 / 生存三类目标、倒计时与胜负判定。
 */
export function gameCoreFile(): string {
  return `// 由 WEB 3D STUDIO 生成：框架无关的关卡核心逻辑（移动 / 目标 / 计时 / 胜负）。
// 纯数据驱动，无渲染与 DOM 依赖，便于单独测试与替换渲染层。

export type GameGoal = 'collect' | 'reach' | 'survive';
export type GameStatus = 'idle' | 'playing' | 'won' | 'lost';

export interface GameLevelConfig {
  goal: GameGoal;
  targetCount: number;
  timeLimit: number;
  spawnRadius: number;
  playerSpeed: number;
  reward: string;
}

export interface InputState {
  up: boolean;
  down: boolean;
  left: boolean;
  right: boolean;
}

export interface Vec2 {
  x: number;
  z: number;
}

export interface Pickup {
  id: number;
  x: number;
  z: number;
  active: boolean;
  collected: boolean;
}

export interface Hazard {
  id: number;
  x: number;
  z: number;
  radius: number;
  angle: number;
  orbitRadius: number;
  speed: number;
}

export interface GameSnapshot {
  status: GameStatus;
  levelIndex: number;
  goal: GameGoal;
  progress: number;
  target: number;
  timeLeft: number;
  message: string;
}

export interface GameCore {
  start(levelIndex: number): GameSnapshot;
  stop(): void;
  update(dt: number, input: InputState): GameSnapshot;
  snapshot(): GameSnapshot;
  readPickups(): Pickup[];
  readHazards(): Hazard[];
  getConfig(): GameLevelConfig;
  getPlayer(): Vec2;
}

const PICKUP_RADIUS = 1.3;
const REACH_RADIUS = 1.6;
const PLAYER_RADIUS = 0.55;
const PLAYER_LIMIT_PADDING = 0.8;
const MAX_STEP = 0.1;

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createGameCore(levels: GameLevelConfig[]): GameCore {
  if (!levels.length) throw new Error('createGameCore requires at least one level');
  let levelIndex = 0;
  let config: GameLevelConfig = levels[0];
  let status: GameStatus = 'idle';
  let elapsed = 0;
  let progress = 0;
  let timeLeft = config.timeLimit;
  let message = '';
  let playerPos: Vec2 = { x: 0, z: 0 };
  let pickups: Pickup[] = [];
  let hazards: Hazard[] = [];
  let snapshot: GameSnapshot = buildSnapshot();

  function buildSnapshot(): GameSnapshot {
    return {
      status,
      levelIndex,
      goal: config.goal,
      progress,
      target: config.targetCount,
      timeLeft: Math.max(0, timeLeft),
      message,
    };
  }

  function buildWorld(): void {
    const random = mulberry32(1013 + levelIndex * 7919);
    pickups = [];
    hazards = [];
    if (config.goal === 'collect' || config.goal === 'reach') {
      for (let i = 0; i < config.targetCount; i += 1) {
        const angle = random() * Math.PI * 2 + i * 1.7;
        const radius = config.spawnRadius * (0.35 + 0.58 * random());
        pickups.push({
          id: i,
          x: Math.cos(angle) * radius,
          z: Math.sin(angle) * radius,
          active: config.goal === 'collect' || i === 0,
          collected: false,
        });
      }
    } else {
      const count = Math.max(3, Math.round(config.spawnRadius / 2.2));
      for (let i = 0; i < count; i += 1) {
        const orbitRadius = 2.4 + random() * Math.max(1, config.spawnRadius * 0.7);
        const direction = i % 2 === 0 ? 1 : -1;
        hazards.push({
          id: i,
          x: 0,
          z: 0,
          radius: 0.55 + random() * 0.3,
          angle: random() * Math.PI * 2,
          orbitRadius,
          speed: direction * (1.1 + random() * 0.9) * (0.85 + levelIndex * 0.1),
        });
      }
      for (const hazard of hazards) {
        hazard.x = Math.cos(hazard.angle) * hazard.orbitRadius;
        hazard.z = Math.sin(hazard.angle) * hazard.orbitRadius;
      }
    }
  }

  function start(index: number): GameSnapshot {
    levelIndex = Math.max(0, Math.min(levels.length - 1, index));
    config = levels[levelIndex];
    status = 'playing';
    elapsed = 0;
    progress = 0;
    timeLeft = config.timeLimit;
    message = '';
    playerPos = { x: 0, z: 0 };
    buildWorld();
    snapshot = buildSnapshot();
    return snapshot;
  }

  function stop(): void {
    status = 'idle';
    message = '';
    snapshot = buildSnapshot();
  }

  function update(dt: number, input: InputState): GameSnapshot {
    if (status !== 'playing') return snapshot;
    const step = Math.max(0, Math.min(dt, MAX_STEP));
    elapsed += step;

    // 1. 玩家移动（斜向归一化 + 圆形场地边界约束）
    let dx = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    let dz = (input.down ? 1 : 0) - (input.up ? 1 : 0);
    const length = Math.hypot(dx, dz);
    if (length > 0) {
      dx /= length;
      dz /= length;
      playerPos.x += dx * config.playerSpeed * step;
      playerPos.z += dz * config.playerSpeed * step;
    }
    const moveLimit = Math.max(1, config.spawnRadius - PLAYER_LIMIT_PADDING);
    const distance = Math.hypot(playerPos.x, playerPos.z);
    if (distance > moveLimit) {
      playerPos.x = (playerPos.x / distance) * moveLimit;
      playerPos.z = (playerPos.z / distance) * moveLimit;
    }

    // 2. 危险体沿圆形轨道巡逻
    for (const hazard of hazards) {
      hazard.angle += hazard.speed * step;
      hazard.x = Math.cos(hazard.angle) * hazard.orbitRadius;
      hazard.z = Math.sin(hazard.angle) * hazard.orbitRadius;
    }

    // 3. 目标进度与失败条件
    if (config.goal === 'collect') {
      for (const pickup of pickups) {
        if (pickup.collected) continue;
        if (Math.hypot(pickup.x - playerPos.x, pickup.z - playerPos.z) <= PICKUP_RADIUS) {
          pickup.collected = true;
          progress += 1;
        }
      }
    } else if (config.goal === 'reach') {
      const current = pickups[progress];
      if (current && !current.collected && Math.hypot(current.x - playerPos.x, current.z - playerPos.z) <= REACH_RADIUS) {
        current.collected = true;
        current.active = false;
        progress += 1;
        const next = pickups[progress];
        if (next) next.active = true;
      }
    } else {
      progress = Math.min(config.targetCount, elapsed);
      for (const hazard of hazards) {
        if (Math.hypot(hazard.x - playerPos.x, hazard.z - playerPos.z) < hazard.radius + PLAYER_RADIUS) {
          status = 'lost';
          message = '被危险体击中';
          snapshot = buildSnapshot();
          return snapshot;
        }
      }
    }

    // 4. 计时与胜负结算
    if (config.timeLimit > 0) timeLeft = Math.max(0, config.timeLimit - elapsed);
    const reached = config.goal === 'survive' ? elapsed >= config.targetCount : progress >= config.targetCount;
    if (reached) {
      if (config.goal === 'survive') progress = config.targetCount;
      status = 'won';
      message = '通关成功！奖励：' + config.reward;
    } else if (config.timeLimit > 0 && timeLeft <= 0) {
      status = 'lost';
      message = '时间耗尽';
    }

    snapshot = buildSnapshot();
    return snapshot;
  }

  return {
    start,
    stop,
    update,
    snapshot: () => snapshot,
    readPickups: () => pickups,
    readHazards: () => hazards,
    getConfig: () => config,
    getPlayer: () => playerPos,
  };
}
`;
}
