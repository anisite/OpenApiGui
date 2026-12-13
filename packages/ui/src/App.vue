<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, shallowRef, watch } from 'vue';
import { caseToMarkdown, generatedCases, parseCasesMarkdown, specCases } from './cases';
import type { MdEndpoint } from './cases';
import type { GuiConfig } from './config';
import { buildRequest, draftFromCase, send, toCurl } from './http';
import type { Credentials, Draft, ResponseData } from './http';
import { paramIssues } from './params';
import type { Bucket } from './params';
import { t } from './i18n';
import { initLayout, layout } from './layout';
import { buildHash, decodeShare, encodeShare, parseHash, parseHashAuth, shareContent, shareUrl, stripHashAuth } from './share';
import { loadSpec, specInfo } from './spec';
import { load, save } from './storage';
import type { ApiSpec, CaseDef, Operation, Rec } from './types';
import { issueMap, validate } from './validate';
import CasesPanel from './components/CasesPanel.vue';
import JsonTextField from './components/JsonTextField.vue';
import MethodBadge from './components/MethodBadge.vue';
import ParamsEditor from './components/ParamsEditor.vue';
import ResponsePane from './components/ResponsePane.vue';
import Switches from './components/Switches.vue';
import ShareDialog from './components/ShareDialog.vue';
import SaveCaseDialog from './components/SaveCaseDialog.vue';
import type { SaveRequest } from './components/SaveCaseDialog.vue';
import SchemaEditor from './components/SchemaEditor.vue';
import Sidebar from './components/Sidebar.vue';
import SplitButton from './components/SplitButton.vue';
import type { SplitItem } from './components/SplitButton.vue';

const props = defineProps<{ cfg: GuiConfig }>();
const cfg = props.cfg;

/* ------------------------------ état ------------------------------ */
const specUrl = ref(cfg.specUrl ?? '');
const specInput = ref(specUrl.value);
const spec = shallowRef<ApiSpec | null>(null);
// Vrai dès le départ si un chargement va avoir lieu : évite d'afficher un instant l'écran de saisie d'URL.
const loading = ref(!!(cfg.specUrl || cfg.specCandidates?.length));
const loadError = ref('');

const activeId = ref<string | null>(null);
const drafts: Record<string, Draft> = reactive({});
const responses: Record<string, ResponseData> = reactive({});
const busy = ref(false);
const tab = ref<'body' | 'json' | 'params'>('body');
const saveOpen = ref(false);
const shareOpen = ref(false);
const authOpen = ref(false);

const baseUrl = ref('');
const creds = reactive<Credentials>({});

/* ---------------- identifiants reçus par l'adresse (lien de développement) ---------------- */
// Lus une seule fois puis retirés de l'adresse, qu'ils soient acceptés ou non : ils ne restent ni affichés ni dans un lien copié ensuite.
let linkAuth: Record<string, string> | undefined;
function takeLinkAuth() {
  const found = parseHashAuth(location.hash);
  if (!Object.keys(found).length) return;
  const u = new URL(location.href);
  u.hash = stripHashAuth(location.hash);
  history.replaceState(null, '', u);
  if (cfg.urlAuth) linkAuth = found;
}
takeLinkAuth();

/** Met en place les identifiants reçus qui correspondent à un schéma du spec ; les autres sont ignorés. */
function applyLinkAuth(s: ApiSpec) {
  if (!linkAuth) return;
  let n = 0;
  for (const sc of s.securitySchemes) {
    const v = linkAuth[sc.id];
    if (v) { creds[sc.id] = v; n++; }
  }
  linkAuth = undefined;
  if (n) say(t('auth.fromLink', { n }));
}

const mdEndpoints = shallowRef<MdEndpoint[]>([]);
const mdError = ref('');
const serverCanWrite = ref(false);
const casesLabel = ref(cfg.casesLabel);
const localCases = shallowRef<Record<string, CaseDef[]>>({});

const BODY_KINDS = ['json', 'form', 'multipart'];

/* --------------------------- chargement --------------------------- */
const norm = (p: string) => p.replace(/\/+$/, '') || '/';

