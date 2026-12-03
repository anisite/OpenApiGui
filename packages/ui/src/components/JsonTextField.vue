<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { highlightJson } from '../highlight';
import { t } from '../i18n';
import type { Json } from '../types';

/** Éditeur JSON brut : schémas libres, dictionnaires, corps sans structure connue. */
const props = defineProps<{ modelValue: Json | undefined; name: string; rows?: number }>();
const emit = defineEmits<{ 'update:modelValue': [value: Json | undefined] }>();

const show = (v: Json | undefined) => (v === undefined ? '' : JSON.stringify(v, null, 2));
const text = ref(show(props.modelValue));
const invalid = ref(false); // le message est composé au rendu : il suit la langue
const html = computed(() => highlightJson(text.value));
const layer = ref<HTMLElement | null>(null);
const field = ref<HTMLTextAreaElement | null>(null);

/** Le calque coloré ne défile pas lui-même : il suit le champ. */
function follow() {
  const f = field.value;
  const l = layer.value;
  if (!f || !l) return;
  l.scrollTop = f.scrollTop;
  l.scrollLeft = f.scrollLeft;
}

/**
 * Le champ a des barres de défilement qui lui prennent de la place (15 à 17 px sous Windows, 0 quand elles se superposent au texte) ;
 * le calque, lui, n'en a pas. Sans correction il pourrait défiler de 15 px de moins que le champ en bout de texte, et le curseur
 * se décalerait du texte coloré. On réserve donc au calque la même épaisseur, pour que les deux aient la même course de défilement.
 */
function measure() {
  const f = field.value;
  const l = layer.value;
  if (!f || !l) return;
  const cs = getComputedStyle(f);
  const bx = parseFloat(cs.borderLeftWidth) + parseFloat(cs.borderRightWidth);
  const by = parseFloat(cs.borderTopWidth) + parseFloat(cs.borderBottomWidth);
  l.style.setProperty('--oag-sb-w', `${Math.max(0, f.offsetWidth - f.clientWidth - bx)}px`);
  l.style.setProperty('--oag-sb-h', `${Math.max(0, f.offsetHeight - f.clientHeight - by)}px`);
  follow();
}

// Les barres apparaissent et disparaissent avec le contenu et la taille du champ (il se redimensionne à la main).
let resizeObserver: ResizeObserver | undefined;
onMounted(() => {
  measure();
  if (field.value && typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(measure);
    resizeObserver.observe(field.value);
  }
});
onBeforeUnmount(() => resizeObserver?.disconnect());
watch(html, () => { void nextTick(measure); }, { flush: 'post' });

watch(() => props.modelValue, (v) => {
  try {
    const same = text.value.trim() === '' ? v === undefined : JSON.stringify(JSON.parse(text.value)) === JSON.stringify(v);
    if (same) return;
  } catch {
    return; // saisie en cours : on ne l'écrase pas
  }
  text.value = show(v);
  invalid.value = false;
});

function onInput(e: Event) {
  const raw = (e.target as HTMLTextAreaElement).value;
  text.value = raw;
  if (raw.trim() === '') {
    invalid.value = false;
    return emit('update:modelValue', undefined);
  }
  try {
    emit('update:modelValue', JSON.parse(raw) as Json);
    invalid.value = false;
  } catch {
    invalid.value = true;
  }
}
</script>

<template>
  <!-- Le champ reste la vraie saisie (il porte le fond, le texte y est transparent) ; le calque par-dessus, transparent aux clics et masqué
       aux lecteurs d'écran, ne fait que colorer le même texte. -->
  <div class="oag-code">
    <textarea
      ref="field" class="oag-input oag-mono oag-code-input" :rows="rows ?? 5" :value="text" spellcheck="false" wrap="off"
      :aria-label="name" :aria-invalid="invalid" @input="onInput" @scroll="follow"
    />
    <pre ref="layer" class="oag-code-layer oag-mono" aria-hidden="true" v-html="html" />
  </div>
  <div v-if="invalid" class="oag-error" role="alert">{{ t('json.invalid') }}</div>
</template>
