import type { ProjectFile } from '../../../types.ts';

export function vueGameAppFile(): string {
  return `<script setup lang="ts">
import { ref } from 'vue';
import { PAGES, GOAL_LABEL, goalText, PROJECT } from './content';
import { ENTRY_LEVEL_INDEX } from './game/entry';
import GameStage from './game/GameStage.vue';

const levels = PAGES.filter((item) => item.kind === 'level');
const active = ref<number | null>(null);
const runId = ref(0);
const entryIndex = ENTRY_LEVEL_INDEX;

function startEntry() {
  launch(entryIndex);
}

function launch(index: number) {
  runId.value += 1;
  active.value = index;
}

function back() {
  active.value = null;
}

function retry() {
  runId.value += 1;
}

function nextLevel() {
  if (active.value === null) return;
  runId.value += 1;
  active.value = Math.min(levels.length - 1, active.value + 1);
}

function hasNext(index: number) {
  return index + 1 < levels.length;
}
</script>

<template>
  <GameStage
    v-if="active !== null"
    :key="active + ':' + runId"
    :level-index="active"
    :has-next="hasNext(active)"
    @exit="back"
    @retry="retry"
    @next="nextLevel"
  />
  <div v-else class="game-root">
    <div class="game-overlay">
      <section class="game-panel">
        <p class="game-kicker">GAME MODE · {{ PROJECT.framework.toUpperCase() }}</p>
        <h1>{{ PROJECT.name }}</h1>
        <p class="game-lead">已定义游戏入口：从入口关卡开始挑战，也可以任选一关。WASD / 方向键移动，完成每关目标即可通关。</p>
        <button class="level-launch primary game-start-entry" :data-entry-level="entryIndex" @click="startEntry">▶ 从入口关卡开始</button>
        <div class="level-grid">
          <button v-for="(page, index) in levels" :key="page.id" class="level-card" @click="launch(index)">
            <span class="level-index">
              LEVEL {{ String(index + 1).padStart(2, '0') }}
              <span v-if="index === entryIndex" class="level-entry">入口</span>
            </span>
            <div class="level-title">{{ page.title }}</div>
            <div class="level-meta">{{ page.subtitle }}</div>
            <span v-if="page.level" class="level-goal">{{ GOAL_LABEL[page.level.goal] }} · {{ goalText(page.level) }}</span>
            <div v-if="page.level && page.level.timeLimit > 0" class="level-meta">限时 {{ page.level.timeLimit }}s · 奖励：{{ page.level.reward }}</div>
          </button>
        </div>
      </section>
    </div>
  </div>
</template>
`;
}

export function vueGameStageFile(): string {
  return `<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { PAGES, GOAL_LABEL, goalText } from '../content';
import { createGame, type GameHandle } from './runtime';
import type { GameSnapshot } from './core';

const props = defineProps<{ levelIndex: number; hasNext: boolean }>();
const emit = defineEmits<{ (event: 'exit'): void; (event: 'retry'): void; (event: 'next'): void }>();

const levels = PAGES.filter((item) => item.kind === 'level');
const canvasRef = ref<HTMLCanvasElement | null>(null);
const snapshot = ref<GameSnapshot | null>(null);
let game: GameHandle | null = null;

const page = computed(() => levels[props.levelIndex] || levels[0]);
const level = computed(() => page.value.level);
const status = computed(() => (snapshot.value ? snapshot.value.status : 'playing'));
const target = computed(() => (level.value ? level.value.targetCount : 1));
const progress = computed(() => (snapshot.value ? snapshot.value.progress : 0));
const percent = computed(() => Math.max(0, Math.min(100, Math.round((progress.value / target.value) * 100))));
const timeText = computed(() => {
  if (!level.value) return '—';
  if (level.value.timeLimit <= 0) return '不限时';
  const left = snapshot.value ? Math.max(0, snapshot.value.timeLeft) : level.value.timeLimit;
  return left.toFixed(1) + 's';
});
const progressText = computed(() => {
  if (level.value && level.value.goal === 'survive') return Math.floor(progress.value) + ' / ' + target.value + 's';
  return progress.value + ' / ' + target.value;
});
const finished = computed(() => status.value === 'won' || status.value === 'lost');

onMounted(() => {
  if (!canvasRef.value) return;
  game = createGame(canvasRef.value, {
    onUpdate: (next) => {
      snapshot.value = next;
    },
  });
  game.startLevel(props.levelIndex);
});

onBeforeUnmount(() => {
  if (game) {
    game.dispose();
    game = null;
  }
});
</script>

<template>
  <div class="game-root">
    <canvas ref="canvasRef" class="game-canvas"></canvas>
    <div class="game-hud">
      <div class="game-hud-top">
        <div>
          <span class="game-badge">
            LEVEL {{ String(levelIndex + 1).padStart(2, '0') }} / {{ String(levels.length).padStart(2, '0') }} · {{ level ? GOAL_LABEL[level.goal] : '' }}
          </span>
          <h1 class="game-title">{{ page.title }}</h1>
          <p class="game-subtitle">{{ level ? goalText(level) : '' }}</p>
        </div>
        <div class="game-stats">
          <div class="game-stat"><span>进度</span><strong>{{ progressText }}</strong></div>
          <div class="game-stat"><span>剩余时间</span><strong>{{ timeText }}</strong></div>
        </div>
      </div>
      <div>
        <div class="game-meter"><i :style="{ width: percent + '%' }"></i></div>
        <div class="game-controls" style="margin-top: 12px">
          <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd><span>或方向键移动</span>
        </div>
      </div>
    </div>
    <div v-if="finished" class="game-overlay">
      <section class="game-panel game-result">
        <h2>{{ status === 'won' ? '关卡完成' : '挑战失败' }}</h2>
        <p>{{ snapshot ? snapshot.message : '' }}</p>
        <div class="game-actions">
          <button v-if="status === 'won' && hasNext" class="primary" @click="emit('next')">下一关</button>
          <button v-if="status === 'lost'" class="primary" @click="emit('retry')">重试</button>
          <button @click="emit('exit')">返回关卡选择</button>
        </div>
      </section>
    </div>
  </div>
</template>
`;
}

export function vueGameFiles(): ProjectFile[] {
  return [
    { path: 'src/App.vue', content: vueGameAppFile() },
    { path: 'src/game/GameStage.vue', content: vueGameStageFile() },
  ];
}
