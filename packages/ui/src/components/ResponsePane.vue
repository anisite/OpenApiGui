<script setup lang="ts">
import { computed, ref } from 'vue';
import { formatSize } from '../http';
import type { ResponseData } from '../http';

const props = defineProps<{ res?: ResponseData; busy: boolean }>();

const tab = ref<'body' | 'headers'>('body');
const copied = ref(false);

const bodyText = computed(() => {
  const r = props.res;
  if (!r) return '';
  return r.json !== undefined ? JSON.stringify(r.json, null, 2) : r.text ?? '';
});

const statusClass = computed(() => {
  const s = props.res?.status ?? 0;
  if (s >= 500) return 'oag-status-5xx';
  if (s >= 400) return 'oag-status-4xx';
  if (s >= 300) return 'oag-status-3xx';
  if (s >= 200) return 'oag-status-2xx';
  return 'oag-status-err';
});

async function copy() {
  try {
    await navigator.clipboard.writeText(bodyText.value);
    copied.value = true;
    setTimeout(() => (copied.value = false), 1500);
  } catch { /* presse-papiers indisponible */ }
}
</script>

<template>
  <section class="oag-card oag-nopad" aria-label="Réponse" :aria-busy="busy">
    <div class="oag-card-head">
      <h2 class="oag-title">Réponse</h2>
      <span v-if="busy" class="oag-muted">Envoi en cours…</span>
      <template v-else-if="res">
        <span v-if="res.error" class="oag-status oag-status-err">Échec réseau</span>
        <template v-else>
          <span :class="['oag-status', statusClass]">{{ res.status }} {{ res.statusText }}</span>
          <span class="oag-muted">{{ res.ms }} ms · {{ formatSize(res.size) }}<template v-if="res.contentType"> · {{ res.contentType.split(';')[0] }}</template></span>
        </template>
      </template>
      <span class="oag-grow" />
      <div v-if="res && !res.error" class="oag-tabs" role="tablist">
        <button type="button" role="tab" class="oag-tab" :aria-selected="tab === 'body'" @click="tab = 'body'">Corps</button>
        <button type="button" role="tab" class="oag-tab" :aria-selected="tab === 'headers'" @click="tab = 'headers'">En-têtes ({{ res.headers.length }})</button>
      </div>
    </div>

    <div v-if="!res && !busy" class="oag-empty">Aucune réponse pour l'instant. Clique sur « Envoyer ».</div>
    <div v-else-if="res?.error" class="oag-error oag-pad" role="alert">{{ res.error }}</div>
    <template v-else-if="res && tab === 'body'">
      <div v-if="res.blobUrl" class="oag-pad">
        Contenu binaire ({{ res.contentType }}). <a :href="res.blobUrl" download>Télécharger</a>
      </div>
      <div v-else-if="res.size === 0" class="oag-empty">Réponse sans corps.</div>
      <template v-else>
        <pre class="oag-pre">{{ bodyText }}</pre>
        <div class="oag-card-foot"><button type="button" class="oag-link" @click="copy">{{ copied ? 'Copié' : 'Copier le corps' }}</button></div>
      </template>
    </template>
    <dl v-else-if="res" class="oag-headers oag-mono">
      <div v-for="(h, i) in res.headers" :key="i"><dt>{{ h[0] }}</dt><dd>{{ h[1] }}</dd></div>
    </dl>
  </section>
</template>
