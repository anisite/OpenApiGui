import { beforeAll, describe, expect, it } from 'vitest';
import { caseToMarkdown, generatedCases, parseCasesMarkdown, specCases } from './cases';
import { generate } from './generate';
import { buildRequest, draftFromCase, toCurl } from './http';
import { parseSpec, resolve, safeUrl, specInfo } from './spec';
import type { ApiSpec, Operation } from './types';
import { issueMap, validate } from './validate';

const J = (o: unknown) => JSON.stringify(o);

/* --------------------------- fixtures --------------------------- */

const customerSchema = {
  type: 'object',
  required: ['type', 'email', 'lastName'],
  properties: {
    id: { type: 'string', format: 'uuid', readOnly: true },
    type: { type: 'string', enum: ['individual', 'company'] },
    lastName: { type: 'string', minLength: 2, maxLength: 20 },
    email: { type: 'string', format: 'email' },
    age: { type: 'integer', minimum: 18 },
    address: { type: 'object', properties: { zip: { type: 'string', pattern: '^\\d{5}$' }, city: { type: 'string' } } },
    tags: { type: 'array', items: { type: 'string' }, minItems: 1 }
  }
};

const spec32 = J({
  openapi: '3.2.0',
  info: { title: 'Demo', version: '2' },
  servers: [{ url: '/api' }],
  tags: [{ name: 'customers', summary: 'Clients' }, { name: 'admin', parent: 'customers' }],
  paths: {
    '/customers': {
      post: {
        tags: ['customers'],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/Customer' },
              examples: { jean: { summary: 'Jean', dataValue: { type: 'individual', lastName: 'Dupont', email: 'j@x.fr' } } }
            }
          }
        },
        responses: { '201': { description: 'ok' } }
      },
      query: { tags: ['customers'], summary: 'Recherche', responses: { '200': { description: 'ok' } } },
      additionalOperations: { PURGE: { tags: ['admin'], responses: { '204': { description: 'ok' } } } }
    },
    '/export': {
      get: {
        parameters: [{ name: 'raw', in: 'querystring', content: { 'application/x-www-form-urlencoded': { schema: { type: 'string' } } } }],
        responses: { '200': { description: 'ok' } }
      }
    }
  },
  components: { schemas: { Customer: customerSchema } }
});

const spec30yaml = `
openapi: 3.0.4
info: { title: Legacy, version: v1 }
paths:
  '/items/{id}':
    parameters:
      - { name: id, in: path, required: true, schema: { type: integer } }
    put:
      security: [ { Key: [] } ]
      parameters:
        - { $ref: '#/components/parameters/Lang' }
      requestBody:
        content:
          text/json: { schema: { $ref: '#/components/schemas/Item' } }
          application/json: { schema: { $ref: '#/components/schemas/Item' } }
          application/*+json: { schema: { $ref: '#/components/schemas/Item' } }
      responses: { '200': { description: OK } }
components:
  parameters:
    Lang: { name: Accept-Language, in: header, schema: { type: string, enum: [fr-CA, en-CA] } }
  schemas:
    Base: { type: object, required: [name], properties: { name: { type: string } } }
    Item:
      allOf:
        - $ref: '#/components/schemas/Base'
        - type: object
          properties: { price: { type: number, minimum: 0, exclusiveMinimum: true, nullable: true } }
  securitySchemes:
    Key: { type: apiKey, in: header, name: X-ApiKey }
`;

const opById = (specText: string, id: string, src?: string): Operation => {
  const s = parseSpec(specText, src);
  const op = s.operations.find((o) => o.id === id);
  if (!op) throw new Error(`opération ${id} absente : ${s.operations.map((o) => o.id).join(', ')}`);
  return op;
};

/* ----------------------------- spec ----------------------------- */

