using System.Reflection;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http.Features;
using Microsoft.AspNetCore.Routing;
using Microsoft.AspNetCore.Routing.Patterns;
using Microsoft.AspNetCore.StaticFiles;
using Microsoft.Extensions.Hosting;
using OpenApiGui.Cases;

namespace OpenApiGui;

public static class OpenApiGuiEndpoints
{
    /// <summary>
    /// Sert l'interface OpenApiGui. Une seule ligne suffit : <c>app.MapOpenApiGui();</c>
    /// Le groupe retourné permet d'ajouter par exemple <c>.RequireAuthorization()</c>.
    /// </summary>
    /// <param name="endpoints">Les routes de l'application (<c>app</c>).</param>
    /// <param name="pattern">Chemin de l'interface (« /docs » par défaut).</param>
    /// <param name="configure">Réglages optionnels (dossier de cas, thème…).</param>
    public static RouteGroupBuilder MapOpenApiGui(
        this IEndpointRouteBuilder endpoints, string pattern = "/docs", Action<OpenApiGuiOptions>? configure = null)
    {
        ArgumentNullException.ThrowIfNull(endpoints);
        var options = new OpenApiGuiOptions();
        configure?.Invoke(options);
        var host = new GuiHost(options, endpoints, pattern);

        var group = endpoints.MapGroup(pattern);
        group.MapGet("/", host.IndexAsync);
        group.MapGet("/_config.js", host.ConfigAsync);
        group.MapGet("/_theme.css", host.ThemeAsync);
        group.MapGet("/_theme/{**asset}", host.ThemeAssetAsync);
        if (options.CasesPath is not null)
        {
            // Func typé (et non un groupe de méthodes) : sinon ASP.NET choisit RequestDelegate et jette le IResult retourné.
            Func<HttpContext, Task<IResult>> list = host.ListCasesAsync;
            Func<HttpContext, Task<IResult>> save = host.SaveCaseAsync;
            group.MapGet("/_cases", list);
            group.MapPost("/_cases", save);
        }
        group.MapGet("/{**asset}", host.AssetAsync);
        group.ExcludeFromDescription(); // l'interface ne fait pas partie de l'API documentée
        return group;
    }
}

