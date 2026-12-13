import type { Draft } from './http';
import { isForbiddenHeader } from './params';
import type { ApiSpec, Json, Rec } from './types';

/*
 * Adresse de l'interface = endpoint choisi, et au besoin un cas à partager.
 *
 *   https://hôte/docs/?spec=…#POST /customers                      l'endpoint (mis à jour à chaque sélection)
 *   https://hôte/docs/?spec=…#POST /customers?share=<base64url>    + le contenu du formulaire (lien de partage)
 *
 * Tout est dans le fragment (après #) : le navigateur ne l'envoie jamais au serveur, donc le contenu partagé ne se retrouve
 * ni dans ses journaux ni dans un en-tête Referer. Les identifiants saisis dans « Authentification » ne sont JAMAIS inclus.
 */

/** Taille maximale acceptée à la lecture d'un lien de partage (caractères du paramètre) : un lien venu d'ailleurs n'est pas de confiance. */
export const SHARE_MAX = 200_000;
/** Au-delà, des messageries et outils coupent ou refusent le lien : on prévient. */
export const SHARE_LONG = 8_000;

/** Contenu d'un cas partagé. */
export interface SharedCase {
  body?: Json;
  path: Rec;
  query: Rec;
  header: Rec;
}

/* ----------------------------- sensibilité ----------------------------- */

const SENSITIVE_NAME = /^(authorization|proxy-authorization|cookie|set-cookie|x-api-key|api-key|apikey|x-auth-token|x-csrf-token|x-xsrf-token)$|token|secret|passw|credential/i;

/** Noms (en minuscules) que le spec désigne comme porteurs d'un identifiant : clés d'API en en-tête ou en paramètre d'adresse. */
export function credentialNames(spec: ApiSpec): Set<string> {
  const names = new Set<string>();
  for (const s of spec.securitySchemes) if (s.type === 'apiKey' && s.name) names.add(s.name.toLowerCase());
  return names;
}

export const isSensitive = (name: string, credNames: ReadonlySet<string>): boolean =>
  SENSITIVE_NAME.test(name.trim()) || credNames.has(name.trim().toLowerCase());

/* ----------------------------- contenu ----------------------------- */

const withValues = (r: Rec): Rec => Object.fromEntries(Object.entries(r).filter(([, v]) => v !== ''));

/** Ce qu'on met dans le lien : le formulaire sans les valeurs vides, ni en-tête ou paramètre qui ressemble à un identifiant. */
export function shareContent(draft: Draft, spec: ApiSpec): { content: SharedCase; omitted: number } {
  const cred = credentialNames(spec);
  let omitted = 0;
  const safe = (r: Rec): Rec => Object.fromEntries(Object.entries(withValues(r)).filter(([k]) => {
    if (isSensitive(k, cred)) { omitted++; return false; }
    return true;
  }));
  return { content: { body: draft.body, path: withValues(draft.path), query: safe(draft.query), header: safe(draft.header) }, omitted };
}

/* ----------------------------- codage ----------------------------- */

