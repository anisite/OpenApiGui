import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { generatedCases, parseCasesMarkdown, specCases } from './cases';
import { generate } from './generate';
import { formatSize } from './http';
import { applyLang, lang, normalizeLang, resolveLang, t } from './i18n';
import type { MessageKey } from './i18n';
import { en } from './i18n/en';
import { fr } from './i18n/fr';
import { parseSpec } from './spec';
import type { Schema } from './types';
import { validate } from './validate';

afterEach(() => { lang.value = 'fr'; });

const placeholders = (s: string) => Array.from(new Set(Array.from(s.matchAll(/\{(\w+)\}/g), (m) => m[1]))).sort();
const keys = Object.keys(fr) as MessageKey[];

describe('catalogues', () => {
  it('l\'anglais fournit exactement les mêmes clés que le français', () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(fr).sort());
  });

  it('aucun message vide', () => {
    for (const k of keys) {
      expect(fr[k].trim(), `fr ${k}`).not.toBe('');
      expect(en[k].trim(), `en ${k}`).not.toBe('');
    }
  });

  it('les deux langues utilisent les mêmes paramètres {nom} pour chaque message', () => {
    for (const k of keys) expect(placeholders(en[k]), k).toEqual(placeholders(fr[k]));
  });

  it('les messages à pluriel (singulier|pluriel) le sont dans les deux langues et ont un paramètre count', () => {
    for (const k of keys) {
      const frPlural = fr[k].includes('|') && placeholders(fr[k]).includes('count');
      const enPlural = en[k].includes('|') && placeholders(en[k]).includes('count');
      expect(enPlural, k).toBe(frPlural);
      if (frPlural) expect(fr[k].split('|')).toHaveLength(2);
      if (enPlural) expect(en[k].split('|')).toHaveLength(2);
    }
  });

  it('l\'anglais ne contient pas de lettres accentuées françaises', () => {
    for (const k of keys) expect(en[k].replace(/[⌘…·▾×−∞]/g, ''), k).not.toMatch(/[À-ÿ]/);
  });
});

describe('t()', () => {
  it('remplace les paramètres, laisse intact un paramètre absent', () => {
    expect(t('res.tabHeaders', { count: 3 })).toBe('En-têtes (3)');
    expect(t('res.tabHeaders')).toBe('En-têtes ({count})');
    expect(t('error.mdCases', { message: 'oups' })).toBe('Cas markdown indisponibles : oups');
  });

  it('choisit le pluriel selon la langue : 0 est singulier en français, pluriel en anglais', () => {
    expect(t('validation.summary', { count: 0 })).toMatch(/^0 erreur de validation/);
    expect(t('validation.summary', { count: 1 })).toMatch(/^1 erreur de validation/);
    expect(t('validation.summary', { count: 2 })).toMatch(/^2 erreurs de validation/);
    lang.value = 'en';
    expect(t('validation.summary', { count: 0 })).toMatch(/^0 validation errors/);
    expect(t('validation.summary', { count: 1 })).toMatch(/^1 validation error ·/);
    expect(t('validation.summary', { count: 2 })).toMatch(/^2 validation errors/);
  });

  it('suit la langue courante', () => {
    expect(t('send.label')).toBe('Envoyer');
    lang.value = 'en';
    expect(t('send.label')).toBe('Send');
    expect(t('send.shortcut')).toBe('Ctrl+Enter');
  });

  it('applyLang change la langue sans navigateur (tests, rendu serveur)', () => {
    applyLang('en', false);
    expect(lang.value).toBe('en');
  });
});