async function loadMarkdown() {
  mdEndpoints.value = [];
  mdError.value = '';
  if (!cfg.casesUrl) return;
  try {
    const res = await fetch(cfg.casesUrl);
    if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
    const data = (await res.json()) as { files: { file: string; content: string }[]; canWrite?: boolean; label?: string };
    serverCanWrite.value = !!data.canWrite;
    if (data.label) casesLabel.value = data.label;
    mdEndpoints.value = data.files.flatMap((f) => parseCasesMarkdown(f.content, f.file));
  } catch (e) {
    mdError.value = (e as Error).message; // le texte affiché est composé au rendu : il suit la langue
  }
}

/** Charge le spec de specUrl, ou essaie les adresses usuelles quand aucune n'est donnée. */
async function fetchSpec(): Promise<ApiSpec> {
  if (specUrl.value) return loadSpec(specUrl.value);
  const tried: string[] = [];
  for (const candidate of cfg.specCandidates ?? []) {
    try {
      const s = await loadSpec(candidate);
      specUrl.value = candidate;
      return s;
    } catch {
      tried.push(candidate);
    }
  }
  throw new Error(t('error.noSpecFound', { tried: tried.join(', ') }));
}

async function loadAll() {
  if (!specUrl.value && !cfg.specCandidates?.length) return;
  loading.value = true;
  loadError.value = '';
  try {
    const s = await fetchSpec();
    spec.value = s;
    document.title = `${s.title} · openApiGui`;
    // Expose le spec aux thèmes et scripts de la page (par exemple pour régler un lien « Nous joindre »).
    const info = specInfo(s);
    window.openApiGuiSpec = info;
    window.dispatchEvent(new CustomEvent('openapigui:spec', { detail: info }));
    const key = specUrl.value;
    const sameOrigin = new URL(key, location.href).origin === location.origin;
    baseUrl.value = load<string>(`base:${key}`, '') || cfg.baseUrl || s.servers[0] || (sameOrigin ? location.origin : '');
    for (const k of Object.keys(creds)) delete creds[k];
    Object.assign(creds, load<Credentials>(`creds:${key}`, {}, true));
    applyLinkAuth(s);
    localCases.value = load<Record<string, CaseDef[]>>(`cases:${key}`, {});
    await loadMarkdown();
    // L'adresse désigne l'endpoint (et au besoin un cas partagé) ; sinon l'endpoint courant, sinon le premier.
    const target = parseHash(location.hash);
    const fromHash = target ? s.operations.find((o) => o.id === target.opId) : undefined;
    const current = fromHash ?? s.operations.find((o) => o.id === activeId.value) ?? s.operations[0];
    if (target && !fromHash) say(t('share.unknownOp', { op: target.opId }));
    if (current) {
      selectOp(current);
      if (fromHash && target?.share) applyShare(current, target.share);
      else writeHash(current, 'replace');
    }
  } catch (e) {
    spec.value = null;
    loadError.value = (e as Error).message;
  } finally {
    loading.value = false;
  }
}

function submitSpecUrl() {
  specUrl.value = specInput.value.trim();
  const u = new URL(location.href);
  u.searchParams.set('spec', specUrl.value);
  history.replaceState(null, '', u);
  void loadAll();
}

onMounted(loadAll);
watch(baseUrl, (v) => { if (spec.value) save(`base:${specUrl.value}`, v); });
watch(creds, (v) => { if (spec.value) save(`creds:${specUrl.value}`, { ...v }, true); }, { deep: true });

/* ------------------------ opération active ------------------------ */
const activeOp = computed<Operation | undefined>(() => spec.value?.operations.find((o) => o.id === activeId.value));

function casesFor(op: Operation): CaseDef[] {
  const md = mdEndpoints.value
    .filter((e) => e.method === op.method && norm(e.path) === norm(op.path))
    .flatMap((e) => e.cases);
  return [...specCases(op), ...generatedCases(op), ...md, ...(localCases.value[op.id] ?? [])];
}
const cases = computed(() => (activeOp.value ? casesFor(activeOp.value) : []));
const draft = computed<Draft | undefined>(() => (activeId.value ? drafts[activeId.value] : undefined));
const response = computed(() => (activeId.value ? responses[activeId.value] : undefined));

