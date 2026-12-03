<script setup lang="ts">
import { computed } from 'vue';
import { t } from '../i18n';
import { MODES, applyMode, mode } from '../mode';

/** Un seul bouton (la barre d'outils est étroite) : chaque clic passe au mode suivant, l'état courant est dans son nom accessible. */
const name = computed(() => t(`mode.${mode.value}`));
const label = computed(() => t('mode.switch', { mode: name.value }));
const next = () => applyMode(MODES[(MODES.indexOf(mode.value) + 1) % MODES.length]!);
</script>

<template>
  <button type="button" class="oag-btn oag-mode" :title="label" :aria-label="label" data-testid="mode-switch" :data-mode="mode" @click="next">
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">
      <!-- clair : soleil -->
      <template v-if="mode === 'light'">
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
      </template>
      <!-- sombre : lune -->
      <path v-else-if="mode === 'dark'" d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" />
      <!-- automatique : disque coupé en deux (suit le système) -->
      <template v-else>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 3v18a9 9 0 0 0 0-18z" fill="currentColor" stroke="none" />
      </template>
    </svg>
  </button>
</template>
