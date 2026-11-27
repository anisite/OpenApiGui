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
}

declare global {
  interface Window {
    __OPENAPI_GUI__?: Partial<GuiConfig>;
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
    mode: (q.get('mode') as GuiConfig['mode']) ?? injected.mode ?? 'auto'
  };
}

/** Applique le thème : mode de couleur, variables, puis feuille de style (après le CSS de base). */
export function applyTheme(cfg: GuiConfig): void {
  const root = document.documentElement;
  root.setAttribute('data-oag-mode', cfg.mode ?? 'auto');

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
