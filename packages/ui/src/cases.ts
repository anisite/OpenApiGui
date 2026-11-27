import { generate } from './generate';
import { resolve, schemaType } from './spec';
import type { CaseDef, Json, Operation, Rec, Schema } from './types';

/* ------------------------------------------------------------------ */
/* Cas issus du spec et générés depuis le schéma                       */
/* ------------------------------------------------------------------ */

const clone = <T,>(v: T): T => (v === undefined ? v : (JSON.parse(JSON.stringify(v)) as T));

function paramValue(v: Json | undefined): string {
  if (v === undefined || v === null) return '';
  return Array.isArray(v) ? v.join(',') : typeof v === 'object' ? JSON.stringify(v) : String(v);
}

function paramsFor(op: Operation, mode: 'min' | 'full'): { path: Rec; query: Rec; headers: Rec } {
  const out = { path: {} as Rec, query: {} as Rec, headers: {} as Rec };
  for (const p of op.parameters) {
    if (mode === 'min' && !p.required) continue;
    const v = p.example !== undefined ? p.example : generate(p.schema, mode, p.name);
    const s = paramValue(v);
    if (!s) continue;
    if (p.in === 'path') out.path[p.name] = s;
    else if (p.in === 'query') out.query[p.name] = s;
    else if (p.in === 'header') out.headers[p.name] = s;
  }
  return out;
}

const hasContent = (c: { body?: Json; path?: Rec; query?: Rec; headers?: Rec }) =>
  c.body !== undefined || [c.path, c.query, c.headers].some((r) => r && Object.keys(r).length);

/** Cas tirés des exemples déclarés dans le spec. */
export function specCases(op: Operation): CaseDef[] {
  const out: CaseDef[] = [];
  const withExamples = op.parameters.filter((p) => p.example !== undefined);
  const examplePath: Rec = {}, exampleQuery: Rec = {}, exampleHeaders: Rec = {};
  for (const p of withExamples) {
    const s = paramValue(p.example);
    if (p.in === 'path') examplePath[p.name] = s;
    else if (p.in === 'query') exampleQuery[p.name] = s;
    else if (p.in === 'header') exampleHeaders[p.name] = s;
  }

  const examples = op.body?.examples ?? [];
  examples.forEach((ex, i) => {
    out.push({
      id: `spec:${i}`,
      name: examples.length === 1 ? 'Exemple du spec' : ex.summary || ex.name,
      description: examples.length === 1 ? ex.summary : ex.name !== ex.summary ? ex.name : undefined,
      source: 'spec',
      body: clone(ex.value),
      path: { ...examplePath }, query: { ...exampleQuery }, headers: { ...exampleHeaders }
    });
  });
  if (!out.length && withExamples.length) {
    out.push({ id: 'spec:params', name: 'Exemple du spec', source: 'spec', path: examplePath, query: exampleQuery, headers: exampleHeaders });
  }
  return out;
}

function supportsBody(op: Operation): boolean {
  return !!op.body && ['json', 'form', 'multipart', 'text'].includes(op.body.kind);
}

