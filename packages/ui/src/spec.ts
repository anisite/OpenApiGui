import yaml from 'js-yaml';
import { t } from './i18n';
import type {
  ApiSpec, Body, BodyKind, Json, NamedExample, Operation, Parameter, ParamIn,
  ResponseInfo, Schema, SecurityScheme, SpecInfo, TagInfo
} from './types';

/* eslint-disable @typescript-eslint/no-explicit-any */

/** Document courant : sert à résoudre les $ref locaux (#/components/...). */
let DOC: any = null;

function lookup(ref: string): any {
  if (!ref.startsWith('#/')) return undefined;
  let cur: any = DOC;
  for (const part of ref.slice(2).split('/')) {
    cur = cur?.[decodeURIComponent(part).replace(/~1/g, '/').replace(/~0/g, '~')];
  }
  return cur;
}

/** Résout un $ref (en fusionnant les mots-clés voisins, permis en 3.1+) et fusionne allOf. */
export function resolve(s: Schema | undefined): Schema {
  if (!s || typeof s !== 'object') return {};
  let cur: Schema = s;
  let guard = 0;
  while (cur.$ref && guard++ < 20) {
    const { $ref, ...rest } = cur;
    const target = lookup($ref);
    cur = { ...(target && typeof target === 'object' ? target : {}), ...rest };
  }
  if (cur.allOf) {
    const { allOf, ...rest } = cur;
    let merged: Schema = { ...rest };
    for (const part of allOf) {
      const p = resolve(part);
      const properties = { ...(p.properties ?? {}), ...(merged.properties ?? {}) };
      const required = [...(p.required ?? []), ...(merged.required ?? [])];
      merged = { ...p, ...merged };
      if (Object.keys(properties).length) merged.properties = properties;
      if (required.length) merged.required = Array.from(new Set(required));
    }
    cur = merged;
  }
  return cur;
}

/** Nom lisible d'un schéma référencé ("#/components/schemas/Foo" -> "Foo"). */
export function refName(s: Schema | undefined): string | undefined {
  return s?.$ref ? s.$ref.split('/').pop() : undefined;
}

/** Type principal d'un schéma résolu ('null' ignoré ; déduit des mots-clés si absent). */
export function schemaType(s: Schema): string | undefined {
  const t = s.type;
  if (Array.isArray(t)) return t.find((x) => x !== 'null') ?? 'null';
  if (t) return t;
  if (s.properties || s.additionalProperties) return 'object';
  if (s.items) return 'array';
  return undefined;
}

export function isNullable(s: Schema): boolean {
  return s.nullable === true || (Array.isArray(s.type) && s.type.includes('null'));
}

const METHODS = ['get', 'put', 'post', 'delete', 'options', 'head', 'patch', 'trace', 'query'];

function bodyKind(mediaType: string): BodyKind {
  const m = mediaType.toLowerCase();
  if (m.includes('json')) return 'json';
  if (m === 'multipart/form-data') return 'multipart';
  if (m === 'application/x-www-form-urlencoded') return 'form';
  if (m.startsWith('text/')) return 'text';
  if (m === 'application/octet-stream' || m.startsWith('image/') || m === 'application/pdf') return 'binary';
  return 'other';
}

/** Choisit le type de média à proposer : application/json d'abord, puis tout autre JSON, etc. */
function pickMedia(content: Record<string, any>): string | undefined {
  const types = Object.keys(content);
  if (!types.length) return undefined;
  return (
    types.find((t) => t.toLowerCase() === 'application/json') ??
    types.find((t) => bodyKind(t) === 'json' && !t.includes('*')) ??
    types.find((t) => bodyKind(t) === 'json') ??
    types.find((t) => bodyKind(t) === 'multipart') ??
    types.find((t) => bodyKind(t) === 'form') ??
    types[0]
  );
}

function deref(o: any): any {
  let cur = o;
  let guard = 0;
  while (cur && typeof cur === 'object' && cur.$ref && guard++ < 20) {
    const { $ref, ...rest } = cur;
    cur = { ...(lookup($ref) ?? {}), ...rest };
  }
  return cur;
}

