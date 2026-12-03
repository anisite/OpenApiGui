using System.Text;
using System.Text.RegularExpressions;

namespace OpenApiGui.Cases;

/// <summary>Erreur de validation ou de conflit lors de l'écriture d'un cas ; <see cref="Status"/> est le code HTTP à répondre.</summary>
public sealed class CaseException(string code, int status = 400, params object[] args) : Exception(ServerMessages.Get(code, "fr", args))
{
    public int Status { get; } = status;

    /// <summary>Code stable du message (voir ServerMessages) : le serveur le traduit dans la langue de la requête.</summary>
    public string Code { get; } = code;

    /// <summary>Valeurs insérées dans le message (nom du cas, méthode, chemin…).</summary>
    public object[] Args { get; } = args;
}

/// <summary>Un fichier de cas markdown (chemin relatif au dossier de cas, contenu texte).</summary>
public sealed record CaseFile(string File, string Content);

/// <summary>Lecture et écriture des fichiers de cas markdown (dossier local ou partage réseau).</summary>
public static partial class CaseStore
{
    private static readonly HashSet<string> Methods = ["GET", "PUT", "POST", "DELETE", "OPTIONS", "HEAD", "PATCH", "TRACE", "QUERY"];
    private const long MaxFileSize = 1024 * 1024;
    private static readonly SemaphoreSlim WriteLock = new(1, 1);

    [GeneratedRegex(@"^\s*(`{3,}|~{3,})")]
    private static partial Regex FenceRegex();
    [GeneratedRegex(@"^#\s+([A-Za-z]+)\s+(\S+)\s*$")]
    private static partial Regex EndpointHeadingRegex();
    [GeneratedRegex(@"^#\s")]
    private static partial Regex Level1Regex();
    [GeneratedRegex(@"^## \S")]
    private static partial Regex CaseHeadingStartRegex();
    [GeneratedRegex(@"^##\s+")]
    private static partial Regex CaseHeadingPrefixRegex();
    [GeneratedRegex(@"^[a-z0-9][a-z0-9_-]*$", RegexOptions.IgnoreCase)]
    private static partial Regex FileNameRegex();

    private readonly record struct Line(int Index, string Text, bool InFence);

    /// <summary>Parcourt les lignes en signalant celles qui sont dans un bloc de code.</summary>
    private static IEnumerable<Line> Scan(IReadOnlyList<string> lines)
    {
        string? fence = null;
        for (var i = 0; i < lines.Count; i++)
        {
            var m = FenceRegex().Match(lines[i]);
            if (fence is not null)
            {
                if (m.Success && m.Groups[1].Value[0] == fence[0] && m.Groups[1].Value.Length >= fence.Length
                    && lines[i].Trim() == m.Groups[1].Value)
                    fence = null;
                yield return new Line(i, lines[i], true);
            }
            else if (m.Success)
            {
                fence = m.Groups[1].Value;
                yield return new Line(i, lines[i], true);
            }
            else yield return new Line(i, lines[i], false);
        }
    }

    private static string NormalizePath(string p) => p.TrimEnd('/') is { Length: > 0 } t ? t : "/";

