export function vueProjectAppFile(): string {
  return `<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { PAGES, PROJECT } from './content';
import BlockView from './blocks/BlockView.vue';

const index = ref(0);
const page = computed(() => PAGES[index.value] || PAGES[0]);
const counter = computed(() => String(index.value + 1).padStart(2, '0') + ' / ' + String(PAGES.length).padStart(2, '0'));

function go(target: number) {
  index.value = Math.max(0, Math.min(PAGES.length - 1, target));
}

function act(action: string, targetPageId?: string) {
  if (action === 'next') go(index.value + 1);
  else if (action === 'prev') go(index.value - 1);
  else if (action === 'restart') go(0);
  else if (action === 'jump' && targetPageId) {
    const found = PAGES.findIndex((p) => p.id === targetPageId);
    if (found >= 0) go(found);
  }
}

function onKey(event: KeyboardEvent) {
  if (event.key === 'ArrowRight') go(index.value + 1);
  if (event.key === 'ArrowLeft') go(index.value - 1);
}

onMounted(() => window.addEventListener('keydown', onKey));
onBeforeUnmount(() => window.removeEventListener('keydown', onKey));
</script>

<template>
  <div class="project-shell">
    <header class="project-nav">
      <span class="project-brand">{{ PROJECT.name }}</span>
      <nav class="project-tabs">
        <button
          v-for="(item, i) in PAGES"
          :key="item.id"
          :class="{ active: i === index }"
          @click="go(i)"
        >
          {{ item.title }}
        </button>
      </nav>
    </header>
    <main class="project-stage">
      <article class="project-card" :key="page.id">
        <p class="eyebrow">{{ counter }}</p>
        <h1>{{ page.title }}</h1>
        <p v-if="page.subtitle" class="subtitle">{{ page.subtitle }}</p>
        <BlockView :blocks="page.blocks" @action="act" />
      </article>
    </main>
    <footer class="project-pager">
      <button :disabled="index === 0" @click="go(index - 1)">上一页</button>
      <span>{{ page.title }}</span>
      <button :disabled="index === PAGES.length - 1" @click="go(index + 1)">下一页</button>
    </footer>
  </div>
</template>
`;
}
