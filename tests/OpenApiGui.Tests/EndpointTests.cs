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
    public async Task Css_imports_from_all_themes_are_hoisted_to_the_top_of_the_sheet()
    {
        var c = await StartAsync(o =>
        {
            o.UseTheme(new GuiTheme("a", () => "@import url(\"./a.css\") layer(oag-vendor);\n.a{}"));
            o.UseTheme(new GuiTheme("b", () => "/* commentaire */\n@import url(\"./b.css\");\n.b{}"));
        });
        var css = await c.GetStringAsync("/docs/_theme.css");
        var firstRule = css.IndexOf("/* a */", StringComparison.Ordinal);
        Assert.True(css.IndexOf("@import url(\"./a.css\")", StringComparison.Ordinal) < firstRule);
        Assert.True(css.IndexOf("@import url(\"./b.css\")", StringComparison.Ordinal) < firstRule);
        Assert.Equal(2, Regex.Matches(css, "@import").Count);
        Assert.Contains(".a{}", css);
        Assert.Contains(".b{}", css);
    }

    [Fact]
    public async Task Theme_header_footer_and_scripts_are_injected_around_the_app_and_escaped()
    {
        var c = await StartAsync(o =>
        {
            o.Title = "A & <b>";
            o.UseTheme(new GuiTheme("chrome",
                Header: p => $"<header id=\"h\">{System.Net.WebUtility.HtmlEncode(p.Title)}</header>",
                Footer: _ => "<footer id=\"f\"></footer>",
                Scripts: ["lib/x.js"],
                Assets: new Dictionary<string, Func<byte[]>> { ["lib/x.js"] = () => "1"u8.ToArray() }));
        });
        var html = await c.GetStringAsync("/docs/");
        var iHeader = html.IndexOf("<header id=\"h\">A &amp; &lt;b&gt;</header>", StringComparison.Ordinal);
        var iRoot = html.IndexOf("<div id=\"root\"></div>", StringComparison.Ordinal);
        var iFooter = html.IndexOf("<footer id=\"f\">", StringComparison.Ordinal);
        Assert.True(iHeader >= 0 && iHeader < iRoot && iRoot < iFooter, "en-tête, application, pied de page dans cet ordre");
        Assert.Contains("<script src=\"./_theme/lib/x.js\"></script>", html);
        Assert.Equal("1", await c.GetStringAsync("/docs/_theme/lib/x.js"));
        Assert.True((await ConfigOf(c)).GetProperty("chrome").GetBoolean());
    }

    [Fact]
    public async Task Body_classes_from_themes_are_added_to_the_body_and_encoded()
    {
        var c = await StartAsync(o =>
        {
            o.UseTheme(new GuiTheme("a", BodyClass: "mode-large"));
            o.UseTheme(new GuiTheme("b", BodyClass: "x\" onload=\"alert(1)"));
        });
        var html = await c.GetStringAsync("/docs/");
        Assert.Contains("<body class=\"mode-large x&quot; onload=&quot;alert(1)\">", html);
        Assert.DoesNotContain("<body class=\"mode-large x\"", html);
        Assert.DoesNotContain("<body>", html);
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

    /* ------------------------------- langue ------------------------------- */

    private static async Task<(string HtmlLang, JsonElement Config, HttpResponseMessage Page)> PageIn(HttpClient c, Action<HttpRequestMessage>? tweak = null, string query = "")
    {
        var page = new HttpRequestMessage(HttpMethod.Get, "/docs/" + query);
        tweak?.Invoke(page);
        var response = await c.SendAsync(page);
        var html = await response.Content.ReadAsStringAsync();

        var cfgReq = new HttpRequestMessage(HttpMethod.Get, "/docs/_config.js" + query);
        tweak?.Invoke(cfgReq);
        var js = await (await c.SendAsync(cfgReq)).Content.ReadAsStringAsync();
        var cfg = JsonDocument.Parse(js["window.__OPENAPI_GUI__=".Length..].TrimEnd(';')).RootElement;
        return (Regex.Match(html, "<html lang=\"([^\"]*)\"").Groups[1].Value, cfg, response);
    }

    private static Action<HttpRequestMessage> AcceptLanguage(string value) => r => r.Headers.TryAddWithoutValidation("Accept-Language", value);

    [Fact]
    public async Task Language_defaults_to_french_and_is_announced_in_the_page_and_the_config()
    {
        var (lang, cfg, page) = await PageIn(await StartAsync());
        Assert.Equal("fr", lang);
        Assert.Equal("fr", cfg.GetProperty("lang").GetString());
        Assert.False(cfg.TryGetProperty("langLocked", out _));
        Assert.Contains("Accept-Language", page.Headers.Vary); // la page dépend de la langue : un cache ne doit pas la mélanger
        Assert.Contains("Cookie", page.Headers.Vary);
    }

    [Theory]
    [InlineData("en-US,en;q=0.9,fr;q=0.8", "en")]
    [InlineData("fr-CA,fr;q=0.9,en;q=0.8", "fr")]
    [InlineData("de,fr;q=0.5", "fr")]            // langue non gérée ignorée, la suivante est prise
    [InlineData("de-DE,es", "fr")]               // aucune langue gérée : défaut
    [InlineData("fr;q=0.5, en;q=0.9", "en")]     // la qualité l'emporte sur l'ordre
    [InlineData("en;q=0, fr", "fr")]             // q=0 : langue refusée
    [InlineData("*", "fr")]
    [InlineData("EN", "en")]                     // casse
    public async Task Language_follows_the_browser_accept_language_header(string header, string expected)
    {
        var (lang, cfg, _) = await PageIn(await StartAsync(), AcceptLanguage(header));
        Assert.Equal(expected, lang);
        Assert.Equal(expected, cfg.GetProperty("lang").GetString());
    }

    [Fact]
    public async Task Language_cookie_beats_the_browser_and_the_query_string_beats_the_cookie()
    {
        var c = await StartAsync();
        void CookieEn(HttpRequestMessage r) { r.Headers.Add("Cookie", "oag-lang=en"); AcceptLanguage("fr")(r); }
        Assert.Equal("en", (await PageIn(c, CookieEn)).HtmlLang);
        Assert.Equal("fr", (await PageIn(c, CookieEn, "?lang=fr")).HtmlLang);
        Assert.Equal("en", (await PageIn(c, AcceptLanguage("fr"), "?lang=en")).HtmlLang);
        Assert.Equal("en", (await PageIn(c, r => { r.Headers.Add("Cookie", "oag-lang=de"); AcceptLanguage("en")(r); })).HtmlLang); // cookie non géré : on retombe sur le navigateur
    }

    [Fact]
    public async Task Forced_language_ignores_everything_else_and_locks_the_switcher()
    {
        var c = await StartAsync(o => o.Language = "en");
        var (lang, cfg, _) = await PageIn(c, r => { r.Headers.Add("Cookie", "oag-lang=fr"); AcceptLanguage("fr")(r); }, "?lang=fr");
        Assert.Equal("en", lang);
        Assert.Equal("en", cfg.GetProperty("lang").GetString());
        Assert.True(cfg.GetProperty("langLocked").GetBoolean());
    }

    [Fact]
    public async Task The_color_mode_switch_is_offered_by_default_and_the_mode_is_only_a_starting_point()
    {
        var (_, cfg, _) = await PageIn(await StartAsync(o => o.Mode = GuiMode.Dark), AcceptLanguage("fr"));
        Assert.Equal("dark", cfg.GetProperty("mode").GetString());
        Assert.False(cfg.TryGetProperty("modeLocked", out _));
    }

    [Fact]
    public async Task Turning_the_color_mode_switch_off_imposes_the_mode()
    {
        var (_, cfg, _) = await PageIn(await StartAsync(o => { o.Mode = GuiMode.Light; o.ColorModeSwitch = false; }), AcceptLanguage("fr"));
        Assert.Equal("light", cfg.GetProperty("mode").GetString());
        Assert.True(cfg.GetProperty("modeLocked").GetBoolean());
    }

    [Fact]
    public async Task An_unsupported_forced_language_is_ignored()
    {
        var (lang, cfg, _) = await PageIn(await StartAsync(o => o.Language = "de"), AcceptLanguage("en"));
        Assert.Equal("en", lang);
        Assert.False(cfg.TryGetProperty("langLocked", out _));
    }

    [Fact]
    public async Task Themes_receive_the_page_language_to_compose_their_own_texts()
    {
        var c = await StartAsync(o => o.UseTheme(new GuiTheme("t", Header: p => $"<header data-lang=\"{p.Lang}\"></header>")));
        Assert.Contains("data-lang=\"fr\"", await c.GetStringAsync("/docs/"));
        var en = new HttpRequestMessage(HttpMethod.Get, "/docs/"); AcceptLanguage("en")(en);
        Assert.Contains("data-lang=\"en\"", await (await c.SendAsync(en)).Content.ReadAsStringAsync());
    }

    [Theory]
    [InlineData("fr", "existe déjà", "case.exists")]
    [InlineData("en", "already exists", "case.exists")]
    public async Task Server_errors_carry_a_stable_code_and_a_message_in_the_request_language(string lang, string fragment, string code)
    {
        var c = await StartAsync(o => o.CasesPath = _dir);
        await c.PostAsync("/docs/_cases", Json(Save("Dup")));
        var dup = new HttpRequestMessage(HttpMethod.Post, "/docs/_cases") { Content = Json(Save("Dup")) };
        AcceptLanguage(lang)(dup);
        var response = await c.SendAsync(dup);
        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        var body = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal(code, body.GetProperty("code").GetString());
        var message = body.GetProperty("error").GetString()!;
        Assert.Contains(fragment, message);
        Assert.Contains("Dup", message);
        Assert.Contains("POST /customers", message);
    }

    [Fact]
    public async Task Other_server_errors_are_translated_too()
    {
        var c = await StartAsync(o => o.CasesPath = _dir, env: "Production");
        var req = new HttpRequestMessage(HttpMethod.Post, "/docs/_cases") { Content = Json(Save("X")) };
        AcceptLanguage("en")(req);
        var r = await c.SendAsync(req);
        Assert.Equal(HttpStatusCode.Forbidden, r.StatusCode);
        var body = await r.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("write.disabled", body.GetProperty("code").GetString());
        Assert.Equal("Writing cases is disabled.", body.GetProperty("error").GetString());
        Assert.Equal("Écriture des cas désactivée.", (await (await c.PostAsync("/docs/_cases", Json(Save("X")))).Content.ReadFromJsonAsync<JsonElement>()).GetProperty("error").GetString());
    }

    [Fact]
    public void Server_message_catalogue_is_complete_in_both_languages_with_matching_placeholders()
    {
        var all = ServerMessages.All.ToList();
        Assert.NotEmpty(all);
        foreach (var (code, fr, en) in all)
        {
            Assert.False(string.IsNullOrWhiteSpace(fr), $"{code} (fr)");
            Assert.False(string.IsNullOrWhiteSpace(en), $"{code} (en)");
            Assert.Equal(
                Regex.Matches(fr, @"\{\d+\}").Select(m => m.Value).OrderBy(x => x),
                Regex.Matches(en, @"\{\d+\}").Select(m => m.Value).OrderBy(x => x));
        }
        Assert.Equal("Inconnu.xyz", ServerMessages.Get("Inconnu.xyz", "en")); // un code inconnu est rendu tel quel
    }

    [Fact]
    public void Case_store_exceptions_keep_a_french_default_message_and_expose_their_code()
    {
        var e = Assert.Throws<OpenApiGui.Cases.CaseException>(() => OpenApiGui.Cases.CaseStore.AddCase("", "FOO", "/x", "## A\n"));
        Assert.Equal("method.unknown", e.Code);
        Assert.Equal("Méthode HTTP inconnue.", e.Message);
    }

    [Theory]
    [InlineData("fr-CA", "fr")]
    [InlineData("en_US", "en")]
    [InlineData(" EN ", "en")]
    [InlineData("de", null)]
    [InlineData("", null)]
    [InlineData(null, null)]
    public void Language_normalization(string? input, string? expected) => Assert.Equal(expected, Languages.Normalize(input));

    [Fact]
    public void Accept_language_is_ordered_by_quality_then_position()
    {
        Assert.Equal(["fr-CA", "fr", "en"], Languages.AcceptLanguage("fr-CA,fr;q=0.9,en;q=0.8"));
        Assert.Equal(["en", "fr"], Languages.AcceptLanguage("fr;q=0.5, en;q=0.9"));
        Assert.Equal(["fr"], Languages.AcceptLanguage("en;q=0, fr, *;q=0.1"));
        Assert.Empty(Languages.AcceptLanguage(""));
        Assert.Equal(["en"], Languages.AcceptLanguage("en;q=garbage")); // qualité illisible : traitée comme 1
    }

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

    [Fact]
    public async Task Url_credentials_are_accepted_by_default_only_in_development()
    {
        var dev = await StartAsync();
        Assert.True((await ConfigOf(dev)).GetProperty("urlAuth").GetBoolean());

        var prod = await StartAsync(env: "Production");
        Assert.False((await ConfigOf(prod)).TryGetProperty("urlAuth", out _));
    }

    [Fact]
    public async Task Url_credentials_can_be_forced_either_way()
    {
        var on = await StartAsync(o => o.AllowUrlCredentials = true, env: "Production");
        Assert.True((await ConfigOf(on)).GetProperty("urlAuth").GetBoolean());

        var off = await StartAsync(o => o.AllowUrlCredentials = false);
        Assert.False((await ConfigOf(off)).TryGetProperty("urlAuth", out _));
    }

    [GeneratedRegex(@"src=""\./(assets/[^""]+\.js)""")]
    private static partial Regex AssetRegex();
}
