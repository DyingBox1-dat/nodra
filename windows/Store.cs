using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;
using System.Web.Script.Serialization;

/// <summary>
/// Lo que el programa recuerda entre sesiones. La página nunca recibe rutas: cada archivo
/// o carpeta que la persona elige tiene una ficha, y solo con ella se puede volver a usar.
/// </summary>
internal sealed class Store
{
    public static readonly JavaScriptSerializer Json = new JavaScriptSerializer { MaxJsonLength = Int32.MaxValue };
    const int Remembered = 300;

    public readonly string Folder;
    readonly string file;
    /// <summary>Ficha y ruta de lo elegido. Lo último que se ha usado va al final.</summary>
    readonly List<KeyValuePair<string, string>> chosen = new List<KeyValuePair<string, string>>();
    public string Window { get; private set; }

    /// <summary>Donde vive todo lo de NODRA. Las pruebas usan un perfil aparte para no tocar lo de verdad.</summary>
    public static string DataFolder()
    {
        string profile = Environment.GetEnvironmentVariable("WEBVIEW2_USER_DATA_FOLDER");
        return String.IsNullOrWhiteSpace(profile)
            ? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "NODRA")
            : Path.GetFullPath(profile);
    }

    public Store()
    {
        Folder = DataFolder();
        file = Path.Combine(Folder, "ajustes.json");
        Window = "";
        try
        {
            var saved = Json.Deserialize<Dictionary<string, object>>(File.ReadAllText(file));
            foreach (var item in (Dictionary<string, object>)saved["elegidos"])
                chosen.Add(new KeyValuePair<string, string>(item.Key, (string)item.Value));
            Window = (string)saved["ventana"];
        }
        catch (Exception) { /* La primera vez no existe; si está dañado se empieza de nuevo. */ }
    }

    public string TokenFor(string path)
    {
        path = Path.GetFullPath(path);
        int at = chosen.FindIndex(item => String.Equals(item.Value, path, StringComparison.OrdinalIgnoreCase));
        var entry = at < 0 ? new KeyValuePair<string, string>(Guid.NewGuid().ToString("N"), path) : chosen[at];
        if (at < 0 || at < chosen.Count - 1)
        {
            if (at >= 0) chosen.RemoveAt(at);
            chosen.Add(entry);
            // Al pasar del límite se olvida lo que lleva más tiempo sin usarse.
            if (chosen.Count > Remembered) chosen.RemoveRange(0, chosen.Count - Remembered);
            Save();
        }
        return entry.Key;
    }

    public string PathOf(string token)
    {
        return token == null ? null : chosen.FirstOrDefault(item => item.Key == token).Value;
    }

    public void SaveWindow(string value)
    {
        if (value == Window) return;
        Window = value;
        Save();
    }

    void Save()
    {
        try
        {
            Directory.CreateDirectory(Folder);
            Write(file, Json.Serialize(new { elegidos = chosen.ToDictionary(item => item.Key, item => item.Value), ventana = Window }), false, null);
        }
        catch (Exception) { /* Solo se pierde la memoria de la sesión siguiente. */ }
    }

    /// <summary>
    /// Escribe el archivo entero o no lo toca: primero uno temporal y después el cambio.
    /// Con <paramref name="previous"/> la versión anterior queda guardada con ese nombre.
    /// </summary>
    public static void Write(string path, string text, bool mark, string previous)
    {
        string temp = Path.Combine(Path.GetDirectoryName(path), ".nodra-" + Guid.NewGuid().ToString("N") + ".tmp");
        try
        {
            using (var stream = new FileStream(temp, FileMode.CreateNew, FileAccess.Write, FileShare.None))
            {
                var encoding = new UTF8Encoding(mark, true);
                byte[] start = encoding.GetPreamble(), bytes = encoding.GetBytes(text);
                stream.Write(start, 0, start.Length);
                stream.Write(bytes, 0, bytes.Length);
                stream.Flush(true);
            }
            if (File.Exists(path)) File.Replace(temp, path, previous);
            else File.Move(temp, path);
        }
        finally { if (File.Exists(temp)) File.Delete(temp); }
    }
}