internal sealed partial class GuiHost
{
    private static readonly string[] SpecCandidates =
        ["/openapi.json", "/openapi/v1.json", "/swagger/v1/swagger.json", "/v3/api-docs", "/openapi.yaml"];

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web) { WriteIndented = false };
    private static readonly FileExtensionContentTypeProvider ContentTypes = new();
    private static readonly Lazy<IReadOnlyDictionary<string, byte[]>> Resources = new(LoadResources);

    private const int MaxBody = 1024 * 1024;

    private readonly OpenApiGuiOptions _o;
    private readonly IEndpointRouteBuilder _endpoints;
    private readonly string _pattern;
    private readonly IHostEnvironment? _env;

    public GuiHost(OpenApiGuiOptions options, IEndpointRouteBuilder endpoints, string pattern)
    {
        _o = options;
        _endpoints = endpoints;
        _pattern = pattern;
        _env = endpoints.ServiceProvider.GetService(typeof(IHostEnvironment)) as IHostEnvironment;
    }

    private bool CanWrite => _o.CasesPath is not null && (_o.AllowWrite ?? _env?.IsDevelopment() ?? false);

    private bool CanUrlAuth => _o.AllowUrlCredentials ?? _env?.IsDevelopment() ?? false;

    /* ------------------------------- ressources ------------------------------- */

    private static IReadOnlyDictionary<string, byte[]> LoadResources()
    {
        var asm = typeof(GuiHost).Assembly;
        var map = new Dictionary<string, byte[]>(StringComparer.Ordinal);
        foreach (var name in asm.GetManifestResourceNames().Where(n => n.StartsWith("ui/", StringComparison.Ordinal)))
        {
            using var s = asm.GetManifestResourceStream(name)!;
            using var ms = new MemoryStream();
            s.CopyTo(ms);
            map[name] = ms.ToArray();
        }
        return map;
    }

    /* --------------------------------- pages --------------------------------- */

    public IResult IndexAsync(HttpContext ctx)
    {
        // /docs -> /docs/ : les fichiers de l'interface sont relatifs au dossier courant.
        var path = ctx.Request.Path.Value ?? "/";
        if (!path.EndsWith('/'))
            return Results.Redirect($"{ctx.Request.PathBase}{path}/{ctx.Request.QueryString}", permanent: false);

        var lang = Languages.Resolve(ctx, _o.Language);
        if (!Resources.Value.TryGetValue("ui/index.html", out var bytes))
            return Results.Problem(ServerMessages.Get("bundle.missing", lang), statusCode: 500);

        // La config est un script externe (et non en ligne) : compatible avec une CSP « script-src 'self' ».
        var html = Encoding.UTF8.GetString(bytes).Replace("</head>", "<script src=\"./_config.js\"></script>\n</head>");

        // Langue de la page : attribut lang du document (lecteurs d'écran, et composants de thème qui y lisent leur langue).
        html = HtmlLangRegex().Replace(html, $"<html lang=\"{lang}\"", 1);
        ctx.Response.Headers.Vary = "Accept-Language, Cookie";

        // En-tête, pied de page et scripts fournis par les thèmes (dans l'ordre d'activation).
        var page = new GuiPageInfo(_o.Title ?? "openApiGui", lang);
        var header = string.Concat(_o.Themes.Select(t => t.Header?.Invoke(page)));
        var footer = string.Concat(_o.Themes.Select(t => t.Footer?.Invoke(page)));
        var scripts = string.Concat(_o.Themes.SelectMany(t => t.Scripts ?? []).Distinct()
            .Select(s => $"<script src=\"./_theme/{System.Net.WebUtility.HtmlEncode(s)}\"></script>\n"));
        var bodyClass = string.Join(' ', _o.Themes.Select(t => t.BodyClass).Where(c => !string.IsNullOrWhiteSpace(c)));
        html = html.Replace("<div id=\"root\"></div>", $"{header}\n<div id=\"root\"></div>\n{footer}")
                   .Replace("</body>", $"{scripts}</body>");
        if (bodyClass.Length > 0)
            html = html.Replace("<body>", $"<body class=\"{System.Net.WebUtility.HtmlEncode(bodyClass)}\">");
        ctx.Response.Headers.CacheControl = "no-cache";
        return Results.Content(html, "text/html; charset=utf-8");
    }

    public IResult ConfigAsync(HttpContext ctx)
    {
        var config = new Dictionary<string, object?> { ["canWrite"] = CanWrite, ["lang"] = Languages.Resolve(ctx, _o.Language) };
        if (Languages.Normalize(_o.Language) is not null) config["langLocked"] = true; // langue imposée : pas de sélecteur
        if (CanUrlAuth) config["urlAuth"] = true;

        var spec = _o.Spec ?? DetectSpec();
        if (spec is not null) config["specUrl"] = Absolutize(ctx, spec);
        else config["specCandidates"] = SpecCandidates.Select(c => Absolutize(ctx, c)).ToArray();

        if (_o.CasesPath is not null)
        {
            config["casesUrl"] = "./_cases";
            config["casesLabel"] = new DirectoryInfo(Path.GetFullPath(_o.CasesPath)).Name;
        }

        var tokens = new Dictionary<string, string>();
        GuiMode? mode = null;
        foreach (var t in _o.Themes)
        {
            if (t.Tokens is not null) foreach (var (k, v) in t.Tokens) tokens[k] = v;
            mode = t.Mode ?? mode;
        }
        foreach (var (k, v) in _o.Tokens) tokens[k] = v;
        if (tokens.Count > 0) config["tokens"] = tokens;
        mode = _o.Mode ?? mode;
        if (mode is not null) config["mode"] = mode.Value.ToString().ToLowerInvariant();
        if (!_o.ColorModeSwitch) config["modeLocked"] = true; // mode imposé : pas de bouton

        if (HasLocalCss) config["theme"] = "./_theme.css";
        else if (_o.ThemeUrl is not null) config["theme"] = _o.ThemeUrl;
        if (_o.Themes.Any(t => t.Header is not null)) config["chrome"] = true;
        if (_o.Title is not null) config["title"] = _o.Title;
        if (_o.BaseUrl is not null) config["baseUrl"] = _o.BaseUrl;

        // JsonSerializer échappe « < » : la config ne peut pas fermer une balise ni injecter de HTML.
        ctx.Response.Headers.CacheControl = "no-store";
        return Results.Text($"window.__OPENAPI_GUI__={JsonSerializer.Serialize(config, Json)};", "text/javascript; charset=utf-8");
    }

    public IResult ThemeAsync(HttpContext ctx)
    {
        var parts = new List<(string Name, string Css)>();
        foreach (var t in _o.Themes)
            if (t.Css is not null) parts.Add((t.Name, t.Css()));
        if (_o.ThemeFile is not null) parts.Add((Path.GetFileName(_o.ThemeFile), File.ReadAllText(_o.ThemeFile)));

        // Un @import n'est valide qu'en tête de feuille : on remonte ceux de tous les thèmes avant le reste.
        var imports = new StringBuilder();
        var body = new StringBuilder();
        foreach (var (name, css) in parts)
        {
            body.Append("/* ").Append(name).Append(" */\n").Append(ImportRegex().Replace(css, m =>
            {
                imports.Append(m.Value.Trim()).Append('\n');
                return "";
            })).Append('\n');
        }
        ctx.Response.Headers.CacheControl = "no-cache";
        return Results.Text(imports.Append(body).ToString(), "text/css; charset=utf-8");
    }

    [GeneratedRegex(@"^[ \t]*@import\s[^;]+;[ \t]*\r?\n?", RegexOptions.Multiline)]
    private static partial Regex ImportRegex();

    [GeneratedRegex(@"<html lang=""[^""]*""")]
    private static partial Regex HtmlLangRegex();

    /// <summary>Ressource d'un thème (police, image) ; le thème activé en dernier l'emporte, comme pour le CSS.</summary>
    public IResult ThemeAssetAsync(HttpContext ctx, string asset)
    {
        foreach (var t in Enumerable.Reverse(_o.Themes))
        {
            if (t.Assets is null || !t.Assets.TryGetValue(asset, out var load)) continue;
            if (!ContentTypes.TryGetContentType(asset, out var type)) type = "application/octet-stream";
            ctx.Response.Headers.CacheControl = "public, max-age=3600";
            return Results.Bytes(load(), type);
        }
        return Results.NotFound();
    }

    private bool HasLocalCss => _o.ThemeFile is not null || _o.Themes.Any(t => t.Css is not null);

    public IResult AssetAsync(HttpContext ctx, string asset)
    {
        if (asset == "index.html") return IndexAsync(WithSlash(ctx));
        // Recherche dans un dictionnaire de ressources : aucun accès au disque, donc aucun risque de sortie de dossier.
        if (!Resources.Value.TryGetValue("ui/" + asset, out var bytes)) return Results.NotFound();
        if (!ContentTypes.TryGetContentType(asset, out var type)) type = "application/octet-stream";
        ctx.Response.Headers.CacheControl = asset.StartsWith("assets/", StringComparison.Ordinal)
            ? "public, max-age=31536000, immutable" : "no-cache";
        return Results.Bytes(bytes, type);
    }

    private static HttpContext WithSlash(HttpContext ctx)
    {
        if (!(ctx.Request.Path.Value ?? "").EndsWith('/')) ctx.Request.Path = ctx.Request.Path.Add("/");
        return ctx;
    }

    /* ---------------------------------- cas ---------------------------------- */

    public async Task<IResult> ListCasesAsync(HttpContext ctx)
    {
        var files = await CaseStore.ListAsync(_o.CasesPath!, ct: ctx.RequestAborted);
        ctx.Response.Headers.CacheControl = "no-store";
        return Results.Json(new { files, canWrite = CanWrite, label = new DirectoryInfo(Path.GetFullPath(_o.CasesPath!)).Name }, Json);
    }

    private sealed record SaveRequest(string? File, string? Method, string? Path, string? Markdown);

    public async Task<IResult> SaveCaseAsync(HttpContext ctx)
    {
        if (!CanWrite) return Error(ctx, "write.disabled", 403);
        if (!await AuthorizeAsync(ctx)) return Error(ctx, "unauthorized", 403);
        if (!ctx.Request.HasJsonContentType()) return Error(ctx, "content.type", 415);

        // Même origine seulement : bloque une écriture déclenchée depuis un autre site.
        var origin = ctx.Request.Headers.Origin.ToString();
        if (origin.Length > 0 && (!Uri.TryCreate(origin, UriKind.Absolute, out var u)
            || !string.Equals(u.Authority, ctx.Request.Host.Value, StringComparison.OrdinalIgnoreCase)))
            return Error(ctx, "origin.refused", 403);

        var limit = ctx.Features.Get<IHttpMaxRequestBodySizeFeature>();
        if (limit is { IsReadOnly: false }) limit.MaxRequestBodySize = MaxBody;

        SaveRequest? req;
        try
        {
            req = await JsonSerializer.DeserializeAsync<SaveRequest>(ctx.Request.Body, Json, ctx.RequestAborted);
        }
        catch (JsonException)
        {
            return Error(ctx, "json.invalid", 400);
        }
        catch (BadHttpRequestException)
        {
            return Error(ctx, "body.tooLarge", 413);
        }
        if (req is null) return Error(ctx, "body.empty", 400);

        try
        {
            var file = await CaseStore.SaveAsync(_o.CasesPath!, req.File ?? "", req.Method ?? "", req.Path ?? "", req.Markdown ?? "", ctx.RequestAborted);
            return Results.Json(new { file }, Json);
        }
        catch (CaseException e)
        {
            return Error(ctx, e.Code, e.Status, e.Args);
        }
    }

    private async Task<bool> AuthorizeAsync(HttpContext ctx)
    {
        if (_o.WritePolicy is { } policy)
        {
            var auth = ctx.RequestServices.GetService(typeof(IAuthorizationService)) as IAuthorizationService;
            if (auth is null || !(await auth.AuthorizeAsync(ctx.User, policy)).Succeeded) return false;
        }
        return _o.AuthorizeWrite is null || await _o.AuthorizeWrite(ctx);
    }

    /// <summary>Erreur JSON { code, error } : le texte est dans la langue de la requête, le code reste stable pour les clients.</summary>
    private IResult Error(HttpContext ctx, string code, int status, params object[] args) =>
        Results.Json(new { code, error = ServerMessages.Get(code, Languages.Resolve(ctx, _o.Language), args) }, Json, statusCode: status);

    /* ------------------------------ détection du spec ------------------------------ */

    [GeneratedRegex(@"\{documentName[^}]*\}", RegexOptions.IgnoreCase)]
    private static partial Regex DocumentNameRegex();
    [GeneratedRegex(@"(^|/)(openapi|swagger)[^/]*\.(json|ya?ml)$|^/v3/api-docs$|^/openapi/[^/{]+$", RegexOptions.IgnoreCase)]
    private static partial Regex SpecRouteRegex();

    /// <summary>Cherche parmi les routes de l'application celle qui sert un spec OpenAPI (Microsoft.AspNetCore.OpenApi, Swashbuckle, NSwag…).</summary>
    private string? DetectSpec()
    {
        foreach (var ds in _endpoints.DataSources)
            foreach (var e in ds.Endpoints.OfType<RouteEndpoint>())
            {
                var raw = e.RoutePattern.RawText;
                if (raw is null || raw.StartsWith(_pattern, StringComparison.OrdinalIgnoreCase)) continue;
                var candidate = DocumentNameRegex().Replace(raw, "v1");
                if (candidate.Contains('{')) continue;
                if (!candidate.StartsWith('/')) candidate = "/" + candidate;
                if (SpecRouteRegex().IsMatch(candidate)) return candidate;
            }
        return null;
    }

    private static string Absolutize(HttpContext ctx, string url) =>
        url.StartsWith('/') && !url.StartsWith("//") ? $"{ctx.Request.PathBase}{url}" : url;
}
