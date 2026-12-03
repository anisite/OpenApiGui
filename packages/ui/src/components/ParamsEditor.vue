<script setup lang="ts">
import { computed, ref } from 'vue';
import type { Draft } from '../http';
import { bucketOf, isForbiddenHeader } from '../params';
import type { Bucket } from '../params';
import { t } from '../i18n';
import { resolve, schemaType } from '../spec';
import type { Operation, Parameter, Rec } from '../types';
import Segmented from './Segmented.vue';

const props = defineProps<{ op: Operation; draft: Draft; issues: Map<string, string> }>();
const emit = defineEmits<{ change: [bucket: Bucket, values: Rec] }>();

const title = (b: Bucket) => t(b === 'path' ? 'params.path' : b === 'query' ? 'params.query' : 'params.header');

const isForbidden = isForbiddenHeader;

const COMMON_HEADERS = [
  'Accept-Language', 'Authorization', 'Cache-Control', 'Content-Type', 'If-Match', 'If-None-Match',
  'Idempotency-Key', 'X-Correlation-Id', 'X-Request-Id', 'X-Tenant', 'X-Forwarded-For'
];

const sections = computed(() =>
  (['path', 'query', 'header'] as Bucket[])
    .map((b) => {
      const declared = props.op.parameters.filter((x) => bucketOf(x) === b);
      // En-têtes absents du spec (saisis à la main ou apportés par un cas) : toujours visibles et modifiables.
      const extra = b === 'header'
        ? Object.keys(props.draft.header).filter((k) => !declared.some((d) => d.name.toLowerCase() === k.toLowerCase()))
        : [];
      return { bucket: b, declared, extra };
    })
    // La section des en-têtes est toujours là : on peut en ajouter même si le spec n'en déclare aucun.
    .filter((x) => x.bucket === 'header' || x.declared.length || x.extra.length)
);
const cookies = computed(() => props.op.parameters.filter((x) => x.in === 'cookie'));
const anyDeclared = computed(() => props.op.parameters.some((p) => bucketOf(p) !== undefined));

const typeOf = (p: Parameter) => schemaType(resolve(p.schema)) ?? 'string';
const enumOf = (p: Parameter) => resolve(p.schema).enum ?? [];
const set = (b: Bucket, name: string, value: string) => emit('change', b, { ...props.draft[b], [name]: value });
const onInput = (b: Bucket, name: string, e: Event) => set(b, name, (e.target as HTMLInputElement).value);

/* ---- en-têtes libres ---- */
const newName = ref('');
const newValue = ref('');
const validName = computed(() => /^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/.test(newName.value.trim()));

function addHeader() {
  if (!validName.value) return;
  const name = newName.value.trim();
  const lower = name.toLowerCase();
  // Même nom (à la casse près) qu'un en-tête déjà présent ou déclaré par le spec : on met celui-là à jour.
  const key =
    Object.keys(props.draft.header).find((k) => k.toLowerCase() === lower) ??
    props.op.parameters.find((p) => p.in === 'header' && p.name.toLowerCase() === lower)?.name ??
    name;
  emit('change', 'header', { ...props.draft.header, [key]: newValue.value });
  newName.value = '';
  newValue.value = '';
}

function removeHeader(key: string) {
  const next = { ...props.draft.header };
  delete next[key];
  emit('change', 'header', next);
}
</script>

