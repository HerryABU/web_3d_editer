export function vueDemoAppFile(): string {
  return `<script setup lang="ts">
import { ref } from 'vue';
import { PAGES, PROJECT } from './content';
import BlockView from './blocks/BlockView.vue';

const page = PAGES[0];
const replay = ref(0);
const hint = ref('');

function act(action: string, targetPageId?: string) {
  if (action === 'restart') {
    replay.value += 1;
    hint.value = '演示已重新播放';
  } else if (action === 'next' || action === 'prev' || action === 'jump') {
    const target = PAGES.find((p) => p.id === targetPageId) || PAGES[PAGES.length - 1];
    if (target) hint.value = '已定位到：' + target.title;
  }
}
</script>

<template>
  <div class="demo-shell">
    <section class="demo-hero" :key="replay">
      <p class="demo-brand">{{ PROJECT.name }}</p>
      <h1>{{ page.title }}</h1>
      <p v-if="page.subtitle" class="subtitle">{{ page.subtitle }}</p>
      <BlockView :blocks="page.blocks" @action="act" />
      <p v-if="hint" class="demo-hint">{{ hint }}</p>
    </section>
    <div class="demo-corner">3D DEMO · {{ PROJECT.framework.toUpperCase() }}</div>
  </div>
</template>
`;
}
