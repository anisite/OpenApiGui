<script setup lang="ts">
import { LANGUAGES, applyLang, lang, t } from '../i18n';
</script>

<template>
  <!-- Chaque bouton porte le nom complet de sa langue (dans cette langue) : un lecteur d'écran le prononce correctement. -->
  <div role="group" :aria-label="t('lang.label')" class="oag-seg oag-lang">
    <button
      v-for="l in LANGUAGES" :key="l.code" type="button" class="oag-seg-btn"
      :lang="l.code" :title="l.name" :aria-label="l.name" :aria-pressed="lang === l.code"
      @click="applyLang(l.code)"
    >
      {{ l.short }}
    </button>
  </div>
</template>
