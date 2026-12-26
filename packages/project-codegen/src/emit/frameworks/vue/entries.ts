export function vueMainFile(useScene: boolean): string {
  const sceneImport = useScene ? "import './scene';\n" : '';
  return `import { createApp } from 'vue';
import App from './App.vue';
import './styles.css';
${sceneImport}createApp(App).mount('#app');
`;
}

export function vueBlockViewFile(): string {
  return `<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue';
import katex from 'katex';
import 'katex/dist/katex.min.css';
import type { FormulaBlock, StateTextBlock, TextBlock } from '../content';
import {
  evaluateFormula, evaluateStateText, getScope, renderTemplate, setVariable, subscribeScope, usedVariables,
} from '../dynamic';

const props = defineProps<{ blocks: TextBlock[] }>();
const emit = defineEmits<{ (event: 'action', action: string, targetPageId?: string): void }>();

const tick = ref(0);
let unsubscribe: (() => void) | null = null;
onMounted(() => { unsubscribe = subscribeScope(() => { tick.value += 1; }); });
onBeforeUnmount(() => { if (unsubscribe) unsubscribe(); });

function varNames(): string[] {
  void tick.value;
  return usedVariables(props.blocks as unknown as Array<Record<string, unknown>>);
}

function formulaHtml(block: FormulaBlock): string {
  void tick.value;
  try {
    return katex.renderToString(block.latex || block.source, { throwOnError: false, strict: false });
  } catch {
    return '';
  }
}

function formulaResult(block: FormulaBlock) {
  void tick.value;
  return evaluateFormula(block.source, block.precision);
}

function stateView(block: StateTextBlock) {
  void tick.value;
  const result = evaluateStateText(block.states);
  return { label: result.index >= 0 ? (block.states[result.index]?.label || '状态') : '状态', text: result.text, errors: result.errors };
}

function textboxText(block: TextBlock): string {
  void tick.value;
  if (block.type !== 'textbox') return '';
  return block.dynamic ? renderTemplate(block.text).text : block.text;
}

function sceneHeight(block: TextBlock): number {
  if (block.type !== 'scene3d') return 280;
  return Math.max(160, Math.min(560, block.height || 280));
}

function shapeWidth(block: TextBlock): number {
  if (block.type !== 'shape') return 100;
  return Math.max(5, Math.min(100, Number.isFinite(block.width) ? block.width : 100));
}

function shapeHeight(block: TextBlock): number {
  if (block.type !== 'shape') return 8;
  return Math.max(2, Math.min(180, Number.isFinite(block.height) ? block.height : 8));
}

function updateVariable(name: string, event: Event): void {
  const raw = (event.target as HTMLInputElement).value;
  const next = Number(raw);
  if (raw !== '' && Number.isFinite(next)) setVariable(name, next);
}
</script>

<template>
  <div class="blk-wrap">
    <div v-if="varNames().length" class="blk-vars">
      <span class="blk-vars-title">动态变量</span>
      <label v-for="name in varNames()" :key="name" class="blk-var">
        <span>{{ name }}</span>
        <input type="number" step="any" :value="getScope()[name] ?? ''" @input="updateVariable(name, $event)" />
      </label>
    </div>
    <div class="blocks">
      <template v-for="block in props.blocks" :key="block.id">
        <h2 v-if="block.type === 'heading'" :class="['blk-heading', 'level-' + block.level]">{{ block.text }}</h2>
        <p v-else-if="block.type === 'paragraph'" class="blk-paragraph">{{ block.text }}</p>
        <div v-else-if="block.type === 'textbox'" class="blk-textbox">
          <strong v-if="block.title">{{ block.title }}</strong>
          <p>{{ textboxText(block) }}</p>
        </div>
        <div v-else-if="block.type === 'shape'" :class="['blk-shape', 'blk-shape-' + block.shape, 'tone-' + block.tone, 'align-' + block.align]">
          <div class="blk-shape-piece" :style="{ width: shapeWidth(block) + '%', height: shapeHeight(block) + 'px' }">
            <span v-if="block.shape !== 'line' && block.label" class="blk-shape-label">{{ block.label }}</span>
          </div>
        </div>
        <ul v-else-if="block.type === 'bullets'" class="blk-bullets">
          <li v-for="(item, index) in block.items" :key="index">{{ item }}</li>
        </ul>
        <div v-else-if="block.type === 'callout'" :class="['blk-callout', 'tone-' + block.tone]">{{ block.text }}</div>
        <div v-else-if="block.type === 'stat'" class="blk-stat">
          <span>{{ block.label }}</span>
          <strong>{{ block.value }}</strong>
        </div>
        <button v-else-if="block.type === 'button'" class="blk-button" @click="emit('action', block.action, block.targetPageId)">
          {{ block.label }}
        </button>
        <div v-else-if="block.type === 'formula'" class="blk-formula">
          <span v-if="block.caption" class="blk-formula-caption">{{ block.caption }}</span>
          <span class="blk-formula-math" v-html="formulaHtml(block)"></span>
          <span v-if="block.showValue && formulaResult(block).display" class="blk-formula-value">= {{ formulaResult(block).display }}</span>
          <span v-if="block.showValue && formulaResult(block).error" class="blk-formula-error">{{ formulaResult(block).error }}</span>
        </div>
        <div v-else-if="block.type === 'stateText'" class="blk-state-text">
          <span class="blk-state-badge">{{ stateView(block).label }}</span>
          <span class="blk-state-output">{{ stateView(block).text }}</span>
          <span v-for="(error, index) in stateView(block).errors" :key="index" class="blk-formula-error">{{ error }}</span>
        </div>
        <div v-else-if="block.type === 'scene3d'" class="blk-scene3d" :style="{ height: sceneHeight(block) + 'px' }">
          <div class="blk-scene3d-stage">
            <div class="blk-cube">
              <span class="cube-face front"></span><span class="cube-face back"></span>
              <span class="cube-face left"></span><span class="cube-face right"></span>
              <span class="cube-face top"></span><span class="cube-face bottom"></span>
            </div>
          </div>
          <div class="blk-scene3d-meta">
            <strong>{{ block.title || '3D 演示' }}</strong>
            <span>{{ block.caption }}</span>
          </div>
        </div>
      </template>
    </div>
  </div>
</template>
`;
}
