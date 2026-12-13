namespace OpenApiGui;

/// <summary>Réglages de <c>MapOpenApiGui</c>. Tout est optionnel : sans réglage, l'interface repère le spec toute seule.</summary>
public sealed class OpenApiGuiOptions
{
    /// <summary>
    /// Adresse du spec OpenAPI (JSON ou YAML). Un chemin commençant par « / » est relatif à l'hôte (le PathBase est ajouté).
    /// Sans valeur : les routes de l'application sont examinées, puis les chemins usuels sont essayés.
    /// </summary>
    public string? Spec { get; set; }

    /// <summary>Dossier des cas markdown : un dossier local, ou un partage réseau (<c>\\serveur\partage\api-cases</c>).</summary>
    public string? CasesPath { get; set; }

    /// <summary>
    /// Autorise l'enregistrement des cas dans <see cref="CasesPath"/>. Par défaut : seulement en environnement Development.
    /// </summary>
    public bool? AllowWrite { get; set; }

    /// <summary>Politique d'autorisation exigée pour écrire un cas (en plus de <see cref="AllowWrite"/>).</summary>
    public string? WritePolicy { get; set; }

    /// <summary>Contrôle d'accès libre pour l'écriture d'un cas (en plus de <see cref="AllowWrite"/> et <see cref="WritePolicy"/>).</summary>
    public Func<HttpContext, ValueTask<bool>>? AuthorizeWrite { get; set; }

    /// <summary>
    /// Accepte les identifiants portés par l'adresse (<see cref="OpenApiGuiLink"/>) : l'interface s'ouvre déjà authentifiée.
    /// Par défaut : seulement en environnement Development. Sinon, les identifiants du lien sont retirés de l'adresse sans être lus.
    /// </summary>
    public bool? AllowUrlCredentials { get; set; }

    /// <summary>
    /// Langue de l'interface : « fr » ou « en ». Absent : elle est choisie pour chaque requête, dans cet ordre, d'après l'adresse
    /// (<c>?lang=</c>), le cookie du choix de l'utilisateur, l'en-tête Accept-Language du navigateur, puis le français.
    /// Une valeur ici <b>impose</b> la langue : le sélecteur de langue disparaît et les messages d'erreur du serveur la suivent.
    /// </summary>
    public string? Language { get; set; }

    /// <summary>Titre affiché dans l'en-tête.</summary>
    public string? Title { get; set; }

    /// <summary>URL de base proposée pour les requêtes (sinon : <c>servers</c> du spec).</summary>
    public string? BaseUrl { get; set; }

    /// <summary>
    /// Mode de couleur de départ (« Light », « Dark » ou « Auto » : le système). L'utilisateur peut en changer avec le bouton de la barre d'outils,
    /// et son choix est mémorisé dans son navigateur ; ce réglage ne sert que tant qu'il n'a rien choisi.
    /// </summary>
    public GuiMode? Mode { get; set; }

    /// <summary>
    /// Affiche le bouton de mode de couleur (clair, sombre, automatique). Mettre <c>false</c> <b>impose</b> <see cref="Mode"/> :
    /// le bouton disparaît et <c>?mode=</c> comme le choix mémorisé sont ignorés. Par défaut : <c>true</c>.
    /// </summary>
    public bool ColorModeSwitch { get; set; } = true;

    /// <summary>Fichier CSS de thème de l'application, ajouté après ceux des thèmes activés (relu à chaque requête).</summary>
    public string? ThemeFile { get; set; }

    /// <summary>
    /// URL d'une feuille de style de thème hébergée ailleurs. Ignorée dès qu'un thème ou un <see cref="ThemeFile"/> fournit du CSS local.
    /// </summary>
    public string? ThemeUrl { get; set; }

    /// <summary>Variables de thème de l'application : <c>{ ["accent"] = "#c00" }</c> devient <c>--oag-accent</c>. Elles l'emportent sur celles des thèmes.</summary>
    public IDictionary<string, string> Tokens { get; } = new Dictionary<string, string>();

    internal List<GuiTheme> Themes { get; } = [];

    /// <summary>Active un thème (fourni par un autre paquet). Plusieurs thèmes s'appliquent dans l'ordre d'appel.</summary>
    public OpenApiGuiOptions UseTheme(GuiTheme theme)
    {
        ArgumentNullException.ThrowIfNull(theme);
        Themes.Add(theme);
        return this;
    }
}
