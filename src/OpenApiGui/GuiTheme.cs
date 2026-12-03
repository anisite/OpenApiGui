using System.Reflection;

namespace OpenApiGui;

/// <summary>Ce que l'application sait de la page, pour qu'un thème compose son en-tête et son pied de page.</summary>
/// <param name="Title">Titre de l'application (<see cref="OpenApiGuiOptions.Title"/>, sinon « openApiGui »). Non échappé : à encoder pour le HTML.</param>
/// <param name="Lang">Langue de la page (« fr » ou « en ») : réglage du serveur, adresse, cookie du choix de l'utilisateur ou Accept-Language. À utiliser pour les textes propres au thème.</param>
public sealed record GuiPageInfo(string Title, string Lang = "fr");

/// <summary>Mode de couleur du thème intégré.</summary>
public enum GuiMode
{
    /// <summary>Suit le réglage clair/sombre du système.</summary>
    Auto,
    Light,
    Dark
}

/// <summary>
/// Un thème : une feuille de style (écrite hors de tout <c>@layer</c>, elle l'emporte sur les styles de base),
/// des variables <c>--oag-*</c> et/ou des ressources (polices, images) que la feuille référence.
/// Un autre paquet peut fournir son thème en créant un <see cref="GuiTheme"/>
/// puis en l'activant avec <see cref="OpenApiGuiOptions.UseTheme"/>.
/// </summary>
/// <param name="Name">Nom du thème (pour les diagnostics).</param>
/// <param name="Css">Fournit le contenu CSS ; appelé à chaque requête de la feuille de style.</param>
/// <param name="Tokens">Variables de thème : <c>{ "accent": "#c00" }</c> devient <c>--oag-accent</c>.</param>
/// <param name="Mode">Impose un mode de couleur.</param>
/// <param name="Assets">
/// Ressources servies sous <c>_theme/&lt;nom&gt;</c>. La feuille de style les référence par une URL relative :
/// <c>url(./_theme/fonts/ma-police.woff2)</c>.
/// </param>
/// <param name="Header">HTML ajouté <b>avant</b> l'application (par exemple un en-tête de site). Du HTML de confiance : il vient du thème.</param>
/// <param name="Footer">HTML ajouté <b>après</b> l'application (par exemple un pied de page).</param>
/// <param name="Scripts">
/// Noms de ressources (voir <paramref name="Assets"/>) chargées comme scripts classiques en fin de page,
/// par exemple les composants web d'un système de design.
/// </param>
/// <param name="BodyClass">Classe(s) CSS ajoutée(s) à l'élément <c>body</c> (par exemple un mode de mise en page du système de design).</param>
public sealed record GuiTheme(
    string Name,
    Func<string>? Css = null,
    IReadOnlyDictionary<string, string>? Tokens = null,
    GuiMode? Mode = null,
    IReadOnlyDictionary<string, Func<byte[]>>? Assets = null,
    Func<GuiPageInfo, string>? Header = null,
    Func<GuiPageInfo, string>? Footer = null,
    IReadOnlyList<string>? Scripts = null,
    string? BodyClass = null)
{
    /// <summary>Crée un thème dont la feuille de style et les ressources sont embarquées dans un assembly.</summary>
    /// <param name="name">Nom du thème.</param>
    /// <param name="assembly">Assembly qui embarque les ressources.</param>
    /// <param name="resourceName">Nom de la ressource embarquée qui contient la feuille de style.</param>
    /// <param name="tokens">Variables de thème (voir <see cref="GuiTheme"/>).</param>
    /// <param name="mode">Mode de couleur imposé.</param>
    /// <param name="assets">Nom public (sous <c>_theme/</c>) vers nom de la ressource embarquée.</param>
    public static GuiTheme FromEmbeddedResource(
        string name, Assembly assembly, string resourceName,
        IReadOnlyDictionary<string, string>? tokens = null, GuiMode? mode = null,
        IReadOnlyDictionary<string, string>? assets = null)
    {
        // Lu une seule fois : une ressource embarquée ne change pas.
        var css = new Lazy<string>(() =>
        {
            using var r = new StreamReader(Open(assembly, resourceName));
            return r.ReadToEnd();
        });

        Dictionary<string, Func<byte[]>>? served = null;
        if (assets is not null)
        {
            served = new Dictionary<string, Func<byte[]>>(StringComparer.Ordinal);
            foreach (var (publicName, resource) in assets)
            {
                var bytes = new Lazy<byte[]>(() =>
                {
                    using var s = Open(assembly, resource);
                    using var ms = new MemoryStream();
                    s.CopyTo(ms);
                    return ms.ToArray();
                });
                served[publicName] = () => bytes.Value;
            }
        }
        return new GuiTheme(name, () => css.Value, tokens, mode, served);
    }

    private static Stream Open(Assembly assembly, string resourceName) =>
        assembly.GetManifestResourceStream(resourceName)
        ?? throw new InvalidOperationException(
            $"Ressource « {resourceName} » introuvable dans {assembly.GetName().Name}. Disponibles : {string.Join(", ", assembly.GetManifestResourceNames())}");
}