/** Exemples d'un Media Type Object. 3.2 : dataValue ; 3.0/3.1 : value. */
function mediaExamples(media: any): NamedExample[] {
  const out: NamedExample[] = [];
  if (media?.examples && typeof media.examples === 'object') {
    for (const [name, raw] of Object.entries<any>(media.examples)) {
      const ex = deref(raw);
      const value = ex?.dataValue ?? ex?.value;
      if (value !== undefined) out.push({ name, summary: ex?.summary, value });
    }
  }
  if (!out.length && media?.example !== undefined) out.push({ name: 'default', value: media.example });
  if (!out.length && media?.schema) {
    const sch = resolve(media.schema);
    if (sch.example !== undefined) out.push({ name: 'default', value: sch.example });
    else if (Array.isArray(sch.examples) && sch.examples.length) out.push({ name: 'default', value: sch.examples[0] });
  }
  return out;
}

function buildBody(rb: any): Body | undefined {
  const req = deref(rb);
  if (!req?.content) return undefined;
  const mediaType = pickMedia(req.content);
  if (!mediaType) return undefined;
  const media = req.content[mediaType];
  return {
    mediaType,
    kind: bodyKind(mediaType),
    // 3.2 : itemSchema (flux) n'est pas géré ; on retombe sur schema.
    schema: media?.schema,
    required: req.required === true,
    description: req.description,
    examples: mediaExamples(media)
  };
}

function buildParam(raw: any): Parameter | undefined {
  const p = deref(raw);
  if (!p?.name || !p?.in) return undefined;
  const inn = p.in as ParamIn;
  return {
    name: p.name,
    in: inn,
    required: inn === 'path' ? true : p.required === true,
    description: p.description,
    deprecated: p.deprecated,
    schema: p.schema ?? (p.content ? Object.values<any>(p.content)[0]?.schema : undefined),
    example: p.example ?? (p.examples ? (Object.values<any>(p.examples).map(deref)[0]?.dataValue ?? Object.values<any>(p.examples).map(deref)[0]?.value) : undefined)
  };
}

function securityIds(sec: any): string[] {
  if (!Array.isArray(sec)) return [];
  const ids = new Set<string>();
  for (const req of sec) for (const id of Object.keys(req ?? {})) ids.add(id);
  return Array.from(ids);
}

function buildResponses(r: any): ResponseInfo[] {
  if (!r || typeof r !== 'object') return [];
  return Object.entries<any>(r).map(([status, v]) => ({ status, description: deref(v)?.description }));
}

/**
 * Une adresse venant d'un spec n'est gardée que si elle est http(s) ou mailto. Un spec peut venir d'ailleurs : une adresse
 * « javascript: » placée dans un lien exécuterait du code dans cette page.
 */
export function safeUrl(u: unknown): string | undefined {
  if (typeof u !== 'string') return undefined;
  const t = u.trim();
  return /^(https?:\/\/|mailto:)\S+$/i.test(t) ? t : undefined;
}

/** Garde seulement les champs texte connus d'un objet du spec (et filtre ses adresses). */
function pickInfo<K extends string>(o: any, texts: string[], urls: string[]): { [P in K]?: string } | undefined {
  if (!o || typeof o !== 'object') return undefined;
  const out: Record<string, string> = {};
  for (const k of texts) if (typeof o[k] === 'string' && o[k]) out[k] = o[k];
  for (const k of urls) { const v = safeUrl(o[k]); if (v) out[k] = v; }
  return Object.keys(out).length ? (out as { [P in K]?: string }) : undefined;
}

/** Les informations du spec que l'interface expose aux thèmes et aux scripts de la page. */
export function specInfo(s: ApiSpec): SpecInfo {
  return {
    title: s.title, version: s.version, openapi: s.openapi, description: s.description,
    contact: s.contact, license: s.license, termsOfService: s.termsOfService, externalDocs: s.externalDocs,
    servers: s.servers
  };
}

