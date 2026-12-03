<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { escapeHtml, highlightJson } from '../highlight';
import { formatSize, statusClass as statusClassOf } from '../http';
import type { ResponseData } from '../http';
import { t } from '../i18n';
import { KEY_STEP, MIN_SIDE, MIN_STACKED, clamp, layout, maxHeight, maxWidth, persistLayout, setCollapsed, toggleOrientation } from '../layout';

/** `curl` : la commande de la requête courante (formulaire tel qu'il est), pour l'onglet cURL. */
const props = defineProps<{ res?: ResponseData; busy: boolean; curl: string }>();

const tab = ref<'body' | 'headers' | 'curl'>('body');
// Une nouvelle réponse s'affiche toujours par son corps, et le panneau se déplie pour la montrer.
watch(() => props.busy, (b) => { if (b) { tab.value = 'body'; if (layout.collapsed) setCollapsed(false); } });
const copiedCurl = ref(false);
async function copyCurl() {
  try {
    await navigator.clipboard.writeText(props.curl);
    copiedCurl.value = true;
    setTimeout(() => (copiedCurl.value = false), 1500);
  } catch { /* presse-papiers indisponible : la commande reste sélectionnable */ }
}
const copied = ref(false);

const bodyText = computed(() => {
  const r = props.res;
  if (!r) return '';
  return r.json !== undefined ? JSON.stringify(r.json, null, 2) : r.text ?? '';
});

// Seul un corps JSON est coloré ; un autre texte est affiché tel quel (échappé).
const bodyHtml = computed(() => (props.res?.json !== undefined ? highlightJson(bodyText.value) : escapeHtml(bodyText.value)));

const statusClass = computed(() => statusClassOf(props.res?.status ?? 0));
const hasBodyText = computed(() => !!props.res && !props.res.error && !props.res.blobUrl && props.res.size > 0);

async function copy() {
  try {
    await navigator.clipboard.writeText(bodyText.value);
    copied.value = true;
    setTimeout(() => (copied.value = false), 1500);
  } catch { /* presse-papiers indisponible */ }
}

/* ------------------- séparateur déplaçable (clavier et souris) ------------------- */
const side = computed(() => layout.orientation === 'side');
const root = ref<HTMLElement | null>(null);

const barHeight = () => document.querySelector('.oag-reqline')?.getBoundingClientRect().height ?? 64;
const mainWidth = () => root.value?.closest('.oag-main')?.getBoundingClientRect().width ?? window.innerWidth;
const bounds = () => (side.value ? [MIN_SIDE, maxWidth(mainWidth())] : [MIN_STACKED, maxHeight(window.innerHeight, barHeight())]) as [number, number];
const size = computed({
  get: () => (side.value ? layout.width : layout.height),
  set: (v: number) => {
    const [lo, hi] = bounds();
    if (side.value) layout.width = clamp(v, lo, hi); else layout.height = clamp(v, lo, hi);
  }
});
/** Position du séparateur en pourcentage de sa plage, pour les lecteurs d'écran. */
const percent = computed(() => {
  const [lo, hi] = bounds();
  return Math.round(((clamp(size.value, lo, hi) - lo) / Math.max(1, hi - lo)) * 100);
});

