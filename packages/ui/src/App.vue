<script setup lang="ts">
import { computed, onMounted, reactive, ref, shallowRef, watch } from 'vue';
import { caseToMarkdown, generatedCases, parseCasesMarkdown, specCases } from './cases';
import type { MdEndpoint } from './cases';
import type { GuiConfig } from './config';
import { buildRequest, draftFromCase, send, toCurl } from './http';
import type { Credentials, Draft, ResponseData } from './http';
import { paramIssues } from './params';
import type { Bucket } from './params';
import { loadSpec } from './spec';
import { load, save } from './storage';
import type { ApiSpec, CaseDef, Operation, Rec } from './types';
import { issueMap, validate } from './validate';
import CasesPanel from './components/CasesPanel.vue';
import JsonTextField from './components/JsonTextField.vue';
import MethodBadge from './components/MethodBadge.vue';
import ParamsEditor from './components/ParamsEditor.vue';
import ResponsePane from './components/ResponsePane.vue';
import SaveCaseDialog from './components/SaveCaseDialog.vue';
import type { SaveRequest } from './components/SaveCaseDialog.vue';
import SchemaEditor from './components/SchemaEditor.vue';
import Sidebar from './components/Sidebar.vue';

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
const tab = ref<'body' | 'params'>('body');
const saveOpen = ref(false);
const authOpen = ref(false);

const baseUrl = ref('');
const creds = reactive<Credentials>({});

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
    mdError.value = `Cas markdown indisponibles : ${(e as Error).message}`;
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
  throw new Error(`Aucun spec OpenAPI trouvé aux adresses usuelles (${tried.join(', ')}). Indique son adresse.`);
}