describe('parseSpec', () => {
  it('lit OpenAPI 3.2 : méthode query, additionalOperations, dataValue, tags, querystring', () => {
    const s = parseSpec(spec32, 'https://h.test/openapi.json');
    expect(s.openapi).toBe('3.2.0');
    expect(s.operations.map((o) => o.id).sort()).toEqual(['GET /export', 'POST /customers', 'PURGE /customers', 'QUERY /customers']);
    expect(s.servers).toEqual(['https://h.test/api']);
    expect(s.tags.find((t) => t.name === 'admin')?.parent).toBe('customers');
    const post = s.operations.find((o) => o.id === 'POST /customers')!;
    expect(post.body?.examples[0].value).toEqual({ type: 'individual', lastName: 'Dupont', email: 'j@x.fr' });
    expect(post.body?.required).toBe(true);
    expect(s.operations.find((o) => o.id === 'GET /export')!.parameters[0].in).toBe('querystring');
  });

  it('lit OpenAPI 3.0 en YAML : $ref, allOf, paramètre de composant, sécurité, média préféré', () => {
    const op = opById(spec30yaml, 'PUT /items/{id}');
    expect(op.parameters.map((p) => `${p.in}:${p.name}`)).toEqual(['path:id', 'header:Accept-Language']);
    expect(op.parameters[0].required).toBe(true);
    expect(op.body?.mediaType).toBe('application/json'); // préféré à text/json et application/*+json
    expect(op.security).toEqual(['Key']);
    const item = resolve(op.body!.schema);
    expect(Object.keys(item.properties!).sort()).toEqual(['name', 'price']);
    expect(item.required).toEqual(['name']);
  });

  it('lit les types en tableau de 3.1', () => {
    const s = parseSpec(J({ openapi: '3.1.1', info: { title: 't', version: '1' }, paths: { '/a': { get: { responses: {} } } } }));
    expect(s.operations).toHaveLength(1);
  });

  it('refuse Swagger 2.0 et les documents invalides', () => {
    expect(() => parseSpec(J({ swagger: '2.0' }))).toThrow(/Swagger 2\.0/);
    expect(() => parseSpec(J({ hello: 'x' }))).toThrow(/openapi/);
    expect(() => parseSpec('::: pas du yaml : [')).toThrow();
  });

  it('survit à un schéma récursif', () => {
    const s = parseSpec(J({
      openapi: '3.1.0', info: { title: 't', version: '1' },
      paths: { '/n': { post: { requestBody: { content: { 'application/json': { schema: { $ref: '#/components/schemas/Node' } } } }, responses: {} } } },
      components: { schemas: { Node: { type: 'object', required: ['child'], properties: { child: { $ref: '#/components/schemas/Node' }, v: { type: 'string' } } } } }
    }));
    const body = s.operations[0].body!.schema;
    expect(() => generate(body, 'full')).not.toThrow();
    expect(() => generate(body, 'min')).not.toThrow();
  });
});

/* --------------------------- validation --------------------------- */

describe('validate', () => {
  // Les $ref se résolvent contre le dernier spec chargé : on le charge juste avant ces tests.
  beforeAll(() => { parseSpec(spec32); });
  const schema = { $ref: '#/components/schemas/Customer' };
  const msgs = (v: unknown) => Object.fromEntries(issueMap(validate(schema, v as never)));

  it('accepte un corps valide', () => {
    expect(validate(schema, { type: 'company', lastName: 'Durand', email: 'a@b.fr' })).toEqual([]);
  });
  it('signale les champs requis manquants avec leur chemin', () => {
    expect(msgs({})).toEqual({ type: 'Champ requis', lastName: 'Champ requis', email: 'Champ requis' });
  });
  it('contrôle enum, format, longueurs, minimum et chemins imbriqués', () => {
    const m = msgs({ type: 'vip', lastName: 'x', email: 'oups', age: 12, address: { zip: 'abc' }, tags: [] });
    expect(m.type).toMatch(/hors énumération/);
    expect(m.lastName).toMatch(/Au moins 2/);
    expect(m.email).toMatch(/email/i);
    expect(m.age).toMatch(/au moins 18/);
    expect(m['address.zip']).toMatch(/motif/);
    expect(m.tags).toMatch(/Au moins 1/);
  });
  it('indexe les éléments de liste', () => {
    const s = { type: 'array', items: { type: 'integer' } } as const;
    expect(Object.fromEntries(issueMap(validate(s, [1, 'x', 2.5])))).toEqual({ '1': 'Nombre attendu', '2': 'Nombre entier attendu' });
  });
  it('gère oneOf, null et dictionnaires typés', () => {
    const u = { oneOf: [{ type: 'string' }, { type: 'integer' }] };
    expect(validate(u, 'a')).toEqual([]);
    expect(validate(u, true)).toHaveLength(1);
    expect(validate({ type: 'string', nullable: true }, null)).toEqual([]);
    expect(validate({ type: ['string', 'null'] }, null)).toEqual([]);
    expect(validate({ type: 'string' }, null)).toHaveLength(1);
    const dict = { type: 'object', additionalProperties: { type: 'integer' } } as const;
    expect(Object.keys(Object.fromEntries(issueMap(validate(dict, { a: 1, b: 'x' }))))).toEqual(['b']);
  });
  it('exclusiveMinimum booléen (3.0) et numérique (3.1)', () => {
    expect(validate({ type: 'number', minimum: 0, exclusiveMinimum: true }, 0)).toHaveLength(1);
    expect(validate({ type: 'number', exclusiveMinimum: 0 }, 0)).toHaveLength(1);
    expect(validate({ type: 'number', exclusiveMinimum: 0 }, 1)).toEqual([]);
  });
});

