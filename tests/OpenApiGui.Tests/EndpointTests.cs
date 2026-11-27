using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;

namespace OpenApiGui.Tests;

public sealed partial class EndpointTests : IAsyncLifetime
{
    private readonly string _dir = Directory.CreateTempSubdirectory("oag-").FullName;
    private readonly List<WebApplication> _apps = [];

    public Task InitializeAsync() => Task.CompletedTask;

    public async Task DisposeAsync()
    {
        foreach (var a in _apps) await a.DisposeAsync();
        Directory.Delete(_dir, recursive: true);
    }

    private async Task<HttpClient> StartAsync(Action<OpenApiGuiOptions>? configure = null, string env = "Development", Action<WebApplication>? pre = null,
        Action<AuthorizationOptions>? policies = null)
    {
        var builder = WebApplication.CreateBuilder(new WebApplicationOptions { EnvironmentName = env });
        builder.WebHost.UseTestServer();
        builder.Services.AddAuthorization(o => policies?.Invoke(o));
        var app = builder.Build();
        pre?.Invoke(app);
        app.MapGet("/openapi/{documentName}.json", () => "{}");
        app.MapOpenApiGui("/docs", configure);
        await app.StartAsync();
        _apps.Add(app);
        return app.GetTestClient();
    }

    private static async Task<JsonElement> ConfigOf(HttpClient c, string url = "/docs/_config.js")
    {
        var js = await c.GetStringAsync(url);
        const string prefix = "window.__OPENAPI_GUI__=";
        Assert.StartsWith(prefix, js);
        return JsonDocument.Parse(js[prefix.Length..].TrimEnd(';')).RootElement;
    }

    private static StringContent Json(object o) => new(JsonSerializer.Serialize(o), System.Text.Encoding.UTF8, "application/json");

    private static object Save(string name, string file = "customers") => new
    {
        file, method = "POST", path = "/customers", markdown = $"## {name}\n\n```json body\n{{}}\n```\n"
    };

    /* ------------------------------- pages ------------------------------- */

    [Fact]
    public async Task Docs_without_trailing_slash_redirects()
    {
        var c = await StartAsync();
        var r = await c.GetAsync("/docs?x=1");
        Assert.Equal(HttpStatusCode.Redirect, r.StatusCode);
        Assert.Equal("/docs/?x=1", r.Headers.Location!.OriginalString);
    }

    [Fact]
    public async Task Index_serves_embedded_ui_with_config_script_and_assets()
    {
        var c = await StartAsync();
        var html = await c.GetStringAsync("/docs/");
        Assert.Contains("<script src=\"./_config.js\"></script>", html);
        Assert.DoesNotContain("window.__OPENAPI_GUI__", html); // config externe : compatible CSP

        var js = AssetRegex().Match(html);
        Assert.True(js.Success, "le bundle JS est référencé");
        var r = await c.GetAsync("/docs/" + js.Groups[1].Value);
        Assert.Equal(HttpStatusCode.OK, r.StatusCode);
        Assert.Equal("text/javascript", r.Content.Headers.ContentType!.MediaType);
        Assert.Contains("immutable", r.Headers.CacheControl!.ToString());
    }

    [Fact]
    public async Task Unknown_asset_is_404_and_index_html_alias_works()
    {
        var c = await StartAsync();
        Assert.Equal(HttpStatusCode.NotFound, (await c.GetAsync("/docs/assets/nope.js")).StatusCode);
        Assert.Contains("_config.js", await c.GetStringAsync("/docs/index.html"));
    }

    /* ------------------------------- config ------------------------------- */

    [Fact]
    public async Task Spec_is_detected_from_the_application_routes()
    {
        var cfg = await ConfigOf(await StartAsync());
        Assert.Equal("/openapi/v1.json", cfg.GetProperty("specUrl").GetString());
        Assert.False(cfg.GetProperty("canWrite").GetBoolean());
        Assert.False(cfg.TryGetProperty("specCandidates", out _));
    }

