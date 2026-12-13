# openApiGui

**An embeddable OpenAPI client for ASP.NET Core.** The guided data entry of Swagger UI (schema-driven forms) in an open,
Postman-style interface, with ready-to-load example **cases**.

```csharp
app.MapOpenApiGui();     // UI at /docs
```

English first · [version française plus bas](#version-française). Status: **first working prototype** (see "Limits").
Using this package from an AI coding assistant? The NuGet package README ([src/OpenApiGui/README.md](src/OpenApiGui/README.md)) is the
self-contained usage guide (recipes, options, pitfalls, troubleshooting).

## What it does

- **Reads OpenAPI 3.0, 3.1 and 3.2** (JSON or YAML), including the `QUERY` method, `additionalOperations`,
  `dataValue` examples, `allOf`, `oneOf`/`anyOf`. Swagger 2.0 is not supported.
- **Guided form** generated from the schema: required fields, enums as buttons, formats, patterns, bounds, nested objects, lists,
  variants. Errors show live, at the right field. The request JSON is kept in sync both ways. **Sending is always possible**, even when invalid:
  you want to see how the API reacts.
- **Example cases** loadable in one click, from four sources:
  - examples declared in the spec;
  - cases **generated** from the schema (minimal, complete, missing required field, value outside the list, invalid format);
  - **markdown** files (see below);
  - drafts saved in the browser.
- **Authentication** driven by the spec's `securitySchemes` (API key in header or query, Basic, Bearer). Values only live as long as the tab.
- **Shortcut**: Ctrl+Enter (⌘+Enter on Mac) sends the request from anywhere: field, JSON editor or page.
  The URL bar and send button stay stuck to the top of the window while scrolling.
- **Free headers**: you can always add a header (`X-Tenant`, `Idempotency-Key`…), even if the spec declares none.
  A hand-typed header wins over authentication; it is saved with the case.
- **Address and sharing**: choosing an endpoint updates the page address; the "Send ▾" menu has **Share link…**, which produces a complete link
  (endpoint + form content, never credentials) to send a case to someone.
- **Colored JSON** for the request body and for responses.
- **Language and color mode** chosen by the user, in the interface: English / French, light / dark / automatic.
- **Themes**: light, dark, or your own (CSS variables, header and footer, fonts) — see [THEMING.md](THEMING.md).

Cases are **examples to show**, not automated tests: no expected result, no pass/fail.

## Installation

One NuGet package, `OpenApiGui`, targeting **.NET 10**: the embedded UI, `MapOpenApiGui()`, the cases folder and the theme mechanism.
A theme can ship in a separate package that depends on it (see [THEMING.md](THEMING.md)).

```csharp
app.MapOpenApiGui();                                     // /docs, the spec is found automatically
app.MapOpenApiGui("/api-docs", o =>
{
    o.Spec = "/swagger/v1/swagger.json";                 // otherwise: the app's routes, then usual paths
    o.CasesPath = @"\\server\share\api-cases";           // cases folder (local or network share)
    o.Mode = GuiMode.Light;                              // theme: see THEMING.md
}).RequireAuthorization();                               // the returned group is protected like any other group
```

The UI is served from the same origin as the API: no CORS to worry about.

### Options (`OpenApiGuiOptions`)

| Option | Purpose |
|---|---|
| `Spec` | Spec address. Absent: detection among the routes (Microsoft.AspNetCore.OpenApi, Swashbuckle, NSwag), then usual paths. |
| `CasesPath` | Folder of markdown cases. |
| `AllowWrite` | Allows "Save as case" into `CasesPath`. **Default: only in Development.** |
| `AllowUrlCredentials` | Accepts credentials carried by an `OpenApiGuiLink.Create(...)` address (open the UI already signed in). **Default: only in Development.** |
| `WritePolicy`, `AuthorizeWrite` | Access control for writing, on top of `AllowWrite`. |
| `Title`, `BaseUrl` | Header title; suggested base URL (otherwise the spec's `servers`). |
| `Language` | `"fr"` or `"en"`: **forces** the language (see [Language and color mode](#language-and-color-mode)). Absent: the user chooses. |
| `ColorModeSwitch` | `false` removes the light/dark button and **forces** `Mode`. Default: `true`. |
| `Mode`, `Tokens`, `ThemeFile`, `ThemeUrl`, `UseTheme(...)` | Theme — see [THEMING.md](THEMING.md). `Mode` is only the starting mode. |

## Language and color mode

Two toolbar buttons, **in the interface**: an **EN / FR** switch and a **light → dark → automatic** button (automatic follows the system).
The choice is remembered in the browser; the application has nothing to do.

| | Decision order (first that answers) |
|---|---|
| **Language** | `OpenApiGuiOptions.Language` (forces) → `?lang=en` → remembered choice (cookie `oag-lang`) → browser `Accept-Language` → French |
| **Mode** | `ColorModeSwitch = false` with `Mode` (forces) → `?mode=dark` → remembered choice → `OpenApiGuiOptions.Mode` → system |

- The language covers the whole interface, validation, generated cases, the server's error messages (`{ "code", "error" }`) and the page's `lang` attribute.
  The **spec's content** (summaries, descriptions) and **markdown cases** stay as you wrote them.
- The server reads the cookie back: a reloaded page already arrives in the right language, with no flash.
- A third language is added by copying `packages/ui/src/i18n/en.ts` (the key-parity test fails while keys are missing), registering it in
  `i18n/index.ts`, then in `Languages.cs` and `ServerMessages.cs` on the server side.

## Colored JSON

The request body (editor) and JSON response bodies are colored: keys, strings, numbers, `true`/`false`/`null`, punctuation.
Colors are theme variables (`--oag-j-key`, `--oag-j-str`, `--oag-j-num`, `--oag-j-lit`, `--oag-j-punct`); defaults meet 4.5:1 in light and dark.
The editor's background is `--oag-code-bg`, like the cURL and response blocks. A response over 300 KB is not colored.

## Address and sharing

- Choosing an endpoint puts it in the address fragment: `…/docs/#POST /customers`. The back button works, and a pasted address opens the right endpoint.
- **Share link…** (menu of the "Send ▾" button) builds a complete link: the endpoint plus the form's body, path, query and headers, in the fragment
  `#…?share=…` (a fragment is never sent to a server, nor in a `Referer`). **Never included**: credentials entered under "Authentication", and any
  header or parameter that looks like a credential (`Authorization`, `Cookie`, API keys named in the spec, `*token*`, `*secret*`…).
- When such a link is opened, the form is filled in but **nothing is sent**: the recipient checks it and sends to **their own** base URL.
  Content from a link is treated as untrusted: only text is kept, browser-forbidden and credential-like headers are dropped, size is capped.

## Markdown cases

A folder of `.md` files, readable on GitHub, reviewable in code review. One file can describe several endpoints.

`````markdown
# POST /customers

## Company with tags
A company customer with two tags.

```json body
{ "type": "company", "firstName": "Sophie", "lastName": "Bernard", "email": "contact@bernard-sa.example", "tags": ["vip"] }
```

# GET /customers/{id}

## By id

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

- `# METHOD /path` names the endpoint, `## Name` a case, the text that follows is its description.
- Code blocks carry the content: `json body`, `path` and `query` (`name=value` lines), `http headers` (`Name: value` lines).
- An invalid block does not stop the case from showing: the read error is displayed next to it.

**"Save as case"** offers: a draft in the browser, a markdown block to copy, or (if writing is allowed) a direct append to the server file —
under the right heading, without touching the rest of the file, refusing duplicates.

### Writing: security

- Disabled outside Development, unless `AllowWrite = true`.
- JSON `POST` only, same origin, 1 MB at most; file name restricted to `[a-z0-9_-]`, never a path.
- Writes are serialized (nothing is lost if two people save at the same time).
- On a **network share**, the application account needs write permission; in a container, the share must be mounted.

## Development

```bash
npm install
npm run build                     # builds the UI (packages/ui/dist)
npm test                          # UI logic tests (vitest)
dotnet test                       # NuGet tests (unit and integration)
dotnet run --project demo/DemoApi # demo: http://localhost:5057/docs
```

- `packages/ui`: the UI (Vue 3, TypeScript, Vite). Embedded in the `OpenApiGui` assembly at build time (rebuilt automatically in Release).
- `src/OpenApiGui`: the package. `tests/`: its tests. `demo/`: a sample API. It includes `POST /shipments`, a **5-level nested object**
  (shipment › party › contact › address › position) to try the form on deep structures.
- `samples/local/` (git-ignored): third-party specs to try the tool locally. A test walks through them if they exist.

## Limits

- No file upload (`format: binary`) nor binary body; no cookies (browsers forbid it); no OAuth flows (paste a token).
- OpenAPI 3.2: streaming media types (`itemSchema`) are not handled.
- Calls to an origin other than the API's depend on that origin's CORS headers (standalone mode).

---

# Version française

Un client OpenAPI qui s'embarque dans une API ASP.NET Core : l'aide à la saisie de Swagger UI (formulaires
guidés par le schéma) dans une interface ouverte à la Postman, avec des **cas d'exemple** prêts à charger.

```csharp
app.MapOpenApiGui();     // interface sur /docs
```

État : **premier prototype fonctionnel** (voir « Limites »). Pour un assistant IA : le README du paquet NuGet
([src/OpenApiGui/README.md](src/OpenApiGui/README.md)) est le guide d'utilisation autonome.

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
- **Raccourci** : Ctrl+Entrée (⌘+Entrée sur Mac) envoie la requête depuis n'importe où : champ, éditeur JSON ou page.
  La barre d'URL et le bouton d'envoi restent collés en haut de la fenêtre quand on défile.
- **En-têtes libres** : on peut toujours ajouter un en-tête (`X-Tenant`, `Idempotency-Key`…), même si le spec n'en
  déclare aucun. Un en-tête saisi à la main l'emporte sur l'authentification ; il s'enregistre avec le cas.
- **Adresse et partage** : choisir un endpoint met à jour l'adresse de la page ; le menu « Envoyer ▾ » offre **Partager le lien…**,
  qui produit un lien complet (endpoint + contenu du formulaire, jamais les identifiants) pour envoyer un cas à quelqu'un.
- **JSON coloré** pour le corps de la requête et pour les réponses.
- **Langue et mode de couleur** choisis par l'utilisateur, dans l'interface : français / anglais, clair / sombre / automatique.
- **Thèmes** : clair, sombre, ou le vôtre (variables CSS, en-tête et pied de page, polices) — voir [THEMING.md](THEMING.md).

Les cas sont des **exemples à montrer**, pas des tests automatiques : pas de résultat attendu ni de OK/Échec.

## Installation

Un paquet NuGet, `OpenApiGui`, ciblant **.NET 10** : l'interface embarquée, `MapOpenApiGui()`, le dossier de cas et le mécanisme
de thème. Un thème peut être livré dans un paquet séparé qui en dépend (voir [THEMING.md](THEMING.md)).

```csharp
app.MapOpenApiGui();                                     // /docs, le spec est repéré tout seul
app.MapOpenApiGui("/api-docs", o =>
{
    o.Spec = "/swagger/v1/swagger.json";                 // sinon : routes de l'app, puis chemins usuels
    o.CasesPath = @"\\serveur\partage\api-cases";        // dossier de cas (local ou partage réseau)
    o.Mode = GuiMode.Light;                              // thème : voir THEMING.md
}).RequireAuthorization();                               // le groupe retourné se protège comme n'importe quel groupe
```

L'interface est servie par la même origine que l'API : pas de souci de CORS.

### Réglages (`OpenApiGuiOptions`)

| Réglage | Rôle |
|---|---|
| `Spec` | Adresse du spec. Absent : détection dans les routes (Microsoft.AspNetCore.OpenApi, Swashbuckle, NSwag), puis chemins usuels. |
| `CasesPath` | Dossier des cas markdown. |
| `AllowWrite` | Autorise « Enregistrer comme cas » dans `CasesPath`. **Défaut : seulement en Development.** |
| `AllowUrlCredentials` | Accepte les identifiants portés par une adresse d'`OpenApiGuiLink.Create(...)` (ouvrir l'interface déjà connectée). **Défaut : seulement en Development.** |
| `WritePolicy`, `AuthorizeWrite` | Contrôle d'accès de l'écriture, en plus de `AllowWrite`. |
| `Title`, `BaseUrl` | Titre de l'en-tête ; URL de base proposée (sinon `servers` du spec). |
| `Language` | `"fr"` ou `"en"` : **impose** la langue (voir [Langue et mode de couleur](#langue-et-mode-de-couleur)). Absent : l'utilisateur choisit. |
| `ColorModeSwitch` | `false` retire le bouton clair/sombre et **impose** `Mode`. Défaut : `true`. |
| `Mode`, `Tokens`, `ThemeFile`, `ThemeUrl`, `UseTheme(...)` | Thème — voir [THEMING.md](THEMING.md). `Mode` n'est que le mode de départ. |

## Langue et mode de couleur

Deux boutons de la barre d'outils, **dans l'interface** : un sélecteur **FR / EN** et un bouton **clair → sombre → automatique**
(l'automatique suit le système). Le choix est mémorisé dans le navigateur ; l'application n'a rien à faire.

| | Ordre de décision (le premier qui répond) |
|---|---|
| **Langue** | `OpenApiGuiOptions.Language` (impose) → `?lang=en` → choix mémorisé (cookie `oag-lang`) → `Accept-Language` du navigateur → français |
| **Mode** | `ColorModeSwitch = false` avec `Mode` (impose) → `?mode=dark` → choix mémorisé → `OpenApiGuiOptions.Mode` → système |

- La langue couvre toute l'interface, la validation, les cas générés, les messages d'erreur du serveur (`{ "code", "error" }`)
  et l'attribut `lang` de la page. Le **contenu du spec** (résumés, descriptions) et les **cas markdown** restent tels que vous les avez écrits.
- Le serveur relit le cookie : la page rechargée est déjà dans la bonne langue, sans clignotement.
- Une troisième langue s'ajoute en copiant `packages/ui/src/i18n/en.ts` (le test de parité des clés échoue tant qu'il en manque),
  en l'inscrivant dans `i18n/index.ts`, puis dans `Languages.cs` et `ServerMessages.cs` côté serveur.

## JSON coloré

Le corps de la requête (éditeur) et le corps des réponses JSON sont colorés : clés, chaînes, nombres, `true`/`false`/`null`,
ponctuation. Les couleurs sont des variables de thème (`--oag-j-key`, `--oag-j-str`, `--oag-j-num`, `--oag-j-lit`,
`--oag-j-punct`) ; les valeurs par défaut respectent 4,5:1 en clair et en sombre. Le fond de l'éditeur est `--oag-code-bg`, comme
les blocs cURL et réponse. Une réponse de plus de 300 Ko n'est pas colorée.

## Adresse et partage

- Choisir un endpoint le met dans le fragment de l'adresse : `…/docs/#POST /customers`. Le bouton « précédent » fonctionne, et une adresse collée ouvre le bon endpoint.
- **Partager le lien…** (menu du bouton « Envoyer ▾ ») construit un lien complet : l'endpoint plus le corps, le chemin, la requête et les en-têtes du formulaire,
  dans le fragment `#…?share=…` (un fragment n'est jamais envoyé à un serveur, ni dans un `Referer`). **Jamais inclus** : les identifiants saisis dans
  « Authentification », et tout en-tête ou paramètre qui ressemble à un identifiant (`Authorization`, `Cookie`, clés d'API du spec, `*token*`, `*secret*`…).
- À l'ouverture d'un tel lien, le formulaire est rempli mais **rien n'est envoyé** : le destinataire vérifie puis envoie vers **sa** URL de base.
  Le contenu d'un lien n'est pas de confiance : seuls des textes sont gardés, les en-têtes interdits ou qui ressemblent à des identifiants sont écartés, la taille est plafonnée.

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
- `src/OpenApiGui` : le paquet. `tests/` : ses tests. `demo/` : une API d'exemple, avec `POST /shipments`, un **objet imbriqué sur 5 niveaux**
  (expédition › partie › contact › adresse › position) pour essayer le formulaire sur des structures profondes.
- `samples/local/` (ignoré par git) : des specs tiers pour essayer l'outil en local. Un test les parcourt s'ils existent.

## Limites

- Pas d'envoi de fichier (`format: binary`) ni de corps binaire ; pas de cookies (le navigateur l'interdit) ;
  pas de flux OAuth (on colle un jeton).
- OpenAPI 3.2 : les types de média en flux (`itemSchema`) ne sont pas gérés.
- Les appels vers une autre origine que l'API dépendent des en-têtes CORS de cette dernière (mode autonome).