/** Cas générés depuis le schéma : minimal, complet, puis quelques cas invalides. */
export function generatedCases(op: Operation): CaseDef[] {
  const out: CaseDef[] = [];
  const bodyOf = (mode: 'min' | 'full') => (supportsBody(op) ? generate(op.body!.schema, mode, '') : undefined);

  const min = { body: bodyOf('min'), ...paramsFor(op, 'min') };
  const full = { body: bodyOf('full'), ...paramsFor(op, 'full') };
  const same = JSON.stringify(min) === JSON.stringify(full);

  if (hasContent(min) || hasContent(full)) {
    if (same) {
      out.push({ id: 'gen:min', name: 'Valeurs d\'exemple', description: 'Généré depuis le schéma.', source: 'generated', ...clone(full) });
    } else {
      out.push({ id: 'gen:min', name: 'Minimal (champs requis)', description: 'Seulement les champs et paramètres obligatoires, générés depuis le schéma.', source: 'generated', ...clone(min) });
      out.push({ id: 'gen:full', name: 'Complet (tous les champs)', description: 'Tous les champs et paramètres, générés depuis le schéma.', source: 'generated', ...clone(full) });
    }
  }

  // Cas invalides : un champ requis absent, une valeur hors format, une valeur hors énumération.
  const schema = op.body?.schema ? resolve(op.body.schema) : undefined;
  if (schema && supportsBody(op) && schemaType(schema) === 'object' && full.body && typeof full.body === 'object' && !Array.isArray(full.body)) {
    const invalid: CaseDef[] = [];
    const base = full.body as Record<string, Json>;
    for (const key of (schema.required ?? []).slice(0, 3)) {
      if (!(key in base)) continue;
      const b = clone(base);
      delete b[key];
      invalid.push({ id: `gen:missing:${key}`, name: `${key} manquant`, description: 'Champ requis absent : l\'API devrait refuser la requête.', source: 'generated', body: b, path: full.path, query: full.query, headers: full.headers });
    }
    for (const [key, sub] of Object.entries(schema.properties ?? {})) {
      const s = resolve(sub as Schema);
      const val = base[key];
      if (val === undefined) continue;
      if (s.enum?.length && invalid.length < 4) {
        invalid.push({ id: `gen:enum:${key}`, name: `${key} hors liste`, description: `Valeur absente de l'énumération (${s.enum.map(String).join(', ')}).`, source: 'generated', body: { ...clone(base), [key]: 'valeur-inconnue' }, path: full.path, query: full.query, headers: full.headers });
      } else if (['email', 'date', 'uuid', 'uri'].includes(s.format ?? '') && invalid.length < 4) {
        invalid.push({ id: `gen:format:${key}`, name: `${key} invalide`, description: `Format « ${s.format} » non respecté.`, source: 'generated', body: { ...clone(base), [key]: 'invalide' }, path: full.path, query: full.query, headers: full.headers });
      }
    }
    out.push(...invalid.slice(0, 4));
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Cas en markdown                                                     */
/* ------------------------------------------------------------------ */

export interface MdEndpoint {
  file: string;
  method: string;
  path: string;
  cases: CaseDef[];
}

const METHODS = new Set(['GET', 'PUT', 'POST', 'DELETE', 'OPTIONS', 'HEAD', 'PATCH', 'TRACE', 'QUERY']);
const FENCE_OPEN = /^\s*(`{3,}|~{3,})\s*(.*)$/;

function keyValueLines(text: string, sep: RegExp): Rec {
  const out: Rec = {};
  for (const line of text.split('\n')) {
    const t = line.trim();
    if (!t || t.startsWith('#')) continue;
    const m = sep.exec(t);
    if (m) out[m[1].trim()] = m[2].trim();
  }
  return out;
}

function applyBlock(c: CaseDef, info: string, content: string): void {
  const words = info.split(/\s+/).filter(Boolean);
  const role = words.find((w) => ['body', 'query', 'path', 'headers'].includes(w)) ?? (words.length === 0 || words[0] === 'json' ? 'body' : undefined);
  if (!role) return;
  if (role === 'body') {
    if (words[0] === 'json' || words.length === 0) {
      try {
        c.body = JSON.parse(content) as Json;
      } catch (e) {
        c.error = `Bloc « body » : JSON invalide (${(e as Error).message})`;
      }
    } else {
      c.body = content;
    }
  } else if (role === 'query') c.query = keyValueLines(content, /^([^=]+)=(.*)$/);
  else if (role === 'path') c.path = keyValueLines(content, /^([^=]+)=(.*)$/);
  else if (role === 'headers') c.headers = keyValueLines(content, /^([^:]+):(.*)$/);
}

/**
 * Lit un fichier de cas. Format :
 *   # METHOD /chemin      -> endpoint
 *   ## Nom du cas         -> un cas
 *   texte libre           -> description
 *   ```json body ... ```  -> corps ; ```query / ```path (nom=valeur) ; ```http headers (Nom: valeur)
 */
export function parseCasesMarkdown(text: string, file: string): MdEndpoint[] {
  const out: MdEndpoint[] = [];
  let ep: MdEndpoint | undefined;
  let cur: CaseDef | undefined;
  let desc: string[] = [];
  let fence: { marker: string; info: string; buf: string[] } | null = null;

  const flush = () => {
    if (cur) cur.description = desc.join('\n').trim() || undefined;
    desc = [];
  };

  for (const line of text.replace(/\r\n/g, '\n').split('\n')) {
    if (fence) {
      const close = new RegExp(`^\\s*${fence.marker[0] === '`' ? '`' : '~'}{${fence.marker.length},}\\s*$`);
      if (close.test(line)) {
        if (cur) applyBlock(cur, fence.info, fence.buf.join('\n'));
        fence = null;
      } else fence.buf.push(line);
      continue;
    }
    const open = FENCE_OPEN.exec(line);
    if (open) {
      fence = { marker: open[1], info: open[2].trim(), buf: [] };
      continue;
    }
    const h1 = /^#\s+([A-Za-z]+)\s+(\S+)\s*$/.exec(line);
    if (h1 && METHODS.has(h1[1].toUpperCase())) {
      flush();
      cur = undefined;
      ep = { file, method: h1[1].toUpperCase(), path: h1[2], cases: [] };
      out.push(ep);
      continue;
    }
    const h2 = /^##\s+(.+?)\s*$/.exec(line);
    if (h2 && ep) {
      flush();
      cur = { id: `md:${file}:${ep.method} ${ep.path}:${ep.cases.length}`, name: h2[1], source: 'markdown', file };
      ep.cases.push(cur);
      continue;
    }
    if (cur) desc.push(line);
  }
  if (fence && cur) cur.error = 'Bloc de code non fermé à la fin du fichier.';
  flush();
  return out;
}

export function endpointHeading(method: string, path: string): string {
  return `# ${method.toUpperCase()} ${path}`;
}

function fenced(info: string, content: string): string {
  const f = content.includes('```') ? '````' : '```';
  return `${f}${info}\n${content}\n${f}`;
}

const nonEmpty = (r?: Rec) => (r && Object.keys(r).length ? r : undefined);

/** Bloc markdown d'un cas (à coller dans un fichier de cas, sous l'en-tête de l'endpoint). */
export function caseToMarkdown(c: Pick<CaseDef, 'name' | 'description' | 'body' | 'query' | 'path' | 'headers'>): string {
  const parts: string[] = [`## ${c.name}`];
  if (c.description) parts.push(c.description);
  const path = nonEmpty(c.path), query = nonEmpty(c.query), headers = nonEmpty(c.headers);
  if (path) parts.push(fenced('path', Object.entries(path).map(([k, v]) => `${k}=${v}`).join('\n')));
  if (query) parts.push(fenced('query', Object.entries(query).map(([k, v]) => `${k}=${v}`).join('\n')));
  if (headers) parts.push(fenced('http headers', Object.entries(headers).map(([k, v]) => `${k}: ${v}`).join('\n')));
  if (c.body !== undefined) {
    parts.push(typeof c.body === 'string'
      ? fenced('text body', c.body)
      : fenced('json body', JSON.stringify(c.body, null, 2)));
  }
  return parts.join('\n\n') + '\n';
}
