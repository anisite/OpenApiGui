import { t } from './i18n';
import { resolve, schemaType } from './spec';
import type { Draft } from './http';
import type { Json, Operation, Parameter, Schema } from './types';
import { validate } from './validate';

export type Bucket = 'path' | 'query' | 'header';

/** En-têtes qu'un navigateur refuse de fixer (il les gère lui-même) : les saisir n'aurait aucun effet. */
const FORBIDDEN = new Set([
  'accept-charset', 'accept-encoding', 'access-control-request-headers', 'access-control-request-method', 'connection',
  'content-length', 'cookie', 'cookie2', 'date', 'dnt', 'expect', 'host', 'keep-alive', 'origin', 'referer', 'te',
  'trailer', 'transfer-encoding', 'upgrade', 'via'
]);
export const isForbiddenHeader = (name: string): boolean => {
  const n = name.trim().toLowerCase();
  return FORBIDDEN.has(n) || n.startsWith('proxy-') || n.startsWith('sec-');
};

/** Dans quelle partie du brouillon vit ce paramètre (les cookies ne sont pas gérés). */
export const bucketOf = (p: Parameter): Bucket | undefined =>
  p.in === 'path' ? 'path' : p.in === 'header' ? 'header' : p.in === 'cookie' ? undefined : 'query';

function coerce(s: Schema | undefined, v: string): Json | undefined {
  const t = schemaType(resolve(s));
  if (t === 'integer' || t === 'number') {
    const n = Number(v);
    return Number.isNaN(n) ? v : n;
  }
  if (t === 'boolean') return v === 'true' ? true : v === 'false' ? false : v;
  if (t === 'array' || t === 'object') return undefined; // saisie libre : pas de validation
  return v;
}

/** Erreurs de paramètres, indexées "in:name". */
export function paramIssues(op: Operation, draft: Draft): Map<string, string> {
  const out = new Map<string, string>();
  for (const p of op.parameters) {
    const b = bucketOf(p);
    if (!b) continue;
    const v = draft[b][p.name];
    const key = `${p.in}:${p.name}`;
    if (!v) {
      if (p.required) out.set(key, t('param.required'));
      continue;
    }
    const value = coerce(p.schema, v);
    if (value === undefined) continue;
    const issue = validate(p.schema, value)[0];
    if (issue) out.set(key, issue.message);
  }
  return out;
}
