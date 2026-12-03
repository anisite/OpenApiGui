import { ref } from 'vue';
import { load, save } from './storage';

export type ColorMode = 'light' | 'dark' | 'auto';

/** Ordre du bouton : suivre le système, puis clair, puis sombre. */
export const MODES: ColorMode[] = ['auto', 'light', 'dark'];

/** Mode courant (réactif). `auto` suit la préférence du système. */
export const mode = ref<ColorMode>('auto');

export function normalizeMode(value: unknown): ColorMode | null {
  return value === 'light' || value === 'dark' || value === 'auto' ? value : null;
}

export interface ModeSources {
  /** ?mode= dans l'adresse. */
  query?: string | null;
  /** Choix mémorisé par l'utilisateur (bouton de mode). */
  stored?: string | null;
  /** Mode décidé par le serveur (réglage de l'application ou du thème). */
  configured?: string | null;
}

/** Ordre : adresse, choix mémorisé, serveur, puis le système (« auto »). */
export function resolveMode(s: ModeSources): ColorMode {
  return normalizeMode(s.query) ?? normalizeMode(s.stored) ?? normalizeMode(s.configured) ?? 'auto';
}

/**
 * Change le mode de couleur : attribut `data-oag-mode` de la page (les thèmes s'y accrochent), mémorisation si c'est un choix
 * de l'utilisateur, puis publication : `window.openApiGuiMode` et l'événement `openapigui:mode` (detail = « light », « dark » ou « auto »).
 */
export function applyMode(m: ColorMode, persist = true): void {
  mode.value = m;
  if (typeof document === 'undefined') return;
  document.documentElement.setAttribute('data-oag-mode', m);
  if (persist) save('mode', m);
  window.openApiGuiMode = m;
  window.dispatchEvent(new CustomEvent('openapigui:mode', { detail: m }));
}

/** Détermine le mode au démarrage (voir resolveMode) et l'applique sans le mémoriser. Un mode imposé (`locked`) ne se change pas. */
export function initMode(configured?: string | null, locked = false): ColorMode {
  const m = locked
    ? resolveMode({ configured })
    : resolveMode({ query: new URLSearchParams(location.search).get('mode'), stored: load<string | null>('mode', null), configured });
  applyMode(m, false);
  return m;
}