    /// <summary>
    /// Ajoute un bloc de cas (markdown commençant par « ## Nom ») dans le contenu d'un fichier, sous l'en-tête
    /// « # METHOD /chemin » (créé s'il est absent). Le reste du fichier est conservé tel quel.
    /// </summary>
    public static string AddCase(string content, string method, string apiPath, string block)
    {
        method = method.ToUpperInvariant();
        if (!Methods.Contains(method)) throw new CaseException("method.unknown");
        if (string.IsNullOrEmpty(apiPath) || !apiPath.StartsWith('/') || apiPath.Any(char.IsWhiteSpace))
            throw new CaseException("path.invalid");
        if (!CaseHeadingStartRegex().IsMatch(block ?? ""))
            throw new CaseException("block.start");

        var blockLines = block!.Replace("\r\n", "\n").TrimEnd('\n').Split('\n');
        foreach (var l in Scan(blockLines))
            if (!l.InFence && Level1Regex().IsMatch(l.Text))
                throw new CaseException("block.h1");
        var caseName = CaseHeadingPrefixRegex().Replace(blockLines[0], "").Trim();

        var crlf = content.Contains("\r\n");
        var lines = content.Replace("\r\n", "\n").Split('\n');

        // Repère l'en-tête de l'endpoint, puis la fin de sa section.
        var start = -1;
        var end = lines.Length;
        foreach (var l in Scan(lines))
        {
            if (l.InFence) continue;
            var h1 = EndpointHeadingRegex().Match(l.Text);
            if (!h1.Success) continue;
            if (start >= 0) { end = l.Index; break; }
            if (h1.Groups[1].Value.Equals(method, StringComparison.OrdinalIgnoreCase)
                && NormalizePath(h1.Groups[2].Value) == NormalizePath(apiPath))
                start = l.Index;
        }

        string result;
        if (start < 0)
        {
            var b = content.TrimEnd();
            result = (b.Length > 0 ? b + "\n\n" : "") + $"# {method} {apiPath}\n\n" + string.Join('\n', blockLines) + "\n";
        }
        else
        {
            var section = lines[start..end];
            foreach (var l in Scan(section))
                if (!l.InFence && CaseHeadingPrefixRegex().IsMatch(l.Text)
                    && CaseHeadingPrefixRegex().Replace(l.Text, "").Trim() == caseName)
                    throw new CaseException("case.exists", 409, caseName, method, apiPath);

            // Insère à la fin de la section, avant ses lignes vides finales.
            var insertAt = end;
            while (insertAt > start + 1 && lines[insertAt - 1].Trim().Length == 0) insertAt--;
            var before = lines[..insertAt];
            var rest = lines[end..]; // section suivante (vide en fin de fichier)
            var all = new List<string>(before) { "" };
            all.AddRange(blockLines);
            if (rest.Length > 0) { all.Add(""); all.AddRange(rest); }
            result = string.Join('\n', all).TrimEnd('\n') + "\n";
        }
        return crlf ? result.Replace("\n", "\r\n") : result;
    }

    /// <summary>Liste les fichiers .md d'un dossier (récursif, profondeur limitée). Dossier absent = liste vide.</summary>
    public static async Task<IReadOnlyList<CaseFile>> ListAsync(string root, int depth = 2, CancellationToken ct = default)
    {
        var result = new List<CaseFile>();
        var rootFull = Path.GetFullPath(root);

        async Task Walk(string dir, int level)
        {
            if (!Directory.Exists(dir)) return;
            foreach (var entry in new DirectoryInfo(dir).EnumerateFileSystemInfos())
            {
                if (entry is DirectoryInfo d && level < depth && !d.Name.StartsWith('.'))
                    await Walk(d.FullName, level + 1);
                else if (entry is FileInfo f && f.Extension.Equals(".md", StringComparison.OrdinalIgnoreCase) && f.Length <= MaxFileSize)
                    result.Add(new CaseFile(
                        Path.GetRelativePath(rootFull, f.FullName).Replace('\\', '/'),
                        await File.ReadAllTextAsync(f.FullName, Encoding.UTF8, ct)));
            }
        }

        await Walk(rootFull, 0);
        return result.OrderBy(c => c.File, StringComparer.Ordinal).ToList();
    }

    /// <summary>Écrit un cas dans « {root}/{file}.md ». Les écritures sont sérialisées pour ne rien perdre.</summary>
    public static async Task<string> SaveAsync(string root, string file, string method, string apiPath, string markdown, CancellationToken ct = default)
    {
        if (!FileNameRegex().IsMatch(file ?? "")) throw new CaseException("file.invalid");
        var rootFull = Path.GetFullPath(root);
        var target = Path.GetFullPath(Path.Combine(rootFull, file + ".md"));
        if (!string.Equals(Path.GetDirectoryName(target), rootFull.TrimEnd(Path.DirectorySeparatorChar), StringComparison.OrdinalIgnoreCase))
            throw new CaseException("file.outside");

        await WriteLock.WaitAsync(ct);
        try
        {
            var existing = File.Exists(target) ? await File.ReadAllTextAsync(target, Encoding.UTF8, ct) : "";
            var next = AddCase(existing, method, apiPath, markdown);
            Directory.CreateDirectory(rootFull);
            var tmp = $"{target}.{Environment.ProcessId}.tmp";
            await File.WriteAllTextAsync(tmp, next, new UTF8Encoding(false), ct);
            File.Move(tmp, target, overwrite: true);
            return file + ".md";
        }
        finally
        {
            WriteLock.Release();
        }
    }
}