function selectOp(op: Operation) {
  activeId.value = op.id;
  if (!drafts[op.id]) drafts[op.id] = draftFromCase(casesFor(op)[0]);
  tab.value = op.body && BODY_KINDS.includes(op.body.kind) ? 'body' : op.parameters.length ? 'params' : 'body';
}

/** Clic de l'utilisateur dans la liste : l'adresse suit (le bouton « précédent » ramène à l'endpoint d'avant). */
function chooseOp(op: Operation) {
  selectOp(op);
  writeHash(op, 'push');
}

/** Met l'endpoint dans l'adresse (fragment) sans toucher au reste ; ne fait rien si elle le désigne déjà. */
function writeHash(op: Operation, how: 'push' | 'replace') {
  const here = parseHash(location.hash);
  if (here?.opId === op.id && !here.share) return;
  const u = new URL(location.href);
  u.hash = buildHash(op.id).slice(1);
  if (how === 'push') history.pushState(null, '', u);
  else history.replaceState(null, '', u);
}

/** Remplit le formulaire avec un cas partagé. Une fois lu, le contenu quitte l'adresse : elle redevient celle de l'endpoint. */
function applyShare(op: Operation, raw: string) {
  const c = decodeShare(raw, spec.value ?? undefined);
  if (c) {
    drafts[op.id] = { caseId: null, body: c.body, path: c.path, query: c.query, header: c.header, dirty: false };
    tab.value = op.body && BODY_KINDS.includes(op.body.kind) ? 'body' : op.parameters.length ? 'params' : 'body';
    say(t('share.loaded'));
  } else {
    say(t('share.invalid'));
  }
  const u = new URL(location.href);
  u.hash = buildHash(op.id).slice(1);
  history.replaceState(null, '', u);
}

/** Navigation dans l'historique, ou adresse collée dans la page déjà ouverte. */
function onNavigate() {
  takeLinkAuth(); // lien collé dans la page déjà ouverte
  if (spec.value) applyLinkAuth(spec.value);
  if (!spec.value) return;
  const target = parseHash(location.hash);
  if (!target) return;
  const op = spec.value.operations.find((o) => o.id === target.opId);
  if (!op) return say(t('share.unknownOp', { op: target.opId }));
  if (op.id !== activeId.value) selectOp(op);
  if (target.share) applyShare(op, target.share);
}
onMounted(() => { window.addEventListener('popstate', onNavigate); window.addEventListener('hashchange', onNavigate); });
onBeforeUnmount(() => { window.removeEventListener('popstate', onNavigate); window.removeEventListener('hashchange', onNavigate); });

/** Message bref, annoncé aux lecteurs d'écran (région « status »). */
const toast = ref('');
let toastTimer: ReturnType<typeof setTimeout> | undefined;
function say(message: string) {
  toast.value = message;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toast.value = ''; }, 7000);
}

/** Le lien de partage de l'endpoint courant : calculé seulement quand la fenêtre est ouverte. */
const shareInfo = computed(() => {
  if (!shareOpen.value || !spec.value || !activeOp.value || !draft.value) return null;
  const { content, omitted } = shareContent(draft.value, spec.value);
  return { url: shareUrl(location.href, activeOp.value.id, encodeShare(content)), omitted };
});

function pickCase(c: CaseDef) {
  if (activeId.value) drafts[activeId.value] = draftFromCase(c);
}
function resetCase() {
  const d = draft.value;
  pickCase(cases.value.find((c) => c.id === d?.caseId) ?? cases.value[0] ?? ({ id: '', name: '', source: 'local' } as CaseDef));
}

function setBody(v: Draft['body']) {
  const d = draft.value;
  if (!d) return;
  d.body = v;
  d.dirty = true;
}
function setBucket(b: Bucket, values: Rec) {
  const d = draft.value;
  if (!d) return;
  d[b] = values;
  d.dirty = true;
}

