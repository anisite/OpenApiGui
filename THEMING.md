# Thèmes

openApiGui est conçu pour être habillé sans toucher à son code. Un thème est un fichier CSS, et/ou un
jeu de variables, qui se branche en une ligne. Un thème livré dans un paquet séparé passe par le même mécanisme
que celui décrit ici.

## Le contrat

1. **Variables `--oag-*`** : couleurs, polices, rayons, espacements. C'est le chemin à privilégier.
2. **Classes `oag-*`** : noms stables, pour restyler un composant que les variables ne suffisent pas à changer.
3. **`@layer oag`** : tous les styles de base sont dans ce layer. Une feuille de thème écrite **hors de tout
   layer** l'emporte sans qu'on ait à se battre avec la spécificité ni à utiliser `!important`.
4. **Ordre de chargement** : la feuille de thème est ajoutée **après** les styles de base.

Aucune police n'est chargée depuis un CDN (intranet, hors ligne) : la police par défaut est celle du système,
un thème fournit la sienne.

## Variables

À redéfinir sur `:root` :

| Variable | Rôle |
|---|---|
| `--oag-font`, `--oag-font-mono`, `--oag-font-size` | Typographie |
| `--oag-bg`, `--oag-surface`, `--oag-surface-2` | Fond de page, cartes, fond secondaire |
| `--oag-border`, `--oag-border-strong` | Filets, bordures de champs |
| `--oag-text`, `--oag-text-muted` | Texte et texte secondaire |
| `--oag-accent`, `--oag-accent-contrast`, `--oag-accent-soft`, `--oag-accent-border`, `--oag-focus` | Couleur d'accent, texte posé dessus, sélection, anneau de focus |
| `--oag-danger`, `--oag-danger-soft` | Erreurs, champs requis |
| `--oag-success`, `--oag-success-soft` | Succès (réponses 2xx, « Valide ») |
| `--oag-warning`, `--oag-warning-soft` | Avertissements (réponses 4xx, notices) |
| `--oag-code-bg` | Fond des blocs de code |
| `--oag-j-key`, `-str`, `-num`, `-lit`, `-punct` | Coloration du JSON : clés, chaînes, nombres, `true`/`false`/`null`, ponctuation (contraste ≥ 4,5:1 sur `--oag-code-bg` et `--oag-surface`) |
| `--oag-method-get`, `-post`, `-put`, `-patch`, `-delete`, `-other` (+ `-bg`) | Pastilles de méthodes HTTP |
| `--oag-radius-sm`, `--oag-radius`, `--oag-radius-lg` | Arrondis |
| `--oag-gap`, `--oag-sidebar-width`, `--oag-shadow` | Espacements, largeur du menu, ombre des fenêtres |

Veille au **contraste** : texte ≥ 4,5:1, et `--oag-accent-contrast` doit rester lisible sur `--oag-accent`.

## Classes stables

`oag-app` `oag-header` `oag-layout` `oag-sidebar` `oag-main` (`oag-stacked` / `oag-side`) `oag-req` `oag-reqline` · `oag-card` `oag-card-head` ·
`oag-dock` (panneau réponse) `oag-dock-head` `oag-dock-body` `oag-splitter` ·
`oag-btn` (`-primary`, `-small`) `oag-link` `oag-input` `oag-seg` `oag-seg-btn` `oag-badge` (`-required`, `-source`) ·
`oag-field` `oag-field-head` `oag-field-name` `oag-field-type` `oag-hint` `oag-error` `oag-group` ·
`oag-chip` `oag-chips` · `oag-method` (`-get`, `-post`…) · `oag-op` `oag-tag` · `oag-tab` · `oag-pre` `oag-status` (`-2xx`, `-4xx`…) ·
`oag-dialog` `oag-overlay`.

Les états passent par des attributs ARIA, pas par des classes : `[aria-pressed="true"]` (cas et choix actifs),
`[aria-current="true"]` (endpoint ouvert), `[aria-selected="true"]` (onglet), `[aria-invalid="true"]` (champ en erreur).

## Panneau réponse

