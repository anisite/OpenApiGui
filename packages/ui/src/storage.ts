const PREFIX = 'openapigui:';

function pick(secret: boolean): Storage | undefined {
  try {
    return secret ? window.sessionStorage : window.localStorage;
  } catch {
    return undefined; // stockage bloqué (navigation privée, iframe…)
  }
}

export function load<T>(key: string, fallback: T, secret = false): T {
  try {
    const raw = pick(secret)?.getItem(PREFIX + key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function save(key: string, value: unknown, secret = false): void {
  try {
    pick(secret)?.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    /* quota ou stockage indisponible : on continue sans persister */
  }
}
