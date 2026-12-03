<script setup lang="ts">
import { computed, ref } from 'vue';
import { generate } from '../generate';
import { t } from '../i18n';
import { refName, resolve, schemaType } from '../spec';
import type { Json, Schema } from '../types';
import { validate } from '../validate';
import FieldShell from './FieldShell.vue';
import JsonTextField from './JsonTextField.vue';
import NumberInput from './NumberInput.vue';
import Segmented from './Segmented.vue';

/**
 * Éditeur de valeur guidé par un JSON Schema. Récursif : objets, listes et variantes
 * (oneOf/anyOf) s'affichent avec ce même composant.
 */
const props = defineProps<{
  schema: Schema | undefined;
  modelValue: Json | undefined;
  name: string;
  /** Chemin pointé ("address.street") : sert à retrouver l'erreur du champ. */
  path: string;
  required: boolean;
  issues: Map<string, string>;
  /** Sans en-tête de champ (racine, éléments de liste, variante d'union). */
  bare?: boolean;
}>();
const emit = defineEmits<{ 'update:modelValue': [value: Json | undefined] }>();

const set = (v: Json | undefined) => emit('update:modelValue', v);
const isObj = (v: unknown): v is Record<string, Json> => typeof v === 'object' && v !== null && !Array.isArray(v);
const join = (path: string, key: string | number) => (path ? `${path}.${key}` : String(key));

const s = computed(() => resolve(props.schema));
const variants = computed<Schema[]>(() => s.value.oneOf ?? s.value.anyOf ?? []);

type Kind = 'union' | 'enum' | 'object' | 'array' | 'boolean' | 'number' | 'binary' | 'string' | 'json';
const kind = computed<Kind>(() => {
  if (variants.value.length) return 'union';
  if (s.value.enum?.length) return 'enum';
  const type = schemaType(s.value);
  if (type === 'object') return 'object';
  if (type === 'array') return 'array';
  if (type === 'boolean') return 'boolean';
  if (type === 'integer' || type === 'number') return 'number';
  if (type === 'string') return s.value.format === 'binary' ? 'binary' : 'string';
  return 'json';
});

const error = computed(() => props.issues.get(props.path));

const typeText = computed(() => {
  if (kind.value === 'union') return t('union.label');
  const type = schemaType(s.value) ?? 'any';
  const parts = [type === 'array' ? `array<${schemaType(resolve(s.value.items)) ?? 'any'}>` : type];
  if (s.value.format) parts.push(s.value.format);
  if (s.value.enum) parts.push('enum');
  return parts.join(' · ');
});

const hint = computed(() => {
  const x = s.value;
  const out: string[] = [];
  if (x.description) out.push(x.description);
  if (x.minLength !== undefined || x.maxLength !== undefined) {
    out.push(x.minLength !== undefined && x.maxLength !== undefined
      ? t('hint.lengthRange', { min: x.minLength, max: x.maxLength })
      : x.minLength !== undefined ? t('hint.minLength', { n: x.minLength }) : t('hint.maxLength', { n: x.maxLength as number }));
  }
  if (x.pattern) out.push(t('hint.pattern', { pattern: x.pattern }));
  if (x.minimum !== undefined || x.maximum !== undefined) out.push(`${x.minimum ?? '−∞'} … ${x.maximum ?? '+∞'}`);
  if (x.minItems !== undefined) out.push(t('hint.minItems', { count: x.minItems }));
  if (x.default !== undefined) out.push(t('hint.default', { value: JSON.stringify(x.default) }));
  if (x.deprecated) out.push(t('hint.deprecated'));
  return out.join(' · ');
});

/* ---- énumérations ---- */
const enumValues = computed<Json[]>(() => s.value.enum ?? []);
const enumCurrent = computed(() => (props.modelValue === undefined ? undefined : String(props.modelValue)));
const fromString = (str: string | undefined): Json | undefined => enumValues.value.find((v) => String(v) === str);

/* ---- booléens ---- */
const boolCurrent = computed(() => (typeof props.modelValue === 'boolean' ? String(props.modelValue) : undefined));