let drag: { start: number; startSize: number; id: number } | undefined;
function onDown(e: PointerEvent) {
  if (layout.collapsed || e.button !== 0) return;
  const rect = root.value?.getBoundingClientRect();
  if (!rect) return;
  e.preventDefault();
  (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  drag = { start: side.value ? e.clientX : e.clientY, startSize: side.value ? rect.width : rect.height, id: e.pointerId };
  document.documentElement.setAttribute('data-oag-resizing', '');
}
function onMove(e: PointerEvent) {
  if (!drag || e.pointerId !== drag.id) return;
  // Tirer vers la gauche (ou vers le haut) agrandit : le panneau est collé au bord droit (ou bas) de l'écran.
  size.value = drag.startSize - ((side.value ? e.clientX : e.clientY) - drag.start);
}
function onUp(e: PointerEvent) {
  if (!drag || e.pointerId !== drag.id) return;
  drag = undefined;
  document.documentElement.removeAttribute('data-oag-resizing');
  persistLayout();
}
onBeforeUnmount(() => document.documentElement.removeAttribute('data-oag-resizing'));

function onKey(e: KeyboardEvent) {
  const grow = side.value ? 'ArrowLeft' : 'ArrowUp';
  const shrink = side.value ? 'ArrowRight' : 'ArrowDown';
  const [lo, hi] = bounds();
  const step = e.shiftKey ? KEY_STEP * 5 : KEY_STEP;
  if (e.key === grow) size.value += step;
  else if (e.key === shrink) size.value -= step;
  else if (e.key === 'Home') size.value = lo;
  else if (e.key === 'End') size.value = hi;
  else if (e.key === 'Enter') setCollapsed(!layout.collapsed);
  else return;
  e.preventDefault();
  persistLayout();
}
</script>

<template>
  <section
    id="oag-response" ref="root" :class="['oag-dock', 'oag-response', { 'oag-dock-collapsed': layout.collapsed }]"
    :aria-label="t('res.title')" :aria-busy="busy" data-testid="response"
  >
    <div
      v-if="!layout.collapsed" class="oag-splitter" role="separator" tabindex="0" data-testid="splitter"
      :aria-orientation="side ? 'vertical' : 'horizontal'" :aria-label="t('res.resize')"
      aria-valuemin="0" aria-valuemax="100" :aria-valuenow="percent"
      @pointerdown="onDown" @pointermove="onMove" @pointerup="onUp" @pointercancel="onUp" @keydown="onKey"
    />
    <div class="oag-card-head oag-dock-head">
      <h2 class="oag-title">{{ t('res.title') }}</h2>
      <span v-if="busy && res" class="oag-muted">{{ t('res.sending') }}</span>
      <template v-else-if="res">
        <span v-if="res.error" class="oag-status oag-status-err" data-testid="status">{{ t('res.networkFail') }}</span>
        <template v-else>
          <span :class="['oag-status', statusClass]" data-testid="status">{{ res.status }} {{ res.statusText }}</span>
          <span class="oag-muted">{{ res.ms }} ms · {{ formatSize(res.size) }}<template v-if="res.contentType"> · {{ res.contentType.split(';')[0] }}</template></span>
        </template>
      </template>
      <span class="oag-grow" />
      <div class="oag-tabs" role="tablist">
        <button type="button" role="tab" class="oag-tab" :aria-selected="tab === 'body'" @click="tab = 'body'">{{ t('res.tabBody') }}</button>
        <button type="button" role="tab" class="oag-tab" :aria-selected="tab === 'headers'" @click="tab = 'headers'">
          {{ res && !res.error ? t('res.tabHeaders', { count: res.headers.length }) : t('res.tabHeaders', { count: 0 }) }}
        </button>
        <button type="button" role="tab" class="oag-tab" :aria-selected="tab === 'curl'" @click="tab = 'curl'">cURL</button>
      </div>
      <div class="oag-dock-actions">
        <!-- Seulement quand la place le permet (écran large) : sinon la réponse reste toujours sous la requête. -->
        <button
          type="button" class="oag-btn oag-btn-small oag-iconbtn oag-orient" data-testid="orientation"
          :title="side ? t('res.layoutStacked') : t('res.layoutSide')" :aria-label="side ? t('res.layoutStacked') : t('res.layoutSide')"
          @click="toggleOrientation"
        >
          <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false">
            <rect x="3" y="4" width="18" height="16" rx="2" fill="none" stroke="currentColor" stroke-width="2" />
            <path v-if="side" d="M3 14h18" stroke="currentColor" stroke-width="2" /><path v-else d="M14 4v16" stroke="currentColor" stroke-width="2" />
          </svg>
        </button>
        <button
          type="button" class="oag-btn oag-btn-small oag-iconbtn" data-testid="collapse" :aria-expanded="!layout.collapsed"
          :title="layout.collapsed ? t('res.expand') : t('res.collapse')" :aria-label="layout.collapsed ? t('res.expand') : t('res.collapse')"
          @click="setCollapsed(!layout.collapsed)"
        >
          <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false">
            <path :d="layout.collapsed ? 'M6 15l6-6 6 6' : 'M6 9l6 6 6-6'" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
        </button>
      </div>
    </div>

    <div v-show="!layout.collapsed" class="oag-dock-body">
      <!-- Même encart pendant l'envoi : sa hauteur ne change pas, donc le panneau ne saute pas au clic. -->
      <pre v-if="tab === 'curl'" class="oag-pre">{{ curl }}</pre>
      <div v-else-if="!res" class="oag-empty">{{ busy ? t('res.sending') : t('res.empty') }}</div>
      <div v-else-if="res.error" class="oag-error oag-pad" role="alert">{{ res.error }}</div>
      <template v-else-if="tab === 'body'">
        <div v-if="res.blobUrl" class="oag-pad">
          {{ t('res.binary', { type: res.contentType }) }} <a :href="res.blobUrl" download>{{ t('res.download') }}</a>
        </div>
        <div v-else-if="res.size === 0" class="oag-empty">{{ t('res.noBody') }}</div>
        <pre v-else class="oag-pre" v-html="bodyHtml" />
      </template>
      <dl v-else class="oag-headers oag-mono">
        <div v-for="(h, i) in res.headers" :key="i"><dt>{{ h[0] }}</dt><dd>{{ h[1] }}</dd></div>
      </dl>
    </div>
    <div v-show="!layout.collapsed && (tab === 'curl' || (tab === 'body' && hasBodyText))" class="oag-card-foot oag-dock-foot">
      <button v-if="tab === 'curl'" type="button" class="oag-link" @click="copyCurl">{{ copiedCurl ? t('curl.copied') : t('curl.copy') }}</button>
      <button v-else type="button" class="oag-link" @click="copy">{{ copied ? t('res.copied') : t('res.copyBody') }}</button>
    </div>
  </section>
</template>