/* --------------------------- validation --------------------------- */
const bodyIssues = computed(() => {
  const op = activeOp.value;
  const d = draft.value;
  if (!op?.body || !d || !BODY_KINDS.includes(op.body.kind)) return new Map<string, string>();
  const issues = validate(op.body.schema, d.body);
  if (op.body.required && d.body === undefined) issues.unshift({ path: '', message: t('validation.bodyRequired') });
  return issueMap(issues);
});
const pIssues = computed(() => (activeOp.value && draft.value ? paramIssues(activeOp.value, draft.value) : new Map<string, string>()));
const issueCount = computed(() => bodyIssues.value.size + pIssues.value.size);

/* ----------------------------- requête ----------------------------- */
const built = computed(() =>
  spec.value && activeOp.value && draft.value ? buildRequest(activeOp.value, draft.value, baseUrl.value, spec.value, creds) : undefined
);
const curl = computed(() => (built.value ? toCurl(built.value) : ''));

async function doSend() {
  if (!built.value || !activeId.value) return;
  const id = activeId.value;
  busy.value = true;
  responses[id] = await send(built.value);
  busy.value = false;
}

/**
 * Ctrl+Entrée (⌘+Entrée sur Mac) envoie la requête, d'où que soit le focus : champ, éditeur JSON ou page.
 * Ignoré pendant un envoi (pas de doublon), dans la boîte d'enregistrement, avec Maj ou Alt, en saisie IME et en répétition.
 */
const isMac = typeof navigator !== 'undefined' && /mac|iphone|ipad/i.test(navigator.platform || navigator.userAgent);
const sendShortcut = computed(() => t(isMac ? 'send.shortcutMac' : 'send.shortcut'));
function onSendShortcut(e: KeyboardEvent) {
  if (e.key !== 'Enter' || !(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return;
  if (e.isComposing || e.repeat) return;
  if (!activeOp.value || !draft.value || saveOpen.value || shareOpen.value || busy.value) return;
  e.preventDefault(); // pas de saut de ligne dans un éditeur, pas d'activation du bouton focalisé
  void doSend();
}
onMounted(() => window.addEventListener('keydown', onSendShortcut));
onBeforeUnmount(() => window.removeEventListener('keydown', onSendShortcut));

// Le popup d'authentification se ferme au clic ailleurs ou sur Échap.
const authWrap = ref<HTMLElement | null>(null);
function onAuthOutside(e: PointerEvent) {
  if (authWrap.value && !e.composedPath().includes(authWrap.value)) authOpen.value = false;
}
function onAuthKey(e: KeyboardEvent) {
  if (e.key === 'Escape') authOpen.value = false;
}
watch(authOpen, (v) => {
  if (v) { document.addEventListener('pointerdown', onAuthOutside); document.addEventListener('keydown', onAuthKey); }
  else { document.removeEventListener('pointerdown', onAuthOutside); document.removeEventListener('keydown', onAuthKey); }
});
onBeforeUnmount(() => { document.removeEventListener('pointerdown', onAuthOutside); document.removeEventListener('keydown', onAuthKey); });

async function copyCurl() {
  try {
    await navigator.clipboard.writeText(curl.value);
    say(t('curl.copied'));
  } catch {
    say(t('curl.copyFail'));
  }
}

/** Le corps a un formulaire (schéma) : le JSON brut est alors un second onglet, synchronisé avec lui. */
const hasForm = computed(() => !!activeOp.value?.body?.schema && BODY_KINDS.includes(activeOp.value.body.kind));

/* ----------------------- disposition de la réponse ----------------------- */
// Taille du panneau réponse et hauteur de la barre collée : les feuilles de style s'en servent (variables CSS).
const barHeight = ref(65);
const dockStyle = computed(() => ({
  '--oag-dock-h': `${layout.height}px`, '--oag-dock-w': `${layout.width}px`, '--oag-bar-h': `${barHeight.value}px`
}));
let barWatch: ResizeObserver | undefined;
function watchBar() {
  barWatch?.disconnect();
  const bar = document.querySelector('.oag-reqline');
  if (!bar || typeof ResizeObserver === 'undefined') return;
  barWatch = new ResizeObserver(() => { barHeight.value = Math.round(bar.getBoundingClientRect().height); });
  barWatch.observe(bar);
}
initLayout(window.innerWidth, window.innerHeight);
// La barre naît avec la première opération affichée : on l'observe une fois dessinée.
watch(activeId, watchBar, { flush: 'post' });
onBeforeUnmount(() => barWatch?.disconnect());

/** Actions voisines d'« Envoyer », dans le menu de son bouton scindé. */
const sendMenu = computed<SplitItem[]>(() => [
  { label: t('send.saveCase'), hint: t('send.saveHint'), onSelect: () => { saveOpen.value = true; } },
  { label: t('send.share'), hint: t('send.shareHint'), onSelect: () => { shareOpen.value = true; } },
  { label: t('send.copyCurl'), onSelect: () => { void copyCurl(); } }
]);

/* --------------------------- enregistrement --------------------------- */
const clean = (r: Rec): Rec => Object.fromEntries(Object.entries(r).filter(([, v]) => v !== ''));
const defaultFile = computed(() => (activeOp.value?.tag ?? 'cas').toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '') || 'cas');

async function saveCase(r: SaveRequest): Promise<string | void> {
  const op = activeOp.value;
  const d = draft.value;
  if (!op || !d) return;
  const block = {
    name: r.name, description: r.description || undefined, body: d.body,
    path: clean(d.path), query: clean(d.query), headers: clean(d.header)
  };

  if (r.target === 'local') {
    const c: CaseDef = { id: `local:${Date.now().toString(36)}`, source: 'local', ...block };
    localCases.value = { ...localCases.value, [op.id]: [...(localCases.value[op.id] ?? []), c] };
    save(`cases:${specUrl.value}`, localCases.value);
    drafts[op.id] = draftFromCase(c);
    saveOpen.value = false;
    return;
  }

  if (!cfg.casesUrl) return t('save.noFolder');
  try {
    const res = await fetch(cfg.casesUrl, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ file: r.file, method: op.method, path: op.path, markdown: caseToMarkdown(block) })
    });
    if (!res.ok) {
      // Le serveur répond { error } dans la langue de la requête ; à défaut, le texte brut.
      const raw = await res.text();
      let detail = raw;
      try { detail = (JSON.parse(raw) as { error?: string }).error ?? raw; } catch { /* pas du JSON */ }
      return t('save.refused', { status: res.status, detail: detail.slice(0, 200) });
    }
  } catch (e) {
    return t('save.failed', { message: (e as Error).message });
  }
  await loadMarkdown();
  const saved = casesFor(op).find((c) => c.source === 'markdown' && c.name === r.name);
  if (saved) drafts[op.id] = draftFromCase(saved);
  saveOpen.value = false;
}
</script>

