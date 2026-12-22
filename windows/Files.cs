using System;
using System.IO;
using System.Security.Cryptography;
using System.Text;
using System.Threading.Tasks;
using System.Windows.Forms;

/// <summary>Abrir y guardar proyectos con las ventanas de Windows.</summary>
internal sealed class Files
{
    const string Filter = "Proyecto NODRA|*.json;*.nodra";
    readonly Form window;
    readonly Store store;
    bool asking;

    public Files(Form window, Store store, Bridge bridge)
    {
        this.window = window;
        this.store = store;
        bridge.On("open", Open);
        bridge.On("save", Save);
    }

    async Task<object> Open(Message message)
    {
        string path = Ask(new OpenFileDialog { Title = "Abrir proyecto NODRA", Filter = Filter });
        Check(path);
        byte[] content = await Task.Run(() => File.ReadAllBytes(path));
        string text;
        using (var reader = new StreamReader(new MemoryStream(content), Strict, true)) text = reader.ReadToEnd();
        return new { name = Path.GetFileName(path), text, file = store.TokenFor(path), stamp = Stamp(content) };
    }

    /// <summary>
    /// Guarda el proyecto en su archivo. La página dice cómo era la última vez: si otro
    /// programa lo ha cambiado desde entonces no se toca y se le avisa.
    /// </summary>
    async Task<object> Save(Message message)
    {
        string text = message.Text("text"), expected = message.Text("expected"), path = store.PathOf(message.Text("file"));
        if (String.IsNullOrEmpty(text)) throw new IOException("El proyecto está vacío.");
        if (path == null || !Directory.Exists(Path.GetDirectoryName(path)))
        {
            expected = null;
            path = Ask(new SaveFileDialog
            {
                Title = "Guardar proyecto NODRA",
                FileName = Path.GetFileName(message.Text("name") ?? "Proyecto NODRA.json"),
                DefaultExt = "json",
                Filter = Filter,
                OverwritePrompt = true
            });
        }
        Check(path);
        bool changed = await Task.Run(() =>
        {
            if (expected != null && File.Exists(path) && Stamp(File.ReadAllBytes(path)) != expected) return true;
            Store.Write(path, text, false, path + ".nodra.bak");
            return false;
        });
        if (changed) return new { changed };
        return new { file = store.TokenFor(path), stamp = Stamp(Strict.GetBytes(text)) };
    }

    static readonly UTF8Encoding Strict = new UTF8Encoding(false, true);
    /// <summary>Huella del contenido de un archivo.</summary>
    static string Stamp(byte[] content)
    {
        using (var hash = SHA256.Create()) return Convert.ToBase64String(hash.ComputeHash(content));
    }

    /// <summary>Solo una ventana a la vez. Cerrarla sin elegir cancela lo que se había pedido.</summary>
    string Ask(FileDialog dialog)
    {
        using (dialog)
        {
            if (asking) throw new OperationCanceledException();
            asking = true;
            try
            {
                dialog.RestoreDirectory = true;
                if (dialog.ShowDialog(window) != DialogResult.OK) throw new OperationCanceledException();
                return dialog.FileName;
            }
            finally { asking = false; }
        }
    }

    static void Check(string path)
    {
        string kind = Path.GetExtension(path).ToLowerInvariant();
        if (kind != ".json" && kind != ".nodra") throw new IOException("Los proyectos de NODRA terminan en .json o .nodra.");
    }
}
