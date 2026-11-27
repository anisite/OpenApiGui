<script setup lang="ts">
import { computed } from 'vue';
import type { Draft } from '../http';
import { bucketOf } from '../params';
import type { Bucket } from '../params';
import { resolve, schemaType } from '../spec';
import type { Operation, Parameter, Rec } from '../types';
import Segmented from './Segmented.vue';

const props = defineProps<{ op: Operation; draft: Draft; issues: Map<string, string> }>();
const emit = defineEmits<{ change: [bucket: Bucket, values: Rec] }>();

const TITLES: Record<Bucket, string> = { path: 'Chemin', query: 'Requête', header: 'En-têtes' };

const sections = computed(() =>
  (['path', 'query', 'header'] as Bucket[])
    .map((b) => {
      const declared = props.op.parameters.filter((x) => bucketOf(x) === b);
      // En-têtes ajoutés par un cas mais absents du spec : on les garde visibles.
      const extra = b === 'header'
        ? Object.keys(props.draft.header).filter((k) => !declared.some((d) => d.name.toLowerCase() === k.toLowerCase()))
        : [];
      return { bucket: b, declared, extra };
    })
    .filter((x) => x.declared.length || x.extra.length)
);
const cookies = computed(() => props.op.parameters.filter((x) => x.in === 'cookie'));

const typeOf = (p: Parameter) => schemaType(resolve(p.schema)) ?? 'string';
const enumOf = (p: Parameter) => resolve(p.schema).enum ?? [];
const set = (b: Bucket, name: string, value: string) => emit('change', b, { ...props.draft[b], [name]: value });
const onInput = (b: Bucket, name: string, e: Event) => set(b, name, (e.target as HTMLInputElement).value);
</script>

<template>
  <div class="oag-params">
    <section v-for="sec in sections" :key="sec.bucket" class="oag-param-section">
      <h3 class="oag-subtitle">{{ TITLES[sec.bucket] }}</h3>
      <div class="oag-fields">
        <div v-for="param in sec.declared" :key="`${param.in}:${param.name}`" class="oag-field">
          <div class="oag-field-head">
            <span class="oag-field-name">{{ param.name }}</span>
            <span class="oag-field-type">{{ typeOf(param) }}</span>
            <span class="oag-grow" />
            <span v-if="param.required" class="oag-badge oag-badge-required">requis</span>
            <span v-else class="oag-optional">optionnel</span>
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
            <span class="oag-field-type">ajouté par le cas</span>
          </div>
          <input class="oag-input" type="text" :aria-label="k" :value="draft.header[k]" @input="(e) => onInput('header', k, e)">
        </div>
      </div>
    </section>

    <div v-if="cookies.length" class="oag-hint">
      Cookies déclarés ({{ cookies.map((c) => c.name).join(', ') }}) : un navigateur ne permet pas de les fixer ici.
    </div>
    <div v-if="!sections.length && !cookies.length" class="oag-hint">
      Cet endpoint n'a ni paramètre de chemin, ni de requête, ni d'en-tête déclaré.
    </div>
  </div>
</template>
