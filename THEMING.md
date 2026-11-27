# Thèmes

openApiGui est conçu pour être habillé sans toucher à son code. Un thème est un fichier CSS, et/ou un
jeu de variables, qui se branche en une ligne. Le thème gouvernemental (`OpenApiGui.Utd`) n'est qu'un thème
de plus : il passe par le même mécanisme que celui décrit ici.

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
| `--oag-method-get`, `-post`, `-put`, `-patch`, `-delete`, `-other` (+ `-bg`) | Pastilles de méthodes HTTP |
| `--oag-radius-sm`, `--oag-radius`, `--oag-radius-lg` | Arrondis |
| `--oag-gap`, `--oag-sidebar-width`, `--oag-shadow` | Espacements, largeur du menu, ombre des fenêtres |

Veille au **contraste** : texte ≥ 4,5:1, et `--oag-accent-contrast` doit rester lisible sur `--oag-accent`.

## Classes stables

`oag-app` `oag-header` `oag-layout` `oag-sidebar` `oag-main` `oag-aside` · `oag-card` `oag-card-head` ·
`oag-btn` (`-primary`, `-small`) `oag-link` `oag-input` `oag-seg` `oag-seg-btn` `oag-badge` (`-required`, `-source`) ·
`oag-field` `oag-field-head` `oag-field-name` `oag-field-type` `oag-hint` `oag-error` `oag-group` ·
`oag-chip` `oag-chips` · `oag-method` (`-get`, `-post`…) · `oag-op` `oag-tag` · `oag-tab` · `oag-pre` `oag-status` (`-2xx`, `-4xx`…) ·
`oag-dialog` `oag-overlay`.

Les états passent par des attributs ARIA, pas par des classes : `[aria-pressed="true"]` (cas et choix actifs),
`[aria-current="true"]` (endpoint ouvert), `[aria-selected="true"]` (onglet), `[aria-invalid="true"]` (champ en erreur).

## Brancher un thème

### Avec le NuGet `OpenApiGui` (c'est la voie normale)

```csharp
app.MapOpenApiGui("/docs", o =>
{
    o.UseUtdTheme();                              // thème fourni par un paquet (OpenApiGui.Utd)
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

C'est exactement le patron d'`OpenApiGui.Utd` :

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

## Le thème UTD

`OpenApiGui.Utd` reprend les valeurs de design publiées par utd-webcomponents (palette gouvernementale,
Open Sans, boutons à angles droits et bordure de 2 px, anneau de focus bleu foncé et bleu clair, filet saumon sous
l'en-tête) et force le mode clair. Il **habille** OpenApiGui : il n'utilise pas les composants `utd-*`.
Les valeurs sont dans `src/OpenApiGui.Utd/theme/utd.css` (variables `--utd-*`, reliées aux `--oag-*`).

## Limites actuelles

- Un thème **habille** l'interface (couleurs, typographie, formes). Il ne **remplace** pas ses composants
  (par exemple utiliser les composants `utd-*` à la place de nos boutons et champs). Si le besoin apparaît,
  ce sera un mécanisme distinct à concevoir.
- Pas d'icônes UTD (Material Symbols) : l'interface n'utilise pas d'icônes.
