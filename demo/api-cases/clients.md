# POST /customers

## Cas créé par le test é à ç

Vérifie l'UTF-8 de bout en bout.

```json body
{
  "type": "individual",
  "firstName": "Sophie",
  "lastName": "Bernard",
  "email": "e2e-1795881093596@exemple.fr",
  "tags": [
    "vip",
    "b2b"
  ],
  "marketingOptIn": true,
  "address": {
    "zip": "69003"
  }
}
```

## Cas avec en-tête libre

```http headers
X-Tenant: acme
content-type: application/json; charset=utf-8
```

```json body
{
  "type": "individual",
  "firstName": "Jean",
  "lastName": "Dupont",
  "email": "hdr-1795881096703@exemple.fr",
  "phone": "+33 6 12 34 56 78",
  "address": {
    "street": "12 rue des Lilas",
    "city": "Lyon",
    "zip": "69003"
  }
}
```
