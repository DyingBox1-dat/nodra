using System;
using System.Collections.Generic;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.NetworkInformation;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

/// <summary>
/// La web que la persona está construyendo, abierta dentro de NODRA, y la carpeta con su código.
/// La página de NODRA decide qué hacer; aquí solo se comprueba que no se salga de lo permitido:
/// webs de este equipo, unas pocas órdenes del inspector y archivos de la carpeta elegida.
/// </summary>
internal sealed class WebProject
{
    /// <summary>Dirección inventada con la que se ve una carpeta que no necesita servidor.</summary>
    const string FolderHost = "proyecto.nodra.example";
    static readonly HashSet<string> Allowed = new HashSet<string>
    {
        "DOM.enable", "DOM.getDocument", "DOM.describeNode", "DOM.getBoxModel", "DOM.getOuterHTML",
        "DOM.pushNodesByBackendIdsToFrontend", "DOM.querySelector", "DOM.querySelectorAll",
        "CSS.enable", "CSS.getMatchedStylesForNode", "CSS.getInlineStylesForNode", "CSS.getComputedStyleForNode",
        "CSS.getStyleSheetText", "CSS.setStyleSheetText", "CSS.setStyleTexts", "CSS.forcePseudoState",
        "Overlay.enable", "Overlay.setInspectMode", "Overlay.highlightNode", "Overlay.hideHighlight",
        "Page.captureScreenshot", "Page.reload"
    };
    static readonly string[] Watched =
    {
        "Overlay.inspectNodeRequested", "Overlay.inspectModeCanceled", "DOM.setChildNodes", "DOM.documentUpdated",
        "CSS.styleSheetAdded", "CSS.styleSheetRemoved", "CSS.styleSheetChanged"
    };
    /// <summary>Puertos que usan Vite, Next, Angular, Astro, Live Server y otros parecidos.</summary>
    static readonly HashSet<int> Ports = new HashSet<int>(
        Enumerable.Range(3000, 11).Concat(Enumerable.Range(5170, 11)).Concat(Enumerable.Range(8080, 11))
            .Concat(new[] { 1234, 1313, 4000, 4173, 4200, 4321, 5000, 5500, 5501, 8000, 8888, 9000 }));
    static readonly HashSet<string> Skipped = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
    {
        "node_modules", "bower_components", "vendor", "dist", "build", "out", "coverage", "bin", "obj"
    };
    /// <summary>Tipos que el navegador necesita que se le digan. Imágenes, letras y vídeos los reconoce solo.</summary>
    static readonly Dictionary<string, string> Types = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
    {
        { ".html", "text/html" }, { ".htm", "text/html" }, { ".css", "text/css" }, { ".js", "text/javascript" },
        { ".mjs", "text/javascript" }, { ".json", "application/json" }, { ".webmanifest", "application/manifest+json" },
        { ".svg", "image/svg+xml" }, { ".xml", "application/xml" }, { ".wasm", "application/wasm" }, { ".txt", "text/plain" }
    };

    readonly Form window;
    readonly Store store;
    readonly Bridge bridge;
    readonly WebView2 editor;
    readonly CoreWebView2Environment environment;
    WebView2 view;
    /// <summary>La vista que se está preparando. Quien la pida entretanto espera a la misma.</summary>
    WebView2 preparing;
    Task preparation;
    /// <summary>Ficha de la carpeta que se ve sin servidor.</summary>
    string served;
    /// <summary>Último sitio que ha pedido la página. Puede llegar antes de que exista la vista.</summary>
    Message place;

    public WebProject(Form window, Store store, Bridge bridge, WebView2 editor, CoreWebView2Environment environment)
    {
        this.window = window;
        this.store = store;
        this.bridge = bridge;
        this.editor = editor;
        this.environment = environment;
        bridge.On("page-servers", m => Task.Run(() => Servers()));
        bridge.On("page-open", Open);
        bridge.On("page-place", Place);
        bridge.On("page-call", Call);
        bridge.On("page-close", m => { Close(); return Done; });
        bridge.On("folder-pick", Pick);
        bridge.On("folder-open", m => Describe(m.Text("folder")));
        bridge.On("folder-read", Read);
        bridge.On("folder-write", Write);
    }
    static Task<object> Done { get { return Task.FromResult<object>(null); } }

    /* ------------------------------------------------------------- La web --- */