describe('choix de la langue', () => {
  it('normalise fr-CA, en_US, EN ; refuse ce qui n\'est pas géré', () => {
    expect(normalizeLang('fr-CA')).toBe('fr');
    expect(normalizeLang('en_US')).toBe('en');
    expect(normalizeLang('EN')).toBe('en');
    expect(normalizeLang(' en-GB;q=0.8 ')).toBe('en');
    for (const bad of ['de', 'es-ES', '', null, undefined, 42]) expect(normalizeLang(bad), String(bad)).toBeNull();
  });

  it('ordre : adresse, choix mémorisé, serveur, navigateur, puis français', () => {
    expect(resolveLang({ query: 'en', stored: 'fr', configured: 'fr', browser: ['fr'] })).toBe('en');
    expect(resolveLang({ stored: 'en', configured: 'fr', browser: ['fr'] })).toBe('en');
    expect(resolveLang({ configured: 'en', browser: ['fr'] })).toBe('en');
    expect(resolveLang({ browser: ['de-DE', 'en-US', 'fr'] })).toBe('en'); // première langue gérée
    expect(resolveLang({ browser: ['de', 'es'] })).toBe('fr');
    expect(resolveLang({})).toBe('fr');
  });

  it('une valeur non gérée à un niveau laisse la main au niveau suivant', () => {
    expect(resolveLang({ query: 'de', stored: 'xx', configured: 'en' })).toBe('en');
  });
});