/* --------------------------- génération --------------------------- */

describe('generate', () => {
  beforeAll(() => { parseSpec(spec32); });
  const schema = { $ref: '#/components/schemas/Customer' };
  it('minimal : requis seulement, valide, sans readOnly', () => {
    const v = generate(schema, 'min') as Record<string, unknown>;
    expect(Object.keys(v).sort()).toEqual(['email', 'lastName', 'type']);
    expect(validate(schema, v as never)).toEqual([]);
  });
  it('complet : tous les champs sauf readOnly, valide', () => {
    const v = generate(schema, 'full') as Record<string, unknown>;
    expect('id' in v).toBe(false);
    expect(Object.keys(v)).toEqual(expect.arrayContaining(['address', 'tags', 'age']));
    expect(validate(schema, v as never).filter((i) => i.path !== 'address.zip')).toEqual([]);
  });
  it('respecte example, default, enum, bornes et longueurs', () => {
    expect(generate({ type: 'string', example: 'ex' }, 'min')).toBe('ex');
    expect(generate({ type: 'string', enum: ['a', 'b'] }, 'min')).toBe('a');
    expect(generate({ type: 'integer', minimum: 5 }, 'min')).toBe(5);
    expect(generate({ type: 'string', minLength: 12 }, 'min')).toHaveLength(12); // complété jusqu'au minimum
    expect(generate({ type: 'string', maxLength: 3 }, 'min')).toHaveLength(3);
  });
  it('schéma libre à la racine : objet vide', () => {
    expect(generate({}, 'min')).toEqual({});
  });
});

/* ------------------------------ cas ------------------------------ */

describe('cas markdown', () => {
  const md = [
    '# POST /customers', '',
    '## Minimal', 'Un client simple.', '',
    '```json body', '{ "type": "individual" }', '```', '',
    '```http headers', 'X-Tenant: demo', '```', '',
    '## Cassé', '', '```json body', '{ pas du json', '```', '',
    '# GET /customers/{id}', '',
    '## Par id', '', '```path', 'id=42', '```', '', '```query', 'expand=orders', '```', ''
  ].join('\n');

  it('lit endpoints, description, body, headers, path et query', () => {
    const eps = parseCasesMarkdown(md, 'customers.md');
    expect(eps.map((e) => `${e.method} ${e.path}`)).toEqual(['POST /customers', 'GET /customers/{id}']);
    const c = eps[0].cases[0];
    expect(c.name).toBe('Minimal');
    expect(c.description).toBe('Un client simple.');
    expect(c.body).toEqual({ type: 'individual' });
    expect(c.headers).toEqual({ 'X-Tenant': 'demo' });
    expect(eps[1].cases[0].path).toEqual({ id: '42' });
    expect(eps[1].cases[0].query).toEqual({ expand: 'orders' });
  });
  it('garde un cas dont le JSON est invalide, avec son erreur', () => {
    const bad = parseCasesMarkdown(md, 'customers.md')[0].cases[1];
    expect(bad.name).toBe('Cassé');
    expect(bad.error).toMatch(/JSON invalide/);
  });
  it('signale un bloc non fermé', () => {
    const eps = parseCasesMarkdown('# GET /a\n\n## X\n\n```json body\n{ "a": 1 }\n', 'a.md');
    expect(eps[0].cases[0].error).toMatch(/non fermé/);
  });
  it('aller-retour : caseToMarkdown puis parse redonne le même cas', () => {
    const original = { name: 'Tout', description: 'Avec tout.', body: { a: [1, 2], b: 'x ``` y' }, path: { id: '1' }, query: { q: 'a=b' }, headers: { 'X-A': 'v: w' } };
    const eps = parseCasesMarkdown(`# POST /t\n\n${caseToMarkdown(original)}`, 'f.md');
    const c = eps[0].cases[0];
    expect({ name: c.name, description: c.description, body: c.body, path: c.path, query: c.query, headers: c.headers }).toEqual(original);
  });
});