function toBase64Url(text: string): string {
  let bin = '';
  for (const b of new TextEncoder().encode(text)) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(s: string): string {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
  return new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}

export function encodeShare(c: SharedCase): string {
  const out: Record<string, unknown> = { v: 1 };
  if (c.body !== undefined) out.b = c.body;
  if (Object.keys(c.path).length) out.p = c.path;
  if (Object.keys(c.query).length) out.q = c.query;
  if (Object.keys(c.header).length) out.h = c.header;
  return toBase64Url(JSON.stringify(out));
}

/** Une table de textes : tout ce qui n'en est pas un est écarté (le lien peut avoir été fabriqué). */
function strings(x: unknown, keep: (k: string) => boolean = () => true): Rec {
  const out: Rec = {};
  if (!x || typeof x !== 'object' || Array.isArray(x)) return out;
  for (const [k, v] of Object.entries(x)) {
    if (typeof v !== 'string' || k === '__proto__' || k === '' || /[\r\n]/.test(k + v)) continue;
    if (keep(k)) out[k] = v;
  }
  return out;
}

/**
 * Relit un lien de partage. Retourne null s'il est illisible. Le contenu est celui d'un inconnu : seuls des textes sont gardés,
 * et les en-têtes qu'un navigateur refuse ou qui portent un identifiant sont écartés (l'utilisateur voit le formulaire et décide d'envoyer).
 */
export function decodeShare(raw: string, spec?: ApiSpec): SharedCase | null {
  if (!raw || raw.length > SHARE_MAX) return null;
  try {
    const data = JSON.parse(fromBase64Url(raw)) as Record<string, unknown> | null;
    if (!data || typeof data !== 'object' || data.v !== 1) return null;
    const cred = spec ? credentialNames(spec) : new Set<string>();
    const ok = (k: string) => !isSensitive(k, cred);
    return {
      body: 'b' in data ? (data.b as Json) : undefined,
      path: strings(data.p),
      query: strings(data.q, ok),
      header: strings(data.h, (k) => ok(k) && !isForbiddenHeader(k))
    };
  } catch {
    return null;
  }
}

/* ----------------------------- adresse ----------------------------- */

export interface HashTarget {
  /** « METHODE /chemin » : l'identifiant d'opération. */
  opId: string;
  share?: string;
}

export function buildHash(opId: string, share?: string): string {
  const id = encodeURI(opId).replace(/\?/g, '%3F').replace(/#/g, '%23');
  return `#${id}${share ? `?share=${share}` : ''}`;
}

export function parseHash(hash: string): HashTarget | null {
  const h = hash.replace(/^#/, '');
  if (!h) return null;
  const q = h.indexOf('?');
  let id: string;
  try { id = decodeURIComponent(q < 0 ? h : h.slice(0, q)); } catch { return null; }
  const m = /^(\S+) (\S.*)$/.exec(id);
  if (!m) return null;
  const share = q < 0 ? null : new URLSearchParams(h.slice(q + 1)).get('share');
  return { opId: `${m[1]!.toUpperCase()} ${m[2]}`, share: share ?? undefined };
}

/* ------------------- identifiants portés par l'adresse (développement) -------------------
 *
 *   https://hôte/docs/#?auth.<schéma>=<valeur>
 *   https://hôte/docs/#GET /customers?auth.<schéma>=<valeur>&auth.<autre>=<valeur>
 *
 * Lien généré par l'application hôte pour ouvrir l'interface déjà authentifiée (voir OpenApiGuiLink côté serveur).
 * Dans le fragment pour la même raison que le partage ; l'interface les lit une fois, puis les retire de l'adresse.
 */

const AUTH_PREFIX = 'auth.';
/** Longueur maximale d'une valeur lue : un lien venu d'ailleurs n'est pas de confiance. */
export const AUTH_MAX = 8_192;

function hashParams(hash: string): { head: string; params: URLSearchParams } {
  const h = hash.replace(/^#/, '');
  const q = h.indexOf('?');
  return { head: q < 0 ? h : h.slice(0, q), params: new URLSearchParams(q < 0 ? '' : h.slice(q + 1)) };
}

/** Identifiants du fragment, par identifiant de schéma. Les valeurs vides, trop longues ou contenant un saut de ligne sont écartées. */
export function parseHashAuth(hash: string): Record<string, string> {
  const out: Record<string, string> = Object.create(null) as Record<string, string>;
  for (const [k, v] of hashParams(hash).params) {
    if (!k.startsWith(AUTH_PREFIX) || k.length === AUTH_PREFIX.length) continue;
    if (v === '' || v.length > AUTH_MAX || /[\r\n]/.test(v)) continue;
    out[k.slice(AUTH_PREFIX.length)] = v;
  }
  return out;
}

/** Le fragment sans ses identifiants (le reste, endpoint et lien de partage, est conservé tel quel). */
export function stripHashAuth(hash: string): string {
  const { head, params } = hashParams(hash);
  for (const k of [...params.keys()]) if (k.startsWith(AUTH_PREFIX)) params.delete(k);
  const rest = params.toString();
  return head || rest ? `#${head}${rest ? `?${rest}` : ''}` : '';
}

/** Adresse complète à envoyer : la page courante (spec, thème) moins les préférences personnelles (langue, mode), plus le cas. */
export function shareUrl(href: string, opId: string, share: string): string {
  const u = new URL(href);
  u.searchParams.delete('lang');
  u.searchParams.delete('mode');
  u.hash = buildHash(opId, share).slice(1);
  return u.toString();
}