    [Fact]
    public async Task Falls_back_to_candidates_when_no_spec_route_exists()
    {
        var builder = WebApplication.CreateBuilder();
        builder.WebHost.UseTestServer();
        var app = builder.Build();
        app.MapOpenApiGui();
        await app.StartAsync();
        _apps.Add(app);
        var cfg = await ConfigOf(app.GetTestClient());
        Assert.False(cfg.TryGetProperty("specUrl", out _));
        Assert.Contains("/openapi.json", cfg.GetProperty("specCandidates").EnumerateArray().Select(x => x.GetString()));
    }

    [Fact]
    public async Task Explicit_spec_and_path_base_are_honoured()
    {
        var c = await StartAsync(o => o.Spec = "/mon/spec.yaml", pre: a => a.UsePathBase("/api"));
        var cfg = await ConfigOf(c, "/api/docs/_config.js");
        Assert.Equal("/api/mon/spec.yaml", cfg.GetProperty("specUrl").GetString());
        Assert.Equal("https://exemple.fr/spec.json", (await ConfigOf(await StartAsync(o => o.Spec = "https://exemple.fr/spec.json"))).GetProperty("specUrl").GetString());
    }

    [Fact]
    public async Task Config_cannot_break_out_of_json_even_with_hostile_title()
    {
        var c = await StartAsync(o => o.Title = "</script><script>alert(1)</script>");
        var js = await c.GetStringAsync("/docs/_config.js");
        Assert.DoesNotContain("</script>", js);
        Assert.Equal("</script><script>alert(1)</script>", (await ConfigOf(c)).GetProperty("title").GetString());
    }

    /* ------------------------------- thèmes ------------------------------- */

    [Fact]
    public async Task Themes_tokens_mode_and_css_are_merged_in_order()
    {
        var file = Path.Combine(_dir, "app.css");
        await File.WriteAllTextAsync(file, ".app{}");
        var c = await StartAsync(o =>
        {
            o.UseTheme(new GuiTheme("un", () => ".un{}", new Dictionary<string, string> { ["accent"] = "#111", ["radius"] = "2px" }, GuiMode.Dark));
            o.UseTheme(new GuiTheme("deux", () => ".deux{}", new Dictionary<string, string> { ["accent"] = "#222" }));
            o.Tokens["radius"] = "9px";
            o.ThemeFile = file;
        });
        var cfg = await ConfigOf(c);
        Assert.Equal("./_theme.css", cfg.GetProperty("theme").GetString());
        Assert.Equal("#222", cfg.GetProperty("tokens").GetProperty("accent").GetString()); // le dernier thème l'emporte
        Assert.Equal("9px", cfg.GetProperty("tokens").GetProperty("radius").GetString());   // les réglages de l'app aussi
        Assert.Equal("dark", cfg.GetProperty("mode").GetString());

        var css = await c.GetStringAsync("/docs/_theme.css");
        Assert.True(css.IndexOf(".un{}", StringComparison.Ordinal) < css.IndexOf(".deux{}", StringComparison.Ordinal));
        Assert.True(css.IndexOf(".deux{}", StringComparison.Ordinal) < css.IndexOf(".app{}", StringComparison.Ordinal));
    }

    [Fact]
    public async Task Theme_file_is_reread_on_each_request()
    {
        var file = Path.Combine(_dir, "live.css");
        await File.WriteAllTextAsync(file, ".v1{}");
        var c = await StartAsync(o => o.ThemeFile = file);
        Assert.Contains(".v1{}", await c.GetStringAsync("/docs/_theme.css"));
        await File.WriteAllTextAsync(file, ".v2{}");
        Assert.Contains(".v2{}", await c.GetStringAsync("/docs/_theme.css"));
    }

    [Fact]
    public async Task Utd_package_provides_a_theme_through_the_same_mechanism()
    {
        var c = await StartAsync(o => o.UseUtdTheme());
        var cfg = await ConfigOf(c);
        Assert.Equal("./_theme.css", cfg.GetProperty("theme").GetString());
        Assert.Equal("light", cfg.GetProperty("mode").GetString()); // UTD n'a pas de mode sombre

        var css = await c.GetStringAsync("/docs/_theme.css");
        Assert.Contains("--utd-bleu-piv: #095797", css);          // palette officielle
        Assert.Contains("--oag-accent: var(--utd-bleu-piv)", css); // reliée aux variables d'OpenApiGui
        Assert.DoesNotContain("SQUELETTE", css);
    }

