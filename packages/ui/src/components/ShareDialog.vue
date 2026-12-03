<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { t } from '../i18n';
import { SHARE_LONG } from '../share';
import type { Operation } from '../types';

/** Lien de partage d'un cas : l'endpoint et le formulaire tel qu'il est, sans les identifiants. */
const props = defineProps<{ op: Operation; url: string; omitted: number }>();
const emit = defineEmits<{ close: [] }>();

const field = ref<HTMLInputElement | null>(null);
const message = ref('');
const long = props.url.length > SHARE_LONG;

onMounted(() => { field.value?.focus(); field.value?.select(); });

async function copy() {
  try {
    await navigator.clipboard.writeText(props.url);
    message.value = t('share.copied');
  } catch {
    // Pas de presse-papiers (page en http hors localhost, par exemple) : on sélectionne le lien, l'utilisateur copie lui-même.
    field.value?.focus();
    field.value?.select();
    message.value = t('share.copyFail');
  }
}
</script>

<template>
  <div class="oag-overlay" role="presentation" @mousedown.self="emit('close')" @keydown.esc="emit('close')">
    <div class="oag-dialog" role="dialog" aria-modal="true" aria-labelledby="oag-share-title">
      <h2 id="oag-share-title" class="oag-title">{{ t('share.title') }}</h2>
      <div class="oag-muted oag-mono">{{ op.method }} {{ op.path }}</div>
      <p class="oag-hint">{{ t('share.intro') }}</p>

      <label class="oag-label">{{ t('share.link') }}
        <input ref="field" class="oag-input oag-mono" type="text" readonly :value="url" @focus="field?.select()">
      </label>

      <div class="oag-hint">{{ t('share.noCredentials') }}</div>
      <div v-if="omitted" class="oag-hint">{{ t('share.omitted', { count: omitted }) }}</div>
      <div v-if="long" class="oag-notice" role="status">{{ t('share.long', { size: (url.length / 1024).toFixed(1) }) }}</div>
      <div v-if="message" class="oag-notice" role="status">{{ message }}</div>

      <div class="oag-row oag-dialog-actions">
        <span class="oag-grow" />
        <button type="button" class="oag-btn" @click="emit('close')">{{ t('share.close') }}</button>
        <button type="button" class="oag-btn oag-btn-primary" @click="copy">{{ t('share.copy') }}</button>
      </div>
    </div>
  </div>
</template>
