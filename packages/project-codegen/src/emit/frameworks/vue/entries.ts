export function vueMainFile(useScene: boolean): string {
  const sceneImport = useScene ? "import './scene';\n" : '';
  return `import { createApp } from 'vue';
import App from './App.vue';
import './styles.css';
${sceneImport}
createApp(App).mount('#app');
`;
}

export function vueBlockViewFile(): string {
  return `<script setup lang="ts">
import type { TextBlock } from '../content';

const props = defineProps<{ blocks: TextBlock[] }>();
const emit = defineEmits<{ (event: 'action', action: string, targetPageId?: string): void }>();
</script>

<template>
  <div class="blocks">
    <template v-for="block in props.blocks" :key="block.id">
      <h2 v-if="block.type === 'heading'" :class="['blk-heading', 'level-' + block.level]">{{ block.text }}</h2>
      <p v-else-if="block.type === 'paragraph'" class="blk-paragraph">{{ block.text }}</p>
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
    </template>
  </div>
</template>
`;
}
