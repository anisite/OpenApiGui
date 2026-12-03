import { describe, expect, it } from 'vitest';
import { HIGHLIGHT_LIMIT, highlightJson } from './highlight';

const text = (html: string) => html.replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const kinds = (html: string) => [...html.matchAll(/<span class="oag-j-(\w+)">([^<]*)<\/span>/g)].map((m) => `${m[1]}:${m[2]}`);

describe('coloration JSON', () => {
  it('distingue clés, chaînes, nombres, littéraux et ponctuation', () => {
    expect(kinds(highlightJson('{"a": "x", "n": -1.5e3, "ok": true, "z": null}'))).toEqual([
      'punct:{', 'key:"a"', 'punct::', 'str:"x"', 'punct:,', 'key:"n"', 'punct::', 'num:-1.5e3', 'punct:,',
      'key:"ok"', 'punct::', 'lit:true', 'punct:,', 'key:"z"', 'punct::', 'lit:null', 'punct:}'
    ]);
  });

  it('le texte reste identique une fois les balises retirées (superposition au champ, copie)', () => {
    const src = JSON.stringify({ a: [1, 2, { b: 'x "q" \\ é' }], c: 'ligne', d: null }, null, 2);
    expect(text(highlightJson(src))).toBe(src);
  });

  it('échappe le HTML : rien du contenu ne devient une balise', () => {
    const html = highlightJson('{"x": "<img src=x onerror=alert(1)>"} <b>&');
    expect(html).not.toContain('<img');
    expect(html).not.toContain('<b>');
    expect(text(html)).toBe('{"x": "<img src=x onerror=alert(1)>"} <b>&');
  });

  it('tolère un JSON incomplet ou invalide', () => {
    expect(text(highlightJson('{"a": "ouvert'))).toBe('{"a": "ouvert');
    expect(kinds(highlightJson('{"a": "ouvert'))).toContain('str:"ouvert');
    expect(text(highlightJson('{a: 1,, }'))).toBe('{a: 1,, }');
    expect(highlightJson('')).toBe('');
  });

  it('les chaînes avec guillemets échappés et les nombres collés à du texte', () => {
    expect(kinds(highlightJson('"a\\"b"'))).toEqual(['str:"a\\"b"']);
    expect(kinds(highlightJson('abc123'))).toEqual([]); // pas un nombre
  });

  it('un retour à la ligne final garde une ligne de hauteur au calque', () => {
    expect(highlightJson('{}\n').endsWith('\n ')).toBe(true);
  });

  it('une très grosse réponse n\'est pas colorée (mais reste échappée)', () => {
    const html = highlightJson('<' + 'x'.repeat(HIGHLIGHT_LIMIT));
    expect(html).not.toContain('<span');
    expect(html.startsWith('&lt;')).toBe(true);
  });
});
