/**
 * Coloration syntaxique du JSON, sans dépendance. Tolère un JSON incomplet ou invalide (saisie en cours) : tout ce qui n'est pas
 * reconnu reste du texte brut. Le texte de la sortie (une fois les balises retirées) est exactement celui de l'entrée,
 * ce qui permet de la superposer à un champ de saisie et de copier ce qu'on voit.
 *
 * La sortie est du HTML : le texte est échappé ici, c'est la seule source de balises.
 */

/** Au-delà, on n'ajoute plus de couleurs : une réponse de plusieurs mégaoctets figerait la page pour un simple confort. */
export const HIGHLIGHT_LIMIT = 300_000;

const TOKEN = /("(?:\\.|[^"\\\n])*"(?=\s*:))|("(?:\\.|[^"\\\n])*"?)|(?<![\w.])(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)\b|\b(true|false|null)\b|([{}[\],:])/g;
const CLASSES = ['oag-j-key', 'oag-j-str', 'oag-j-num', 'oag-j-lit', 'oag-j-punct'] as const;

export function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export function highlightJson(text: string): string {
  if (text.length > HIGHLIGHT_LIMIT) return escapeHtml(text);
  let out = '';
  let last = 0;
  for (const m of text.matchAll(TOKEN)) {
    const i = m.index!;
    out += escapeHtml(text.slice(last, i));
    const k = m.slice(1).findIndex((g) => g !== undefined);
    out += `<span class="${CLASSES[k]}">${escapeHtml(m[0])}</span>`;
    last = i + m[0].length;
  }
  out += escapeHtml(text.slice(last));
  // Un retour à la ligne final n'a pas de hauteur dans un <pre> : sans ce caractère la dernière ligne du calque serait plus courte que celle du champ.
  return text.endsWith('\n') ? out + ' ' : out;
}
