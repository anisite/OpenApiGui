import type { ApiSpec, CaseDef, Json, Operation, Rec } from './types';

/** Valeurs en cours d'édition pour une opération. */
export interface Draft {
  caseId: string | null;
  body: Json | undefined;
  path: Rec;
  query: Rec;
  header: Rec;
  dirty: boolean;
}

const clone = <T,>(v: T): T => (v === undefined ? v : (JSON.parse(JSON.stringify(v)) as T));

export function draftFromCase(c: CaseDef | undefined): Draft {
  return {
    caseId: c?.id ?? null,
    body: clone(c?.body),
    path: { ...(c?.path ?? {}) },
    query: { ...(c?.query ?? {}) },
    header: { ...(c?.headers ?? {}) },
    dirty: false
  };
}

export type Credentials = Record<string, string>;

export interface BuiltRequest {
  method: string;
  url: string;
  headers: Record<string, string>;
  body?:
    | { kind: 'text'; text: string }
    | { kind: 'form' | 'multipart'; fields: [string, string][] };
}

function authFor(op: Operation, spec: ApiSpec, creds: Credentials, headers: Record<string, string>, query: [string, string][]): void {
  for (const id of op.security) {
    const value = creds[id];
    const scheme = spec.securitySchemes.find((s) => s.id === id);
    if (!value || !scheme) continue;
    if (scheme.type === 'apiKey' && scheme.name) {
      if (scheme.in === 'query') query.push([scheme.name, value]);
      else if (scheme.in === 'header') headers[scheme.name] = value;
      // cookie : un navigateur ne permet pas de fixer l'en-tête Cookie.
    } else if (scheme.type === 'http' && scheme.scheme?.toLowerCase() === 'basic') {
      headers['Authorization'] = 'Basic ' + btoa(unescape(encodeURIComponent(value)));
    } else if (scheme.type === 'http' || scheme.type === 'oauth2' || scheme.type === 'openIdConnect') {
      headers['Authorization'] = `Bearer ${value}`;
    }
  }
}

export function buildRequest(op: Operation, draft: Draft, baseUrl: string, spec: ApiSpec, creds: Credentials): BuiltRequest {
  let path = op.path.replace(/\{([^}]+)\}/g, (m, name: string) => {
    const v = draft.path[name];
    return v ? encodeURIComponent(v) : m;
  });
  path = path.startsWith('/') ? path : '/' + path;

  const query: [string, string][] = [];
  for (const [k, v] of Object.entries(draft.query)) if (v !== '') query.push([k, v]);

  const headers: Record<string, string> = {};
  for (const [k, v] of Object.entries(draft.header)) if (v !== '') headers[k] = v;
  if (!Object.keys(headers).some((h) => h.toLowerCase() === 'accept')) {
    headers['Accept'] = 'application/json, text/plain;q=0.9, */*;q=0.8';
  }

  authFor(op, spec, creds, headers, query);

  const rawQuery = op.parameters
    .filter((p) => p.in === 'querystring' && draft.query[p.name])
    .map((p) => draft.query[p.name].replace(/^\?/, ''));
  const qs = [...query.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`), ...rawQuery].join('&');
  const url = baseUrl.replace(/\/+$/, '') + path + (qs ? '?' + qs : '');

  const req: BuiltRequest = { method: op.method, url, headers };

  if (draft.body !== undefined && op.body) {
    const kind = op.body.kind;
    if (kind === 'json') {
      const ct = op.body.mediaType.includes('*') ? 'application/json' : op.body.mediaType;
      headers['Content-Type'] = ct;
      req.body = { kind: 'text', text: typeof draft.body === 'string' ? draft.body : JSON.stringify(draft.body) };
    } else if (kind === 'form' || kind === 'multipart') {
      const fields: [string, string][] = [];
      if (draft.body && typeof draft.body === 'object' && !Array.isArray(draft.body)) {
        for (const [k, v] of Object.entries(draft.body)) {
          if (v === undefined || v === null) continue;
          fields.push([k, typeof v === 'string' ? v : JSON.stringify(v)]);
        }
      }
      if (kind === 'form') headers['Content-Type'] = 'application/x-www-form-urlencoded';
      req.body = { kind, fields };
    } else {
      headers['Content-Type'] = op.body.mediaType;
      req.body = { kind: 'text', text: typeof draft.body === 'string' ? draft.body : JSON.stringify(draft.body) };
    }
  }
  return req;
}

export interface ResponseData {
  status: number;
  statusText: string;
  ms: number;
  size: number;
  contentType: string;
  headers: [string, string][];
  text?: string;
  json?: Json;
  blobUrl?: string;
  error?: string;
}

const TEXTUAL = /^(text\/|application\/(json|xml|javascript|x-www-form-urlencoded|yaml|problem\+json)|.*\+(json|xml))/i;

export async function send(req: BuiltRequest): Promise<ResponseData> {
  const started = performance.now();
  const init: RequestInit = { method: req.method, headers: { ...req.headers } };
  if (req.body) {
    if (req.body.kind === 'text') init.body = req.body.text;
    else if (req.body.kind === 'form') init.body = new URLSearchParams(req.body.fields).toString();
    else {
      const fd = new FormData();
      for (const [k, v] of req.body.fields) fd.append(k, v);
      init.body = fd;
      delete (init.headers as Record<string, string>)['Content-Type']; // le navigateur ajoute la frontière
    }
  }
  try {
    const res = await fetch(req.url, init);
    const buf = await res.arrayBuffer();
    const ms = Math.round(performance.now() - started);
    const contentType = res.headers.get('content-type') ?? '';
    const out: ResponseData = {
      status: res.status, statusText: res.statusText, ms, size: buf.byteLength, contentType,
      headers: Array.from(res.headers.entries())
    };
    if (!buf.byteLength) return out;
    if (!contentType || TEXTUAL.test(contentType)) {
      out.text = new TextDecoder().decode(buf);
      if (/json/i.test(contentType) || /^\s*[[{]/.test(out.text)) {
        try { out.json = JSON.parse(out.text) as Json; } catch { /* texte brut */ }
      }
    } else {
      out.blobUrl = URL.createObjectURL(new Blob([buf], { type: contentType }));
    }
    return out;
  } catch (e) {
    return {
      status: 0, statusText: '', ms: Math.round(performance.now() - started), size: 0, contentType: '', headers: [],
      error: `${(e as Error).message}. Causes fréquentes : API injoignable, certificat invalide, ou appel d'une autre origine sans en-têtes CORS.`
    };
  }
}

const sh = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`;

export function toCurl(req: BuiltRequest): string {
  const parts = ['curl', '-X', req.method, sh(req.url)];
  for (const [k, v] of Object.entries(req.headers)) {
    if (req.body?.kind === 'multipart' && k.toLowerCase() === 'content-type') continue;
    parts.push('-H', sh(`${k}: ${v}`));
  }
  if (req.body?.kind === 'text') parts.push('--data-raw', sh(req.body.text));
  else if (req.body?.kind === 'form') for (const [k, v] of req.body.fields) parts.push('--data-urlencode', sh(`${k}=${v}`));
  else if (req.body?.kind === 'multipart') for (const [k, v] of req.body.fields) parts.push('-F', sh(`${k}=${v}`));
  return parts.join(' ');
}

export function formatSize(n: number): string {
  if (n < 1024) return `${n} o`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} Ko`;
  return `${(n / 1024 / 1024).toFixed(1)} Mo`;
}