async function loadAll() {
  if (!specUrl.value && !cfg.specCandidates?.length) return;
  loading.value = true;
  loadError.value = '';
  try {
    const s = await fetchSpec();
    spec.value = s;
    document.title = `${s.title} · openApiGui`;
    const key = specUrl.value;
    const sameOrigin = new URL(key, location.href).origin === location.origin;
    baseUrl.value = load<string>(`base:${key}`, '') || cfg.baseUrl || s.servers[0] || (sameOrigin ? location.origin : '');
    for (const k of Object.keys(creds)) delete creds[k];
    Object.assign(creds, load<Credentials>(`creds:${key}`, {}, true));
    localCases.value = load<Record<string, CaseDef[]>>(`cases:${key}`, {});
    await loadMarkdown();
    const current = s.operations.find((o) => o.id === activeId.value) ?? s.operations[0];
    if (current) selectOp(current);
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
  if (op.body.required && d.body === undefined) issues.unshift({ path: '', message: 'Corps de requête requis' });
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

const copiedCurl = ref(false);
async function copyCurl() {
  try {
    await navigator.clipboard.writeText(curl.value);
    copiedCurl.value = true;
    setTimeout(() => (copiedCurl.value = false), 1500);
  } catch { /* presse-papiers indisponible */ }
}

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

  if (!cfg.casesUrl) return 'Aucun dossier de cas n\'est configuré côté serveur.';
  try {
    const res = await fetch(cfg.casesUrl, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ file: r.file, method: op.method, path: op.path, markdown: caseToMarkdown(block) })
    });
    if (!res.ok) return `Écriture refusée (${res.status}) : ${(await res.text()).slice(0, 200)}`;
  } catch (e) {
    return `Écriture impossible : ${(e as Error).message}`;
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
      <h1 class="oag-title">{{ cfg.title ?? 'openApiGui' }}</h1>
      <p class="oag-muted">Indique l'adresse d'un spec OpenAPI (3.0, 3.1 ou 3.2, JSON ou YAML).</p>
      <p v-if="loadError" class="oag-error" role="alert">{{ loadError }}</p>
      <form class="oag-inline" @submit.prevent="submitSpecUrl">
        <input v-model="specInput" class="oag-input" type="text" placeholder="https://exemple.fr/openapi.json" aria-label="URL du spec" autofocus>
        <button type="submit" class="oag-btn oag-btn-primary" :disabled="!specInput.trim()">Charger</button>
      </form>
    </div>

    <div v-else-if="loading && !spec" class="oag-landing"><p class="oag-muted">Chargement du spec…</p></div>

    <div v-else-if="loadError" class="oag-landing">
      <h1 class="oag-title">Spec impossible à charger</h1>
      <p class="oag-error" role="alert">{{ loadError }}</p>
      <p class="oag-mono oag-muted">{{ specUrl }}</p>
      <div class="oag-row">
        <button type="button" class="oag-btn oag-btn-primary" @click="loadAll">Réessayer</button>
        <button type="button" class="oag-btn" @click="specUrl = ''">Changer d'URL</button>
      </div>
    </div>

    <template v-else-if="spec">
      <header class="oag-header">
        <span class="oag-brand">{{ cfg.title ?? 'openApiGui' }}</span>
        <div class="oag-spec-info">
          <strong>{{ spec.title }}</strong>
          <span class="oag-muted">v{{ spec.version }} · OpenAPI {{ spec.openapi }} · {{ spec.operations.length }} endpoints</span>
          <button type="button" class="oag-link" :disabled="loading" @click="loadAll">Recharger</button>
        </div>
        <span class="oag-grow" />
        <label class="oag-base">
          <span class="oag-muted">URL de base</span>
          <input v-model="baseUrl" class="oag-input oag-mono" list="oag-servers" placeholder="https://api.exemple.fr" aria-label="URL de base">
          <datalist id="oag-servers"><option v-for="s in spec.servers" :key="s" :value="s" /></datalist>
        </label>
        <div v-if="spec.securitySchemes.length" class="oag-popover-wrap">
          <button type="button" class="oag-btn" :aria-expanded="authOpen" @click="authOpen = !authOpen">
            Authentification ({{ Object.values(creds).filter(Boolean).length }}/{{ spec.securitySchemes.length }})
          </button>
          <div v-if="authOpen" class="oag-popover" role="dialog" aria-label="Authentification">
            <div v-for="sc in spec.securitySchemes" :key="sc.id" class="oag-field">
              <div class="oag-field-head">
                <span class="oag-field-name">{{ sc.id }}</span>
                <span class="oag-field-type">{{ sc.type }}<template v-if="sc.name"> · {{ sc.in }}: {{ sc.name }}</template><template v-else-if="sc.scheme"> · {{ sc.scheme }}</template></span>
              </div>
              <input v-model="creds[sc.id]" class="oag-input" type="password" autocomplete="off" :aria-label="`Valeur pour ${sc.id}`">
              <div v-if="sc.description" class="oag-hint">{{ sc.description }}</div>
            </div>
            <div class="oag-hint">Gardé pour la durée de l'onglet seulement (sessionStorage).</div>
          </div>
        </div>
      </header>

      <div class="oag-layout">
        <Sidebar :spec="spec" :active-id="activeId" @select="selectOp" />

        <main v-if="activeOp && draft" class="oag-main">
          <div v-if="mdError" class="oag-notice" role="status">{{ mdError }}</div>

          <div class="oag-reqline">
            <div class="oag-url">
              <MethodBadge :method="activeOp.method" />
              <span class="oag-mono oag-url-text"><span class="oag-muted">{{ baseUrl || '(URL de base à renseigner)' }}</span>{{ activeOp.path }}</span>
            </div>
            <button type="button" class="oag-btn oag-btn-primary oag-send" :disabled="busy" @click="doSend">Envoyer</button>
          </div>

          <div>
            <h1 class="oag-title oag-title-lg">{{ activeOp.summary ?? `${activeOp.method} ${activeOp.path}` }}</h1>
            <div v-if="activeOp.operationId" class="oag-mono oag-muted">{{ activeOp.operationId }}</div>
            <p v-if="activeOp.description" class="oag-desc">{{ activeOp.description }}</p>
            <div v-if="activeOp.responses.length" class="oag-muted">
              Réponses documentées : {{ activeOp.responses.map((r) => r.status).join(', ') }}
            </div>
          </div>

          <CasesPanel :cases="cases" :active-id="draft.caseId" :dirty="draft.dirty" @pick="pickCase" @reset="resetCase" @save="saveOpen = true" />

          <section class="oag-card" aria-label="Saisie">
            <div class="oag-card-head oag-nopad-x">
              <div class="oag-tabs" role="tablist">
                <button type="button" role="tab" class="oag-tab" :aria-selected="tab === 'body'" @click="tab = 'body'">
                  Corps<template v-if="bodyIssues.size"> ({{ bodyIssues.size }})</template>
                </button>
                <button type="button" role="tab" class="oag-tab" :aria-selected="tab === 'params'" @click="tab = 'params'">
                  Paramètres<template v-if="pIssues.size"> ({{ pIssues.size }})</template>
                </button>
              </div>
              <span class="oag-grow" />
              <span v-if="issueCount" class="oag-error">{{ issueCount }} erreur(s) de validation · l'envoi reste possible</span>
              <span v-else class="oag-ok">Valide</span>
            </div>

            <div v-show="tab === 'body'">
              <template v-if="!activeOp.body"><div class="oag-hint">Cet endpoint n'envoie pas de corps.</div></template>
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
                  aria-label="Corps" :value="typeof draft.body === 'string' ? draft.body : ''"
                  @input="(e) => setBody((e.target as HTMLTextAreaElement).value || undefined)"
                />
                <div v-else class="oag-hint">Corps binaire ({{ activeOp.body.mediaType }}) : envoi de fichier non pris en charge pour l'instant.</div>
              </template>
            </div>

            <div v-show="tab === 'params'">
              <ParamsEditor :op="activeOp" :draft="draft" :issues="pIssues" @change="setBucket" />
            </div>
          </section>
        </main>
        <main v-else class="oag-main"><div class="oag-empty">Choisis un endpoint dans la liste.</div></main>

        <aside v-if="activeOp && draft" class="oag-aside">
          <section v-if="activeOp.body && BODY_KINDS.includes(activeOp.body.kind)" class="oag-card" aria-label="Corps JSON">
            <div class="oag-row">
              <h2 class="oag-title">Corps de la requête</h2>
              <span class="oag-muted">synchronisé avec le formulaire</span>
            </div>
            <JsonTextField :model-value="draft.body" name="Corps JSON" :rows="14" @update:model-value="setBody" />
          </section>

          <section class="oag-card" aria-label="cURL">
            <div class="oag-row">
              <h2 class="oag-title">cURL</h2>
              <span class="oag-grow" />
              <button type="button" class="oag-link" @click="copyCurl">{{ copiedCurl ? 'Copié' : 'Copier' }}</button>
            </div>
            <pre class="oag-pre oag-pre-small">{{ curl }}</pre>
          </section>

          <ResponsePane :res="response" :busy="busy" />
        </aside>
      </div>

      <SaveCaseDialog
        v-if="saveOpen && activeOp && draft" :op="activeOp" :draft="draft" :default-file="defaultFile"
        :can-write="serverCanWrite" :cases-label="casesLabel" :save="saveCase" @cancel="saveOpen = false"
      />
    </template>
  </div>
</template>