La réponse est un panneau (`oag-dock`) qui reste à l'écran pendant qu'on remplit la requête : collé au bas de l'écran, ou à droite
(`oag-side`, écran ≥ 1200 px, choix de l'utilisateur mémorisé). Il se redimensionne à la souris et au clavier (`oag-splitter`, `role="separator"`)
et se replie. Sous 900 px de large (ou 520 px de haut) c'est un bloc ordinaire sous la requête.
Ne lui donne pas de `position`, de `height` ni de `margin` : l'interface les gère (variables `--oag-dock-h`, `--oag-dock-w`, `--oag-bar-h`
posées sur `oag-main`). Colorie-le avec les variables habituelles (`--oag-surface`, `--oag-border`).

## Brancher un thème

### Avec le NuGet `OpenApiGui` (c'est la voie normale)

```csharp
app.MapOpenApiGui("/docs", o =>
{
    o.UseMonTheme();                              // thème fourni par un autre paquet NuGet
    o.ThemeFile = "wwwroot/mon-theme.css";        // et/ou un fichier de l'application
    o.Tokens["accent"] = "#0b5fa5";               // et/ou des variables, sans écrire de CSS
    o.Mode = GuiMode.Light;                       // Auto (défaut), Light ou Dark
});
```

Ordre d'application, du plus faible au plus fort : thèmes (dans l'ordre des appels à `UseTheme`/`Use…Theme`),
puis `ThemeFile`, pour le CSS ; thèmes puis `Tokens`, pour les variables. L'application a toujours le dernier mot.

`ThemeUrl` charge une feuille hébergée ailleurs ; elle n'est utilisée que s'il n'y a aucun CSS local.
`ThemeFile` est relu à chaque requête : on peut le modifier sans redémarrer.

### Sans NuGet (mode autonome, essais)

`?theme=/chemin/theme.css` (même origine seulement : une feuille de style externe pourrait exfiltrer des données)
et `?mode=dark`.

## Écrire un thème

Exemple minimal, hors de tout `@layer` :

```css
:root {
  --oag-font: "Ma Police", system-ui, sans-serif;
  --oag-accent: #0b5fa5;
  --oag-accent-contrast: #ffffff;
  --oag-radius: 2px;
}

/* Si les variables ne suffisent pas : cibler les classes stables. */
.oag-btn-primary { text-transform: uppercase; letter-spacing: 0.04em; }
```

## Livrer un thème dans son propre NuGet

Patron à suivre :

1. Un projet qui référence `OpenApiGui` et embarque son CSS (`<EmbeddedResource Include="theme\x.css" LogicalName="theme/x.css" />`).
2. Une méthode d'extension :

```csharp
public static OpenApiGuiOptions UseMonTheme(this OpenApiGuiOptions o) =>
    o.UseTheme(GuiTheme.FromEmbeddedResource("Mon thème", typeof(MonTheme).Assembly, "theme/x.css",
        tokens: new Dictionary<string, string> { ["accent"] = "#0b5fa5" }, mode: GuiMode.Light));
```

Le paquet de thème ne contient aucun code de l'interface : il suit donc le cœur sans le dupliquer, et se
versionne à son propre rythme (flux NuGet interne possible si ses ressources ne sont pas publiques).

## Ressources d'un thème (polices, images)

Un thème peut embarquer des fichiers que sa feuille référence par une URL **relative** ; ils sont servis sous
`_theme/` :

```csharp
GuiTheme.FromEmbeddedResource("Mon thème", asm, "theme/x.css",
    assets: new Dictionary<string, string> { ["fonts/ma-police.woff2"] = "theme/fonts/ma-police.woff2" });
```
```css
@font-face { font-family: "MaPolice"; src: url("./_theme/fonts/ma-police.woff2") format("woff2"); }
```

Si deux thèmes fournissent le même nom, celui activé en dernier l'emporte. Rien n'est chargé depuis un CDN.

## En-tête, pied de page et scripts

Un thème peut aussi encadrer la page, pas seulement la peindre : `GuiTheme` accepte un `Header` (HTML placé avant
l'application), un `Footer` (après) et des `Scripts` (ressources chargées en fin de page, par un `<script src>` classique,
donc compatibles avec une CSP `script-src 'self'`). Ces fonctions reçoivent le titre de l'application
(`GuiPageInfo.Title`, **à encoder** pour le HTML). Quand un thème fournit un en-tête, l'interface masque son propre titre.

```csharp
new GuiTheme("Mon thème",
    Header: p => $"<header>{WebUtility.HtmlEncode(p.Title)}</header>",
    Footer: _ => "<footer>© Mon organisation</footer>",
    Scripts: ["lib/mon-composant.js"],
    Assets: new Dictionary<string, Func<byte[]>> { ["lib/mon-composant.js"] = () => octets });
```

