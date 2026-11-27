<script setup lang="ts">
import { ref, watch } from 'vue';
import type { Json } from '../types';

const props = defineProps<{ modelValue: Json | undefined; name: string; invalid: boolean }>();
const emit = defineEmits<{ 'update:modelValue': [value: Json | undefined] }>();

const show = (v: Json | undefined) => (v === undefined || v === null ? '' : String(v));
const text = ref(show(props.modelValue));

// Garde le texte saisi ("1." en cours de frappe) tant qu'il correspond à la valeur reçue.
watch(() => props.modelValue, (v) => {
  const parsed = text.value.trim() === '' ? undefined : Number(text.value);
  const same = v === parsed || (typeof v === 'string' && v === text.value);
  if (!same) text.value = show(v);
});

function onInput(e: Event) {
  const t = (e.target as HTMLInputElement).value;
  text.value = t;
  if (t.trim() === '') return emit('update:modelValue', undefined);
  const n = Number(t);
  emit('update:modelValue', Number.isNaN(n) ? t : n);
}
</script>

<template>
  <input class="oag-input" type="text" inputmode="decimal" :value="text" :aria-label="name" :aria-invalid="invalid" @input="onInput">
</template>
