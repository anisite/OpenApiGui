<script setup lang="ts">
/**
 * Choix exclusif sous forme de boutons. Cliquer sur le choix actif le désélectionne,
 * sauf si le champ est obligatoire (allowClear = false) : on ne vide pas une valeur requise d'un clic.
 */
const props = withDefaults(defineProps<{
  options: { label: string; value: string }[];
  modelValue: string | undefined;
  label: string;
  allowClear?: boolean;
}>(), { allowClear: true });
const emit = defineEmits<{ 'update:modelValue': [value: string | undefined] }>();
</script>

<template>
  <div role="group" :aria-label="label" class="oag-seg">
    <button
      v-for="o in options" :key="o.value" type="button" class="oag-seg-btn"
      :aria-pressed="o.value === modelValue"
      @click="emit('update:modelValue', o.value === modelValue && props.allowClear ? undefined : o.value)"
    >
      {{ o.label }}
    </button>
  </div>
</template>
