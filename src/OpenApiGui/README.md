# OpenApiGui

**Embeddable OpenAPI client for ASP.NET Core** — a Swagger UI / Scalar alternative with schema-guided forms (validation as you type),
ready-made example "cases" (spec examples, generated from the schema, or markdown files), light/dark mode, English and French,
and shareable links to a case. One line of code, no front-end build in your project.

English comes first, [la version française suit](#version-française). This file is written so that a developer **or an AI coding assistant**
can set everything up without reading the source code.

## At a glance (read this first)

| | |
|---|---|
| Package | `OpenApiGui` (NuGet). Design-system themes ship as separate packages that depend on this one. |
| Target | **`net10.0` only**, ASP.NET Core (`Microsoft.NET.Sdk.Web`). No other framework, no multi-targeting. |
| Install | `dotnet add package OpenApiGui`, then **one line**: `app.MapOpenApiGui();` |
| Result | UI served at **`/docs`**, same origin as your API (no CORS to configure). |
| Specs read | OpenAPI **3.0, 3.1, 3.2**, JSON or YAML. **Swagger 2.0 is not supported** (a clear message is shown). |
| Role | Reads the spec and **sends requests** from the browser. It does not generate the spec, modify it, or run tests. |
| Extra dependencies | **None** (no Node, no npm, no static files: the UI is embedded in the assembly). |

## Install and minimal wiring

```bash
dotnet add package OpenApiGui
```

```csharp
using OpenApiGui;

var builder = WebApplication.CreateBuilder(args);
builder.Services.AddOpenApi();            // Microsoft.AspNetCore.OpenApi (or Swashbuckle, NSwag: anything that produces a spec)
var app = builder.Build();

app.MapOpenApi();                          // the spec, e.g. /openapi/v1.json
app.MapOpenApiGui();                       // the UI: /docs

app.Run();
```

That is all. The spec is found automatically (see "Spec detection"). `MapOpenApiGui` returns a `RouteGroupBuilder`.

## Recipes: when you are asked to… do…

| Request | Code |
|---|---|
| Use another path than `/docs` | `app.MapOpenApiGui("/api-client");` |
| Point at a specific spec | `o.Spec = "/swagger/v1/swagger.json";` (host-relative path; `PathBase` is added) |
| Example cases as markdown files | `o.CasesPath = "api-cases";` (see "Markdown cases") |
| Cases on a network share | `o.CasesPath = @"\\server\share\api-cases";` |
| Allow "Save as case" on the server | **Only in Development by default.** Elsewhere: `o.AllowWrite = true;` **and** protect it (see "Saving cases") |
| Protect the UI | `app.MapOpenApiGui().RequireAuthorization();` (also covers `_cases`) |
| Set a title | `o.Title = "My API";` |
| Suggest a base URL | `o.BaseUrl = "https://api.example.com";` (otherwise the spec's `servers`, otherwise the page origin) |
| Force English or French | `o.Language = "en";` (the EN/FR switch disappears) |
| Start in dark mode | `o.Mode = GuiMode.Dark;` (users can change it; their choice is remembered) |
| Forbid changing the color mode | `o.Mode = GuiMode.Light; o.ColorModeSwitch = false;` |
| Change colors | `o.Tokens["accent"] = "#0b5fa5";` or `o.ThemeFile = "theme.css";` (see "Themes") |
| An organization / design-system theme | Add that theme's NuGet package, then enable it with `o.UseTheme(...)` (most provide an extension method) |

Complete example:

```csharp
app.MapOpenApiGui("/docs", o =>
{
    o.Title = "My API";
    o.Spec = "/openapi/v1.json";                         // optional: detected otherwise
    o.CasesPath = Path.Combine(app.Environment.ContentRootPath, "api-cases");
    o.Mode = GuiMode.Auto;
}).RequireAuthorization();
```

## Options (`OpenApiGuiOptions`)

Everything is optional.

| Option | Type | Purpose |
|---|---|---|
| `Spec` | `string?` | Spec address (JSON or YAML). Starts with `/`: host-relative. Absent: detection. |
| `CasesPath` | `string?` | Folder of markdown cases (local or network share). Absent: no case folder (spec and generated cases remain). |
| `AllowWrite` | `bool?` | Allows saving into `CasesPath`. **Default: true only in Development.** |
| `AllowUrlCredentials` | `bool?` | Accepts credentials carried by an `OpenApiGuiLink` address. **Default: true only in Development.** |
| `WritePolicy` | `string?` | Authorization policy required to write. |
| `AuthorizeWrite` | `Func<HttpContext, ValueTask<bool>>?` | Free-form access control for writing. |
| `Title` | `string?` | Header title. |
| `BaseUrl` | `string?` | Base URL suggested for requests. |
| `Language` | `string?` | `"fr"` or `"en"`: **forces** the language. Absent: the user chooses (see "Language"). |
| `Mode` | `GuiMode?` | `Auto` (system), `Light`, `Dark`: the **starting** mode. |
| `ColorModeSwitch` | `bool` (default `true`) | `false`: removes the light/dark button and **forces** `Mode`. |
| `Tokens` | `IDictionary<string,string>` | Theme variables: `["accent"] = "#c00"` becomes `--oag-accent`. |
| `ThemeFile` | `string?` | CSS file added after themes (re-read on every request: no restart to try it). |
| `ThemeUrl` | `string?` | CSS hosted elsewhere (ignored if a theme or `ThemeFile` provides local CSS). |
| `UseTheme(GuiTheme)` | method | Enables a theme provided by another package. |

## Routes added by `MapOpenApiGui` (to avoid conflicts)

Under the chosen path (`/docs` by default): `/` (page), `/_config.js`, `/_theme.css`, `/_theme/{asset}` and the UI files;
`/_cases` (GET list, POST save) **only if `CasesPath` is set**. The group is excluded from the OpenAPI description
(`ExcludeFromDescription`): the UI does not appear in your spec. **Do not add** `UseStaticFiles` or any route for the UI.
Do not call it twice with the same path.

## Spec detection

In order: `o.Spec`, then the application's routes (`/openapi/{documentName}.json` from Microsoft.AspNetCore.OpenApi,
`/swagger/{documentName}/swagger.json` from Swashbuckle…, using document `v1`), then the usual paths
`/openapi.json`, `/openapi/v1.json`, `/swagger/v1/swagger.json`, `/v3/api-docs`, `/openapi.yaml`.
If nothing answers, the UI shows an address prompt. To try another spec without touching code: `/docs/?spec=<address>`.

## Markdown cases

A folder of `.md` files (`CasesPath`). One file can describe several endpoints. **Cases are examples to show, not tests**:
no expected response, no pass/fail.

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

Rules (follow them exactly):

- `# METHOD /path` (level-1 heading) names the endpoint, **exactly as written in the spec** (`{id}` with braces). `## Name` (level 2) opens a case; the text that follows is its description.
- Code blocks (```` ``` ```` fences) carry the content: `json body`; `path` and `query` (one `name=value` line each); `http headers` (one `Name: value` line each).
- No credentials (API keys, tokens) in a case: these are repository files.
- An invalid block does not stop the case from showing: the read error is displayed next to it.
- A case name is unique per endpoint (saving refuses duplicates).
- **Cases are data, not code**: no recompilation, no restart; reload the page.

Where an endpoint's cases come from, in order: spec examples (`example`, `examples`/`dataValue`), cases generated from the schema
(minimal, complete, one per missing required field, out-of-list value), markdown cases, browser drafts.

## Saving cases ("Save as case")

Users can save the current form: as a draft in their browser, as a markdown block to copy, or **appended to the server file**.
The last option is **disabled outside Development**. To open it elsewhere, set `AllowWrite = true` **and** an access control:

```csharp
o.AllowWrite = true;
o.WritePolicy = "CaseWriters";                                       // or:
o.AuthorizeWrite = async ctx => ctx.User.IsInRole("QA");
```

Server guarantees: JSON `POST` only, same origin only, 1 MB at most; file name restricted to `[a-z0-9_-]` (never a path);
serialized writes; appended under the right heading without touching the rest of the file; duplicates refused. On a network share, the application
account needs write permission; in a container, the share must be mounted.

## Language, color mode, address and sharing

- **Language**: English or French, chosen in the UI (EN/FR buttons), remembered (cookie `oag-lang`, read back by the server). Order:
  `o.Language` (forces) › `?lang=en` › remembered choice › `Accept-Language` › French. **The content of the spec and of markdown cases is not translated.**
- **Mode**: light › dark › automatic button, remembered. Order: `ColorModeSwitch=false` with `Mode` (forces) › `?mode=dark` › remembered choice › `o.Mode` › system.
- **Address**: choosing an endpoint updates the address (`…/docs/#POST /customers`); the back button works; a pasted address opens the right endpoint.
- **Share a case**: the "Send ▾" split button menu › "Share link…". The link holds the endpoint and the form (body, path, query, headers)
  in the **fragment** `#…?share=…` (never sent to the server nor in a `Referer`). **Never included**: credentials from "Authentication",
  and any header or parameter that looks like a credential (`Authorization`, `Cookie`, API keys named in the spec, `*token*`, `*secret*`…).
  When opened, the form is filled in but **nothing is sent**: the recipient checks it, then sends to **their own** base URL.
- Credentials typed by the user stay in their browser (session storage) except for the call they trigger.
- **Pre-authenticated link (development)**: to open the UI already signed in, generate the link from your own code with `OpenApiGuiLink`:

  ```csharp
  // e.g. in a Development-only endpoint of your app: mint a test token, then redirect to it.
  app.MapGet("/dev/docs", (HttpContext ctx) => Results.Redirect(
      OpenApiGuiLink.Create(ctx.Request, new Dictionary<string, string> { ["Bearer"] = MintTestToken() }, "/docs", "GET /customers")));
  ```

  The keys are the ids of the spec's `securitySchemes`; the last argument (an endpoint) is optional. The values go in the **fragment**
  (`/docs/#GET /customers?auth.Bearer=…`, never sent to the server nor in a `Referer`); the UI reads them once, keeps them for the tab only
  and **removes them from the address**. **Accepted only in Development** (`o.AllowUrlCredentials`, default `true` there, otherwise the values
  are dropped unread). Test tokens with a short lifetime only: whoever holds the link acts as you.

## Themes

Three levels, from simplest to most complete:

```csharp
o.Tokens["accent"] = "#0b5fa5";            // 1. one variable: --oag-accent
o.ThemeFile = "wwwroot/my-theme.css";      // 2. a CSS file (re-read on every request)
o.UseTheme(new GuiTheme("my-theme", ...)); // 3. a full theme (another NuGet package)
```

Main variables (redefine on `:root`): `--oag-font`, `--oag-font-mono`, `--oag-bg`, `--oag-surface`, `--oag-surface-2`, `--oag-border`,
`--oag-border-strong`, `--oag-text`, `--oag-text-muted`, `--oag-accent`, `--oag-accent-contrast`, `--oag-accent-soft`, `--oag-focus`, `--oag-danger`,
`--oag-success`, `--oag-warning`, `--oag-code-bg` (background of code blocks **and** of the JSON body), `--oag-j-key|str|num|lit|punct` (JSON colors),
`--oag-method-get|post|put|patch|delete|other`, `--oag-radius-sm|radius|radius-lg`. Keep **contrast** at 4.5:1 or better for text.

CSS rules: base styles live in `@layer oag`; **a theme is written outside any `@layer`** (it then wins without `!important`).
Do not load fonts from a CDN (intranets, offline): embed them. Dark mode is set with `:root[data-oag-mode="dark"]` **and** a copy inside
`@media (prefers-color-scheme: dark) { :root[data-oag-mode="auto"] { … } }`.

`GuiTheme` (for a theme package): `Name`, `Css`, `Tokens`, `Mode`, `Assets` (served under `_theme/<name>`), `Header` / `Footer`
(`Func<GuiPageInfo, string>`, trusted HTML; `GuiPageInfo(Title, Lang)`), `Scripts`, `BodyClass`. Create from embedded resources:
`GuiTheme.FromEmbeddedResource(name, assembly, resourceName, tokens, mode, assets)`.
In the browser a theme has: `window.openApiGuiSpec` + `openapigui:spec` event (spec info: `title`, `contact`…),
`window.openApiGuiLang` + `openapigui:lang`, `window.openApiGuiMode` + `openapigui:mode`, and can change the language with
`window.dispatchEvent(new CustomEvent('openapigui:setlang', { detail: 'en' }))`.

## Don'ts (common pitfalls)

- **Don't** target a framework other than `net10.0`.
- **Don't** try to "install" the UI with npm, copy static files or add a middleware: everything is inside the assembly.
- **Don't** serve the UI from another origin than the API without CORS: calls are made **from the browser**. Same origin = nothing to configure.
- **Don't** set `AllowWrite = true` without `RequireAuthorization()`, `WritePolicy` or `AuthorizeWrite`: anyone could write into the cases folder.
- **Don't** assume protecting the UI protects the spec: `RequireAuthorization()` on `MapOpenApiGui` does not cover `/openapi/v1.json`
  (protect it separately: `app.MapOpenApi().RequireAuthorization()`).
- **Don't** put secrets in `api-cases/*.md`, nor in the spec's `info`/`description`.
- **Don't** feed it a Swagger 2.0 spec: convert it to OpenAPI 3.x.
- **Don't** expect translation of the spec's content, nor assertions on responses (this is not a testing tool).

## Troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| The UI asks for a spec address | Spec not found | `o.Spec = "/path/to/spec.json"` (check it answers a GET without authentication) |
| "Unable to load the spec" + "Swagger 2.0" | Swagger 2.0 spec | Move to OpenAPI 3.x |
| 404 on `/docs` | Different path, or a `PathBase` | The address is `<PathBase>/docs/`; check the `pattern` passed to `MapOpenApiGui` |
| Requests fail ("Failed to fetch") | Other origin without CORS, invalid certificate, API down | Same origin, or enable CORS on the API; check the base URL in the toolbar |
| 401 on the UI's requests | The API requires a key / token | "Authentication" button: enter the value for the spec's security scheme |
| No markdown cases | `CasesPath` missing, folder not found, or a `# METHOD /path` that does not match the spec | Check the path and the heading (`{id}` as in the spec) |
| "Save to server" greyed out | Writing disabled (outside Development) or no `CasesPath` | `AllowWrite = true` + access control |
| Theme not applied | CSS written inside an `@layer`, or selector too weak | Write outside `@layer`; target `:root` / the `oag-*` classes |
| Language or mode will not change | Forced by the server | Remove `o.Language` / set `ColorModeSwitch = true` |

## License and more

See the project repository.

---

# Version française

Client OpenAPI embarquable pour ASP.NET Core : formulaires guidés par le schéma, cas d'exemple (exemples du spec, générés, ou fichiers
markdown), mode clair/sombre, français et anglais, lien de partage d'un cas. Une ligne de code, aucune construction front-end dans ton projet.
Ce fichier est écrit pour qu'un développeur **ou un assistant IA** puisse tout configurer sans lire le code source.

## En bref (à lire d'abord)

| | |
|---|---|
| Paquet | `OpenApiGui` (NuGet). Les thèmes de design system se livrent dans des paquets séparés, qui dépendent de celui-ci. |
| Cible | **`net10.0` seulement**, ASP.NET Core (`Microsoft.NET.Sdk.Web`). Aucun autre framework, aucun multi-ciblage. |
| Ajout | `dotnet add package OpenApiGui` puis **une ligne** : `app.MapOpenApiGui();` |
| Résultat | Interface sur **`/docs`** (même origine que l'API : pas de CORS). |
| Spec lu | OpenAPI **3.0, 3.1, 3.2** en JSON ou YAML. **Swagger 2.0 non pris en charge** (message clair affiché). |
| Rôle | Lire le spec et **envoyer des requêtes** depuis le navigateur. Ne génère pas le spec, ne le modifie pas, ne lance pas de tests. |
| Dépendances à ajouter | **Aucune** (ni Node, ni npm, ni fichiers statiques : l'interface est embarquée dans l'assembly). |

## Installation et branchement minimal

```bash
dotnet add package OpenApiGui
```

```csharp
using OpenApiGui;

var builder = WebApplication.CreateBuilder(args);
builder.Services.AddOpenApi();            // Microsoft.AspNetCore.OpenApi (ou Swashbuckle, NSwag : tout produit un spec)
var app = builder.Build();

app.MapOpenApi();                          // le spec, par exemple /openapi/v1.json
app.MapOpenApiGui();                       // l'interface : /docs

app.Run();
```

C'est tout. Le spec est trouvé automatiquement (voir « Détection du spec »). `MapOpenApiGui` retourne un `RouteGroupBuilder`.

## Recettes : quand on te demande… fais…

| On demande | Code |
|---|---|
| Une autre adresse que `/docs` | `app.MapOpenApiGui("/api-client");` |
| Un spec à une adresse précise | `o.Spec = "/swagger/v1/swagger.json";` (chemin relatif à l'hôte ; le `PathBase` est ajouté) |
| Des cas d'exemple en fichiers markdown | `o.CasesPath = "api-cases";` (voir « Cas en markdown ») |
| Les cas sur un partage réseau | `o.CasesPath = @"\\serveur\partage\api-cases";` |
| Permettre « Enregistrer comme cas » sur le serveur | **Par défaut seulement en Development.** Ailleurs : `o.AllowWrite = true;` **et** protéger (voir « Écriture ») |
| Protéger l'interface | `app.MapOpenApiGui().RequireAuthorization();` (couvre aussi `_cases`) |
| Un titre | `o.Title = "Mon API";` |
| Une URL de base proposée | `o.BaseUrl = "https://api.exemple.com";` (sinon : `servers` du spec, sinon l'origine de la page) |
| Forcer le français ou l'anglais | `o.Language = "en";` (le sélecteur FR/EN disparaît) |
| Mode sombre au départ | `o.Mode = GuiMode.Dark;` (l'utilisateur peut changer, son choix est mémorisé) |
| Interdire le changement de mode | `o.Mode = GuiMode.Light; o.ColorModeSwitch = false;` |
| Changer les couleurs | `o.Tokens["accent"] = "#0b5fa5";` ou `o.ThemeFile = "theme.css";` (voir « Thèmes ») |
| Un thème d'organisation (design system) | Ajouter le paquet NuGet du thème, puis l'activer avec `o.UseTheme(...)` (la plupart offrent une méthode d'extension) |

Exemple complet :

```csharp
app.MapOpenApiGui("/docs", o =>
{
    o.Title = "Mon API";
    o.Spec = "/openapi/v1.json";                         // facultatif : détecté sinon
    o.CasesPath = Path.Combine(app.Environment.ContentRootPath, "api-cases");
    o.Mode = GuiMode.Auto;
}).RequireAuthorization();
```

## Réglages (`OpenApiGuiOptions`)

Tout est facultatif.

| Réglage | Type | Rôle |
|---|---|---|
| `Spec` | `string?` | Adresse du spec (JSON ou YAML). Commence par `/` : relatif à l'hôte. Absent : détection. |
| `CasesPath` | `string?` | Dossier des cas markdown (local ou partage réseau). Absent : pas de dossier de cas (les cas du spec et générés restent). |
| `AllowWrite` | `bool?` | Autorise l'enregistrement dans `CasesPath`. **Défaut : vrai seulement en Development.** |
| `AllowUrlCredentials` | `bool?` | Accepte les identifiants portés par une adresse d'`OpenApiGuiLink`. **Défaut : vrai seulement en Development.** |
| `WritePolicy` | `string?` | Politique d'autorisation exigée pour écrire. |
| `AuthorizeWrite` | `Func<HttpContext, ValueTask<bool>>?` | Contrôle d'accès libre pour écrire. |
| `Title` | `string?` | Titre de l'en-tête. |
| `BaseUrl` | `string?` | URL de base proposée pour les requêtes. |
| `Language` | `string?` | `"fr"` ou `"en"` : **impose** la langue. Absent : l'utilisateur choisit (voir « Langue »). |
| `Mode` | `GuiMode?` | `Auto` (système), `Light`, `Dark` : mode de **départ**. |
| `ColorModeSwitch` | `bool` (défaut `true`) | `false` : retire le bouton clair/sombre et **impose** `Mode`. |
| `Tokens` | `IDictionary<string,string>` | Variables de thème : `["accent"] = "#c00"` devient `--oag-accent`. |
| `ThemeFile` | `string?` | Fichier CSS ajouté après les thèmes (relu à chaque requête : pas de redémarrage pour l'essayer). |
| `ThemeUrl` | `string?` | CSS hébergé ailleurs (ignoré si un thème ou `ThemeFile` fournit du CSS local). |
| `UseTheme(GuiTheme)` | méthode | Active un thème fourni par un autre paquet. |

## Routes ajoutées par `MapOpenApiGui` (pour éviter les conflits)

Sous le chemin choisi (`/docs` par défaut) : `/` (page), `/_config.js`, `/_theme.css`, `/_theme/{asset}` et les fichiers de l'interface ;
`/_cases` (GET liste, POST enregistrement) **seulement si `CasesPath` est réglé**. Le groupe est exclu de la description OpenAPI
(`ExcludeFromDescription`) : l'interface n'apparaît pas dans ton spec. **N'ajoute pas** `UseStaticFiles` ni de route pour l'interface.
Ne l'appelle pas deux fois avec le même chemin.

## Détection du spec

Dans l'ordre : `o.Spec`, puis les routes de l'application (`/openapi/{documentName}.json` de Microsoft.AspNetCore.OpenApi,
`/swagger/{documentName}/swagger.json` de Swashbuckle…, avec le document `v1`), puis les chemins usuels
`/openapi.json`, `/openapi/v1.json`, `/swagger/v1/swagger.json`, `/v3/api-docs`, `/openapi.yaml`.
Si rien ne répond, l'interface affiche un écran de saisie d'adresse. Pour essayer un autre spec sans toucher au code : `/docs/?spec=<adresse>`.

## Cas en markdown

Un dossier de fichiers `.md` (`CasesPath`). Un fichier peut décrire plusieurs endpoints. **Ce sont des exemples à montrer, pas des tests** :
pas de réponse attendue, pas de OK/KO.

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

Règles (respecte-les exactement) :

- `# MÉTHODE /chemin` (titre de niveau 1) désigne l'endpoint, **tel qu'écrit dans le spec** (`{id}` avec accolades). `## Nom` (niveau 2) ouvre un cas ; le texte qui suit est sa description.
- Les blocs de code (barrières ```` ``` ````) portent le contenu : `json body` ; `path` et `query` (une ligne `nom=valeur` chacune) ; `http headers` (une ligne `Nom: valeur`).
- Aucun identifiant (clé d'API, jeton) dans un cas : ce sont des fichiers de dépôt.
- Un bloc invalide n'empêche pas le cas de s'afficher : l'erreur est signalée à côté.
- Le nom d'un cas est unique par endpoint (l'enregistrement refuse les doublons).
- **Les cas sont de la donnée, pas du code** : pas de recompilation, pas de redémarrage ; recharge la page.

D'où viennent les cas d'un endpoint, dans l'ordre : exemples du spec (`example`, `examples`/`dataValue`), cas générés depuis le schéma
(minimal, complet, un par champ requis manquant, valeur hors liste), cas markdown, brouillons du navigateur.

## Écriture des cas (« Enregistrer comme cas »)

L'utilisateur peut enregistrer le formulaire courant : en brouillon dans son navigateur, en bloc markdown à copier, ou **ajouté au fichier du serveur**.
Cette dernière voie est **désactivée hors Development**. Pour l'ouvrir ailleurs, `AllowWrite = true` **et** un contrôle d'accès :

```csharp
o.AllowWrite = true;
o.WritePolicy = "CaseWriters";                                       // ou :
o.AuthorizeWrite = async ctx => ctx.User.IsInRole("QA");
```

Garanties du serveur : `POST` en JSON seulement, de même origine, 1 Mo au plus ; nom de fichier restreint à `[a-z0-9_-]` (jamais de chemin) ;
écritures sérialisées ; ajout sous le bon en-tête sans toucher au reste du fichier ; refus des doublons. Sur un partage réseau, le compte de
l'application doit avoir le droit d'écrire ; en conteneur, le partage doit être monté.

## Langue, mode de couleur, adresse et partage

- **Langue** : français ou anglais, choisie dans l'interface (boutons FR/EN), mémorisée (cookie `oag-lang`, relu par le serveur). Ordre :
  `o.Language` (impose) › `?lang=en` › choix mémorisé › `Accept-Language` › français. Le **contenu du spec et des cas markdown n'est pas traduit**.
- **Mode** : bouton clair › sombre › automatique, mémorisé. Ordre : `ColorModeSwitch=false` avec `Mode` (impose) › `?mode=dark` › choix mémorisé › `o.Mode` › système.
- **Adresse** : choisir un endpoint met à jour l'adresse (`…/docs/#POST /customers`) ; le bouton « précédent » fonctionne ; une adresse collée ouvre le bon endpoint.
- **Partager un cas** : menu du bouton « Envoyer ▾ » › « Partager le lien… ». Le lien contient l'endpoint et le formulaire (corps, chemin, requête, en-têtes)
  dans le **fragment** `#…?share=…` (jamais envoyé au serveur ni dans un `Referer`). **Jamais inclus** : les identifiants de « Authentification »,
  et tout en-tête ou paramètre qui ressemble à un identifiant (`Authorization`, `Cookie`, clés d'API du spec, `*token*`, `*secret*`…).
  À l'ouverture, le formulaire est rempli mais **rien n'est envoyé** : le destinataire vérifie puis envoie vers **sa** URL de base.
- Les identifiants saisis par l'utilisateur restent dans son navigateur (stockage de session) sauf pour l'appel qu'il déclenche.
- **Lien préauthentifié (développement)** : pour ouvrir l'interface déjà connectée, fabriquer le lien depuis son propre code avec `OpenApiGuiLink` :

  ```csharp
  // ex. un endpoint réservé à Development : produire un jeton de test, puis rediriger vers le lien.
  app.MapGet("/dev/docs", (HttpContext ctx) => Results.Redirect(
      OpenApiGuiLink.Create(ctx.Request, new Dictionary<string, string> { ["Bearer"] = MintTestToken() }, "/docs", "GET /customers")));
  ```

  Les clés sont les identifiants des `securitySchemes` du spec ; le dernier argument (un endpoint) est facultatif. Les valeurs vont dans le **fragment**
  (`/docs/#GET /customers?auth.Bearer=…`, jamais envoyé au serveur ni dans un `Referer`) ; l'interface les lit une fois, les garde pour l'onglet
  seulement et les **retire de l'adresse**. **Accepté seulement en Development** (`o.AllowUrlCredentials`, `true` par défaut là, sinon les valeurs
  sont écartées sans être lues). Des jetons de test à courte durée seulement : qui détient le lien agit en votre nom.

## Thèmes

Trois niveaux, du plus simple au plus complet :

```csharp
o.Tokens["accent"] = "#0b5fa5";            // 1. une variable : --oag-accent
o.ThemeFile = "wwwroot/mon-theme.css";     // 2. un fichier CSS (relu à chaque requête)
o.UseTheme(new GuiTheme("mon-theme", ...)); // 3. un thème complet (autre paquet NuGet)
```

Variables principales (à redéfinir sur `:root`) : `--oag-font`, `--oag-font-mono`, `--oag-bg`, `--oag-surface`, `--oag-surface-2`, `--oag-border`,
`--oag-border-strong`, `--oag-text`, `--oag-text-muted`, `--oag-accent`, `--oag-accent-contrast`, `--oag-accent-soft`, `--oag-focus`, `--oag-danger`,
`--oag-success`, `--oag-warning`, `--oag-code-bg` (fond des blocs de code **et** du corps JSON), `--oag-j-key|str|num|lit|punct` (couleurs du JSON),
`--oag-method-get|post|put|patch|delete|other`, `--oag-radius-sm|radius|radius-lg`. Garde le **contraste** : texte ≥ 4,5:1.

Règles de CSS : les styles de base sont dans `@layer oag` ; **un thème s'écrit hors de toute `@layer`** (il l'emporte alors sans `!important`).
Ne charge pas de police depuis un CDN (intranet, hors ligne) : embarque-la. Le mode sombre se règle avec `:root[data-oag-mode="dark"]` **et** une copie dans
`@media (prefers-color-scheme: dark) { :root[data-oag-mode="auto"] { … } }`.

`GuiTheme` (pour un paquet de thème) : `Name`, `Css`, `Tokens`, `Mode`, `Assets` (servis sous `_theme/<nom>`), `Header` / `Footer`
(`Func<GuiPageInfo, string>`, HTML de confiance ; `GuiPageInfo(Title, Lang)`), `Scripts`, `BodyClass`. Créer depuis des ressources embarquées :
`GuiTheme.FromEmbeddedResource(name, assembly, resourceName, tokens, mode, assets)`.
Côté navigateur, un thème dispose de : `window.openApiGuiSpec` + événement `openapigui:spec` (infos du spec : `title`, `contact`…),
`window.openApiGuiLang` + `openapigui:lang`, `window.openApiGuiMode` + `openapigui:mode`, et peut changer la langue par
`window.dispatchEvent(new CustomEvent('openapigui:setlang', { detail: 'en' }))`.

## À ne pas faire (pièges fréquents)

- **Ne pas** cibler un autre framework que `net10.0`.
- **Ne pas** chercher à « installer » l'interface avec npm, copier des fichiers statiques ou ajouter un middleware : tout est dans l'assembly.
- **Ne pas** mettre l'interface derrière une autre origine que l'API sans CORS : les appels se font **depuis le navigateur**.
  Même origine = rien à régler.
- **Ne pas** exposer `AllowWrite = true` sans `RequireAuthorization()`, `WritePolicy` ou `AuthorizeWrite` : n'importe qui pourrait écrire dans le dossier de cas.
- **Ne pas** protéger seulement l'interface en croyant protéger le spec : `RequireAuthorization()` sur `MapOpenApiGui` ne couvre pas `/openapi/v1.json`
  (protège-le séparément : `app.MapOpenApi().RequireAuthorization()`).
- **Ne pas** mettre de secrets dans `api-cases/*.md`, ni dans `info`/`description` du spec.
- **Ne pas** donner un spec Swagger 2.0 : convertis-le en OpenAPI 3.x.
- **Ne pas** s'attendre à de la traduction du contenu du spec ni à des assertions sur les réponses (ce n'est pas un outil de test).

## Dépannage

| Symptôme | Cause probable | Correction |
|---|---|---|
| L'interface demande une adresse de spec | Spec introuvable | `o.Spec = "/chemin/du/spec.json"` (vérifie qu'il répond en GET sans authentification) |
| « Spec impossible à charger » + « Swagger 2.0 » | Spec Swagger 2.0 | Passer à OpenAPI 3.x |
| 404 sur `/docs` | Autre chemin, ou un `PathBase` | L'adresse est `<PathBase>/docs/` ; vérifie le `pattern` passé à `MapOpenApiGui` |
| Les requêtes échouent (« Failed to fetch ») | Autre origine sans CORS, certificat invalide, API arrêtée | Même origine, ou activer CORS sur l'API ; vérifier l'URL de base dans la barre d'outils |
| 401 sur les requêtes de l'interface | L'API exige une clé / un jeton | Bouton « Authentification » : saisir la valeur du schéma de sécurité du spec |
| Aucun cas markdown | `CasesPath` absent, dossier introuvable, ou `# MÉTHODE /chemin` qui ne correspond pas au spec | Vérifier le chemin et l'écriture de l'en-tête (`{id}` comme dans le spec) |
| « Enregistrer sur le serveur » grisé | Écriture désactivée (hors Development) ou pas de `CasesPath` | `AllowWrite = true` + contrôle d'accès |
| Le thème n'est pas appliqué | CSS écrit dans une `@layer`, ou sélecteur trop faible | Écrire hors `@layer` ; cibler `:root` / les classes `oag-*` |
| Langue ou mode qui ne change pas | Imposé par le serveur | Retirer `o.Language` / remettre `ColorModeSwitch = true` |

## Licence et suite

Voir le dépôt du projet.
