import type { SpecInfo } from './types';

/** Configuration injectée par l'adaptateur (window.__OPENAPI_GUI__) et/ou par l'URL (?spec=, ?theme=). */
export interface GuiConfig {
  /** URL du spec OpenAPI (JSON ou YAML). Relative à la page. */
  specUrl?: string;
  /** Adresses essayées dans l'ordre quand specUrl est absent (chemins usuels des générateurs). */
  specCandidates?: string[];
  /** Point d'entrée des cas markdown (GET liste, POST enregistre). Absent = pas de dossier de cas. */
  casesUrl?: string;
  /** L'adaptateur accepte l'écriture des cas (développement). */
  canWrite: boolean;
  /** Dossier de cas affiché à l'utilisateur (information seulement). */
  casesLabel?: string;
  title?: string;
  /** URL d'une feuille de style de thème, chargée après les styles de base. */
  theme?: string;
  /** Variables de thème : { accent: '#c00' } devient --oag-accent. Les clés en -- sont gardées telles quelles. */
  tokens?: Record<string, string>;
  /** Mode de couleur du thème intégré. */
  mode?: 'light' | 'dark' | 'auto';
  /** URL de base proposée pour les requêtes (sinon : servers du spec). */
  baseUrl?: string;
  /** Un thème fournit son propre en-tête de page : l'interface masque alors son titre. */
  chrome?: boolean;
  /** Langue décidée par le serveur (« fr » ou « en ») : réglage, cookie de langue ou Accept-Language. */
  lang?: string;
  /** La langue est imposée par le serveur (OpenApiGuiOptions.Language) : l'interface ignore l'adresse et le choix mémorisé, et n'affiche pas le sélecteur. */
  langLocked?: boolean;
  /** Le serveur accepte les identifiants portés par l'adresse (`#?auth.<schéma>=…`, OpenApiGuiOptions.AllowUrlCredentials). Sinon ils sont retirés sans être lus. */
  urlAuth?: boolean;
  /** Le mode de couleur est imposé par le serveur (OpenApiGuiOptions.ColorModeSwitch = false) : l'interface ignore l'adresse et le choix mémorisé, et n'affiche pas le bouton. */
  modeLocked?: boolean;
}

declare global {
  interface Window {
    __OPENAPI_GUI__?: Partial<GuiConfig>;
    /**
     * Informations du spec chargé, pour les thèmes et les scripts de la page. Disponible dès que le spec est lu ;
     * l'événement `openapigui:spec` (sur window, detail = ces informations) signale chaque chargement.
     */
    openApiGuiSpec?: SpecInfo;
    /** Langue courante de l'interface (« fr » ou « en »). L'événement `openapigui:lang` (detail = la langue) signale chaque changement. */
    openApiGuiLang?: string;
    /** Mode de couleur courant (« light », « dark » ou « auto »). L'événement `openapigui:mode` (detail = le mode) signale chaque changement. */
    openApiGuiMode?: string;
  }
}

export function getConfig(): GuiConfig {
  const injected = window.__OPENAPI_GUI__ ?? {};
  const q = new URLSearchParams(location.search);

  // ?theme= n'accepte que la même origine : une feuille de style externe pourrait exfiltrer des données.
  let queryTheme = q.get('theme') ?? undefined;
  if (queryTheme) {
    try {
      if (new URL(queryTheme, location.href).origin !== location.origin) queryTheme = undefined;
    } catch {
      queryTheme = undefined;
    }
  }

  return {
    canWrite: false,
    ...injected,
    specUrl: q.get('spec') ?? injected.specUrl,
    theme: queryTheme ?? injected.theme,
    mode: injected.mode ?? 'auto' // l'adresse (?mode=) et le choix mémorisé sont départagés par initMode
  };
}

/** Applique le thème : mode de couleur, variables, puis feuille de style (après le CSS de base). */
export function applyTheme(cfg: GuiConfig): void {
  const root = document.documentElement;
  if (cfg.chrome) root.setAttribute('data-oag-chrome', '');

  for (const [key, value] of Object.entries(cfg.tokens ?? {})) {
    root.style.setProperty(key.startsWith('--') ? key : `--oag-${key}`, value);
  }

  if (cfg.theme) {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = new URL(cfg.theme, location.href).href;
    link.setAttribute('data-oag-theme', '');
    document.head.appendChild(link);
  }
}
