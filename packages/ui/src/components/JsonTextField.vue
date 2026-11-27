<script setup lang="ts">
import { ref, watch } from 'vue';
import type { Json } from '../types';

/** Éditeur JSON brut : schémas libres, dictionnaires, corps sans structure connue. */
const props = defineProps<{ modelValue: Json | undefined; name: string; rows?: number }>();
const emit = defineEmits<{ 'update:modelValue': [value: Json | undefined] }>();

const show = (v: Json | undefined) => (v === undefined ? '' : JSON.stringify(v, null, 2));
const text = ref(show(props.modelValue));
const err = ref('');

watch(() => props.modelValue, (v) => {
  try {
    const same = text.value.trim() === '' ? v === undefined : JSON.stringify(JSON.parse(text.value)) === JSON.stringify(v);
    if (same) return;
  } catch {
    return; // saisie en cours : on ne l'écrase pas
  }
  text.value = show(v);
  err.value = '';
});

function onInput(e: Event) {
  const t = (e.target as HTMLTextAreaElement).value;
  text.value = t;
  if (t.trim() === '') {
    err.value = '';
    return emit('update:modelValue', undefined);
  }
  try {
    emit('update:modelValue', JSON.parse(t) as Json);
    err.value = '';
  } catch {
    err.value = 'JSON invalide';
  }
}
</script>

<template>
  <textarea
    class="oag-input oag-mono" :rows="rows ?? 5" :value="text" spellcheck="false"
    :aria-label="name" :aria-invalid="!!err" @input="onInput"
  />
  <div v-if="err" class="oag-error" role="alert">{{ err }}</div>
</template>
