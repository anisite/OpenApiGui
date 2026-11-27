<script setup lang="ts">
import { computed } from 'vue';

const props = defineProps<{ method: string }>();
const KNOWN = new Set(['get', 'post', 'put', 'patch', 'delete', 'head', 'options', 'trace', 'query']);
const m = computed(() => props.method.toLowerCase());
const cls = computed(() => `oag-method oag-method-${KNOWN.has(m.value) ? m.value : 'other'}`);
const label = computed(() => (m.value === 'delete' ? 'DEL' : props.method.toUpperCase()));
</script>

<template>
  <span :class="cls">{{ label }}</span>
</template>
