<script setup lang="ts">
import { computed } from 'vue';
import { t } from '../i18n';
import type { CaseDef } from '../types';

const props = defineProps<{ cases: CaseDef[]; activeId: string | null; dirty: boolean }>();
const emit = defineEmits<{ pick: [c: CaseDef]; reset: [] }>();

const active = computed(() => props.cases.find((c) => c.id === props.activeId));

function sourceLabel(c: CaseDef): string {
  if (c.source === 'spec') return t('cases.source.spec');
  if (c.source === 'generated') return t('cases.source.generated');
  if (c.source === 'local') return t('cases.source.local');
  return c.file ?? t('cases.source.markdown');
}

function origin(c: CaseDef): string {
  if (c.source === 'spec') return t('cases.origin.spec');
  if (c.source === 'generated') return t('cases.origin.generated');
  if (c.source === 'local') return t('cases.origin.local');
  return c.file ?? t('cases.origin.file');
}

/** Message d'erreur de lecture d'un cas, dans la langue courante (il peut avoir été lu dans une autre). */
const errorText = (c: CaseDef) => (c.errorKey ? t(c.errorKey, c.errorParams) : c.error ?? '');
</script>

<template>
  <section class="oag-card oag-cases" :aria-label="t('cases.title')">
    <div class="oag-row">
      <h2 class="oag-title">{{ t('cases.title') }}</h2>
      <span class="oag-muted">{{ t('cases.summary', { count: cases.length }) }}</span>
    </div>

    <div v-if="!cases.length" class="oag-hint">
      {{ t('cases.none') }}
    </div>
    <div v-else class="oag-chips">
      <button
        v-for="c in cases" :key="c.id" type="button" class="oag-chip" :aria-pressed="c.id === activeId"
        @click="emit('pick', c)"
      >
        <span class="oag-chip-name">{{ c.name }}</span>
        <span class="oag-chip-meta">
          <span class="oag-badge oag-badge-source">{{ sourceLabel(c) }}</span>
          <span v-if="c.error" class="oag-badge oag-badge-error">{{ t('cases.readError') }}</span>
        </span>
      </button>
    </div>

    <div v-if="active" class="oag-case-detail">
      <div><strong>{{ active.name }}</strong><template v-if="active.description"> · {{ active.description }}</template></div>
      <div class="oag-mono oag-muted">{{ origin(active) }}</div>
      <div v-if="active.error" class="oag-error" role="alert">{{ errorText(active) }}</div>
    </div>

    <div v-if="dirty" class="oag-notice">
      {{ t('cases.modified') }}
      <button type="button" class="oag-link" @click="emit('reset')">{{ t('cases.revert') }}</button>
    </div>
  </section>
</template>
