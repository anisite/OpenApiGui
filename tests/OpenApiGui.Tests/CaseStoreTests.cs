using OpenApiGui.Cases;

namespace OpenApiGui.Tests;

public sealed class CaseStoreTests : IDisposable
{
    private readonly string _dir = Directory.CreateTempSubdirectory("oag-").FullName;

    public void Dispose() => Directory.Delete(_dir, recursive: true);

    private static string Block(string name, string body = "{ \"a\": 1 }") =>
        $"## {name}\n\nDescription.\n\n```json body\n{body}\n```\n";

    [Fact]
    public void Creates_endpoint_heading_in_empty_file()
    {
        var o = CaseStore.AddCase("", "post", "/customers", Block("Minimal"));
        Assert.StartsWith("# POST /customers\n\n## Minimal\n", o);
        Assert.EndsWith("```\n", o);
    }

    [Fact]
    public void Appends_to_end_of_existing_section_and_keeps_the_rest()
    {
        var start = $"# GET /customers\n\n## Liste\n\nTexte libre conservé.\n\n# POST /customers\n\n{Block("Un")}\n# DELETE /customers/{{id}}\n\n{Block("Supprimer")}";
        var o = CaseStore.AddCase(start, "POST", "/customers", Block("Deux"));
        var un = o.IndexOf("## Un", StringComparison.Ordinal);
        var deux = o.IndexOf("## Deux", StringComparison.Ordinal);
        var del = o.IndexOf("# DELETE", StringComparison.Ordinal);
        Assert.True(un < deux && deux < del, "Deux se place entre Un et la section suivante");
        Assert.Contains("Texte libre conservé.", o);
        Assert.Contains("## Supprimer", o);
    }

    [Fact]
    public void Rejects_duplicate_name_in_same_section_with_409()
    {
        var start = CaseStore.AddCase("", "POST", "/customers", Block("Minimal"));
        var e = Assert.Throws<CaseException>(() => CaseStore.AddCase(start, "POST", "/customers", Block("Minimal")));
        Assert.Equal(409, e.Status);
    }

    [Fact]
    public void Accepts_same_name_for_another_endpoint()
    {
        var start = CaseStore.AddCase("", "POST", "/customers", Block("Minimal"));
        CaseStore.AddCase(start, "POST", "/orders", Block("Minimal"));
    }

    [Fact]
    public void Ignores_fake_headings_inside_code_blocks()
    {
        var start = "# POST /customers\n\n## A\n\n```text body\n# GET /faux\n```\n";
        var o = CaseStore.AddCase(start, "GET", "/faux", Block("B"));
        Assert.True(o.IndexOf("# GET /faux\n\n## B", StringComparison.Ordinal) > o.IndexOf("```\n", StringComparison.Ordinal));
    }

    [Fact]
    public void Rejects_level1_heading_injected_in_block() =>
        Assert.Throws<CaseException>(() => CaseStore.AddCase("", "POST", "/x", "## Cas\n\n# DELETE /autre\n"));

    [Theory]
    [InlineData("FOO", "/x", "## A\n")]
    [InlineData("GET", "sans-barre", "## A\n")]
    [InlineData("GET", "/a b", "## A\n")]
    [InlineData("GET", "/x", "pas un cas")]
    public void Rejects_invalid_input(string method, string path, string block) =>
        Assert.Throws<CaseException>(() => CaseStore.AddCase("", method, path, block));

    [Fact]
    public void Keeps_crlf_line_endings()
    {
        var o = CaseStore.AddCase("# POST /customers\r\n\r\n## Un\r\n", "POST", "/customers", Block("Deux"));
        Assert.DoesNotMatch(@"[^\r]\n", o);
    }

    [Fact]
    public async Task Save_writes_file_and_blocks_path_traversal()
    {
        await CaseStore.SaveAsync(_dir, "customers", "POST", "/customers", Block("Un"));
        await CaseStore.SaveAsync(_dir, "customers", "POST", "/customers", Block("Deux"));
        var text = await File.ReadAllTextAsync(Path.Combine(_dir, "customers.md"));
        Assert.Contains("## Un", text);
        Assert.Contains("## Deux", text);

        foreach (var bad in new[] { "../evil", "..\\evil", "a/b", "", ".hidden", "x.md" })
            await Assert.ThrowsAsync<CaseException>(() => CaseStore.SaveAsync(_dir, bad, "GET", "/x", Block("A")));
        Assert.Empty(Directory.GetFiles(_dir, "*.tmp"));
    }

    [Fact]
    public async Task Concurrent_saves_lose_nothing()
    {
        await Task.WhenAll(Enumerable.Range(0, 12).Select(i =>
            CaseStore.SaveAsync(_dir, "race", "POST", "/x", Block($"Cas {i}"))));
        var text = await File.ReadAllTextAsync(Path.Combine(_dir, "race.md"));
        for (var i = 0; i < 12; i++) Assert.Contains($"## Cas {i}\n", text);
    }

    [Fact]
    public async Task List_reads_md_files_and_ignores_others_and_missing_dir()
    {
        await File.WriteAllTextAsync(Path.Combine(_dir, "a.md"), "# GET /a\n");
        await File.WriteAllTextAsync(Path.Combine(_dir, "b.txt"), "ignoré");
        var files = await CaseStore.ListAsync(_dir);
        Assert.Equal(["a.md"], files.Select(f => f.File));
        Assert.Empty(await CaseStore.ListAsync(Path.Combine(_dir, "inexistant")));
    }
}