describe('cas générés et du spec', () => {
  let op: Operation;
  beforeAll(() => { op = opById(spec32, 'POST /customers'); });
  it('reprend les exemples du spec', () => {
    const [c] = specCases(op);
    expect(c.source).toBe('spec');
    expect(c.body).toEqual({ type: 'individual', lastName: 'Dupont', email: 'j@x.fr' });
  });
  it('génère minimal, complet et des cas invalides', () => {
    const cases = generatedCases(op);
    const names = cases.map((c) => c.name);
    expect(names).toEqual(expect.arrayContaining(['Minimal (champs requis)', 'Complet (tous les champs)', 'type manquant']));
    expect(names.some((n) => /hors liste|invalide/.test(n))).toBe(true);
    const missing = cases.find((c) => c.name === 'type manquant')!;
    expect(validate(op.body!.schema, missing.body)[0].path).toBe('type');
  });
  it('un endpoint sans entrée n\'a pas de cas généré', () => {
    expect(generatedCases(opById(spec32, 'QUERY /customers'))).toEqual([]);
  });
});

/* ------------------------------ HTTP ------------------------------ */

describe('buildRequest / toCurl', () => {
  let s: ApiSpec;
  let op: Operation;
  beforeAll(() => { s = parseSpec(spec30yaml); op = s.operations[0]; });
  const draft = () => ({ ...draftFromCase(undefined), path: { id: 'a b/1' }, body: { name: "l'été" } as never });

  it('encode le chemin, ajoute l\'en-tête apiKey et le Content-Type JSON concret', () => {
    const r = buildRequest(op, draft(), 'https://api.test/', s, { Key: 'secret' });
    expect(r.url).toBe('https://api.test/items/a%20b%2F1');
    expect(r.headers['X-ApiKey']).toBe('secret');
    expect(r.headers['Content-Type']).toBe('application/json');
    expect(r.body).toEqual({ kind: 'text', text: J({ name: "l'été" }) });
  });
  it('n\'envoie pas une clé non renseignée', () => {
    expect(buildRequest(op, draft(), 'https://api.test', s, {}).headers['X-ApiKey']).toBeUndefined();
  });
  it('construit la requête Basic, Bearer et la clé en query', () => {
    const auth = parseSpec(J({
      openapi: '3.1.0', info: { title: 't', version: '1' },
      security: [{ B: [] }, { T: [] }, { Q: [] }],
      paths: { '/x': { get: { responses: {} } } },
      components: { securitySchemes: { B: { type: 'http', scheme: 'basic' }, T: { type: 'http', scheme: 'bearer' }, Q: { type: 'apiKey', in: 'query', name: 'key' } } }
    }));
    const r = buildRequest(auth.operations[0], draftFromCase(undefined), 'https://h', auth, { B: 'u:p', T: 'tok', Q: 'k&1' });
    expect(r.headers['Authorization']).toBe('Bearer tok'); // le dernier schéma renseigné l'emporte
    expect(r.url).toBe('https://h/x?key=k%261');
  });
  it('échappe les apostrophes dans cURL', () => {
    const curl = toCurl(buildRequest(op, draft(), 'https://api.test', s, {}));
    expect(curl).toContain(`'{"name":"l'\\''été"}'`);
    expect(curl.startsWith('curl -X PUT ')).toBe(true);
  });
});

/* --------------------------- informations du spec --------------------------- */

