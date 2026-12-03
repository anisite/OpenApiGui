<script setup lang="ts">
import { nextTick, onBeforeUnmount, ref, watch } from 'vue';

export interface SplitItem {
  label: string;
  /** Précision affichée sous le libellé. */
  hint?: string;
  onSelect: () => void;
}

/**
 * Bouton scindé : l'action principale d'un clic, et une flèche qui ouvre un menu d'actions voisines.
 * Clavier : flèche bas sur la flèche ouvre le menu ; flèches haut/bas, début/fin déplacent ; Échap ferme ; Tab quitte.
 */
const props = withDefaults(defineProps<{
  label: string;
  /** Nom accessible de la flèche (et du menu). */
  menuLabel: string;
  items: SplitItem[];
  disabled?: boolean;
  /** Classe ajoutée au bouton principal (pour que l'appelant puisse le cibler ou le styler). */
  mainClass?: string;
  /** Raccourci affiché dans l'infobulle du bouton principal (« Ctrl+Entrée »). L'appelant l'implémente. */
  shortcut?: string;
  /** Raccourci annoncé aux technologies d'assistance (aria-keyshortcuts : « Control+Enter »). */
  keyshortcuts?: string;
}>(), { mainClass: '' });
const emit = defineEmits<{ main: [] }>();

const open = ref(false);
const root = ref<HTMLElement | null>(null);
const caret = ref<HTMLButtonElement | null>(null);
const menu = ref<HTMLElement | null>(null);
const menuId = `oag-menu-${Math.random().toString(36).slice(2, 8)}`;

const menuItems = () => Array.from(menu.value?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? []);

/** Recale le menu pour qu'il reste entièrement dans la fenêtre (le bouton peut être près d'un bord, surtout en écran étroit). */
function place() {
  const el = menu.value;
  if (!el) return;
  el.style.transform = '';
  const r = el.getBoundingClientRect();
  const margin = 8;
  let dx = 0;
  if (r.left < margin) dx = margin - r.left;
  else if (r.right > window.innerWidth - margin) dx = window.innerWidth - margin - r.right;
  if (dx) el.style.transform = `translateX(${Math.round(dx)}px)`;
}

async function show(focusFirst: boolean) {
  open.value = true;
  await nextTick();
  place();
  if (focusFirst) menuItems()[0]?.focus();
}

function hide(returnFocus: boolean) {
  open.value = false;
  if (returnFocus) caret.value?.focus();
}

function onCaretKey(e: KeyboardEvent) {
  if (e.key === 'ArrowDown') {
    e.preventDefault();
    void show(true);
  }
}

function onMenuKey(e: KeyboardEvent) {
  const list = menuItems();
  const i = list.indexOf(document.activeElement as HTMLButtonElement);
  const go = (n: number) => { e.preventDefault(); list[(n + list.length) % list.length]?.focus(); };
  if (e.key === 'ArrowDown') go(i + 1);
  else if (e.key === 'ArrowUp') go(i - 1);
  else if (e.key === 'Home') go(0);
  else if (e.key === 'End') go(list.length - 1);
  else if (e.key === 'Escape') { e.preventDefault(); hide(true); }
  else if (e.key === 'Tab') hide(false);
}

function select(item: SplitItem) {
  hide(true);
  item.onSelect();
}

// Un clic ailleurs ferme le menu (sans voler le focus à ce qui vient d'être cliqué).
function onOutside(e: PointerEvent) {
  if (open.value && root.value && !root.value.contains(e.target as Node)) hide(false);
}
watch(open, (v) => {
  if (v) document.addEventListener('pointerdown', onOutside);
  else document.removeEventListener('pointerdown', onOutside);
});
onBeforeUnmount(() => document.removeEventListener('pointerdown', onOutside));
</script>

<template>
  <div ref="root" class="oag-split">
    <!-- Le contenu du bouton principal peut être remplacé (une icône, par exemple) : `label` reste son nom accessible et son infobulle. -->
    <button
      type="button" :class="['oag-btn', 'oag-btn-primary', 'oag-split-main', props.mainClass]"
      :aria-label="$slots.main ? label : undefined" :aria-keyshortcuts="keyshortcuts"
      :title="$slots.main ? (shortcut ? `${label} (${shortcut})` : label) : undefined"
      :disabled="disabled" @click="emit('main')"
    >
      <slot name="main">{{ label }}</slot>
    </button>
    <button
      ref="caret" type="button" class="oag-btn oag-btn-primary oag-split-caret"
      aria-haspopup="menu" :aria-expanded="open" :aria-controls="menuId" :aria-label="menuLabel"
      @click="open ? hide(false) : show(false)" @keydown="onCaretKey"
    >
      <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true" focusable="false">
        <path d="M2 4.2 6 8l4-3.8" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
      </svg>
    </button>
    <div v-if="open" :id="menuId" ref="menu" class="oag-menu" role="menu" :aria-label="menuLabel" @keydown="onMenuKey">
      <button v-for="it in items" :key="it.label" type="button" role="menuitem" class="oag-menu-item" @click="select(it)">
        <span>{{ it.label }}</span>
        <span v-if="it.hint" class="oag-muted">{{ it.hint }}</span>
      </button>
    </div>
  </div>
</template>
