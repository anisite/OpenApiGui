<script setup lang="ts">
import { computed } from 'vue';
import type { CaseDef } from '../types';

const props = defineProps<{ cases: CaseDef[]; activeId: string | null; dirty: boolean }>();
const emit = defineEmits<{ pick: [c: CaseDef]; reset: []; save: [] }>();

const active = computed(() => props.cases.find((c) => c.id === props.activeId));

function sourceLabel(c: CaseDef): string {
  if (c.source === 'spec') return 'Spec';
  if (c.source === 'generated') return 'Généré';
  if (c.source === 'local') return 'Brouillon local';
  return c.file ?? 'markdown';
}

function origin(c: CaseDef): string {
  if (c.source === 'spec') return 'Exemple déclaré dans le spec OpenAPI';
  if (c.source === 'generated') return 'Généré depuis le schéma';
  if (c.source === 'local') return 'Enregistré dans ce navigateur';
  return c.file ?? 'Fichier markdown';
}
</script>

<template>
  <section class="oag-card oag-cases" aria-label="Cas">
    <div class="oag-row">
      <h2 class="oag-title">Cas</h2>
      <span class="oag-muted">{{ cases.length }} pour cet endpoint · clique pour préremplir le formulaire</span>
      <span class="oag-grow" />
      <button type="button" class="oag-btn" @click="emit('save')">Enregistrer comme cas</button>
    </div>

    <div v-if="!cases.length" class="oag-hint">
      Aucun cas pour cet endpoint. Remplis le formulaire puis « Enregistrer comme cas ».
    </div>
    <div v-else class="oag-chips">
      <button
        v-for="c in cases" :key="c.id" type="button" class="oag-chip" :aria-pressed="c.id === activeId"
        @click="emit('pick', c)"
      >
        <span class="oag-chip-name">{{ c.name }}</span>
        <span class="oag-chip-meta">
          <span class="oag-badge oag-badge-source">{{ sourceLabel(c) }}</span>
          <span v-if="c.error" class="oag-badge oag-badge-error">Erreur de lecture</span>
        </span>
      </button>
    </div>

    <div v-if="active" class="oag-case-detail">
      <div><strong>{{ active.name }}</strong><template v-if="active.description"> · {{ active.description }}</template></div>
      <div class="oag-mono oag-muted">{{ origin(active) }}</div>
      <div v-if="active.error" class="oag-error" role="alert">{{ active.error }}</div>
    </div>

    <div v-if="dirty" class="oag-notice">
      Formulaire modifié.
      <button type="button" class="oag-link" @click="emit('reset')">Revenir au cas d'origine</button>
    </div>
  </section>
</template>