<template>
  <div class="oag-app">
    <!-- Pas encore de spec : saisie de l'URL -->
    <div v-if="!specUrl && !loading" class="oag-landing">
      <Switches :cfg="cfg" />
      <h1 class="oag-title">{{ cfg.title ?? 'openApiGui' }}</h1>
      <p class="oag-muted">{{ t('landing.hint') }}</p>
      <p v-if="loadError" class="oag-error" role="alert">{{ loadError }}</p>
      <form class="oag-inline" @submit.prevent="submitSpecUrl">
        <input v-model="specInput" class="oag-input" type="text" :placeholder="t('landing.urlPlaceholder')" :aria-label="t('landing.urlLabel')" autofocus>
        <button type="submit" class="oag-btn oag-btn-primary" :disabled="!specInput.trim()">{{ t('landing.load') }}</button>
      </form>
    </div>

    <div v-else-if="loading && !spec" class="oag-landing"><p class="oag-muted">{{ t('loading.spec') }}</p></div>

    <div v-else-if="loadError" class="oag-landing">
      <Switches :cfg="cfg" />
      <h1 class="oag-title">{{ t('error.specTitle') }}</h1>
      <p class="oag-error" role="alert">{{ loadError }}</p>
      <p class="oag-mono oag-muted">{{ specUrl }}</p>
      <div class="oag-row">
        <button type="button" class="oag-btn oag-btn-primary" @click="loadAll">{{ t('error.retry') }}</button>
        <button type="button" class="oag-btn" @click="specUrl = ''">{{ t('error.changeUrl') }}</button>
      </div>
    </div>

    <template v-else-if="spec">
      <header class="oag-header">
        <span class="oag-brand">{{ cfg.title ?? 'openApiGui' }}</span>
        <div class="oag-spec-info">
          <strong>{{ spec.title }}</strong>
          <span class="oag-muted">{{ t('toolbar.specInfo', { version: spec.version, openapi: spec.openapi, count: spec.operations.length }) }}</span>
          <button type="button" class="oag-link" :disabled="loading" @click="loadAll">{{ t('toolbar.reload') }}</button>
        </div>
        <!-- URL de base et authentification forment un seul bloc : ils passent à la ligne ensemble, jamais séparés. -->
        <div class="oag-tools">
        <label class="oag-base">
          <span class="oag-muted">{{ t('toolbar.baseUrl') }}</span>
          <input v-model="baseUrl" class="oag-input oag-mono" list="oag-servers" :placeholder="t('toolbar.baseUrlPlaceholder')" :aria-label="t('toolbar.baseUrl')">
          <datalist id="oag-servers"><option v-for="s in spec.servers" :key="s" :value="s" /></datalist>
        </label>
        <div v-if="spec.securitySchemes.length" ref="authWrap" class="oag-popover-wrap">
          <button type="button" class="oag-btn" :aria-expanded="authOpen" @click="authOpen = !authOpen">
            {{ t('toolbar.auth', { set: Object.values(creds).filter(Boolean).length, total: spec.securitySchemes.length }) }}
          </button>
          <div v-if="authOpen" class="oag-popover" role="dialog" :aria-label="t('auth.title')">
            <div v-for="sc in spec.securitySchemes" :key="sc.id" class="oag-field">
              <div class="oag-field-head">
                <span class="oag-field-name">{{ sc.id }}</span>
                <span class="oag-field-type">{{ sc.type }}<template v-if="sc.name"> · {{ sc.in }}: {{ sc.name }}</template><template v-else-if="sc.scheme"> · {{ sc.scheme }}</template></span>
              </div>
              <input v-model="creds[sc.id]" class="oag-input" type="password" autocomplete="off" :aria-label="t('auth.valueFor', { id: sc.id })">
              <div v-if="sc.description" class="oag-hint">{{ sc.description }}</div>
            </div>
            <div class="oag-hint">{{ t('auth.note') }}</div>
          </div>
        </div>
        <Switches :cfg="cfg" />
        </div>
      </header>

      <div class="oag-layout">
        <Sidebar :spec="spec" :active-id="activeId" @select="chooseOp" />

        <main v-if="activeOp && draft" :class="['oag-main', `oag-${layout.orientation}`]" :style="dockStyle">
          <div class="oag-reqline">
            <div class="oag-url">
              <MethodBadge :method="activeOp.method" />
              <span class="oag-mono oag-url-text"><span class="oag-muted">{{ baseUrl || t('request.baseUrlMissing') }}</span>{{ activeOp.path }}</span>
            </div>
            <SplitButton :label="t('send.label')" :menu-label="t('send.menu')" main-class="oag-send" :disabled="busy" :items="sendMenu"
              :shortcut="sendShortcut" keyshortcuts="Control+Enter Meta+Enter" @main="doSend">
              <template #main>
                <!-- Avion en papier pointé vers la droite : « envoyer ». Décoratif : le nom accessible du bouton est son libellé (label). -->
                <svg class="oag-icon" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false">
                  <path d="M21.5 12 2.5 21.2 6 12 2.5 2.8zM21.5 12H6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
                </svg>
              </template>
            </SplitButton>
          </div>

          <div class="oag-req">
            <div v-if="mdError" class="oag-notice" role="status">{{ t('error.mdCases', { message: mdError }) }}</div>

          <div>
            <h1 class="oag-title oag-title-lg">{{ activeOp.summary ?? `${activeOp.method} ${activeOp.path}` }}</h1>
            <div v-if="activeOp.operationId" class="oag-mono oag-muted">{{ activeOp.operationId }}</div>
            <p v-if="activeOp.description" class="oag-desc">{{ activeOp.description }}</p>
            <div v-if="activeOp.responses.length" class="oag-muted">
              {{ t('request.documentedResponses', { list: activeOp.responses.map((r) => r.status).join(', ') }) }}
            </div>
          </div>

          <CasesPanel :cases="cases" :active-id="draft.caseId" :dirty="draft.dirty" @pick="pickCase" @reset="resetCase" />

          <section class="oag-card" :aria-label="t('form.aria')">
            <div class="oag-card-head oag-nopad-x">
              <div class="oag-tabs" role="tablist">
                <button type="button" role="tab" class="oag-tab" :aria-selected="tab === 'body'" @click="tab = 'body'">
                  {{ hasForm ? t('tab.form') : t('tab.body') }}<template v-if="bodyIssues.size"> ({{ bodyIssues.size }})</template>
                </button>
                <button v-if="hasForm" type="button" role="tab" class="oag-tab" :aria-selected="tab === 'json'" @click="tab = 'json'">{{ t('tab.json') }}</button>
                <button type="button" role="tab" class="oag-tab" :aria-selected="tab === 'params'" @click="tab = 'params'">
                  {{ t('tab.params') }}<template v-if="pIssues.size"> ({{ pIssues.size }})</template>
                </button>
              </div>
              <span class="oag-grow" />
              <span v-if="issueCount" class="oag-error">{{ t('validation.summary', { count: issueCount }) }}</span>
              <span v-else class="oag-ok">{{ t('validation.ok') }}</span>
            </div>

            <div v-show="tab === 'body'">
              <template v-if="!activeOp.body"><div class="oag-hint">{{ t('body.noBody') }}</div></template>
              <template v-else>
                <div class="oag-muted oag-mono">{{ activeOp.body.mediaType }}</div>
                <div v-if="activeOp.body.description" class="oag-hint">{{ activeOp.body.description }}</div>
                <div v-if="bodyIssues.get('')" class="oag-error" role="alert">{{ bodyIssues.get('') }}</div>
                <template v-if="BODY_KINDS.includes(activeOp.body.kind)">
                  <JsonTextField
                    v-if="!activeOp.body.schema" :model-value="draft.body" name="body" :rows="8" @update:model-value="setBody"
                  />
                  <SchemaEditor
                    v-else bare name="body" path="" :required="activeOp.body.required" :schema="activeOp.body.schema"
                    :model-value="draft.body" :issues="bodyIssues" @update:model-value="setBody"
                  />
                </template>
                <textarea
                  v-else-if="activeOp.body.kind === 'text' || activeOp.body.kind === 'other'" class="oag-input oag-mono" rows="8"
                  :aria-label="t('tab.body')" :value="typeof draft.body === 'string' ? draft.body : ''"
                  @input="(e) => setBody((e.target as HTMLTextAreaElement).value || undefined)"
                />
                <div v-else class="oag-hint">{{ t('body.binary', { mediaType: activeOp.body.mediaType }) }}</div>
              </template>
            </div>

            <!-- JSON brut du même corps : ce qu'on écrit ici met le formulaire à jour, et inversement. -->
            <div v-if="hasForm" v-show="tab === 'json'" class="oag-json-tab" data-testid="json-tab">
              <div class="oag-hint">{{ t('body.jsonSync') }}</div>
              <JsonTextField :model-value="draft.body" :name="t('body.jsonAria')" :rows="18" @update:model-value="setBody" />
            </div>

            <div v-show="tab === 'params'">
              <ParamsEditor :op="activeOp" :draft="draft" :issues="pIssues" @change="setBucket" />
            </div>
          </section>

          </div>

          <ResponsePane :res="response" :busy="busy" :curl="curl" />
        </main>
        <main v-else class="oag-main"><div class="oag-empty">{{ t('request.pickEndpoint') }}</div></main>

      </div>

      <SaveCaseDialog
        v-if="saveOpen && activeOp && draft" :op="activeOp" :draft="draft" :default-file="defaultFile"
        :can-write="serverCanWrite" :cases-label="casesLabel" :save="saveCase" @cancel="saveOpen = false"
      />
      <ShareDialog v-if="shareInfo && activeOp" :op="activeOp" :url="shareInfo.url" :omitted="shareInfo.omitted" @close="shareOpen = false" />
    </template>
    <div v-if="toast" class="oag-toast" role="status">{{ toast }}</div>
  </div>
</template>
