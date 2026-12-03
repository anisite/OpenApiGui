import { describe, expect, it } from 'vitest';
import type { Draft } from './http';
import { buildHash, credentialNames, decodeShare, encodeShare, isSensitive, parseHash, shareContent, shareUrl } from './share';
import type { ApiSpec } from './types';

const spec = { securitySchemes: [{ id: 'k', type: 'apiKey', in: 'header', name: 'X-Company-Key' }, { id: 'q', type: 'apiKey', in: 'query', name: 'sig' }, { id: 'b', type: 'http', scheme: 'bearer' }] } as unknown as ApiSpec;
const draft = (over: Partial<Draft> = {}): Draft => ({ caseId: 'x', body: { nom: 'Zoé', n: [1, 2] }, path: { id: '42' }, query: { q: 'dupont', vide: '' }, header: { 'X-Tenant': 'a' }, dirty: true, ...over });

describe('adresse = endpoint', () => {
  it('construit et relit l\'identifiant, accolades et espaces compris', () => {
    const h = buildHash('GET /customers/{id}');
    expect(h).toBe('#GET%20/customers/%7Bid%7D');
    expect(parseHash(h)).toEqual({ opId: 'GET /customers/{id}', share: undefined });
  });
  it('la méthode est lue sans tenir compte de la casse', () => {
    expect(parseHash('#get%20/x')?.opId).toBe('GET /x');
  });
  it('un fragment vide, sans méthode ou mal encodé est ignoré', () => {
    for (const h of ['', '#', '#/x', '#GET', '#GET%20', '#%E0%A4%A']) expect(parseHash(h)).toBeNull();
  });
  it('un chemin avec ? ou # reste intact', () => {
    expect(parseHash(buildHash('GET /a?b#c'))?.opId).toBe('GET /a?b#c');
  });
  it('relit le paramètre share', () => {
    expect(parseHash('#POST%20/x?share=abc_-123')).toEqual({ opId: 'POST /x', share: 'abc_-123' });
  });
});

describe('lien de partage', () => {
  it('aller-retour : corps (accents, imbriqué), chemin, requête, en-têtes', () => {
    const { content } = shareContent(draft(), spec);
    const back = decodeShare(encodeShare(content), spec)!;
    expect(back.body).toEqual({ nom: 'Zoé', n: [1, 2] });
    expect(back.path).toEqual({ id: '42' });
    expect(back.query).toEqual({ q: 'dupont' });        // la valeur vide n'est pas partagée
    expect(back.header).toEqual({ 'X-Tenant': 'a' });
  });

  it('le paramètre est du base64url (sûr dans une adresse)', () => {
    expect(encodeShare(shareContent(draft({ body: 'é?&=+/' }), spec).content)).toMatch(/^[A-Za-z0-9_-]+$/);
  });

  it('n\'inclut aucun identifiant : en-têtes d\'authentification, cookies, clés du spec, jetons', () => {
    const d = draft({ header: { Authorization: 'Bearer s', Cookie: 'a=b', 'x-company-key': 'k', 'X-Auth-Token': 't', 'X-Tenant': 'ok' }, query: { sig: 'abc', api_token: 'x', q: 'ok' } });
    const { content, omitted } = shareContent(d, spec);
    expect(content.header).toEqual({ 'X-Tenant': 'ok' });
    expect(content.query).toEqual({ q: 'ok' });
    expect(omitted).toBe(6);
  });

  it('reconnaît les noms sensibles', () => {
    const c = credentialNames(spec);
    expect([...c].sort()).toEqual(['sig', 'x-company-key']);
    for (const n of ['Authorization', 'proxy-authorization', 'X-API-Key', 'client_secret', 'password', 'refreshToken']) expect(isSensitive(n, c)).toBe(true);
    for (const n of ['X-Tenant', 'Accept-Language', 'page', 'limit']) expect(isSensitive(n, c)).toBe(false);
  });

  it('à la lecture, écarte aussi ce qu\'un lien fabriqué tenterait de faire passer', () => {
    const raw = encodeShare({
      body: { a: 1 }, path: {}, query: { sig: 'x', ok: '1' },
      header: { Authorization: 'x', Host: 'evil', Origin: 'o', 'sec-fetch-mode': 'x', Cookie: 'c', 'X-Tenant': 't' }
    });
    const c = decodeShare(raw, spec)!;
    expect(c.header).toEqual({ 'X-Tenant': 't' });
    expect(c.query).toEqual({ ok: '1' });
  });

  it('ne garde que des textes, sans retour à la ligne ni __proto__', () => {
    const forged = btoa(JSON.stringify({ v: 1, p: { id: 5, ok: 'oui' }, q: { 'a\nb': 'x', __proto__: 'p', k: 'v\r\nInjected: 1' }, h: ['x'] })).replace(/=+$/, '');
    const c = decodeShare(forged, spec)!;
    expect(c.path).toEqual({ ok: 'oui' });
    expect(c.query).toEqual({});
    expect(c.header).toEqual({});
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it('un lien illisible ou trop gros donne null', () => {
    for (const bad of ['', '%%%', 'e30', btoa('pas du json'), btoa('{"v":2}'), btoa('[]'), 'A'.repeat(200_001)]) expect(decodeShare(bad, spec)).toBeNull();
  });

  it('une absence de corps reste une absence de corps', () => {
    const back = decodeShare(encodeShare(shareContent(draft({ body: undefined }), spec).content), spec)!;
    expect(back.body).toBeUndefined();
  });

  it('l\'adresse complète garde le spec et le thème mais pas la langue ni le mode de l\'expéditeur', () => {
    const u = new URL(shareUrl('http://h/docs/?spec=/o.json&lang=en&mode=dark&theme=./t.css#GET%20/old', 'POST /customers', 'abc'));
    expect(u.searchParams.get('spec')).toBe('/o.json');
    expect(u.searchParams.get('theme')).toBe('./t.css');
    expect(u.searchParams.has('lang')).toBe(false);
    expect(u.searchParams.has('mode')).toBe(false);
    expect(parseHash(u.hash)).toEqual({ opId: 'POST /customers', share: 'abc' });
  });
});
