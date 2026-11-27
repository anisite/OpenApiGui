import { isNullable, resolve, schemaType } from './spec';
import type { Issue, Json, Schema } from './types';

function deepEqual(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

const FORMATS: Record<string, [RegExp, string]> = {
  email: [/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'Format email invalide (attendu : nom@domaine.fr)'],
  date: [/^\d{4}-\d{2}-\d{2}$/, 'Format de date attendu : AAAA-MM-JJ'],
  'date-time': [/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/, 'Format date-heure ISO 8601 attendu (2026-01-15T10:00:00Z)'],
  uuid: [/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, 'UUID attendu'],
  uri: [/^[a-z][a-z0-9+.-]*:\/\/\S+$/i, 'URI absolue attendue (https://…)'],
  ipv4: [/^(\d{1,3}\.){3}\d{1,3}$/, 'Adresse IPv4 attendue']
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
      out.push({ path, message: 'La valeur null n\'est pas autorisée' });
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
    if (!ok) out.push({ path, message: 'Ne correspond à aucune des variantes autorisées' });
    return;
  }

  if (s.enum && !s.enum.some((e) => deepEqual(e, v))) {
    out.push({ path, message: `Valeur hors énumération (${s.enum.map(String).join(', ')})` });
    return;
  }
  if (s.const !== undefined && !deepEqual(s.const, v)) {
    out.push({ path, message: `Valeur attendue : ${JSON.stringify(s.const)}` });
    return;
  }

  const t = schemaType(s);
  switch (t) {
    case 'string': {
      if (typeof v !== 'string') { out.push({ path, message: 'Texte attendu' }); return; }
      if (s.minLength !== undefined && v.length < s.minLength) out.push({ path, message: `Au moins ${s.minLength} caractère(s)` });
      if (s.maxLength !== undefined && v.length > s.maxLength) out.push({ path, message: `Au plus ${s.maxLength} caractère(s)` });
      if (s.pattern) {
        try {
          if (!new RegExp(s.pattern).test(v)) out.push({ path, message: `Ne correspond pas au motif ${s.pattern}` });
        } catch { /* motif non supporté par JS : ignoré */ }
      }
      const f = s.format ? FORMATS[s.format] : undefined;
      if (f && !f[0].test(v)) out.push({ path, message: f[1] });
      return;
    }
    case 'integer':
    case 'number': {
      if (typeof v !== 'number' || !Number.isFinite(v)) { out.push({ path, message: 'Nombre attendu' }); return; }
      if (t === 'integer' && !Number.isInteger(v)) out.push({ path, message: 'Nombre entier attendu' });
      // 3.0 : exclusiveMinimum booléen ; 3.1+ : nombre.
      const exMin = typeof s.exclusiveMinimum === 'number' ? s.exclusiveMinimum : undefined;
      const exMax = typeof s.exclusiveMaximum === 'number' ? s.exclusiveMaximum : undefined;
      if (s.minimum !== undefined && (s.exclusiveMinimum === true ? v <= s.minimum : v < s.minimum)) out.push({ path, message: `Doit être ${s.exclusiveMinimum === true ? 'supérieur à' : 'au moins'} ${s.minimum}` });
      if (s.maximum !== undefined && (s.exclusiveMaximum === true ? v >= s.maximum : v > s.maximum)) out.push({ path, message: `Doit être ${s.exclusiveMaximum === true ? 'inférieur à' : 'au plus'} ${s.maximum}` });
      if (exMin !== undefined && v <= exMin) out.push({ path, message: `Doit être supérieur à ${exMin}` });
      if (exMax !== undefined && v >= exMax) out.push({ path, message: `Doit être inférieur à ${exMax}` });
      return;
    }
    case 'boolean':
      if (typeof v !== 'boolean') out.push({ path, message: 'true ou false attendu' });
      return;
    case 'array': {
      if (!Array.isArray(v)) { out.push({ path, message: 'Liste attendue' }); return; }
      if (s.minItems !== undefined && v.length < s.minItems) out.push({ path, message: `Au moins ${s.minItems} élément(s)` });
      if (s.maxItems !== undefined && v.length > s.maxItems) out.push({ path, message: `Au plus ${s.maxItems} élément(s)` });
      v.forEach((item, i) => walk(s.items, item, join(path, i), out, depth + 1));
      return;
    }
    case 'object': {
      if (!isObj(v)) { out.push({ path, message: 'Objet attendu' }); return; }
      for (const key of s.required ?? []) {
        if (v[key] === undefined) out.push({ path: join(path, key), message: 'Champ requis' });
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

/** Valide `value` contre `schema`. Les chemins sont de la forme "address.street" ou "items.0.sku". */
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
