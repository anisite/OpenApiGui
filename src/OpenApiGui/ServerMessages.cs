using System.Globalization;

namespace OpenApiGui;

/// <summary>Messages d'erreur du serveur, dans la langue de la requête. Chaque message a un code stable.</summary>
internal static class ServerMessages
{
    private static readonly Dictionary<string, (string Fr, string En)> Catalog = new()
    {
        // Écriture des cas (CaseStore)
        ["method.unknown"] = ("Méthode HTTP inconnue.", "Unknown HTTP method."),
        ["path.invalid"] = ("Chemin invalide.", "Invalid path."),
        ["block.start"] = ("Le bloc doit commencer par « ## Nom du cas ».", "The block must start with \"## Case name\"."),
        ["block.h1"] = ("Le bloc ne peut pas contenir d'en-tête de niveau 1.", "The block cannot contain a level-1 heading."),
        ["case.exists"] = ("Un cas « {0} » existe déjà pour {1} {2}.", "A case \"{0}\" already exists for {1} {2}."),
        ["file.invalid"] = ("Nom de fichier invalide.", "Invalid file name."),
        ["file.outside"] = ("Chemin hors du dossier de cas.", "Path outside the case folder."),

        // Requêtes de l'interface
        ["write.disabled"] = ("Écriture des cas désactivée.", "Writing cases is disabled."),
        ["unauthorized"] = ("Non autorisé.", "Not authorized."),
        ["content.type"] = ("Content-Type application/json attendu.", "Content-Type application/json expected."),
        ["origin.refused"] = ("Origine refusée.", "Origin refused."),
        ["json.invalid"] = ("JSON invalide.", "Invalid JSON."),
        ["body.tooLarge"] = ("Corps trop volumineux.", "Request body too large."),
        ["body.empty"] = ("Corps vide.", "Empty body."),
        ["bundle.missing"] = ("Le bundle de l'interface n'est pas embarqué dans l'assembly OpenApiGui.", "The UI bundle is not embedded in the OpenApiGui assembly.")
    };

    /// <summary>Tous les codes connus (pour vérifier qu'aucun n'a de texte vide dans une langue).</summary>
    internal static IEnumerable<(string Code, string Fr, string En)> All => Catalog.Select(kv => (kv.Key, kv.Value.Fr, kv.Value.En));

    /// <summary>Texte d'un code dans une langue (« en » ou, à défaut, le français). Un code inconnu est rendu tel quel.</summary>
    public static string Get(string code, string lang, params object[] args)
    {
        if (!Catalog.TryGetValue(code, out var m)) return code;
        return string.Format(CultureInfo.InvariantCulture, lang == "en" ? m.En : m.Fr, args);
    }
}
