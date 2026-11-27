# POST /customers

## Société avec étiquettes
Un client de type société, avec deux étiquettes et l'accord marketing.

```json body
{
  "type": "company",
  "firstName": "Sophie",
  "lastName": "Bernard",
  "email": "contact@bernard-sa.fr",
  "tags": ["vip", "b2b"],
  "marketingOptIn": true
}
```

## Email déjà utilisé
Crée d'abord « Jean Dupont » (cas du spec), puis renvoie ce cas : l'API doit répondre 409.

```json body
{
  "type": "individual",
  "firstName": "Jean",
  "lastName": "Dupont",
  "email": "jean.dupont@exemple.fr"
}
```

# GET /customers

## Recherche par nom
Filtre la liste sur « dupont », 5 résultats au plus.

```query
search=dupont
limit=5
```
