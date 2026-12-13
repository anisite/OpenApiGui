using Microsoft.AspNetCore.Http;

namespace OpenApiGui.Tests;

public sealed class OpenApiGuiLinkTests
{
    private static Dictionary<string, string> Creds(params (string Id, string Value)[] items) =>
        items.ToDictionary(i => i.Id, i => i.Value);

    [Fact]
    public void Puts_credentials_in_the_fragment_and_adds_the_trailing_slash()
    {
        var url = OpenApiGuiLink.Create("https://localhost:5001/docs", Creds(("Bearer", "abc")));
        Assert.Equal("https://localhost:5001/docs/#?auth.Bearer=abc", url);
    }

    [Fact]
    public void Several_schemes_and_an_endpoint()
    {
        var url = OpenApiGuiLink.Create("https://h/docs/", Creds(("Key", "k1"), ("Bearer", "t")), "GET /customers/{id}");
        Assert.Equal("https://h/docs/#GET%20/customers/%7Bid%7D?auth.Key=k1&auth.Bearer=t", url);
    }

    [Fact]
    public void Encodes_values_so_the_interface_reads_them_back_unchanged()
    {
        var url = OpenApiGuiLink.Create("/docs", Creds(("b", "a+b&c=d/e é==")));
        Assert.Equal("/docs/#?auth.b=a%2Bb%26c%3Dd%2Fe%20%C3%A9%3D%3D", url);
    }

    [Fact]
    public void Keeps_an_existing_query_before_the_fragment()
    {
        var url = OpenApiGuiLink.Create("https://h/docs?spec=/openapi.json&lang=en", Creds(("k", "v")));
        Assert.Equal("https://h/docs/?spec=/openapi.json&lang=en#?auth.k=v", url);
    }

    [Fact]
    public void Without_credentials_the_link_is_just_the_page_or_the_endpoint()
    {
        Assert.Equal("https://h/docs/", OpenApiGuiLink.Create("https://h/docs", Creds()));
        Assert.Equal("https://h/docs/#GET%20/x", OpenApiGuiLink.Create("https://h/docs", Creds(("k", "")), "GET /x"));
    }

    [Fact]
    public void Rejects_a_fragment_in_the_address_and_an_empty_scheme_id()
    {
        Assert.Throws<ArgumentException>(() => OpenApiGuiLink.Create("https://h/docs#x", Creds(("k", "v"))));
        Assert.Throws<ArgumentException>(() => OpenApiGuiLink.Create("https://h/docs", Creds(("", "v"))));
        Assert.Throws<ArgumentException>(() => OpenApiGuiLink.Create(" ", Creds()));
    }

    [Fact]
    public void Builds_the_address_from_the_current_request()
    {
        var ctx = new DefaultHttpContext();
        ctx.Request.Scheme = "https";
        ctx.Request.Host = new HostString("localhost", 5001);
        ctx.Request.PathBase = "/api";
        Assert.Equal("https://localhost:5001/api/docs/#?auth.k=v", OpenApiGuiLink.Create(ctx.Request, Creds(("k", "v"))));
        Assert.Equal("https://localhost:5001/api/aide/#?auth.k=v", OpenApiGuiLink.Create(ctx.Request, Creds(("k", "v")), "aide"));
    }
}
