<script setup lang="ts">
import { computed, ref } from 'vue';
import { caseToMarkdown } from '../cases';
import type { Draft } from '../http';
import type { Operation, Rec } from '../types';

export interface SaveRequest {
  name: string;
  description: string;
  target: 'local' | 'server';
  file: string;
}

const props = defineProps<{
  op: Operation;
  draft: Draft;
  defaultFile: string;
  canWrite: boolean;
  casesLabel?: string;
  /** Retourne un message d'erreur, ou rien si l'enregistrement a réussi. */
  save: (r: SaveRequest) => Promise<string | void>;
}>();
const emit = defineEmits<{ cancel: [] }>();

const name = ref('');
const description = ref('');
const target = ref<'local' | 'server'>(props.canWrite ? 'server' : 'local');
const file = ref(props.defaultFile);
const message = ref('');
const busy = ref(false);

const clean = (r: Rec): Rec => Object.fromEntries(Object.entries(r).filter(([, v]) => v !== ''));

const markdown = computed(() =>
  caseToMarkdown({
    name: name.value.trim() || 'Nom du cas',
    description: description.value.trim() || undefined,
    body: props.draft.body,
    path: clean(props.draft.path), query: clean(props.draft.query), headers: clean(props.draft.header)
  })
);
const validFile = computed(() => /^[a-z0-9][a-z0-9_-]*$/i.test(file.value));
const canSubmit = computed(() => !busy.value && !!name.value.trim() && (target.value === 'local' || validFile.value));

async function copy() {
  try {
    await navigator.clipboard.writeText(markdown.value);
    message.value = 'Bloc markdown copié.';
  } catch {
    message.value = 'Copie impossible ici : sélectionne le bloc ci-dessous et copie-le à la main.';
  }
}

async function submit() {
  busy.value = true;
  const err = await props.save({ name: name.value.trim(), description: description.value.trim(), target: target.value, file: file.value });
  busy.value = false;
  if (err) message.value = err;
}
</script>

<template>
  <div class="oag-overlay" role="presentation" @mousedown.self="emit('cancel')" @keydown.esc="emit('cancel')">
    <div class="oag-dialog" role="dialog" aria-modal="true" aria-labelledby="oag-save-title">
      <h2 id="oag-save-title" class="oag-title">Enregistrer comme cas</h2>
      <div class="oag-muted">{{ op.method }} {{ op.path }}</div>

      <label class="oag-label">Nom du cas
        <input v-model="name" class="oag-input" autofocus>
      </label>
      <label class="oag-label">Description (optionnelle)
        <input v-model="description" class="oag-input">
      </label>

      <fieldset class="oag-fieldset">
        <legend class="oag-label">Où l'enregistrer</legend>
        <label class="oag-radio">
          <input v-model="target" type="radio" name="oag-target" value="local">
          Brouillon dans ce navigateur
        </label>
        <label class="oag-radio">
          <input v-model="target" type="radio" name="oag-target" value="server" :disabled="!canWrite">
          Fichier markdown sur le serveur
          <span v-if="casesLabel" class="oag-mono oag-muted">({{ casesLabel }})</span>
        </label>
        <div v-if="!canWrite" class="oag-hint">L'écriture sur le serveur n'est pas activée (mode lecture seule).</div>
        <label v-if="target === 'server'" class="oag-label">Fichier
          <span class="oag-inline">
            <input v-model="file" class="oag-input" :aria-invalid="!validFile">
            <span class="oag-mono">.md</span>
          </span>
        </label>
      </fieldset>

      <div class="oag-label">Bloc markdown généré</div>
      <pre class="oag-pre oag-pre-small">{{ markdown }}</pre>

      <div v-if="message" class="oag-notice" role="status">{{ message }}</div>

      <div class="oag-row oag-dialog-actions">
        <button type="button" class="oag-btn" @click="copy">Copier le markdown</button>
        <span class="oag-grow" />
        <button type="button" class="oag-btn" @click="emit('cancel')">Annuler</button>
        <button type="button" class="oag-btn oag-btn-primary" :disabled="!canSubmit" @click="submit">Enregistrer</button>
      </div>
    </div>
  </div>
</template>
