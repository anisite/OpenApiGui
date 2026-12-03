<script setup lang="ts">
import type { GuiConfig } from '../config';
import LangSwitch from './LangSwitch.vue';
import ModeSwitch from './ModeSwitch.vue';

/** Réglages d'affichage de l'utilisateur : langue et mode de couleur. Le serveur peut en imposer un (il disparaît alors). */
defineProps<{ cfg: GuiConfig }>();
</script>

<template>
  <div v-if="!cfg.langLocked || !cfg.modeLocked" class="oag-switches">
    <ModeSwitch v-if="!cfg.modeLocked" />
    <LangSwitch v-if="!cfg.langLocked" />
  </div>
</template>
