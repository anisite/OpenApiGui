namespace OpenApiGui;

/// <summary>
/// Fabrique un lien qui ouvre l'interface déjà authentifiée, pour aller vite pendant les tests en développement.
/// Les identifiants sont placés dans le fragment de l'adresse (après « # ») : le navigateur ne l'envoie jamais au serveur,
/// donc ils ne se retrouvent ni dans ses journaux ni dans un en-tête Referer. L'interface les lit une fois, les garde pour
/// l'onglet seulement, puis les retire de l'adresse. Accepté seulement en Development (<see cref="OpenApiGuiOptions.AllowUrlCredentials"/>).
/// </summary>
/// <remarks>
/// Réservé à des jetons de test à courte durée : un lien copié dans un ticket ou une conversation donne accès au nom de son propriétaire.
/// </remarks>
public static class OpenApiGuiLink
{
    private const string Prefix = "auth.";

    /// <summary>Lien vers l'interface d'après la requête courante (schéma, hôte et PathBase).</summary>
    /// <param name="request">Requête en cours : elle donne l'adresse publique de l'application.</param>
    /// <param name="credentials">Valeur à mettre dans « Authentification », par identifiant de schéma du spec (<c>securitySchemes</c>).</param>
    /// <param name="docsPath">Chemin donné à <c>MapOpenApiGui</c> (« /docs » par défaut).</param>
    /// <param name="operation">Endpoint à ouvrir, par exemple « GET /customers » (facultatif).</param>
    public static string Create(HttpRequest request, IEnumerable<KeyValuePair<string, string>> credentials,
        string docsPath = "/docs", string? operation = null)
    {
        ArgumentNullException.ThrowIfNull(request);
        var path = docsPath.StartsWith('/') ? docsPath : "/" + docsPath;
        return Create($"{request.Scheme}://{request.Host}{request.PathBase}{path}", credentials, operation);
    }

    /// <summary>Lien vers l'interface d'adresse <paramref name="docsUrl"/> (absolue, ou relative à l'hôte, avec ou sans <c>?spec=…</c>).</summary>
    /// <param name="docsUrl">Adresse de l'interface, sans fragment : <c>https://hôte/docs</c>.</param>
    /// <param name="credentials">Valeur à mettre dans « Authentification », par identifiant de schéma du spec (<c>securitySchemes</c>).</param>
    /// <param name="operation">Endpoint à ouvrir, par exemple « GET /customers » (facultatif).</param>
    public static string Create(string docsUrl, IEnumerable<KeyValuePair<string, string>> credentials, string? operation = null)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(docsUrl);
        ArgumentNullException.ThrowIfNull(credentials);
        if (docsUrl.Contains('#')) throw new ArgumentException("L'adresse de l'interface ne doit pas contenir de fragment.", nameof(docsUrl));

        // /docs -> /docs/ : les fichiers de l'interface sont relatifs au dossier courant (comme la redirection du serveur).
        var q = docsUrl.IndexOf('?');
        var page = q < 0 ? docsUrl : docsUrl[..q];
        var query = q < 0 ? "" : docsUrl[q..];
        if (!page.EndsWith('/')) page += "/";

        var pairs = new List<string>();
        foreach (var (id, value) in credentials)
        {
            if (string.IsNullOrEmpty(id)) throw new ArgumentException("Un identifiant de schéma est vide.", nameof(credentials));
            if (string.IsNullOrEmpty(value)) continue; // rien à transmettre
            pairs.Add($"{Prefix}{Uri.EscapeDataString(id)}={Uri.EscapeDataString(value)}");
        }

        // Même forme que l'interface (encodeURI) : « GET /customers » -> « GET%20/customers » ; ? et # sont codés.
        var op = string.IsNullOrWhiteSpace(operation) ? "" : Uri.EscapeDataString(operation.Trim()).Replace("%2F", "/", StringComparison.Ordinal);
        var fragment = pairs.Count == 0 ? op : $"{op}?{string.Join('&', pairs)}";
        return fragment.Length == 0 ? page + query : $"{page}{query}#{fragment}";
    }
}