describe('les modules produisent leurs textes dans la langue courante', () => {
  const spec = parseSpec(JSON.stringify({
    openapi: '3.1.0', info: { title: 't', version: '1' },
    paths: { '/p': { post: { requestBody: { content: { 'application/json': { schema: { $ref: '#/components/schemas/P' }, examples: { a: { summary: 'Un', dataValue: { email: 'a@b.fr', kind: 'x' } } } } } }, responses: {} } } },
    components: { schemas: { P: { type: 'object', required: ['email', 'kind'], properties: { email: { type: 'string', format: 'email' }, kind: { type: 'string', enum: ['x', 'y'] }, age: { type: 'integer', minimum: 18 }, tags: { type: 'array', minItems: 2, items: { type: 'string' } }, name: { type: 'string', minLength: 3 } } } } }
  }));
  const schema = spec.operations[0].body!.schema;

  it('validation : français puis anglais', () => {
    const msgs = () => Object.fromEntries(validate(schema, { email: 'x', kind: 'z', age: 3, tags: ['a'], name: 'ab' } as never).map((i) => [i.path, i.message]));
    expect(msgs().email).toMatch(/email invalide/);
    expect(msgs().tags).toBe('Au moins 2 éléments');
    expect(msgs().name).toBe('Au moins 3 caractères');
    lang.value = 'en';
    expect(msgs().email).toMatch(/Invalid email format/);
    expect(msgs().kind).toBe('Value not in the enumeration (x, y)');
    expect(msgs().age).toBe('Must be at least 18');
    expect(msgs().tags).toBe('At least 2 items');
    expect(msgs().name).toBe('At least 3 characters');
    expect(validate(schema, {} as never).map((i) => i.message)).toContain('Required field');
  });

  it('valeurs d\'exemple générées dans la langue courante', () => {
    const s: Schema = { type: 'object', required: ['email', 'firstName'], properties: { email: { type: 'string', format: 'email' }, firstName: { type: 'string' } } };
    expect(generate(s, 'min')).toEqual({ email: 'jean.dupont@exemple.fr', firstName: 'Jean' });
    lang.value = 'en';
    expect(generate(s, 'min')).toEqual({ email: 'john.smith@example.com', firstName: 'John' });
  });

  it('cas générés et du spec : noms et descriptions traduits, identifiants stables', () => {
    const op = spec.operations[0];
    const fr1 = generatedCases(op);
    lang.value = 'en';
    const en1 = generatedCases(op);
    expect(en1.map((c) => c.id)).toEqual(fr1.map((c) => c.id)); // le brouillon d'un cas reste valide quand on change de langue
    expect(fr1.map((c) => c.name)).toEqual(expect.arrayContaining(['Minimal (champs requis)', 'Complet (tous les champs)', 'email manquant']));
    expect(en1.map((c) => c.name)).toEqual(expect.arrayContaining(['Minimal (required fields)', 'Full (all fields)', 'email missing', 'kind missing', 'email invalid', 'kind not in list']));
    expect(en1.find((c) => c.id === 'gen:min')!.description).toBe('Only the required fields and parameters, generated from the schema.');
    expect(specCases(op)[0].name).toBe('Spec example'); // seul exemple du spec : nom traduit…
    expect(specCases(op)[0].description).toBe('Un');    // …et le texte du spec, lui, n'est jamais traduit
    expect(JSON.stringify(en1.find((c) => c.id === 'gen:enum:kind')!.body)).toContain('unknown-value');
  });

  it('erreurs de lecture du markdown : retraduisibles via errorKey', () => {
    const [ep] = parseCasesMarkdown('# POST /a\n\n## X\n\n```json body\n{ pas du json\n```\n', 'a.md');
    const c = ep.cases[0];
    expect(c.errorKey).toBe('md.jsonInvalid');
    expect(c.error).toMatch(/JSON invalide/);
    lang.value = 'en';
    expect(t(c.errorKey!, c.errorParams)).toMatch(/^Block "body": invalid JSON/);
  });

  it('spec invalide : message dans la langue courante', () => {
    expect(() => parseSpec(JSON.stringify({ swagger: '2.0' }))).toThrow(/Swagger 2\.0 n'est pas pris en charge/);
    lang.value = 'en';
    expect(() => parseSpec(JSON.stringify({ swagger: '2.0' }))).toThrow(/Swagger 2\.0 is not supported/);
    expect(() => parseSpec(JSON.stringify({ hello: 1 }))).toThrow(/Missing "openapi" field/);
  });

  it('tailles : unités de la langue', () => {
    expect(formatSize(512)).toBe('512 o');
    expect(formatSize(2048)).toBe('2.0 Ko');
    lang.value = 'en';
    expect(formatSize(512)).toBe('512 B');
    expect(formatSize(2048)).toBe('2.0 KB');
    expect(formatSize(3 * 1024 * 1024)).toBe('3.0 MB');
  });
});

/** Garde-fou : tout texte visible passe par le catalogue. Un accent dans le code (hors commentaires) trahit un texte écrit en dur. */
describe('aucun texte français écrit en dur', () => {
  const root = path.resolve(__dirname);
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const full = path.join(dir, name);
      if (statSync(full).isDirectory()) walk(full);
      else if (/\.(ts|vue)$/.test(name) && !/\.test\./.test(name) && name !== 'fr.ts') files.push(full);
    }
  };
  walk(root);

  const code = (text: string) => text
    .replace(/\/\*[\s\S]*?\*\//g, '')          // commentaires de bloc
    .replace(/<!--[\s\S]*?-->/g, '')           // commentaires HTML
    .replace(/^\s*\/\/.*$/gm, '')              // commentaires de ligne
    .replace(/(?<![:"'])\/\/[^\n]*$/gm, '')    // fin de ligne (hors adresses)
    .replace(/×/g, '')                         // signe de fermeture, pas du texte
    .replace(/Français/g, '');                 // nom de la langue, écrit dans sa propre langue

  it('le code inspecté n\'est pas vide', () => expect(files.length).toBeGreaterThan(15));

  for (const f of files) {
    it(path.relative(root, f).replace(/\\/g, '/'), () => {
      const bad = code(readFileSync(f, 'utf8')).split('\n').map((l, i) => [i + 1, l] as const).filter(([, l]) => /[À-ÿ]/.test(l));
      expect(bad.map(([n, l]) => `${n}: ${l.trim().slice(0, 100)}`)).toEqual([]);
    });
  }

  // Un mot sans accent (« requis », « optionnel ») échappe au test précédent : dans un gabarit, tout texte brut est suspect.
  for (const f of files.filter((x) => x.endsWith('.vue'))) {
    it(`${path.relative(root, f).replace(/\\/g, '/')} : pas de texte brut dans le gabarit`, () => {
      const tpl = /<template>([\s\S]*)<\/template>\s*(?:<style|$)/.exec(code(readFileSync(f, 'utf8')))?.[1] ?? '';
      const raw = [...tpl.matchAll(/>\s*([^<>{}\n]*[A-Za-z]{3,}[^<>{}\n]*)</g)].map((m) => m[1]!.trim()).filter((s) => s && s !== 'cURL');
      expect(raw).toEqual([]);
    });
  }
});
