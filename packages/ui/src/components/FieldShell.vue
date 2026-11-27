<script setup lang="ts">
/** Cadre d'un champ : nom, type, requis/optionnel, puis erreur ou aide. */
defineProps<{
  name: string;
  typeText: string;
  required: boolean;
  error?: string;
  hint?: string;
  /** Sans en-tête (racine, éléments de liste, variante d'union). */
  bare?: boolean;
}>();
</script>

<template>
  <div v-if="bare" class="oag-field oag-field-bare">
    <slot />
    <div v-if="error" class="oag-error" role="alert">{{ error }}</div>
  </div>
  <div v-else class="oag-field">
    <div class="oag-field-head">
      <span class="oag-field-name">{{ name }}</span>
      <span class="oag-field-type">{{ typeText }}</span>
      <span class="oag-grow" />
      <slot name="actions" />
      <span v-if="required" class="oag-badge oag-badge-required">requis</span>
      <span v-else class="oag-optional">optionnel</span>
    </div>
    <slot />
    <div v-if="error" class="oag-error" role="alert">{{ error }}</div>
    <div v-else-if="hint" class="oag-hint">{{ hint }}</div>
  </div>
</template>
