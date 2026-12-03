import { t } from './i18n';
import type { MessageKey } from './i18n';
import { isNullable, resolve, schemaType } from './spec';
import type { Issue, Json, Schema } from './types';

function deepEqual(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/** Formats connus : l'expression qui les reconnaît et la clé du message d'erreur (traduit au moment de l'erreur). */
const FORMATS: Record<string, [RegExp, MessageKey]> = {
  email: [/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'v.fmt.email'],
  date: [/^\d{4}-\d{2}-\d{2}$/, 'v.fmt.date'],
  'date-time': [/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/, 'v.fmt.date-time'],
  uuid: [/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, 'v.fmt.uuid'],
  uri: [/^[a-z][a-z0-9+.-]*:\/\/\S+$/i, 'v.fmt.uri'],
  ipv4: [/^(\d{1,3}\.){3}\d{1,3}$/, 'v.fmt.ipv4']
};

function isObj(v: unknown): v is Record<string, Json> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function join(path: string, key: string | number): string {
  return path ? `${path}.${key}` : String(key);
}

function walk(raw: Schema | undefined, v: Json | undefined, path: string, out: Issue[], depth: number): void {
  if (v === undefined || depth > 12) return;
  const s = resolve(raw);

  if (v === null) {
    if (!isNullable(s) && schemaType(s) !== 'null' && s.type !== undefined) {
      out.push({ path, message: t('v.nullNotAllowed') });
    }
    return;
  }

  const variants = s.oneOf ?? s.anyOf;
  if (variants?.length) {
    const ok = variants.some((variant) => {
      const sub: Issue[] = [];
      walk(variant, v, path, sub, depth + 1);
      return sub.length === 0;
    });
    if (!ok) out.push({ path, message: t('v.noVariant') });
    return;
  }

  if (s.enum && !s.enum.some((e) => deepEqual(e, v))) {
    out.push({ path, message: t('v.enum', { values: s.enum.map(String).join(', ') }) });
    return;
  }
  if (s.const !== undefined && !deepEqual(s.const, v)) {
    out.push({ path, message: t('v.const', { value: JSON.stringify(s.const) }) });
    return;
  }

  const type = schemaType(s);
  switch (type) {
    case 'string': {
      if (typeof v !== 'string') { out.push({ path, message: t('v.string') }); return; }
      if (s.minLength !== undefined && v.length < s.minLength) out.push({ path, message: t('v.minLength', { count: s.minLength }) });
      if (s.maxLength !== undefined && v.length > s.maxLength) out.push({ path, message: t('v.maxLength', { count: s.maxLength }) });
      if (s.pattern) {
        try {
          if (!new RegExp(s.pattern).test(v)) out.push({ path, message: t('v.pattern', { pattern: s.pattern }) });
        } catch { /* motif non supporté par JS : ignoré */ }
      }
      const f = s.format ? FORMATS[s.format] : undefined;
      if (f && !f[0].test(v)) out.push({ path, message: t(f[1]) });
      return;
    }
    case 'integer':
    case 'number': {
      if (typeof v !== 'number' || !Number.isFinite(v)) { out.push({ path, message: t('v.number') }); return; }
      if (type === 'integer' && !Number.isInteger(v)) out.push({ path, message: t('v.integer') });
      // 3.0 : exclusiveMinimum booléen ; 3.1+ : nombre.
      const exMin = typeof s.exclusiveMinimum === 'number' ? s.exclusiveMinimum : undefined;
      const exMax = typeof s.exclusiveMaximum === 'number' ? s.exclusiveMaximum : undefined;
      if (s.minimum !== undefined && (s.exclusiveMinimum === true ? v <= s.minimum : v < s.minimum)) out.push({ path, message: t(s.exclusiveMinimum === true ? 'v.gt' : 'v.gte', { n: s.minimum }) });
      if (s.maximum !== undefined && (s.exclusiveMaximum === true ? v >= s.maximum : v > s.maximum)) out.push({ path, message: t(s.exclusiveMaximum === true ? 'v.lt' : 'v.lte', { n: s.maximum }) });
      if (exMin !== undefined && v <= exMin) out.push({ path, message: t('v.gt', { n: exMin }) });
      if (exMax !== undefined && v >= exMax) out.push({ path, message: t('v.lt', { n: exMax }) });
      return;
    }
    case 'boolean':
      if (typeof v !== 'boolean') out.push({ path, message: t('v.boolean') });
      return;
    case 'array': {
      if (!Array.isArray(v)) { out.push({ path, message: t('v.array') }); return; }
      if (s.minItems !== undefined && v.length < s.minItems) out.push({ path, message: t('v.minItems', { count: s.minItems }) });
      if (s.maxItems !== undefined && v.length > s.maxItems) out.push({ path, message: t('v.maxItems', { count: s.maxItems }) });
      v.forEach((item, i) => walk(s.items, item, join(path, i), out, depth + 1));
      return;
    }
    case 'object': {
      if (!isObj(v)) { out.push({ path, message: t('v.object') }); return; }
      for (const key of s.required ?? []) {
        if (v[key] === undefined) out.push({ path: join(path, key), message: t('v.required') });
      }
      const props = s.properties ?? {};
      for (const [key, val] of Object.entries(v)) {
        if (props[key]) walk(props[key], val, join(path, key), out, depth + 1);
        else if (typeof s.additionalProperties === 'object') walk(s.additionalProperties, val, join(path, key), out, depth + 1);
      }
      return;
    }
    default:
      return;
  }
}

/** Valide `value` contre `schema`. Les chemins sont de la forme "address.street" ou "items.0.sku". Les messages sont dans la langue courante. */
export function validate(schema: Schema | undefined, value: Json | undefined): Issue[] {
  const out: Issue[] = [];
  walk(schema, value, '', out, 0);
  return out;
}

export function issueMap(issues: Issue[]): Map<string, string> {
  const m = new Map<string, string>();
  for (const i of issues) if (!m.has(i.path)) m.set(i.path, i.message);
  return m;
}
