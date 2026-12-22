using System;
using System.Collections.Generic;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

[assembly: AssemblyTitle("NODRA")]
[assembly: AssemblyProduct("NODRA")]
[assembly: AssemblyCompany("NODRA")]
[assembly: AssemblyDescription("Editor visual de interfaces")]

/// <summary>La ventana del programa: muestra el editor, que viaja dentro del propio ejecutable.</summary>
internal sealed class Nodra : Form
{
    // Dirección reservada que solo existe dentro del programa. No cambia entre versiones,
    // así que los proyectos guardados en este equipo siguen estando después de actualizar.
    const string Home = "https://nodra.invalid/index.html";
    const string Policy = "default-src 'none'; script-src 'unsafe-inline' blob:; style-src 'unsafe-inline'; " +
        "font-src data:; img-src data: blob:; worker-src blob:; connect-src blob: data:; base-uri 'none'; form-action 'none'";
    static readonly string[] Exports = { ".nodra", ".json", ".png", ".svg", ".txt", ".tsx", ".html", ".zip" };

    readonly WebView2 view = new WebView2();
    readonly Store store = new Store();
    Bridge bridge;
    Files files;
    WebProject project;
    bool loaded, asked, answered, approved;
    int downloads;
    /// <summary>Marca la ventana para que otra copia del programa la encuentre.</summary>
    readonly string instance;
    /// <summary>Proyectos que Windows pide abrir. Esperan a que la página diga que está lista.</summary>
    readonly Queue<string> incoming = new Queue<string>();
    bool ready, delivering;

