import { ref } from 'vue';
import { load, save } from '../storage';
import { en } from './en';
import { fr } from './fr';
import type { MessageKey } from './fr';

export type { MessageKey };
export type Lang = 'fr' | 'en';

/** Langues proposées. Le nom est écrit dans sa propre langue (c'est ainsi qu'on le reconnaît). */
export const LANGUAGES: { code: Lang; short: string; name: string }[] = [
  { code: 'fr', short: 'FR', name: 'Français' },
  { code: 'en', short: 'EN', name: 'English' }
];

const catalogs: Record<Lang, Record<MessageKey, string>> = { fr, en };

/** Langue courante (réactive : tout ce qui appelle t() se met à jour quand elle change). Français tant que initLang n'a pas été appelé. */
export const lang = ref<Lang>('fr');

/** « fr-CA », « en_US », « EN » → « fr » / « en ». Une langue non gérée donne null. */
export function normalizeLang(value: unknown): Lang | null {
  if (typeof value !== 'string') return null;
  const primary = value.trim().toLowerCase().split(/[-_;,\s]/)[0];
  return primary === 'fr' || primary === 'en' ? primary : null;
}

export interface LangSources {
  /** ?lang= dans l'adresse. */
  query?: string | null;
  /** Choix mémorisé par l'utilisateur (sélecteur de langue). */
  stored?: string | null;
  /** Langue décidée par le serveur (réglage, cookie, Accept-Language). */
  configured?: string | null;
  /** Langues du navigateur, par ordre de préférence. */
  browser?: readonly string[];
}

/** Ordre : adresse, choix mémorisé, serveur, navigateur, puis français. */
export function resolveLang(s: LangSources): Lang {
  const fromBrowser = (s.browser ?? []).map(normalizeLang).find((l): l is Lang => l !== null);
  return normalizeLang(s.query) ?? normalizeLang(s.stored) ?? normalizeLang(s.configured) ?? fromBrowser ?? 'fr';
}

/**
 * Texte dans la langue courante. `{nom}` est remplacé par le paramètre du même nom. Un message « singulier|pluriel »
 * est choisi d'après le paramètre `count`, selon les règles de la langue (en français 0 est singulier, en anglais pluriel).
 */
export function t(key: MessageKey, params?: Record<string, string | number>): string {
  let msg = catalogs[lang.value][key] ?? fr[key] ?? key;
  if (!params) return msg;
  if ('count' in params && msg.includes('|')) {
    const [one, other] = msg.split('|');
    msg = new Intl.PluralRules(lang.value).select(Number(params.count)) === 'one' ? one : (other ?? one);
  }
  return msg.replace(/\{(\w+)\}/g, (m, k: string) => (k in params ? String(params[k]) : m));
}

/**
 * Change la langue. `persist` (choix explicite de l'utilisateur) la mémorise dans le navigateur et dans un cookie
 * que le serveur relit pour composer la page (attribut lang, textes d'un thème). L'attribut lang de la page est mis à jour,
 * puis la langue est publiée : `window.openApiGuiLang` et l'événement `openapigui:lang` (detail = « fr » ou « en »).
 */
export function applyLang(l: Lang, persist = true): void {
  lang.value = l;
  if (typeof document === 'undefined') return;
  document.documentElement.lang = l;
  if (persist) {
    save('lang', l);
    try {
      const base = new URL('./', document.baseURI).pathname; // le dossier de l'interface : le serveur y relit le cookie
      document.cookie = `oag-lang=${l}; path=${base}; max-age=31536000; SameSite=Lax${location.protocol === 'https:' ? '; Secure' : ''}`;
    } catch { /* cookies bloqués : le choix reste dans le stockage du navigateur */ }
  }
  window.openApiGuiLang = l;
  window.dispatchEvent(new CustomEvent('openapigui:lang', { detail: l }));
}

/**
 * Détermine la langue au démarrage (voir resolveLang) et l'applique sans la mémoriser.
 * Quand le serveur impose la langue (`locked`), seule la sienne compte.
 */
export function initLang(configured?: string | null, locked = false): Lang {
  const l = locked
    ? resolveLang({ configured })
    : resolveLang({
      query: new URLSearchParams(location.search).get('lang'),
      stored: load<string | null>('lang', null),
      configured,
      browser: navigator.languages?.length ? navigator.languages : [navigator.language]
    });
  applyLang(l, false);
  return l;
}