    [Fact]
    public async Task Theme_assets_are_served_from_the_theme_and_the_css_url_resolves_to_them()
    {
        var c = await StartAsync(o => o.UseUtdTheme());
        var css = await c.GetStringAsync("/docs/_theme.css");
        var url = Regex.Match(css, @"url\(""\./(_theme/[^""]+)""\)");
        Assert.True(url.Success, "la feuille référence sa police");

        var r = await c.GetAsync("/docs/" + url.Groups[1].Value); // même résolution qu'un navigateur depuis /docs/_theme.css
        Assert.Equal(HttpStatusCode.OK, r.StatusCode);
        Assert.Equal("font/woff2", r.Content.Headers.ContentType!.MediaType);
        Assert.Equal("wOF2", System.Text.Encoding.ASCII.GetString((await r.Content.ReadAsByteArrayAsync())[..4]));
    }

    [Fact]
    public async Task Unknown_theme_asset_is_404_and_last_theme_wins()
    {
        var c = await StartAsync(o =>
        {
            o.UseTheme(new GuiTheme("a", Assets: new Dictionary<string, Func<byte[]>> { ["x.txt"] = () => "premier"u8.ToArray() }));
            o.UseTheme(new GuiTheme("b", Assets: new Dictionary<string, Func<byte[]>> { ["x.txt"] = () => "second"u8.ToArray() }));
        });
        Assert.Equal("second", await c.GetStringAsync("/docs/_theme/x.txt"));
        Assert.Equal(HttpStatusCode.NotFound, (await c.GetAsync("/docs/_theme/absent.txt")).StatusCode);
    }

    [Fact]
    public async Task Theme_url_is_used_only_without_local_css()
    {
        Assert.Equal("https://cdn.exemple.fr/t.css", (await ConfigOf(await StartAsync(o => o.ThemeUrl = "https://cdn.exemple.fr/t.css"))).GetProperty("theme").GetString());
        var local = await ConfigOf(await StartAsync(o => { o.ThemeUrl = "https://cdn.exemple.fr/t.css"; o.UseTheme(new GuiTheme("x", () => ".x{}")); }));
        Assert.Equal("./_theme.css", local.GetProperty("theme").GetString());
    }

    /* --------------------------------- cas --------------------------------- */

    [Fact]
    public async Task Cases_route_is_absent_without_cases_path()
    {
        var c = await StartAsync();
        Assert.Equal(HttpStatusCode.NotFound, (await c.GetAsync("/docs/_cases")).StatusCode);
    }

    [Fact]
    public async Task Cases_can_be_listed_and_written_in_development()
    {
        var c = await StartAsync(o => o.CasesPath = _dir);
        Assert.True((await ConfigOf(c)).GetProperty("canWrite").GetBoolean());

        var post = await c.PostAsync("/docs/_cases", Json(Save("Premier")));
        Assert.Equal(HttpStatusCode.OK, post.StatusCode);

        var list = await c.GetFromJsonAsync<JsonElement>("/docs/_cases");
        Assert.True(list.GetProperty("canWrite").GetBoolean());
        var file = list.GetProperty("files")[0];
        Assert.Equal("customers.md", file.GetProperty("file").GetString());
        Assert.Contains("## Premier", file.GetProperty("content").GetString());
    }

    [Fact]
    public async Task Writing_is_disabled_by_default_in_production_but_listing_works()
    {
        await File.WriteAllTextAsync(Path.Combine(_dir, "a.md"), "# GET /a\n");
        var c = await StartAsync(o => o.CasesPath = _dir, env: "Production");
        Assert.False((await ConfigOf(c)).GetProperty("canWrite").GetBoolean());
        Assert.False((await c.GetFromJsonAsync<JsonElement>("/docs/_cases")).GetProperty("canWrite").GetBoolean());
        Assert.Equal(HttpStatusCode.Forbidden, (await c.PostAsync("/docs/_cases", Json(Save("X")))).StatusCode);
        Assert.False(File.Exists(Path.Combine(_dir, "customers.md")));
    }