    [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr handle);
    [DllImport("user32.dll")] static extern bool ShowWindowAsync(IntPtr handle, int command);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr handle);

    // Para que la segunda copia del programa pase a la primera el archivo elegido.
    const int WM_COPYDATA = 0x004A, ProjectPath = 0x4E4F4441;
    delegate bool EachWindow(IntPtr handle, IntPtr context);
    [StructLayout(LayoutKind.Sequential)]
    struct CopyData { public IntPtr Kind; public int Length; public IntPtr Data; }
    [DllImport("user32.dll")] static extern bool EnumWindows(EachWindow each, IntPtr context);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern bool SetProp(IntPtr handle, string name, IntPtr value);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr GetProp(IntPtr handle, string name);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr RemoveProp(IntPtr handle, string name);
    [DllImport("user32.dll")] static extern IntPtr SendMessageTimeout(IntPtr handle, int message, IntPtr a, ref CopyData data, uint flags, uint timeout, out IntPtr result);

    [STAThread]
    static void Main(string[] args)
    {
        Log.Open(Store.DataFolder());
        WatchFailures();
        var chosen = args.Select(Files.Project).Where(path => path != null).ToArray();
        bool first;
        // Una sola ventana por persona. Con otro perfil (las pruebas) puede haber otra a la vez.
        string instance = @"Local\NODRA.Editor.80EDA772";
        string profile = Environment.GetEnvironmentVariable("WEBVIEW2_USER_DATA_FOLDER");
        if (!String.IsNullOrWhiteSpace(profile))
            instance += "." + Path.GetFullPath(profile).TrimEnd('\\').ToUpperInvariant().GetHashCode().ToString("X8");
        using (var single = new Mutex(true, instance, out first))
        {
            if (!first) { HandOver(instance, chosen); return; }
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            using (var window = new Nodra(instance, chosen)) Application.Run(window);
        }
    }
    /// <summary>Lo que nadie atrapa queda apuntado antes de que se pierda.</summary>
    static void WatchFailures()
    {
        bool told = false;
        Application.SetUnhandledExceptionMode(UnhandledExceptionMode.CatchException);
        Application.ThreadException += (s, e) =>
        {
            Log.Failure("programa", e.Exception);
            // Un solo aviso: si algo falla una y otra vez, no se repite.
            if (told) return;
            told = true;
            MessageBox.Show("Algo ha fallado en NODRA. Si no responde bien, ciérrala y vuelve a abrirla: los cambios sin guardar se recuperan.",
                "NODRA", MessageBoxButtons.OK, MessageBoxIcon.Warning);
        };
        AppDomain.CurrentDomain.UnhandledException += (s, e) =>
        {
            var ex = e.ExceptionObject as Exception;
            if (ex != null) Log.Failure("programa", ex);
        };
        TaskScheduler.UnobservedTaskException += (s, e) => Log.Failure("programa", e.Exception);
    }

    /// <summary>Ya hay una ventana: se trae delante y se le pasan los archivos elegidos.</summary>
    static void HandOver(string instance, string[] paths)
    {
        IntPtr window = IntPtr.Zero;
        // La otra copia puede estar arrancando todavía: se espera un poco a que tenga ventana.
        for (int tries = 0; tries < 100 && window == IntPtr.Zero; tries++)
        {
            if (tries > 0) Thread.Sleep(100);
            EnumWindows((handle, context) =>
            {
                if (GetProp(handle, instance) == IntPtr.Zero) return true;
                window = handle;
                return false;
            }, IntPtr.Zero);
        }
        if (window == IntPtr.Zero) return;
        if (IsIconic(window)) ShowWindowAsync(window, 9);
        SetForegroundWindow(window);
        foreach (var path in paths)
        {
            var data = new CopyData { Kind = (IntPtr)ProjectPath, Length = path.Length * 2, Data = Marshal.StringToHGlobalUni(path) };
            try { IntPtr result; SendMessageTimeout(window, WM_COPYDATA, IntPtr.Zero, ref data, 2, 5000, out result); }
            finally { Marshal.FreeHGlobal(data.Data); }
        }
    }

    Nodra(string instance, string[] paths)
    {
        this.instance = instance;
        foreach (var path in paths) incoming.Enqueue(path);
        Text = "NODRA";
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        BackColor = Color.FromArgb(14, 15, 18);
        MinimumSize = new Size(800, 540);
        PlaceWindow();
        view.Dock = DockStyle.Fill;
        view.DefaultBackgroundColor = BackColor;
        Controls.Add(view);
        Shown += Start;
        Resize += (s, e) => { Rest(view, WindowState == FormWindowState.Minimized); if (project != null) project.Rest(); };
        FormClosing += AskToClose;
    }

    protected override void OnHandleCreated(EventArgs e)
    {
        base.OnHandleCreated(e);
        SetProp(Handle, instance, (IntPtr)1);
    }
    protected override void OnHandleDestroyed(EventArgs e)
    {
        RemoveProp(Handle, instance);
        base.OnHandleDestroyed(e);
    }
    protected override void WndProc(ref System.Windows.Forms.Message message)
    {
        if (message.Msg == WM_COPYDATA)
        {
            var data = (CopyData)Marshal.PtrToStructure(message.LParam, typeof(CopyData));
            if (data.Kind == (IntPtr)ProjectPath && data.Length > 0 && data.Length < 65536)
            {
                // Se copia y se contesta ya: quien lo envía está esperando.
                string path = Files.Project(Marshal.PtrToStringUni(data.Data, data.Length / 2));
                message.Result = (IntPtr)1;
                if (path != null) BeginInvoke(new Action(() => { incoming.Enqueue(path); Deliver(); }));
                return;
            }
        }
        base.WndProc(ref message);
    }

    /// <summary>Lleva a la página, de uno en uno, los proyectos que han ido llegando.</summary>
    async void Deliver()
    {
        if (delivering) return;
        delivering = true;
        while (ready && incoming.Count > 0)
        {
            string path = incoming.Dequeue();
            try { bridge.Send("open-file", await files.Read(path)); }
            catch (Exception ex) { bridge.Send("open-file", new { name = Path.GetFileName(path), error = Bridge.Explain(ex) }); }
        }
        delivering = false;
    }

    /// <summary>Deja la ventana donde estaba la última vez, si esa pantalla sigue conectada.</summary>
    void PlaceWindow()
    {
        StartPosition = FormStartPosition.CenterScreen;
        Size = new Size(1260, 800);
        WindowState = FormWindowState.Maximized;
        var saved = store.Window.Split(' ');
        int[] n = saved.Take(4).Select(text => { int value; return Int32.TryParse(text, out value) ? value : 0; }).ToArray();
        if (saved.Length != 5) return;
        var bounds = new Rectangle(n[0], n[1], n[2], n[3]);
        var title = new Rectangle(bounds.X + 40, bounds.Y, Math.Max(1, bounds.Width - 80), 32);
        if (Screen.AllScreens.Any(screen => screen.WorkingArea.IntersectsWith(title)))
        {
            StartPosition = FormStartPosition.Manual;
            Bounds = bounds;
        }
        WindowState = saved[4] == "ventana" ? FormWindowState.Normal : FormWindowState.Maximized;
    }
    void RememberWindow()
    {
        var bounds = WindowState == FormWindowState.Normal ? Bounds : RestoreBounds;
        if (bounds.Width < MinimumSize.Width) return;
        store.SaveWindow(String.Join(" ", bounds.X, bounds.Y, bounds.Width, bounds.Height,
            WindowState == FormWindowState.Normal ? "ventana" : "completa"));
    }

    async void Start(object sender, EventArgs args)
    {
        try
        {
            var environment = await CoreWebView2Environment.CreateAsync(null, Path.Combine(store.Folder, "Perfil"));
            if (IsDisposed) return;
            await view.EnsureCoreWebView2Async(environment);
            if (IsDisposed) return;
            var web = view.CoreWebView2;
            web.Settings.AreBrowserAcceleratorKeysEnabled = false;
            web.Settings.IsZoomControlEnabled = false;
            web.Settings.IsStatusBarEnabled = false;
            web.Settings.AreDevToolsEnabled = false;
            web.Settings.AreHostObjectsAllowed = false;
            web.Settings.IsGeneralAutofillEnabled = false;
            web.Settings.IsPasswordAutosaveEnabled = false;
            web.Settings.IsSwipeNavigationEnabled = false;
            web.NewWindowRequested += (s, e) => { e.Handled = true; };
            web.NavigationStarting += (s, e) => { e.Cancel = e.Uri != Home; if (!e.Cancel) ready = false; };
            web.DocumentTitleChanged += (s, e) => { Text = web.DocumentTitle; };
            web.DownloadStarting += Export;
            web.ProcessFailed += Restart;
            web.AddWebResourceRequestedFilter("https://nodra.invalid/*", CoreWebView2WebResourceContext.All,
                                              CoreWebView2WebResourceRequestSourceKinds.All);
            web.WebResourceRequested += (s, e) =>
            {
                e.Response = e.Request.Uri == Home
                    ? environment.CreateWebResourceResponse(
                        Assembly.GetExecutingAssembly().GetManifestResourceStream("editor.html"), 200, "OK",
                        "Content-Type: text/html; charset=utf-8\r\nCache-Control: no-store\r\nContent-Security-Policy: " + Policy)
                    : environment.CreateWebResourceResponse(null, 404, "Not Found", "");
            };
            web.NavigationCompleted += (s, e) =>
            {
                if (e.IsSuccess) { loaded = true; view.Focus(); }
                else if (e.WebErrorStatus != CoreWebView2WebErrorStatus.OperationCanceled)
                    Failure("No se pudo abrir el editor. " + e.WebErrorStatus);
            };

            bridge = new Bridge(web, Home);
            bridge.On("close", Answer);
            bridge.On("read-text", Reader.Read);
            bridge.On("log", message =>
            {
                Log.Write("editor", message.Text("text"));
                return Task.FromResult<object>(null);
            });
            bridge.On("help-data", message => Task.FromResult<object>(new { text = Log.Report(environment.BrowserVersionString) }));
            files = new Files(this, store, bridge);
            // La página avisa cuando ya puede recibir archivos, también si se ha vuelto a cargar.
            bridge.On("ready", message =>
            {
                ready = true;
                BeginInvoke(new Action(Deliver));
                return Task.FromResult<object>(null);
            });
            project = new WebProject(this, store, bridge, view, environment);
            web.Navigate(Home);
        }
        catch (WebView2RuntimeNotFoundException)
        {
            Failure("Falta Microsoft Edge WebView2 Runtime. Instala la versión Evergreen de Microsoft e inténtalo de nuevo.");
        }
        catch (Exception ex) { Failure("No se pudo iniciar el editor.\n" + ex.Message); }
    }

    /// <summary>
    /// Una vista que no se ve devuelve a Windows la memoria que le sobra y la recupera al volver.
    /// Es solo una ayuda: si este WebView2 no sabe hacerlo, todo sigue igual.
    /// </summary>
    public static void Rest(WebView2 view, bool resting)
    {
        var level = resting ? CoreWebView2MemoryUsageTargetLevel.Low : CoreWebView2MemoryUsageTargetLevel.Normal;
        try
        {
            var web = view.CoreWebView2;
            if (web != null && web.MemoryUsageTargetLevel != level) web.MemoryUsageTargetLevel = level;
        }
        catch (Exception) { }
    }
    void Failure(string message)
    {
        Log.Write("programa", message);
        if (IsDisposed) return;
        MessageBox.Show(this, message, "NODRA", MessageBoxButtons.OK, MessageBoxIcon.Error);
        approved = true;
        Close();
    }
    /// <summary>Si el editor se bloquea se vuelve a abrir solo: los cambios se recuperan del borrador.</summary>
    void Restart(object sender, CoreWebView2ProcessFailedEventArgs e)
    {
        if (approved) return;
        ready = false;
        Log.Write("vista", e.ProcessFailedKind + " " + e.Reason + " código " + e.ExitCode);
        if (e.ProcessFailedKind == CoreWebView2ProcessFailedKind.RenderProcessExited)
            BeginInvoke(new Action(() => { project.Close(); view.CoreWebView2.Navigate(Home); }));
        // Sin el motor no hay dónde volver a abrirlo.
        else if (e.ProcessFailedKind == CoreWebView2ProcessFailedKind.BrowserProcessExited)
            BeginInvoke(new Action(() => Failure("El editor se ha cerrado por un fallo. Vuelve a abrir NODRA: los cambios sin guardar se recuperan solos.")));
    }

    /* ----------------------------------------------------------- Exportar --- */

    void Export(object sender, CoreWebView2DownloadStartingEventArgs e)
    {
        // Salir del aviso del navegador antes de abrir una ventana de Windows.
        var wait = e.GetDeferral();
        e.Handled = true;
        BeginInvoke(new Action(() =>
        {
            try { e.Cancel = !ChooseFolder(e); }
            catch (Exception ex) { e.Cancel = true; MessageBox.Show(this, ex.Message, "NODRA"); }
            finally { wait.Complete(); }
        }));
    }
    bool ChooseFolder(CoreWebView2DownloadStartingEventArgs e)
    {
        string name = Path.GetFileName(e.ResultFilePath), kind = Path.GetExtension(name).ToLowerInvariant();
        if (!Exports.Contains(kind)) return false;
        using (var dialog = new SaveFileDialog
        {
            Title = "Exportar desde NODRA", FileName = name, DefaultExt = kind.Substring(1),
            Filter = "Archivo " + kind.Substring(1).ToUpperInvariant() + "|*" + kind,
            RestoreDirectory = true, OverwritePrompt = true
        })
        {
            if (dialog.ShowDialog(this) != DialogResult.OK) return false;
            e.ResultFilePath = dialog.FileName;
        }
        var item = e.DownloadOperation;
        downloads++;
        EventHandler<object> changed = null;
        changed = (s, a) =>
        {
            if (item.State == CoreWebView2DownloadState.InProgress) return;
            item.StateChanged -= changed;
            downloads--;
            if (!IsDisposed && item.State == CoreWebView2DownloadState.Interrupted)
                BeginInvoke(new Action(() => MessageBox.Show(this, "No se pudo guardar el archivo. Prueba otra ubicación.", "NODRA")));
        };
        item.StateChanged += changed;
        return true;
    }

    /* ------------------------------------------------------------- Cerrar --- */

    async void AskToClose(object sender, FormClosingEventArgs e)
    {
        RememberWindow();
        if (approved || !loaded || e.CloseReason == CloseReason.WindowsShutDown) return;
        e.Cancel = true;
        // Mientras llega la primera respuesta no hace falta insistir. Después, cada X vuelve a pedirlo.
        if (asked && !answered) return;
        asked = true;
        answered = false;
        // El editor pregunta qué hacer con lo que no se ha guardado y contesta en «Answer».
        bridge.Send("close");
        for (int i = 0; i < 40 && !answered; i++) await Task.Delay(100);
        if (answered || IsDisposed) return;
        asked = false;
        if (Confirm("NODRA no responde. Si la cierras ahora puedes perder los últimos cambios. ¿Quieres cerrarla?")) Finish();
    }
    Task<object> Answer(Message message)
    {
        answered = true;
        string answer = message.Text("answer");
        if (answer != "wait") asked = false;
        if (answer == "yes" && (downloads == 0 || Confirm("Todavía se está guardando un archivo. ¿Quieres cerrar de todos modos?")))
            BeginInvoke(new Action(Finish));
        return Task.FromResult<object>(null);
    }
    bool Confirm(string question)
    {
        return MessageBox.Show(this, question, "NODRA", MessageBoxButtons.YesNo, MessageBoxIcon.Warning,
            MessageBoxDefaultButton.Button2) == DialogResult.Yes;
    }
    void Finish()
    {
        approved = true;
        project.Close();
        Close();
    }
}
