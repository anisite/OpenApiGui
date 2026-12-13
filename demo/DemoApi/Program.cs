using System.Collections.Concurrent;
using System.Text.Json;
using System.Text.Json.Nodes;
using OpenApiGui;

// API d'exemple : sert à essayer openApiGui sans dépendre d'un vrai service.
var builder = WebApplication.CreateBuilder(args);
var app = builder.Build();

var customers = new ConcurrentDictionary<Guid, JsonObject>();
var orders = new ConcurrentDictionary<Guid, JsonObject>();
var shipments = new ConcurrentDictionary<Guid, JsonObject>();

// Les écritures demandent la clé de démonstration.
app.Use(async (ctx, next) =>
{
    var write = ctx.Request.Method is "POST" or "PUT" or "DELETE" or "PATCH";
    var api = ctx.Request.Path.StartsWithSegments("/customers") || ctx.Request.Path.StartsWithSegments("/orders")
        || ctx.Request.Path.StartsWithSegments("/shipments");
    if (write && api && ctx.Request.Headers["X-Api-Key"] != "demo")
    {
        ctx.Response.StatusCode = 401;
        await ctx.Response.WriteAsJsonAsync(new { title = "Clé API manquante ou invalide (X-Api-Key: demo)", status = 401 });
        return;
    }
    await next();
});

app.MapGet("/openapi.json", () => Results.File(Path.Combine(app.Environment.ContentRootPath, "openapi.json"), "application/json"));
app.MapGet("/health", () => "OK");

IResult Problem422(IEnumerable<(string Field, string Message)> errors) =>
    Results.Json(new
    {
        type = "validation_error", title = "La requête est invalide", status = 422,
        errors = errors.Select(e => new { field = e.Field, message = e.Message })
    }, statusCode: 422, contentType: "application/problem+json");

List<(string, string)> ValidateCustomer(JsonObject b)
{
    var errs = new List<(string, string)>();
    foreach (var f in new[] { "type", "firstName", "lastName", "email" })
        if (b[f] is null) errs.Add((f, "Champ requis"));
    if (b["type"]?.GetValue<string>() is { } t && t is not ("individual" or "company")) errs.Add(("type", "Valeur hors énumération"));
    if (b["email"]?.GetValue<string>() is { } e && !System.Text.RegularExpressions.Regex.IsMatch(e, @"^[^\s@]+@[^\s@]+\.[^\s@]+$")) errs.Add(("email", "Format email invalide"));
    return errs;
}

app.MapGet("/customers", (string? search, int? limit, string? type) =>
    customers.Values
        .Where(c => string.IsNullOrEmpty(search) || c.ToJsonString().Contains(search, StringComparison.OrdinalIgnoreCase))
        .Where(c => string.IsNullOrEmpty(type) || c["type"]?.GetValue<string>() == type)
        .Take(Math.Clamp(limit ?? 20, 1, 100)));

app.MapPost("/customers", (JsonObject body) =>
{
    var errs = ValidateCustomer(body);
    if (errs.Count > 0) return Problem422(errs);
    if (customers.Values.Any(c => string.Equals(c["email"]?.GetValue<string>(), body["email"]!.GetValue<string>(), StringComparison.OrdinalIgnoreCase)))
        return Results.Json(new { title = "Ce courriel est déjà utilisé", status = 409 }, statusCode: 409);
    var id = Guid.NewGuid();
    var c = (JsonObject)body.DeepClone();
    c["id"] = id;
    c["createdAt"] = DateTimeOffset.UtcNow;
    customers[id] = c;
    return Results.Created($"/customers/{id}", c);
});

app.MapMethods("/customers", ["QUERY"], (JsonObject? body) =>
    customers.Values.Where(c =>
        (body?["email"] is null || c["email"]?.ToString() == body["email"]!.ToString()) &&
        (body?["type"] is null || c["type"]?.ToString() == body["type"]!.ToString()) &&
        (body?["city"] is null || c["address"]?["city"]?.ToString() == body["city"]!.ToString())));

app.MapGet("/customers/{id:guid}", (Guid id) => customers.TryGetValue(id, out var c) ? Results.Ok(c) : Results.NotFound());

app.MapPut("/customers/{id:guid}", (Guid id, JsonObject body) =>
{
    if (!customers.ContainsKey(id)) return Results.NotFound();
    var errs = ValidateCustomer(body);
    if (errs.Count > 0) return Problem422(errs);
    var c = (JsonObject)body.DeepClone();
    c["id"] = id;
    customers[id] = c;
    return Results.Ok(c);
});

app.MapDelete("/customers/{id:guid}", (Guid id) => customers.TryRemove(id, out _) ? Results.NoContent() : Results.NotFound());

app.MapGet("/orders", () => orders.Values);
app.MapPost("/orders", (JsonObject body) =>
{
    var errs = new List<(string, string)>();
    if (body["customerId"] is null) errs.Add(("customerId", "Champ requis"));
    if (body["lines"] is not JsonArray { Count: > 0 }) errs.Add(("lines", "Au moins une ligne"));
    if (body["payment"]?["kind"] is null) errs.Add(("payment", "Paiement requis"));
    if (errs.Count > 0) return Problem422(errs);
    var id = Guid.NewGuid();
    var o = (JsonObject)body.DeepClone();
    o["id"] = id;
    orders[id] = o;
    return Results.Created($"/orders/{id}", o);
});

app.MapGet("/shipments", () => shipments.Values);
app.MapPost("/shipments", (JsonObject body) =>
{
    var errs = new List<(string, string)>();
    if (body["reference"] is null) errs.Add(("reference", "Champ requis"));
    if (body["sender"]?["contact"]?["address"]?["city"] is null) errs.Add(("sender.contact.address.city", "Ville de l'expéditeur requise"));
    if (body["recipient"]?["contact"]?["address"]?["city"] is null) errs.Add(("recipient.contact.address.city", "Ville du destinataire requise"));
    if (body["parcels"] is not JsonArray { Count: > 0 }) errs.Add(("parcels", "Au moins un colis"));
    if (errs.Count > 0) return Problem422(errs);
    var id = Guid.NewGuid();
    var s = (JsonObject)body.DeepClone();
    s["id"] = id;
    s["status"] = "planned";
    s["trackingCode"] = "TRK-" + id.ToString("N")[..10].ToUpperInvariant();
    shipments[id] = s;
    return Results.Created($"/shipments/{id}", s); // renvoie les 5 niveaux tels que reçus
});

var casesPath = Path.GetFullPath(Path.Combine(app.Environment.ContentRootPath, "..", "api-cases"));

// L'interface : une ligne. Le dossier de cas est modifiable (environnement Development).
app.MapOpenApiGui("/docs", o =>
{
    o.Title = "Démo openApiGui";
    o.CasesPath = casesPath;
});

// Développement seulement : /dev/docs redirige vers l'interface déjà authentifiée (clé de démonstration dans le fragment du lien).
if (app.Environment.IsDevelopment())
    app.MapGet("/dev/docs", (HttpContext ctx) => Results.Redirect(
        OpenApiGuiLink.Create(ctx.Request, new Dictionary<string, string> { ["ApiKey"] = "demo" })));

app.Run();
