using System.Globalization;

namespace OpenApiGui;

/// <summary>Langues de l'interface et choix de la langue d'une requête.</summary>
internal static class Languages
{
    public static readonly string[] Supported = ["fr", "en"];
    public const string Default = "fr";

    /// <summary>Cookie posé par l'interface quand l'utilisateur choisit une langue (relu ici pour composer la page).</summary>
    public const string CookieName = "oag-lang";

    /// <summary>« fr-CA », « en_US », « EN » donnent « fr » / « en » ; une langue non gérée donne null.</summary>
    public static string? Normalize(string? value)
    {
        if (string.IsNullOrWhiteSpace(value)) return null;
        var primary = value.Trim().ToLowerInvariant().Split('-', '_', ';', ',', ' ')[0];
        return Array.IndexOf(Supported, primary) >= 0 ? primary : null;
    }

    /// <summary>
    /// Langue d'une requête. Ordre : réglage du serveur (<paramref name="forced"/>), adresse (?lang=), cookie du choix de
    /// l'utilisateur, en-tête Accept-Language du navigateur, puis le français.
    /// </summary>
    public static string Resolve(HttpContext ctx, string? forced)
    {
        if (Normalize(forced) is { } f) return f;
        if (Normalize(ctx.Request.Query["lang"].ToString()) is { } q) return q;
        if (ctx.Request.Cookies.TryGetValue(CookieName, out var cookie) && Normalize(cookie) is { } c) return c;
        foreach (var tag in AcceptLanguage(ctx.Request.Headers.AcceptLanguage.ToString()))
            if (Normalize(tag) is { } a) return a;
        return Default;
    }

    /// <summary>Langues d'un en-tête Accept-Language, de la plus à la moins préférée (« q » décroissant, ordre d'origine à égalité).</summary>
    internal static IEnumerable<string> AcceptLanguage(string header) =>
        header.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
            .Select((part, index) =>
            {
                var segments = part.Split(';', 2, StringSplitOptions.TrimEntries);
                var q = 1.0;
                if (segments.Length > 1 && segments[1].StartsWith("q=", StringComparison.OrdinalIgnoreCase)
                    && double.TryParse(segments[1][2..], NumberStyles.Float, CultureInfo.InvariantCulture, out var parsed))
                    q = parsed;
                return (Tag: segments[0], Q: q, Index: index);
            })
            .Where(x => x.Q > 0 && x.Tag != "*") // q=0 : « surtout pas cette langue »
            .OrderByDescending(x => x.Q).ThenBy(x => x.Index)
            .Select(x => x.Tag);
}
