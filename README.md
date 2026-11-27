# openApiGui

Un client OpenAPI qui s'embarque dans une API ASP.NET Core : l'aide à la saisie de Swagger UI (formulaires
guidés par le schéma) dans une interface ouverte à la Postman, avec des **cas d'exemple** prêts à charger.

```csharp
app.MapOpenApiGui();     // interface sur /docs
```

État : **premier prototype fonctionnel** (voir « Limites »).

## Ce que ça fait

- **Lit OpenAPI 3.0, 3.1 et 3.2** (JSON ou YAML), y compris la méthode `QUERY`, les `additionalOperations`,
  les exemples `dataValue`, `allOf`, `oneOf`/`anyOf`. Swagger 2.0 n'est pas pris en charge.
- **Formulaire guidé** généré depuis le schéma : champs requis, énumérations en boutons, formats, motifs,
  bornes, objets imbriqués, listes, variantes. Les erreurs s'affichent en direct, au bon champ.
  Le JSON de la requête est synchronisé dans les deux sens. **L'envoi reste toujours possible**, même invalide :
  on veut pouvoir voir comment l'API réagit.
- **Cas d'exemple** à charger d'un clic, venant de quatre sources :
  - les exemples déclarés dans le spec ;
  - des cas **générés** depuis le schéma (minimal, complet, champ requis manquant, valeur hors liste, format invalide) ;
  - des fichiers **markdown** (voir ci-dessous) ;
  - des brouillons enregistrés dans le navigateur.
- **Authentification** pilotée par les `securitySchemes` du spec (clé API en en-tête ou en query, Basic, Bearer).
  Les valeurs ne restent que le temps de l'onglet.
- **Thèmes** : clair, sombre, ou le vôtre — voir [THEMING.md](THEMING.md).

Les cas sont des **exemples à montrer**, pas des tests automatiques : pas de résultat attendu ni de OK/Échec.

## Installation

Deux paquets NuGet, ciblant **.NET 10** :

| Paquet | Contenu |
|---|---|
| `OpenApiGui` | Le cœur : interface embarquée, `MapOpenApiGui()`, dossier de cas, mécanisme de thème. |
| `OpenApiGui.Utd` | La couche thème UTD seulement (dépend d'`OpenApiGui`). `o.UseUtdTheme()` |

```csharp
app.MapOpenApiGui();                                     // /docs, le spec est repéré tout seul
app.MapOpenApiGui("/api-docs", o =>
{
    o.Spec = "/swagger/v1/swagger.json";                 // sinon : routes de l'app, puis chemins usuels
    o.CasesPath = @"\\serveur\partage\api-cases";        // dossier de cas (local ou partage réseau)
    o.UseUtdTheme();                                     // thème d'un autre paquet
}).RequireAuthorization();                               // le groupe retourné se protège comme n'importe quel groupe
```

L'interface est servie par la même origine que l'API : pas de souci de CORS.

### Réglages (`OpenApiGuiOptions`)

| Réglage | Rôle |
|---|---|
| `Spec` | Adresse du spec. Absent : détection dans les routes (Microsoft.AspNetCore.OpenApi, Swashbuckle, NSwag), puis chemins usuels. |
| `CasesPath` | Dossier des cas markdown. |
| `AllowWrite` | Autorise « Enregistrer comme cas » dans `CasesPath`. **Défaut : seulement en Development.** |
| `WritePolicy`, `AuthorizeWrite` | Contrôle d'accès de l'écriture, en plus de `AllowWrite`. |
| `Title`, `BaseUrl` | Titre de l'en-tête ; URL de base proposée (sinon `servers` du spec). |
| `Mode`, `Tokens`, `ThemeFile`, `ThemeUrl`, `UseTheme(...)` | Thème — voir [THEMING.md](THEMING.md). |

## Cas en markdown

Un dossier de fichiers `.md`, lisibles sur GitHub, relisibles en revue de code. Un fichier peut décrire
plusieurs endpoints.

`````markdown
# POST /customers

## Société avec étiquettes
Un client de type société, avec deux étiquettes.

```json body
{ "type": "company", "firstName": "Sophie", "lastName": "Bernard", "email": "contact@bernard-sa.fr", "tags": ["vip"] }
```

# GET /customers/{id}

## Par identifiant

```path
id=3fa85f64-5717-4562-b3fc-2c963f66afa6
```

```query
expand=orders
```

```http headers
X-Tenant: demo
```
`````

- `# MÉTHODE /chemin` désigne l'endpoint, `## Nom` un cas, le texte qui suit est sa description.
- Les blocs de code portent le contenu : `json body`, `path` et `query` (lignes `nom=valeur`), `http headers` (lignes `Nom: valeur`).
- Un bloc invalide n'empêche pas l'affichage du cas : l'erreur de lecture est signalée à côté.

**« Enregistrer comme cas »** propose : un brouillon dans le navigateur, un bloc markdown à copier, ou
(si l'écriture est permise) l'ajout direct au fichier du serveur — sous le bon en-tête, sans toucher au reste
du fichier, avec refus des doublons.

### Écriture : sécurité

- Désactivée hors Development, sauf `AllowWrite = true`.
- `POST` en JSON uniquement, de même origine, 1 Mo au plus ; nom de fichier restreint à `[a-z0-9_-]`, jamais de chemin.
- Les écritures sont sérialisées (pas de perte si deux personnes enregistrent en même temps).
- Sur un **partage réseau**, le compte de l'application doit avoir les droits d'écriture ; en conteneur, le partage doit être monté.

## Développement

```bash
npm install
npm run build                     # construit l'interface (packages/ui/dist)
npm test                          # tests de la logique de l'interface (vitest)
dotnet test                       # tests du NuGet (unitaires et d'intégration)
dotnet run --project demo/DemoApi # démo : http://localhost:5057/docs
```

- `packages/ui` : l'interface (Vue 3, TypeScript, Vite). Embarquée dans l'assembly `OpenApiGui` à la compilation
  (reconstruite automatiquement en Release).
- `src/OpenApiGui`, `src/OpenApiGui.Utd` : les deux paquets. `tests/` : leurs tests. `demo/` : une API d'exemple.
- `samples/local/` (ignoré par git) : des specs tiers pour essayer l'outil en local. Un test les parcourt s'ils existent.

## Limites

- Pas d'envoi de fichier (`format: binary`) ni de corps binaire ; pas de cookies (le navigateur l'interdit) ;
  pas de flux OAuth (on colle un jeton).
- OpenAPI 3.2 : les types de média en flux (`itemSchema`) ne sont pas gérés.
- Le thème `OpenApiGui.Utd` habille l'interface (palette, police, formes) mais n'utilise pas les composants `utd-*`.
- Les appels vers une autre origine que l'API dépendent des en-têtes CORS de cette dernière (mode autonome).