/* ---- chaînes ---- */
const inputType = computed(() => (s.value.format === 'date' ? 'date' : s.value.format === 'password' ? 'password' : 'text'));
const shownText = computed(() => {
  const v = props.modelValue;
  return v === undefined || v === null ? '' : typeof v === 'string' ? v : JSON.stringify(v);
});
const onText = (e: Event) => {
  const raw = (e.target as HTMLInputElement).value;
  set(raw === '' ? undefined : raw);
};

/* ---- objets ---- */
const properties = computed(() => Object.entries(s.value.properties ?? {}).filter(([, sub]) => !resolve(sub).readOnly));
const requiredSet = computed(() => new Set(s.value.required ?? []));
const sortedProps = computed(() => [...properties.value].sort((a, b) => Number(requiredSet.value.has(b[0])) - Number(requiredSet.value.has(a[0]))));
const obj = computed(() => (isObj(props.modelValue) ? props.modelValue : {}));
const notSet = computed(() => props.modelValue === undefined && !props.required);
function setKey(key: string, v: Json | undefined) {
  const next = { ...obj.value };
  if (v === undefined) delete next[key]; else next[key] = v;
  set(next);
}

/* ---- listes ---- */
const arr = computed<Json[]>(() => (Array.isArray(props.modelValue) ? props.modelValue : []));
const newItem = (): Json => generate(s.value.items, 'min') ?? (schemaType(resolve(s.value.items)) === 'object' ? {} : '');
const setItem = (i: number, v: Json | undefined) => set(arr.value.map((x, j) => (j === i ? (v as Json) : x)));
const removeItem = (i: number) => set(arr.value.filter((_, j) => j !== i));
const addItem = () => set([...arr.value, newItem()]);

/* ---- variantes (oneOf / anyOf) ---- */
const guess = () => {
  const i = variants.value.findIndex((v) => props.modelValue !== undefined && validate(v, props.modelValue).length === 0);
  return i >= 0 ? i : 0;
};
const variantIdx = ref(guess());
const variantLabel = (v: Schema, i: number) => resolve(v).title ?? refName(v) ?? schemaType(resolve(v)) ?? t('union.fallback', { n: i + 1 });
function pickVariant(e: Event) {
  const i = Number((e.target as HTMLSelectElement).value);
  variantIdx.value = i;
  set(generate(variants.value[i], 'min'));
}
const onEnumSelect = (e: Event) => set(fromString((e.target as HTMLSelectElement).value || undefined));
</script>