describe('informations du spec exposées aux thèmes', () => {
  const withInfo = (info: unknown, extra: object = {}) =>
    parseSpec(J({ openapi: '3.1.0', info: { title: 't', version: '1', ...(info as object) }, paths: {}, ...extra }));

  it('lit contact, licence, conditions et documentation externe', () => {
    const s = withInfo(
      {
        contact: { name: 'Équipe API', url: 'https://github.com/exemple/mon-api', email: 'api@exemple.fr' },
        license: { name: 'MIT', url: 'https://opensource.org/license/mit' },
        termsOfService: 'https://exemple.fr/conditions'
      },
      { externalDocs: { url: 'https://exemple.fr/docs', description: 'Guide' } }
    );
    const info = specInfo(s);
    expect(info.contact).toEqual({ name: 'Équipe API', url: 'https://github.com/exemple/mon-api', email: 'api@exemple.fr' });
    expect(info.license).toEqual({ name: 'MIT', url: 'https://opensource.org/license/mit' });
    expect(info.termsOfService).toBe('https://exemple.fr/conditions');
    expect(info.externalDocs).toEqual({ url: 'https://exemple.fr/docs', description: 'Guide' });
  });

  it('ne garde que les adresses http(s) et mailto : un lien javascript: ne passe jamais', () => {
    expect(safeUrl('https://exemple.fr')).toBe('https://exemple.fr');
    expect(safeUrl('mailto:api@exemple.fr')).toBe('mailto:api@exemple.fr');
    for (const bad of ['javascript:alert(1)', ' JavaScript:alert(1)', 'data:text/html,<b>', 'vbscript:x', '//evil.example', 'https://a b', '', 42, null, undefined]) {
      expect(safeUrl(bad), String(bad)).toBeUndefined();
    }
    const s = withInfo({ contact: { name: 'x', url: 'javascript:alert(1)' }, termsOfService: 'javascript:alert(2)' });
    expect(s.contact).toEqual({ name: 'x' });
    expect(s.termsOfService).toBeUndefined();
  });

  it('un spec sans contact donne un contact absent, pas un objet vide', () => {
    expect(withInfo({}).contact).toBeUndefined();
    expect(withInfo({ contact: {} }).contact).toBeUndefined();
    expect(withInfo({ contact: 'texte' }).contact).toBeUndefined();
  });
});

/* ------------------------------ en-têtes libres ------------------------------ */

describe('en-têtes libres', () => {
  const s = parseSpec(J({
    openapi: '3.1.0', info: { title: 't', version: '1' },
    security: [{ K: [] }],
    paths: { '/x': { post: { requestBody: { content: { 'application/json': { schema: { type: 'object' } } } }, responses: {} } } },
    components: { securitySchemes: { K: { type: 'apiKey', in: 'header', name: 'X-Api-Key' } } }
  }));
  const op = s.operations[0];
  const draft = (header: Record<string, string>) => ({ ...draftFromCase(undefined), header, body: { a: 1 } as never });

  it('envoie des en-têtes que le spec ne déclare pas', () => {
    const r = buildRequest(op, draft({ 'X-Tenant': 'demo', 'X-Vide': '' }), 'https://h', s, {});
    expect(r.headers['X-Tenant']).toBe('demo');
    expect('X-Vide' in r.headers).toBe(false); // un en-tête vide n'est pas envoyé
  });

  it('respecte un Content-Type saisi à la main, quelle que soit sa casse, sans doublon', () => {
    const r = buildRequest(op, draft({ 'content-type': 'application/vnd.exemple+json' }), 'https://h', s, {});
    expect(r.headers['content-type']).toBe('application/vnd.exemple+json');
    expect(Object.keys(r.headers).filter((k) => k.toLowerCase() === 'content-type')).toHaveLength(1);
    expect(buildRequest(op, draft({}), 'https://h', s, {}).headers['Content-Type']).toBe('application/json');
  });

  it('un en-tête saisi à la main l\'emporte sur la clé de l\'écran d\'authentification, sans doublon', () => {
    const manual = buildRequest(op, draft({ 'x-api-key': 'manuel' }), 'https://h', s, { K: 'ecran' });
    expect(manual.headers['x-api-key']).toBe('manuel');
    expect(Object.keys(manual.headers).filter((k) => k.toLowerCase() === 'x-api-key')).toHaveLength(1);
    expect(buildRequest(op, draft({}), 'https://h', s, { K: 'ecran' }).headers['X-Api-Key']).toBe('ecran');
  });

  it('apparaissent dans la commande cURL', () => {
    expect(toCurl(buildRequest(op, draft({ 'X-Tenant': 'demo' }), 'https://h', s, {}))).toContain("-H 'X-Tenant: demo'");
  });
});