Le HTML du thème est de confiance (il vient du paquet du thème) : c'est le thème qui doit encoder tout ce qui vient
des réglages de l'application.

`GuiTheme.BodyClass` ajoute une ou plusieurs classes à l'élément `body` (utile quand un système de design règle sa
mise en page par une classe du corps). Les classes de plusieurs thèmes sont réunies ; elles sont encodées.

## Les informations du spec, pour un thème

Un thème peut avoir besoin de ce que le spec dit de lui-même, par exemple le contact. Le HTML d'en-tête est produit
côté serveur avant que le navigateur lise le spec : l'interface publie donc les informations **une fois le spec chargé**.

- `window.openApiGuiSpec` : les informations courantes ;
- l'événement `openapigui:spec` sur `window` (`event.detail` = les mêmes informations), à chaque chargement.

```js
window.addEventListener('openapigui:spec', (e) => {
  const { title, version, openapi, description, contact, license, termsOfService, externalDocs, servers } = e.detail;
  // contact = { name?, url?, email? } : l'objet info.contact du spec
});
if (window.openApiGuiSpec) { /* le spec était déjà chargé quand le script s'exécute */ }
```

Seules les adresses `http(s)` et `mailto` sont transmises : une adresse `javascript:` ou `data:` placée dans un spec
venu d'ailleurs est écartée avant d'arriver au thème. Les champs d'`info` sont du texte brut, à encoder si le thème
les met dans du HTML.

## Langue et mode de couleur, pour un thème

L'utilisateur choisit la langue et le mode **dans l'interface** (voir le README). Un thème les suit :

| | Lire | Être prévenu | Changer |
|---|---|---|---|
| Langue | `window.openApiGuiLang`, `<html lang>`, `GuiPageInfo.Lang` (serveur) | `openapigui:lang` (`detail` = `fr` ou `en`) | `window.dispatchEvent(new CustomEvent('openapigui:setlang', { detail: 'en' }))` |
| Mode | `window.openApiGuiMode`, `<html data-oag-mode="light|dark|auto">` | `openapigui:mode` (`detail` = le mode) | le bouton de la barre d'outils |

- `GuiTheme.Header` et `GuiTheme.Footer` reçoivent `GuiPageInfo(Title, Lang)` : composez-y vos textes dans la langue de la page.
  Le serveur relit le cookie du choix de l'utilisateur, donc la page rechargée arrive dans la bonne langue.
- Un composant qui lit la langue à sa création (comme les composants d'un design system) doit être recréé quand `openapigui:lang` survient.
- `openapigui:setlang` est ignoré quand le serveur impose la langue (`OpenApiGuiOptions.Language`).
- Le mode est l'attribut `data-oag-mode` de `<html>` : un thème sombre se règle avec `:root[data-oag-mode="dark"]` **et** une copie dans
  `@media (prefers-color-scheme: dark) { :root[data-oag-mode="auto"] { … } }`. Un thème sans variante sombre devrait appeler
  `ColorModeSwitch = false` et imposer `Mode = Light`.
- Le champ d'édition JSON superpose un calque coloré à un champ transparent : ses polices, marges et couleurs de texte sont verrouillées
  (`!important`) pour rester alignées ; ne les surchargez pas.

## Importer une feuille de style tierce

Une feuille tierce (un design system) contient souvent des règles sur des éléments nus (`body`, `h1`, `label`…) qui
déborderaient sur l'interface. Importe-la dans le layer de plus basse priorité :

```css
@import url("./_theme/mon-lib/css/lib.min.css") layer(oag-vendor);
```

Les styles d'OpenApiGui (layer `oag`) l'emportent alors là où ils se contredisent, et ta feuille de thème (hors layer)
l'emporte sur les deux. Les `@import` de tous les thèmes sont remontés en tête de la feuille servie, seul endroit où
ils sont valides. Ce qui déborde malgré tout se neutralise dans la feuille du thème.

## Limites actuelles

- Un thème **habille** l'interface et peut l'**encadrer** (en-tête, pied de page), mais il ne **remplace** pas ses
  composants (par exemple utiliser des composants web tiers à la place de nos boutons et champs). Si le besoin
  apparaît, ce sera un mécanisme distinct à concevoir.
