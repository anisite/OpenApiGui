<script setup lang="ts">
import { computed, ref } from 'vue';
import { t } from '../i18n';
import type { ApiSpec, Operation } from '../types';
import MethodBadge from './MethodBadge.vue';

const props = defineProps<{ spec: ApiSpec; activeId: string | null }>();
const emit = defineEmits<{ select: [op: Operation] }>();

const filter = ref('');
const closed = ref(new Set<string>());

const groups = computed(() => {
  const q = filter.value.trim().toLowerCase();
  const match = (o: Operation) => !q || `${o.method} ${o.path} ${o.summary ?? ''} ${o.operationId ?? ''}`.toLowerCase().includes(q);
  const byTag = new Map<string, Operation[]>();
  for (const tag of props.spec.tags) byTag.set(tag.name, []); // respecte l'ordre déclaré dans le spec
  for (const o of props.spec.operations) {
    if (!byTag.has(o.tag)) byTag.set(o.tag, []);
    if (match(o)) byTag.get(o.tag)!.push(o);
  }
  return Array.from(byTag.entries()).filter(([, ops]) => ops.length > 0);
});

const isOpen = (tag: string) => filter.value.trim() !== '' || !closed.value.has(tag);
function toggle(tag: string) {
  const next = new Set(closed.value);
  if (next.has(tag)) next.delete(tag); else next.add(tag);
  closed.value = next;
}
</script>

<template>
  <nav class="oag-sidebar" :aria-label="t('nav.aria')">
    <input v-model="filter" class="oag-input" type="search" :placeholder="t('nav.search')" :aria-label="t('nav.search')">
    <div v-if="!groups.length" class="oag-hint">{{ t('nav.none') }}</div>
    <div v-for="[tag, ops] in groups" :key="tag" class="oag-group-nav">
      <button type="button" class="oag-tag" :aria-expanded="isOpen(tag)" @click="toggle(tag)">
        <span>{{ tag }}</span><span>{{ ops.length }}</span>
      </button>
      <template v-if="isOpen(tag)">
        <button
          v-for="o in ops" :key="o.id" type="button" class="oag-op" :aria-current="o.id === activeId"
          :title="o.summary" @click="emit('select', o)"
        >
          <MethodBadge :method="o.method" />
          <span :class="['oag-op-path', { 'oag-deprecated': o.deprecated }]">{{ o.path }}</span>
        </button>
      </template>
    </div>
  </nav>
</template>
