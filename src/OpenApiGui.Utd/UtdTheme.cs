using System.Reflection;

namespace OpenApiGui;

/// <summary>Active le thème UTD d'OpenApiGui.</summary>
public static class UtdThemeExtensions
{
    private static readonly Lazy<GuiTheme> Theme = new(() =>
        GuiTheme.FromEmbeddedResource(
            "UTD", Assembly.GetExecutingAssembly(), "theme/utd.css",
            mode: GuiMode.Light, // UTD n'a pas de mode sombre
            assets: new Dictionary<string, string> { ["fonts/open-sans.woff2"] = "theme/fonts/open-sans.woff2" }));

    /// <summary>
    /// Habille l'interface avec le thème UTD (palette gouvernementale, Open Sans, formes UTD).
    /// À appeler avant tout réglage de l'application (<see cref="OpenApiGuiOptions.Tokens"/>,
    /// <see cref="OpenApiGuiOptions.ThemeFile"/>), qui garde le dernier mot.
    /// </summary>
    public static OpenApiGuiOptions UseUtdTheme(this OpenApiGuiOptions options) => options.UseTheme(Theme.Value);
}
