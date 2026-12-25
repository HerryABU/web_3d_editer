export function vueDocumentAppFile(): string {
  return `<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { PAGES, PROJECT } from './content';
import BlockView from './blocks/BlockView.vue';

type ViewMode = 'slide' | 'doc';

const index = ref(0);
const view = ref<ViewMode>('slide');
const page = computed(() => PAGES[index.value] || PAGES[0]);
const counter = computed(() => String(index.value + 1).padStart(2, '0') + ' / ' + String(PAGES.length).padStart(2, '0'));

function go(target: number, scroll = false) {
  const clamped = Math.max(0, Math.min(PAGES.length - 1, target));
  index.value = clamped;
  if (scroll) {
    const el = document.getElementById('page-' + PAGES[clamped].id);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}

function act(action: string, targetPageId?: string) {
  if (action === 'next') go(index.value + 1, view.value === 'doc');
  else if (action === 'prev') go(index.value - 1, view.value === 'doc');
  else if (action === 'restart') {
    go(0, view.value === 'doc');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  } else if (action === 'jump' && targetPageId) {
    const found = PAGES.findIndex((p) => p.id === targetPageId);
    if (found >= 0) go(found, view.value === 'doc');
  }
}

function onKey(event: KeyboardEvent) {
  if (view.value !== 'slide') return;
  if (event.key === 'ArrowRight' || event.key === 'PageDown') go(index.value + 1);
  if (event.key === 'ArrowLeft' || event.key === 'PageUp') go(index.value - 1);
}

watch(view, (next) => {
  if (next !== 'doc') return;
  const el = document.getElementById('page-' + PAGES[index.value].id);
  if (el) el.scrollIntoView({ block: 'start' });
});

onMounted(() => window.addEventListener('keydown', onKey));
onBeforeUnmount(() => window.removeEventListener('keydown', onKey));
</script>

<template>
  <div class="doc-root">
    <header class="doc-header">
      <span class="doc-brand">{{ PROJECT.name }}</span>
      <span class="doc-counter">{{ counter }}</span>
      <div class="doc-switch">
        <button :class="{ active: view === 'slide' }" @click="view = 'slide'">幻灯片</button>
        <button :class="{ active: view === 'doc' }" @click="view = 'doc'">文档</button>
      </div>
    </header>

    <main v-if="view === 'slide'" class="slide-stage">
      <article class="slide-sheet" :key="page.id">
        <p class="eyebrow">SLIDE {{ String(index + 1).padStart(2, '0') }}</p>
        <h1>{{ page.title }}</h1>
        <p v-if="page.subtitle" class="subtitle">{{ page.subtitle }}</p>
        <BlockView :blocks="page.blocks" @action="act" />
      </article>
      <div class="slide-controls">
        <button :disabled="index === 0" @click="go(index - 1)">← 上一页</button>
        <div class="slide-dots">
          <i v-for="(item, i) in PAGES" :key="item.id" :class="{ active: i === index }"></i>
        </div>
        <button :disabled="index === PAGES.length - 1" @click="go(index + 1)">下一页 →</button>
      </div>
    </main>

    <main v-else class="doc-layout">
      <aside class="doc-outline">
        <a
          v-for="(item, i) in PAGES"
          :key="item.id"
          :href="'#page-' + item.id"
          @click.prevent="go(i, true)"
        >
          {{ item.title }}
        </a>
      </aside>
      <article class="doc-paper">
        <section v-for="(item, i) in PAGES" :key="item.id" class="doc-section" :id="'page-' + item.id">
          <p class="eyebrow">DOC {{ String(i + 1).padStart(2, '0') }}</p>
          <h1>{{ item.title }}</h1>
          <p v-if="item.subtitle" class="subtitle">{{ item.subtitle }}</p>
          <BlockView :blocks="item.blocks" @action="act" />
        </section>
      </article>
    </main>
  </div>
</template>
`;
}
