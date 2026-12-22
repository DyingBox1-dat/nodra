using System;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Text;
using System.Text.RegularExpressions;

/// <summary>
/// Registro de fallos para poder pedir ayuda. Lo que se apunta se tiene que poder pegar en
/// público: sin rutas, sin direcciones y sin los textos ni los nombres de los proyectos.
/// </summary>
internal static class Log
{
    const int Limit = 200 * 1024, Kept = 150 * 1024, Longest = 2000;
    static readonly object Gate = new object();
    static string file;
    public static readonly string Version = Assembly.GetExecutingAssembly().GetName().Version.ToString(3);

    public static void Open(string folder) { file = Path.Combine(folder, "registro.txt"); }

    public static void Write(string where, string text)
    {
        if (file == null) return;
        try
        {
            string entry = DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss", CultureInfo.InvariantCulture)
                + " v" + Version + " [" + where + "] " + Clean(text) + Environment.NewLine;
            lock (Gate)
            {
                Directory.CreateDirectory(Path.GetDirectoryName(file));
                File.AppendAllText(file, entry, Encoding.UTF8);
                Trim();
            }
        }
        // El registro nunca debe causar otro fallo.
        catch (Exception) { }
    }

    public static void Failure(string where, Exception ex)
    {
        var cause = ex.GetBaseException();
        var steps = (cause.StackTrace ?? "").Split('\n').Select(step => step.Trim()).Where(step => step != "").Take(8);
        Write(where, cause.GetType().Name + ": " + cause.Message + "\n  " + String.Join("\n  ", steps));
    }

    /// <summary>Lo que se copia al pedir ayuda: versiones y lo último apuntado.</summary>
    public static string Report(string engine)
    {
        var windows = Environment.OSVersion.Version;
        string recent;
        try
        {
            recent = File.Exists(file) ? String.Join(Environment.NewLine, File.ReadAllLines(file, Encoding.UTF8).Reverse().Take(40).Reverse()) : "";
        }
        catch (Exception) { recent = "(no se puede leer el registro)"; }
        return String.Join(Environment.NewLine,
            "NODRA " + Version,
            "Windows " + (windows.Build >= 22000 ? "11" : "10") + " (compilación " + windows.Build + ", "
                + (Environment.Is64BitOperatingSystem ? "64" : "32") + " bits)",
            "WebView2 " + engine,
            "",
            "Últimos fallos apuntados:",
            recent == "" ? "(ninguno)" : recent);
    }

    /// <summary>Se pasa de largo: se quita lo que más tiempo lleva, línea a línea.</summary>
    static void Trim()
    {
        if (new FileInfo(file).Length <= Limit) return;
        string all = File.ReadAllText(file, Encoding.UTF8);
        int from = all.IndexOf('\n', Math.Max(0, all.Length - Kept));
        File.WriteAllText(file, from < 0 ? "" : all.Substring(from + 1), Encoding.UTF8);
    }

    static readonly Regex Editor = new Regex(@"(?:blob:)?https://nodra\.invalid/(?:index\.html)?", RegexOptions.IgnoreCase);
    static readonly Regex Address = new Regex(@"\b(?:https?|file|blob|data):[^\s)]+", RegexOptions.IgnoreCase);
    // Una ruta se corta hasta el final de la línea: los nombres llevan espacios.
    static readonly Regex Route = new Regex(@"(?:[A-Za-z]:[\\/]|\\\\)[^\r\n'""«»]*");
    // Desde la primera comilla hasta la última: más vale quitar de más.
    static readonly Regex Quoted = new Regex(@"(?<![\p{L}\p{N}])['""`«“‘].*['""`»”’](?![\p{L}\p{N}])", RegexOptions.Singleline);
    static readonly Regex Property = new Regex(@"^'[A-Za-z_$][\w$]{0,40}'$");
    static readonly Regex Reading = new Regex(@"(?:reading|setting) $");

    public static string Clean(string text)
    {
        text = text ?? "";
        if (text.Length > Longest) text = text.Substring(0, Longest);
        text = Editor.Replace(text, "editor");
        text = Address.Replace(text, "(dirección)");
        text = Route.Replace(text, "(ruta)");
        // El nombre de la propiedad de «Cannot read properties of undefined (reading 'x')» es código, no datos.
        text = Quoted.Replace(text, match =>
            Property.IsMatch(match.Value) && Reading.IsMatch(text.Substring(0, match.Index)) ? match.Value : "…");
        string user = Environment.UserName;
        if (user.Length > 2) text = Regex.Replace(text, Regex.Escape(user), "(usuario)", RegexOptions.IgnoreCase);
        return text.Trim();
    }
}