    [Fact]
    public async Task Writing_can_be_enabled_explicitly_in_production()
    {
        var c = await StartAsync(o => { o.CasesPath = _dir; o.AllowWrite = true; }, env: "Production");
        Assert.Equal(HttpStatusCode.OK, (await c.PostAsync("/docs/_cases", Json(Save("X")))).StatusCode);
    }

    [Fact]
    public async Task Custom_authorization_can_refuse_writes()
    {
        var c = await StartAsync(o => { o.CasesPath = _dir; o.AuthorizeWrite = _ => ValueTask.FromResult(false); });
        Assert.Equal(HttpStatusCode.Forbidden, (await c.PostAsync("/docs/_cases", Json(Save("X")))).StatusCode);
    }

    [Theory]
    [InlineData(false, HttpStatusCode.Forbidden)]
    [InlineData(true, HttpStatusCode.OK)]
    public async Task Write_policy_decides_who_can_write(bool policyPasses, HttpStatusCode expected)
    {
        var c = await StartAsync(
            o => { o.CasesPath = _dir; o.WritePolicy = "cas-writers"; },
            policies: p => p.AddPolicy("cas-writers", b => b.RequireAssertion(_ => policyPasses)));
        Assert.Equal(expected, (await c.PostAsync("/docs/_cases", Json(Save("X")))).StatusCode);
    }

    [Fact]
    public async Task Unknown_write_policy_refuses_instead_of_allowing()
    {
        var c = await StartAsync(o => { o.CasesPath = _dir; o.WritePolicy = "nexiste-pas"; });
        // Une politique inconnue lève une erreur côté serveur : l'écriture ne doit surtout pas passer.
        HttpStatusCode status;
        try { status = (await c.PostAsync("/docs/_cases", Json(Save("X")))).StatusCode; }
        catch (InvalidOperationException) { status = HttpStatusCode.InternalServerError; }
        Assert.NotEqual(HttpStatusCode.OK, status);
        Assert.False(File.Exists(Path.Combine(_dir, "customers.md")));
    }

    [Fact]
    public async Task Cross_origin_writes_are_refused_same_origin_accepted()
    {
        var c = await StartAsync(o => o.CasesPath = _dir);

        var evil = new HttpRequestMessage(HttpMethod.Post, "/docs/_cases") { Content = Json(Save("X")) };
        evil.Headers.Add("Origin", "https://evil.example");
        Assert.Equal(HttpStatusCode.Forbidden, (await c.SendAsync(evil)).StatusCode);

        var ok = new HttpRequestMessage(HttpMethod.Post, "/docs/_cases") { Content = Json(Save("X")) };
        ok.Headers.Add("Origin", "http://localhost");
        Assert.Equal(HttpStatusCode.OK, (await c.SendAsync(ok)).StatusCode);
    }

    [Fact]
    public async Task Write_validates_content_type_json_and_input()
    {
        var c = await StartAsync(o => o.CasesPath = _dir);
        Assert.Equal(HttpStatusCode.UnsupportedMediaType,
            (await c.PostAsync("/docs/_cases", new StringContent("x=1", System.Text.Encoding.UTF8, "application/x-www-form-urlencoded"))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest,
            (await c.PostAsync("/docs/_cases", new StringContent("{pas du json", System.Text.Encoding.UTF8, "application/json"))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await c.PostAsync("/docs/_cases", Json(Save("X", file: "../evil")))).StatusCode);

        await c.PostAsync("/docs/_cases", Json(Save("Dup")));
        var dup = await c.PostAsync("/docs/_cases", Json(Save("Dup")));
        Assert.Equal(HttpStatusCode.Conflict, dup.StatusCode);
        Assert.Contains("existe déjà", (await dup.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("error").GetString());
    }

    [GeneratedRegex(@"src=""\./(assets/[^""]+\.js)""")]
    private static partial Regex AssetRegex();
}