<template>
  <!-- variantes -->
  <FieldShell v-if="kind === 'union'" :name="name" :type-text="typeText" :required="required" :error="error" :bare="bare">
    <template #actions>
      <select class="oag-input oag-input-small" :aria-label="t('union.aria', { name })" :value="variantIdx" @change="pickVariant">
        <option v-for="(v, i) in variants" :key="i" :value="i">{{ variantLabel(v, i) }}</option>
      </select>
    </template>
    <SchemaEditor
      :schema="variants[variantIdx]" :model-value="modelValue" :name="name" :path="path"
      :required="required" :issues="issues" bare @update:model-value="set"
    />
  </FieldShell>

  <!-- énumération -->
  <FieldShell v-else-if="kind === 'enum'" :name="name" :type-text="typeText" :required="required" :error="error" :hint="hint" :bare="bare">
    <Segmented
      v-if="enumValues.length <= 4" :label="name" :model-value="enumCurrent" :allow-clear="!required"
      :options="enumValues.map((v) => ({ label: String(v), value: String(v) }))"
      @update:model-value="(v) => set(fromString(v))"
    />
    <select v-else class="oag-input" :aria-label="name" :value="enumCurrent ?? ''" @change="onEnumSelect">
      <option value="" />
      <option v-for="v in enumValues" :key="String(v)" :value="String(v)">{{ String(v) }}</option>
    </select>
  </FieldShell>

  <!-- objet -->
  <template v-else-if="kind === 'object'">
    <FieldShell v-if="!properties.length" :name="name" :type-text="typeText" :required="required" :error="error" :bare="bare">
      <JsonTextField :model-value="modelValue" :name="name" @update:model-value="set" />
    </FieldShell>
    <div v-else-if="bare" class="oag-fields">
      <SchemaEditor
        v-for="[key, sub] in sortedProps" :key="key" :name="key" :schema="sub" :path="join(path, key)"
        :required="requiredSet.has(key)" :model-value="obj[key]" :issues="issues" @update:model-value="(v) => setKey(key, v)"
      />
    </div>
    <FieldShell v-else-if="notSet" :name="name" :type-text="typeText" :required="false">
      <template #actions>
        <button type="button" class="oag-btn oag-btn-small" @click="set(generate(s, 'min') ?? {})">{{ t('obj.add') }}</button>
      </template>
      <div class="oag-hint">{{ t('obj.notSet', { count: properties.length }) }}</div>
    </FieldShell>
    <section v-else class="oag-group" :aria-label="name">
      <div class="oag-field-head">
        <span class="oag-field-name">{{ name }}</span>
        <span class="oag-field-type">{{ typeText }}</span>
        <span class="oag-grow" />
        <button v-if="!required" type="button" class="oag-btn oag-btn-small" @click="set(undefined)">{{ t('obj.remove') }}</button>
        <span v-if="required" class="oag-badge oag-badge-required">{{ t('field.required') }}</span>
        <span v-else class="oag-optional">{{ t('field.optional') }}</span>
      </div>
      <div v-if="error" class="oag-error" role="alert">{{ error }}</div>
      <div class="oag-fields">
        <SchemaEditor
          v-for="[key, sub] in sortedProps" :key="key" :name="key" :schema="sub" :path="join(path, key)"
          :required="requiredSet.has(key)" :model-value="obj[key]" :issues="issues" @update:model-value="(v) => setKey(key, v)"
        />
      </div>
    </section>
  </template>

  <!-- liste -->
  <FieldShell v-else-if="kind === 'array'" :name="name" :type-text="typeText" :required="required" :error="error" :hint="hint" :bare="bare">
    <div class="oag-array">
      <div v-for="(item, i) in arr" :key="i" class="oag-array-item">
        <div class="oag-array-body">
          <SchemaEditor
            bare :name="`${name}[${i}]`" :schema="s.items" :path="join(path, i)" required
            :model-value="item" :issues="issues" @update:model-value="(v) => setItem(i, v)"
          />
        </div>
        <button type="button" class="oag-btn oag-btn-small" :aria-label="t('arr.removeItem', { n: i + 1 })" @click="removeItem(i)">×</button>
      </div>
      <button type="button" class="oag-btn oag-btn-small" @click="addItem">{{ t('arr.add') }}</button>
    </div>
  </FieldShell>

  <!-- booléen -->
  <FieldShell v-else-if="kind === 'boolean'" :name="name" :type-text="typeText" :required="required" :error="error" :hint="hint" :bare="bare">
    <Segmented
      :label="name" :model-value="boolCurrent" :allow-clear="!required" :options="[{ label: 'true', value: 'true' }, { label: 'false', value: 'false' }]"
      @update:model-value="(v) => set(v === undefined ? undefined : v === 'true')"
    />
  </FieldShell>

  <!-- nombre -->
  <FieldShell v-else-if="kind === 'number'" :name="name" :type-text="typeText" :required="required" :error="error" :hint="hint" :bare="bare">
    <NumberInput :model-value="modelValue" :name="name" :invalid="!!error" @update:model-value="set" />
  </FieldShell>

  <!-- fichier -->
  <FieldShell v-else-if="kind === 'binary'" :name="name" :type-text="typeText" :required="required" :error="error" :bare="bare">
    <div class="oag-hint">{{ t('binary.unsupported') }}</div>
  </FieldShell>

  <!-- texte -->
  <FieldShell v-else-if="kind === 'string'" :name="name" :type-text="typeText" :required="required" :error="error" :hint="hint" :bare="bare">
    <input
      class="oag-input" :type="inputType" :value="shownText" :aria-label="name" :aria-invalid="!!error"
      :placeholder="s.format ?? ''" @input="onText"
    >
  </FieldShell>

  <!-- type inconnu : JSON brut -->
  <FieldShell v-else :name="name" :type-text="typeText" :required="required" :error="error" :hint="hint" :bare="bare">
    <JsonTextField :model-value="modelValue" :name="name" :rows="3" @update:model-value="set" />
  </FieldShell>
</template>
