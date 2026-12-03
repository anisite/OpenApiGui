import { t } from './i18n';
import type { MessageKey } from './i18n';
import { resolve, schemaType } from './spec';
import type { Json, Schema } from './types';

export type GenMode = 'min' | 'full';

/** Valeurs d'exemple choisies d'après le nom du champ (français ou anglais) ; le texte vient du catalogue de la langue courante. */
const BY_NAME: [RegExp, MessageKey][] = [
  [/e-?mail|courriel/i, 'sample.email'],
  [/phone|tel/i, 'sample.phone'],
  [/first.?name|prenom/i, 'sample.firstName'],
  [/last.?name|family.?name|^nom$/i, 'sample.lastName'],
  [/url|uri|link/i, 'sample.url'],
  [/^name$|nom/i, 'sample.name']
];

function genString(s: Schema, name: string): string {
  let out: string;
  switch (s.format) {
    case 'email': out = t('sample.email'); break;
    case 'date': out = '2026-01-15'; break;
    case 'date-time': out = '2026-01-15T10:00:00Z'; break;
    case 'uuid': out = '3fa85f64-5717-4562-b3fc-2c963f66afa6'; break;
    case 'uri': case 'url': out = t('sample.url'); break;
    case 'ipv4': out = '192.168.0.1'; break;
    case 'byte': out = 'ZXhlbXBsZQ=='; break;
    case 'password': out = t('sample.password'); break;
    default: { const key = BY_NAME.find(([re]) => re.test(name))?.[1]; out = t(key ?? 'sample.string'); }
  }
  if (s.minLength !== undefined && out.length < s.minLength) out = out.padEnd(s.minLength, 'x');
  if (s.maxLength !== undefined && out.length > s.maxLength) out = out.slice(0, s.maxLength);
  return out;
}

function genNumber(s: Schema, integer: boolean): number {
  let n = s.minimum ?? (typeof s.exclusiveMinimum === 'number' ? s.exclusiveMinimum + 1 : 1);
  if (s.exclusiveMinimum === true) n = (s.minimum ?? 0) + 1;
  if (s.maximum !== undefined && n > s.maximum) n = s.maximum;
  return integer ? Math.trunc(n) : n;
}

/**
 * Génère une valeur plausible pour un schéma.
 * - 'min'  : seulement les champs requis
 * - 'full' : tous les champs (hors readOnly)
 * Retourne undefined quand rien de raisonnable ne peut être produit.
 */
export function generate(schema: Schema | undefined, mode: GenMode, name = '', depth = 0): Json | undefined {
  if (depth > 5) return undefined;
  const s = resolve(schema);

  if (s.example !== undefined) return s.example;
  if (Array.isArray(s.examples) && s.examples.length) return s.examples[0];
  if (s.default !== undefined) return s.default;
  if (s.const !== undefined) return s.const;
  if (s.enum?.length) return s.enum[0];

  const variants = s.oneOf ?? s.anyOf;
  if (variants?.length) return generate(variants[0], mode, name, depth + 1);

  switch (schemaType(s)) {
    case 'object': {
      const out: Record<string, Json> = {};
      const required = new Set(s.required ?? []);
      for (const [key, sub] of Object.entries(s.properties ?? {})) {
        if (resolve(sub).readOnly) continue;
        if (mode === 'min' && !required.has(key)) continue;
        const v = generate(sub, mode, key, depth + 1);
        if (v !== undefined) out[key] = v;
      }
      return out;
    }
    case 'array': {
      const item = generate(s.items, mode, name, depth + 1);
      if (item === undefined) return [];
      if (mode === 'min' && !(s.minItems && s.minItems > 0)) return [];
      return [item];
    }
    case 'string': return genString(s, name);
    case 'integer': return genNumber(s, true);
    case 'number': return genNumber(s, false);
    case 'boolean': return mode === 'full';
    default:
      // Schéma libre ({}) : objet vide à la racine, rien en profondeur.
      return depth === 0 ? {} : undefined;
  }
}