<template>
  <div class="oag-params">
    <div v-if="!anyDeclared" class="oag-hint">
      {{ t('params.none') }}
    </div>

    <section v-for="sec in sections" :key="sec.bucket" class="oag-param-section">
      <h3 class="oag-subtitle">{{ title(sec.bucket) }}</h3>
      <div v-if="sec.declared.length || sec.extra.length" class="oag-fields">
        <div v-for="param in sec.declared" :key="`${param.in}:${param.name}`" class="oag-field">
          <div class="oag-field-head">
            <span class="oag-field-name">{{ param.name }}</span>
            <span class="oag-field-type">{{ typeOf(param) }}</span>
            <span class="oag-grow" />
            <span v-if="param.required" class="oag-badge oag-badge-required">{{ t('field.required') }}</span>
            <span v-else class="oag-optional">{{ t('field.optional') }}</span>
          </div>

          <Segmented
            v-if="enumOf(param).length && enumOf(param).length <= 4" :label="param.name" :allow-clear="!param.required"
            :model-value="draft[sec.bucket][param.name] || undefined"
            :options="enumOf(param).map((v) => ({ label: String(v), value: String(v) }))"
            @update:model-value="(v) => set(sec.bucket, param.name, v ?? '')"
          />
          <select
            v-else-if="enumOf(param).length" class="oag-input" :aria-label="param.name"
            :value="draft[sec.bucket][param.name] ?? ''" @change="(e) => onInput(sec.bucket, param.name, e)"
          >
            <option value="" />
            <option v-for="v in enumOf(param)" :key="String(v)" :value="String(v)">{{ String(v) }}</option>
          </select>
          <Segmented
            v-else-if="typeOf(param) === 'boolean'" :label="param.name" :allow-clear="!param.required"
            :model-value="draft[sec.bucket][param.name] || undefined"
            :options="[{ label: 'true', value: 'true' }, { label: 'false', value: 'false' }]"
            @update:model-value="(v) => set(sec.bucket, param.name, v ?? '')"
          />
          <input
            v-else class="oag-input" type="text" :value="draft[sec.bucket][param.name] ?? ''" :aria-label="param.name"
            :aria-invalid="!!issues.get(`${param.in}:${param.name}`)" :placeholder="resolve(param.schema).format ?? typeOf(param)"
            @input="(e) => onInput(sec.bucket, param.name, e)"
          >

          <div v-if="issues.get(`${param.in}:${param.name}`)" class="oag-error" role="alert">{{ issues.get(`${param.in}:${param.name}`) }}</div>
          <div v-else-if="param.description" class="oag-hint">{{ param.description }}</div>
        </div>

        <div v-for="k in sec.extra" :key="`extra:${k}`" class="oag-field">
          <div class="oag-field-head">
            <span class="oag-field-name">{{ k }}</span>
            <span class="oag-field-type">{{ t('params.offSpec') }}</span>
            <span class="oag-grow" />
            <button type="button" class="oag-btn oag-btn-small" :aria-label="t('params.removeHeader', { name: k })" @click="removeHeader(k)">{{ t('params.remove') }}</button>
          </div>
          <input class="oag-input" type="text" :aria-label="k" :value="draft.header[k]" @input="(e) => onInput('header', k, e)">
          <div v-if="isForbidden(k)" class="oag-hint">{{ t('params.forbidden') }}</div>
          <div v-else-if="!draft.header[k]" class="oag-hint">{{ t('params.emptyHeader') }}</div>
        </div>
      </div>

      <template v-if="sec.bucket === 'header'">
        <form class="oag-addheader" :aria-label="t('params.addForm')" @submit.prevent="addHeader">
          <input
            v-model="newName" class="oag-input oag-mono" list="oag-common-headers" :placeholder="t('params.newName')"
            :aria-label="t('params.newNameAria')" autocomplete="off" :aria-invalid="newName !== '' && !validName"
          >
          <input v-model="newValue" class="oag-input" :placeholder="t('params.newValue')" :aria-label="t('params.newValueAria')" autocomplete="off">
          <button type="submit" class="oag-btn" :disabled="!validName">{{ t('params.addButton') }}</button>
        </form>
        <datalist id="oag-common-headers"><option v-for="h in COMMON_HEADERS" :key="h" :value="h" /></datalist>
        <div v-if="newName.trim() !== '' && !validName" class="oag-error" role="alert">
          {{ t('params.invalidName') }}
        </div>
        <div v-else-if="isForbidden(newName)" class="oag-hint">{{ t('params.forbidden') }}</div>
      </template>
    </section>

    <div v-if="cookies.length" class="oag-hint">
      {{ t('params.cookies', { names: cookies.map((c) => c.name).join(', ') }) }}
    </div>
  </div>
</template>