    static bool IsLocal(string address)
    {
        Uri uri;
        return Uri.TryCreate(address, UriKind.Absolute, out uri) && (uri.Scheme == "http" || uri.Scheme == "https")
            && (uri.IsLoopback || uri.Host.EndsWith(".localhost") || uri.Host == FolderHost);
    }

    async Task<object> Open(Message message)
    {
        string address = message.Text("url"), folder = message.Text("folder");
        if (folder != null) address = "https://" + FolderHost + "/" + (message.Text("page") ?? "index.html");
        if (!IsLocal(address)) throw new InvalidOperationException("Solo se pueden abrir webs de este equipo, como http://localhost:3000.");
        if (view == null)
        {
            if (preparing == null) preparation = Create();
            await preparation;
            // Se ha cerrado antes de terminar de abrirse.
            if (view == null) throw new OperationCanceledException();
        }
        served = folder;
        view.CoreWebView2.Navigate(address);
        return null;
    }

    /// <summary>
    /// Contesta con un archivo de la carpeta, como un servidor sencillo. Los que empiezan por
    /// punto (.env, .git…) no se dan: suelen tener claves y ninguna web los necesita.
    /// </summary>
    CoreWebView2WebResourceResponse Serve(string address)
    {
        try
        {
            string path = Uri.UnescapeDataString(new Uri(address).AbsolutePath).Substring(1);
            if (path == "" || path.EndsWith("/")) path += "index.html";
            if (path.Split('/', '\\').Any(part => part.StartsWith("."))) throw new FileNotFoundException();
            string full = Inside(served, path), type;
            if (Directory.Exists(full))
                return environment.CreateWebResourceResponse(null, 302, "Found", "Location: " + new Uri(address).AbsolutePath + "/");
            // Solo se deja abierto lo que no cabe cómodamente en memoria, y sin impedir que se cambie.
            Stream content = new FileInfo(full).Length < 20000000
                ? (Stream)new MemoryStream(File.ReadAllBytes(full))
                : new FileStream(full, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
            return environment.CreateWebResourceResponse(content, 200, "OK", "Cache-Control: no-store"
                + (Types.TryGetValue(Path.GetExtension(full), out type) ? "\r\nContent-Type: " + type : ""));
        }
        catch (Exception) { return environment.CreateWebResourceResponse(null, 404, "Not Found", ""); }
    }

    async Task Create()
    {
        var created = preparing = new WebView2 { Visible = false, DefaultBackgroundColor = Color.White };
        window.Controls.Add(created);
        created.BringToFront();
        try
        {
            // Datos aparte: la web no comparte nada con el editor.
            var options = environment.CreateCoreWebView2ControllerOptions();
            options.ProfileName = "Web";
            await created.EnsureCoreWebView2Async(environment, options);
        }
        catch (Exception)
        {
            if (preparing == created) preparing = null;
            Remove(created);
            throw;
        }
        if (preparing != created) { Remove(created); return; }
        preparing = null;
        view = created;
        var web = created.CoreWebView2;
        web.Settings.AreBrowserAcceleratorKeysEnabled = false;
        web.Settings.AreDevToolsEnabled = false;
        web.Settings.AreHostObjectsAllowed = false;
        web.Settings.IsWebMessageEnabled = false;
        web.Settings.IsZoomControlEnabled = false;
        web.Settings.IsStatusBarEnabled = false;
        web.Settings.IsGeneralAutofillEnabled = false;
        web.Settings.IsPasswordAutosaveEnabled = false;
        // Los atajos de NODRA también valen cuando el teclado está en la web.
        created.KeyDown += (s, e) =>
        {
            bool known = e.Shift ? e.KeyCode == Keys.C : e.KeyCode == Keys.S || e.KeyCode == Keys.K || e.KeyCode == Keys.R;
            if (!e.Control || e.Alt || !known) return;
            e.Handled = true;
            bridge.Send("page-key", new { key = e.KeyCode.ToString().ToLowerInvariant(), shift = e.Shift });
        };
        web.AddWebResourceRequestedFilter("https://" + FolderHost + "/*", CoreWebView2WebResourceContext.All);
        web.WebResourceRequested += (s, e) => { e.Response = Serve(e.Request.Uri); };
        // Los servidores de desarrollo con https usan un certificado hecho en casa. Se acepta
        // solo si la web es de este equipo.
        web.ServerCertificateErrorDetected += (s, e) =>
        {
            if (IsLocal(e.RequestUri)) e.Action = CoreWebView2ServerCertificateErrorAction.AlwaysAllow;
        };
        web.PermissionRequested += (s, e) => { e.State = CoreWebView2PermissionState.Deny; };
        web.DownloadStarting += (s, e) => { e.Cancel = true; };
        web.NewWindowRequested += (s, e) => { e.Handled = true; if (IsLocal(e.Uri)) web.Navigate(e.Uri); };
        web.NavigationStarting += (s, e) =>
        {
            if (IsLocal(e.Uri)) State(true, "");
            else { e.Cancel = true; bridge.Send("page-blocked", new { url = e.Uri }); }
        };
        web.NavigationCompleted += (s, e) =>
        {
            if (e.WebErrorStatus == CoreWebView2WebErrorStatus.OperationCanceled) return;
            State(false, e.IsSuccess || e.HttpStatusCode > 0 ? "" : "La web no responde. Comprueba que esté en marcha.");
        };
        web.ProcessFailed += (s, e) =>
        {
            Log.Write("web conectada", e.ProcessFailedKind + " " + e.Reason + " código " + e.ExitCode);
            if (e.ProcessFailedKind == CoreWebView2ProcessFailedKind.RenderProcessExited)
                State(false, "La web se ha cerrado por un fallo. Vuelve a cargarla.");
        };
        web.DocumentTitleChanged += (s, e) => State(null, "");
        web.HistoryChanged += (s, e) => State(null, "");
        foreach (string name in Watched)
        {
            string method = name;
            web.GetDevToolsProtocolEventReceiver(method).DevToolsProtocolEventReceived += (s, e) =>
            {
                // Al elegir un elemento, el teclado vuelve al editor.
                if (method == "Overlay.inspectNodeRequested") editor.Focus();
                bridge.SendRaw("page-event", method, e.ParameterObjectAsJson);
            };
        }
        if (place != null) await Place(place);
    }
    void Remove(WebView2 old)
    {
        window.Controls.Remove(old);
        old.Dispose();
    }

    void State(bool? loading, string error)
    {
        if (view == null || view.CoreWebView2 == null) return;
        bridge.Send("page-state", new { url = view.CoreWebView2.Source, title = view.CoreWebView2.DocumentTitle, loading, error });
    }

    Task<object> Place(Message message)
    {
        place = message;
        if (view != null)
        {
            double scale = Math.Max(0.1, message.Number("scale"));
            bool visible = message.Flag("visible");
            if (visible)
            {
                int left = Pixels(message, "x", scale), top = Pixels(message, "y", scale);
                view.Bounds = new Rectangle(left, top, Pixels(message, "width", scale), Pixels(message, "height", scale));
                double zoom = Math.Min(4, Math.Max(0.25, message.Number("zoom")));
                if (Math.Abs(view.ZoomFactor - zoom) > 0.001) view.ZoomFactor = zoom;
                Uncover(message.Part("hole"), scale);
            }
            if (view.Visible && !visible && view.ContainsFocus) editor.Focus();
            view.Visible = visible;
            Rest();
        }
        return Done;
    }
    /// <summary>En otro modo o con la ventana minimizada, la web no necesita toda su memoria.</summary>
    public void Rest()
    {
        if (view != null) Nodra.Rest(view, !view.Visible || window.WindowState == FormWindowState.Minimized);
    }
    /// <summary>La web tapa al editor: donde haya un menú abierto se le quita un trozo.</summary>
    void Uncover(Message hole, double scale)
    {
        var before = view.Region;
        Region region = null;
        if (hole != null)
        {
            var area = new Rectangle(Pixels(hole, "x", scale), Pixels(hole, "y", scale), Pixels(hole, "width", scale), Pixels(hole, "height", scale));
            area.Offset(-view.Left, -view.Top);
            region = new Region(view.ClientRectangle);
            region.Exclude(area);
        }
        if (before == null && region == null) return;
        view.Region = region;
        if (before != null) before.Dispose();
    }
    static int Pixels(Message message, string name, double scale) { return (int)Math.Round(message.Number(name) * scale); }

    async Task<object> Call(Message message)
    {
        string method = message.Text("method") ?? "";
        if (view == null || view.CoreWebView2 == null) throw new InvalidOperationException("No hay ninguna web abierta.");
        if (!Allowed.Contains(method)) throw new InvalidOperationException("Orden no permitida: " + method);
        return new Raw(await view.CoreWebView2.CallDevToolsProtocolMethodAsync(method, message.Json("params")));
    }

    /// <summary>Cierra la web y libera su memoria.</summary>
    public void Close()
    {
        preparing = null;
        if (view == null) return;
        var closing = view;
        view = null;
        Remove(closing);
    }

    /// <summary>Webs en marcha en este equipo, para no tener que escribir la dirección.</summary>
    static object Servers()
    {
        var open = IPGlobalProperties.GetIPGlobalProperties().GetActiveTcpListeners()
            .Where(point => Ports.Contains(point.Port) && (IPAddress.IsLoopback(point.Address)
                || point.Address.Equals(IPAddress.Any) || point.Address.Equals(IPAddress.IPv6Any)))
            .GroupBy(point => point.Port).OrderBy(group => group.Key).Select(group => group.First()).ToArray();
        var found = open.AsParallel().AsOrdered().Select(Visit).Where(site => site != null).ToArray();
        return new { servers = found };
    }
    static object Visit(IPEndPoint point)
    {
        string url = "http://localhost:" + point.Port;
        // Directo a donde escucha: con «localhost» Windows prueba antes la otra dirección y tarda dos segundos.
        var address = point.Address.Equals(IPAddress.Any) ? IPAddress.Loopback : point.Address.Equals(IPAddress.IPv6Any) ? IPAddress.IPv6Loopback : point.Address;
        try
        {
            var request = (HttpWebRequest)WebRequest.Create("http://" + new IPEndPoint(address, point.Port) + "/");
            request.Host = "localhost:" + point.Port;
            request.Timeout = request.ReadWriteTimeout = 1500;
            request.Accept = "text/html";
            request.Proxy = null;
            using (var response = request.GetResponse())
            {
                if (!(response.ContentType ?? "").StartsWith("text/html")) return null;
                var buffer = new char[65536];
                int size;
                using (var reader = new StreamReader(response.GetResponseStream(), Encoding.UTF8)) size = reader.ReadBlock(buffer, 0, buffer.Length);
                var title = Regex.Match(new string(buffer, 0, size), "<title[^>]*>([^<]*)", RegexOptions.IgnoreCase);
                return new { url, title = WebUtility.HtmlDecode(title.Groups[1].Value).Trim() };
            }
        }
        catch (Exception) { return null; }
    }

    /* --------------------------------------------------------- La carpeta --- */

    string Root(string token)
    {
        string root = store.PathOf(token);
        if (root == null || !Directory.Exists(root)) throw new DirectoryNotFoundException();
        return root;
    }
    /// <summary>Ruta completa de un archivo del proyecto. Falla si queda fuera de la carpeta elegida.</summary>
    string Inside(string token, string relative)
    {
        string root = Root(token).TrimEnd('\\'), full = Path.GetFullPath(Path.Combine(root, relative ?? ""));
        bool inside = full.StartsWith(root + "\\", StringComparison.OrdinalIgnoreCase);
        for (string at = full; inside && at.Length > root.Length; at = Path.GetDirectoryName(at))
            if ((File.GetAttributes(at) & FileAttributes.ReparsePoint) != 0) inside = false;
        if (!inside) throw new IOException("Ese archivo está fuera de la carpeta del proyecto.");
        return full;
    }

    Task<object> Pick(Message message)
    {
        string path = FolderDialog.Show(window, "Elige la carpeta de tu proyecto web");
        if (path == null) throw new OperationCanceledException();
        if (Path.GetPathRoot(path) == path) throw new IOException("Elige la carpeta de tu proyecto, no el disco entero.");
        return Describe(store.TokenFor(path));
    }
    async Task<object> Describe(string token)
    {
        string root = Root(token);
        var files = await Task.Run(() => Styles(root));
        return new
        {
            folder = token,
            name = Path.GetFileName(root.TrimEnd('\\')),
            index = File.Exists(Path.Combine(root, "index.html")),
            package = File.Exists(Path.Combine(root, "package.json")),
            files
        };
    }
    /// <summary>Componentes que llevan sus estilos dentro.</summary>
    static readonly string[] Components = { ".vue", ".svelte", ".astro" };
    static readonly Regex StyleContent = new Regex(@"(<style\b[^>]*>)[\s\S]*?(</style\s*>)", RegexOptions.IgnoreCase);
    static bool IsStyle(string path) { return path.EndsWith(".css", StringComparison.OrdinalIgnoreCase); }
    static bool IsComponent(string path)
    {
        return Components.Contains(Path.GetExtension(path), StringComparer.OrdinalIgnoreCase);
    }
    static bool HasStyles(FileInfo file)
    {
        return file.Length < 2000000 && File.ReadAllText(file.FullName).IndexOf("<style", StringComparison.OrdinalIgnoreCase) >= 0;
    }
    /// <summary>Todo lo que no son estilos, que en un componente tiene que quedar igual.</summary>
    static string Outside(string text) { return StyleContent.Replace(text, "$1$2"); }

    static List<string> Styles(string root)
    {
        // Las hojas van delante: si hay demasiados archivos, se quedan ellas.
        var sheets = new List<string>();
        var components = new List<string>();
        var pending = new Queue<string>();
        pending.Enqueue(root);
        for (int visited = 0; pending.Count > 0 && visited < 4000 && sheets.Count + components.Count < 1000; visited++)
        {
            var folder = new DirectoryInfo(pending.Dequeue());
            try
            {
                foreach (var item in folder.EnumerateFileSystemInfos())
                {
                    if ((item.Attributes & FileAttributes.ReparsePoint) != 0) continue;
                    if ((item.Attributes & FileAttributes.Directory) != 0)
                    {
                        if (!item.Name.StartsWith(".") && !Skipped.Contains(item.Name)) pending.Enqueue(item.FullName);
                    }
                    else
                    {
                        var list = IsStyle(item.Name) ? sheets : IsComponent(item.Name) && HasStyles((FileInfo)item) ? components : null;
                        if (list != null) list.Add(item.FullName.Substring(root.TrimEnd('\\').Length + 1).Replace('\\', '/'));
                    }
                }
            }
            catch (UnauthorizedAccessException) { /* Carpetas sin permiso: se saltan. */ }
            catch (IOException) { /* Ha desaparecido mientras se miraba. */ }
        }
        sheets.AddRange(components);
        return sheets;
    }

    static readonly UTF8Encoding Strict = new UTF8Encoding(false, true);
    async Task<object> Read(Message message)
    {
        string path = Inside(message.Text("folder"), message.Text("path"));
        string name = Path.GetFileName(path).ToLowerInvariant();
        // Los mapas de origen solo se leen: dicen de qué línea de Sass sale cada regla.
        if (!IsStyle(name) && !IsComponent(name) && !name.EndsWith(".css.map") && name != "package.json") throw new IOException("NODRA solo lee los estilos del proyecto.");
        if (new FileInfo(path).Length > 8000000) throw new IOException("El archivo es demasiado grande.");
        return new { text = await Task.Run(() => File.ReadAllText(path, Strict)) };
    }

    /// <summary>
    /// Cambia un archivo de estilos o los estilos de un componente, sin tocar lo demás. La página
    /// dice qué esperaba encontrar: si alguien lo ha cambiado entretanto no se toca. Antes de
    /// escribir se guarda una copia fuera del proyecto.
    /// </summary>
    async Task<object> Write(Message message)
    {
        string relative = message.Text("path"), path = Inside(message.Text("folder"), relative), text = message.Text("text");
        if (!IsStyle(path) && !IsComponent(path) || text == null)
            throw new IOException("NODRA solo cambia estilos.");
        string root = Root(message.Text("folder"));
        string copy = Path.Combine(store.Folder, "Copias", Path.GetFileName(root.TrimEnd('\\')),
            DateTime.Now.ToString("yyyy-MM-dd HH.mm.ss"), relative.Replace('/', '\\'));
        await Task.Run(() =>
        {
            byte[] current = File.ReadAllBytes(path);
            bool mark = current.Length > 2 && current[0] == 0xEF && current[1] == 0xBB && current[2] == 0xBF;
            string now = Strict.GetString(current, mark ? 3 : 0, current.Length - (mark ? 3 : 0));
            if (now != message.Text("expected")) throw new IOException("El archivo ha cambiado fuera de NODRA.");
            if (IsComponent(path) && Outside(now) != Outside(text))
                throw new IOException("En un componente, NODRA solo cambia sus estilos.");
            Directory.CreateDirectory(Path.GetDirectoryName(copy));
            File.WriteAllBytes(copy, current);
            Store.Write(path, text, mark, null);
        });
        return new { copy = copy.Substring(store.Folder.Length + 1) };
    }
}
