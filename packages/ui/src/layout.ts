import { reactive } from 'vue';
import { load, save } from './storage';

/** Où se place la réponse : sous la requête (« stacked ») ou à sa droite (« side »). */
export type Orientation = 'stacked' | 'side';

export const MIN_STACKED = 120; // hauteur minimale du panneau réponse (en-tête + un peu de corps)
export const MIN_SIDE = 320; // largeur minimale
export const KEY_STEP = 24;

interface Saved { orientation?: Orientation; height?: number; width?: number; collapsed?: boolean }

/** Réglages de disposition de l'utilisateur, mémorisés dans le navigateur (comme le mode de couleur). */
export const layout = reactive({ orientation: 'stacked' as Orientation, height: 0, width: 0, collapsed: false });

export function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Number.isFinite(n) ? n : min));
}

/** Hauteur par défaut : environ 40 % de l'écran. */
export function defaultHeight(viewportHeight: number): number {
  return Math.round(clamp(viewportHeight * 0.4, 200, 560));
}

/** Largeur par défaut : environ 42 % de l'écran. */
export function defaultWidth(viewportWidth: number): number {
  return Math.round(clamp(viewportWidth * 0.42, MIN_SIDE, 720));
}

export function maxHeight(viewportHeight: number, barHeight: number): number {
  return Math.max(MIN_STACKED, viewportHeight - barHeight - 140);
}

export function maxWidth(mainWidth: number): number {
  // Même plafond que la feuille de style : 58 % de la largeur utile, 900 px au plus.
  return Math.max(MIN_SIDE, Math.min(900, Math.floor((mainWidth - 48) * 0.58)));
}

export function initLayout(viewportWidth: number, viewportHeight: number): void {
  const s = load<Saved>('layout', {});
  layout.orientation = s.orientation === 'side' ? 'side' : 'stacked';
  layout.height = s.height && s.height >= MIN_STACKED ? s.height : defaultHeight(viewportHeight);
  layout.width = s.width && s.width >= MIN_SIDE ? s.width : defaultWidth(viewportWidth);
  layout.collapsed = !!s.collapsed;
}

export function persistLayout(): void {
  save('layout', { orientation: layout.orientation, height: layout.height, width: layout.width, collapsed: layout.collapsed });
}

export function toggleOrientation(): void {
  layout.orientation = layout.orientation === 'stacked' ? 'side' : 'stacked';
  persistLayout();
}

export function setCollapsed(v: boolean): void {
  layout.collapsed = v;
  persistLayout();
}