/** Parse un texte JSON ou YAML en document OpenAPI et le normalise. */
export function parseSpec(text: string, sourceUrl?: string): ApiSpec {
  let doc: any;
  try {
    doc = JSON.parse(text);
  } catch {
    try {
      doc = yaml.load(text);
    } catch (e) {
      throw new Error(t('spec.notJsonYaml', { message: (e as Error).message }));
    }
  }
  if (!doc || typeof doc !== 'object') throw new Error(t('spec.empty'));
  if (doc.swagger) throw new Error(t('spec.swagger2'));
  if (typeof doc.openapi !== 'string' || !/^3\./.test(doc.openapi)) {
    throw new Error(t('spec.noOpenapi'));
  }
  DOC = doc;

  const schemes: SecurityScheme[] = Object.entries<any>(doc.components?.securitySchemes ?? {}).map(([id, raw]) => {
    const s = deref(raw);
    return { id, type: s.type, name: s.name, in: s.in, scheme: s.scheme, description: s.description };
  });

  const globalSec = securityIds(doc.security);
  const operations: Operation[] = [];

  for (const [path, rawItem] of Object.entries<any>(doc.paths ?? {})) {
    const item = deref(rawItem);
    if (!item || typeof item !== 'object') continue;
    const common = (item.parameters ?? []).map(buildParam).filter(Boolean) as Parameter[];

    const entries: [string, any][] = [];
    for (const m of METHODS) if (item[m]) entries.push([m, item[m]]);
    // 3.2 : méthodes personnalisées (additionalOperations).
    if (item.additionalOperations && typeof item.additionalOperations === 'object') {
      for (const [m, op] of Object.entries<any>(item.additionalOperations)) entries.push([m.toLowerCase(), op]);
    }

    for (const [m, op] of entries) {
      const own = (op.parameters ?? []).map(buildParam).filter(Boolean) as Parameter[];
      const params = [...common.filter((c) => !own.some((o) => o.name === c.name && o.in === c.in)), ...own];
      const method = m.toUpperCase();
      operations.push({
        id: `${method} ${path}`,
        method,
        path,
        tag: op.tags?.[0] ?? 'default',
        summary: op.summary,
        description: op.description,
        operationId: op.operationId,
        deprecated: op.deprecated,
        parameters: params,
        body: buildBody(op.requestBody),
        responses: buildResponses(op.responses),
        security: op.security !== undefined ? securityIds(op.security) : globalSec
      });
    }
  }

  let servers: string[] = (doc.servers ?? [])
    .map((s: any) => (typeof s?.url === 'string' ? s.url : ''))
    .filter(Boolean);
  if (sourceUrl) {
    servers = servers.map((u) => {
      try { return new URL(u, sourceUrl).href.replace(/\/$/, ''); } catch { return u; }
    });
  }

  const tags: TagInfo[] = (doc.tags ?? []).map((t: any) => ({
    name: t.name, summary: t.summary, description: t.description, parent: t.parent
  }));

  return {
    title: doc.info?.title ?? 'API',
    version: doc.info?.version ?? '',
    openapi: doc.openapi,
    description: doc.info?.description,
    contact: pickInfo(doc.info?.contact, ['name', 'email'], ['url']),
    license: pickInfo(doc.info?.license, ['name', 'identifier'], ['url']),
    termsOfService: safeUrl(doc.info?.termsOfService),
    externalDocs: pickInfo(doc.externalDocs, ['description'], ['url']),
    servers,
    tags,
    operations,
    securitySchemes: schemes
  };
}

export async function loadSpec(url: string): Promise<ApiSpec> {
  const res = await fetch(url, { headers: { Accept: 'application/json, application/yaml, text/yaml, */*' } });
  if (!res.ok) throw new Error(t('spec.loadFailed', { status: res.status, statusText: res.statusText }));
  return parseSpec(await res.text(), new URL(url, location.href).href);
}

export type { Json };
