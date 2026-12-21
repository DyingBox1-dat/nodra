using System;
using System.Drawing;
using System.IO;
using System.Collections.Generic;
using System.Web.Script.Serialization;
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

internal sealed class Nodra : Form
{
    // Reserved origin served exclusively from the executable, stable across upgrades.
    const string Home = "https://nodra.invalid/index.html";
    const string Policy = "default-src 'none'; script-src 'unsafe-inline' blob:; style-src 'unsafe-inline'; " +
        "font-src data:; img-src data: blob:; worker-src blob:; connect-src blob: data:; base-uri 'none'; form-action 'none'";
    readonly WebView2 view = new WebView2();
    bool loaded, closing, approved;
    int downloads;

    [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr handle);
    [DllImport("user32.dll")] static extern bool ShowWindowAsync(IntPtr handle, int command);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr handle);

    [STAThread]
    static void Main()
    {
        bool first;
        // Keep the installed editor's singleton, but allow independent WebView2
        // profiles (including MSI smoke tests) to run without disturbing it.
        string instance = @"Local\NODRA.Editor.80EDA772";
        string profile = Environment.GetEnvironmentVariable("WEBVIEW2_USER_DATA_FOLDER");
        if (!String.IsNullOrWhiteSpace(profile))
            instance += "." + Path.GetFullPath(profile).TrimEnd('\\').ToUpperInvariant().GetHashCode().ToString("X8");
        using (var single = new Mutex(true, instance, out first))
        {
            if (!first)
            {
                var self = System.Diagnostics.Process.GetCurrentProcess();
                foreach (var other in System.Diagnostics.Process.GetProcessesByName(self.ProcessName))
                {
                    if (other.Id == self.Id || other.SessionId != self.SessionId) continue;
                    var handle = other.MainWindowHandle;
                    if (handle == IntPtr.Zero) continue;
                    if (IsIconic(handle)) ShowWindowAsync(handle, 9);
                    SetForegroundWindow(handle);
                    break;
                }
                return;
            }
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            using (var window = new Nodra()) Application.Run(window);
        }
    }

    Nodra()
    {
        Text = "NODRA";
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        BackColor = Color.FromArgb(14, 15, 18);
        MinimumSize = new Size(800, 540);
        StartPosition = FormStartPosition.CenterScreen;
        Size = new Size(1260, 800);
        WindowState = FormWindowState.Maximized;
        view.Dock = DockStyle.Fill;
        view.DefaultBackgroundColor = BackColor;
        Controls.Add(view);
        Shown += Start;
        FormClosing += CheckSaved;
    }

    async void Start(object sender, EventArgs args)
    {
        try
        {
            var profile = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                                       "NODRA", "Perfil");
            var env = await CoreWebView2Environment.CreateAsync(null, profile);
            if (IsDisposed) return;
            await view.EnsureCoreWebView2Async(env);
            if (IsDisposed) return;
            var web = view.CoreWebView2;
            web.Settings.AreBrowserAcceleratorKeysEnabled = false;
            web.Settings.IsZoomControlEnabled = false;
            web.Settings.IsStatusBarEnabled = false;
            web.Settings.AreDevToolsEnabled = false;
            web.Settings.AreHostObjectsAllowed = false;
            web.Settings.IsWebMessageEnabled = true;
            web.WebMessageReceived += ProjectRequest;
            web.Settings.IsGeneralAutofillEnabled = false;
            web.Settings.IsPasswordAutosaveEnabled = false;
            web.Settings.IsSwipeNavigationEnabled = false;
            web.NewWindowRequested += (s, e) => { e.Handled = true; };
            web.NavigationStarting += (s, e) => { e.Cancel = e.Uri != Home; };
            web.DocumentTitleChanged += (s, e) => { Text = web.DocumentTitle; };
            web.DownloadStarting += Export;
            web.AddWebResourceRequestedFilter("https://nodra.invalid/*", CoreWebView2WebResourceContext.All,
                                              CoreWebView2WebResourceRequestSourceKinds.All);
            web.WebResourceRequested += (s, e) => {
                if (e.Request.Uri == Home)
                    e.Response = env.CreateWebResourceResponse(
                        Assembly.GetExecutingAssembly().GetManifestResourceStream("editor.html"), 200, "OK",
                        "Content-Type: text/html; charset=utf-8\r\nCache-Control: no-store\r\nContent-Security-Policy: " + Policy);
                else e.Response = env.CreateWebResourceResponse(null, 404, "Not Found", "");
            };
            web.NavigationCompleted += (s, e) => {
                if (e.IsSuccess) { loaded = true; view.Focus(); }
                else if (e.WebErrorStatus != CoreWebView2WebErrorStatus.OperationCanceled)
                    Failure("No se pudo abrir el editor. " + e.WebErrorStatus);
            };
            web.Navigate(Home);
        }
        catch (WebView2RuntimeNotFoundException)
        {
            Failure("Falta Microsoft Edge WebView2 Runtime. Instala la versión Evergreen de Microsoft e inténtalo de nuevo.");
        }
        catch (Exception ex) { Failure("No se pudo iniciar el editor.\n" + ex.Message); }
    }

    void Failure(string message)
    {
        if (IsDisposed) return;
        MessageBox.Show(this, message, "NODRA", MessageBoxButtons.OK, MessageBoxIcon.Error);
        approved = true;
        Close();
    }

    // Only the native dialogs grant a tab access to a file. No path is
    // accepted from project data, the page or a previous session.
    readonly Dictionary<string,string> files = new Dictionary<string,string>();
    readonly JavaScriptSerializer json = new JavaScriptSerializer { MaxJsonLength = Int32.MaxValue };
    bool fileBusy;
    void ProjectRequest(object sender, CoreWebView2WebMessageReceivedEventArgs e)
    {
        if (e.Source != Home) return;
        var request = json.Deserialize<Dictionary<string,string>>(e.WebMessageAsJson);
        string id, action, text;
        if(!request.TryGetValue("id",out id) || !request.TryGetValue("action",out action)
            || !request.TryGetValue("text",out text) || String.IsNullOrEmpty(id)) return;
        if(fileBusy) { view.CoreWebView2.PostWebMessageAsJson(json.Serialize(new {id, cancelled=true})); return; }
        fileBusy=true;
        BeginInvoke(new Action(async () => {
            object response = new {id, cancelled=true};
            try {
                string path;
                if(action=="open") {
                    using(var dialog=new OpenFileDialog {Title="Abrir proyecto NODRA",Filter="Proyecto NODRA|*.json",RestoreDirectory=true}){
                        if(dialog.ShowDialog(this)!=DialogResult.OK) return;
                        path=dialog.FileName;
                    }
                    if(!String.Equals(Path.GetExtension(path),".json",StringComparison.OrdinalIgnoreCase))
                        throw new IOException("Elige un proyecto JSON.");
                    string content = await Task.Run(()=>File.ReadAllText(path));
                    files[id]=path;
                    response=new {id,text=content,name=Path.GetFileName(path)};
                } else if(action=="save" || action=="saveAs") {
                    if(action=="saveAs" || !files.TryGetValue(id,out path)){
                        using(var dialog=new SaveFileDialog {Title="Guardar proyecto NODRA",FileName="nodra-proyecto.json",DefaultExt="json",Filter="Proyecto NODRA|*.json",RestoreDirectory=true,OverwritePrompt=true}){
                            if(dialog.ShowDialog(this)!=DialogResult.OK)return;
                            path=dialog.FileName;
                        }
                    }
                    if(!String.Equals(Path.GetExtension(path),".json",StringComparison.OrdinalIgnoreCase))
                        throw new IOException("El proyecto debe guardarse con extensión .json.");
                    await Task.Run(()=>WriteProject(path,text));
                    files[id]=path;
                    response=new {id,name=Path.GetFileName(path)};
                }
            } catch(Exception ex){ response=new {id,error=ex.Message}; }
            finally {
                fileBusy=false;
                if(!IsDisposed)view.CoreWebView2.PostWebMessageAsJson(json.Serialize(response));
            }
        }));
    }

    static void WriteProject(string path,string text)
    {
        var temp=Path.Combine(Path.GetDirectoryName(path),".nodra-"+Guid.NewGuid().ToString("N")+".tmp");
        using(var stream=new FileStream(temp,FileMode.CreateNew,FileAccess.Write,FileShare.None)){
            try{
                byte[] bytes=new System.Text.UTF8Encoding(false,true).GetBytes(text);
                stream.Write(bytes,0,bytes.Length);
                stream.Flush(true);
            } catch {stream.Close(); File.Delete(temp); throw;}
        }
        try {
            if(File.Exists(path))File.Replace(temp,path,path+".nodra.bak");
            else File.Move(temp,path);
        } finally {if(File.Exists(temp))File.Delete(temp);}
    }

    void Export(object sender, CoreWebView2DownloadStartingEventArgs e)
    {
        // Leave the WebView callback before showing a modal dialog.
        var wait = e.GetDeferral();
        e.Handled = true;
        BeginInvoke(new Action(() => {
            try
            {
                string name = Path.GetFileName(e.ResultFilePath);
                string ext = Path.GetExtension(name).ToLowerInvariant();
                if (Array.IndexOf(new[] { ".json", ".png", ".svg", ".txt", ".tsx" }, ext) < 0)
                {
                    e.Cancel = true;
                    return;
                }
                using (var dialog = new SaveFileDialog {
                    Title = "Exportar desde NODRA", FileName = name, DefaultExt = ext.Substring(1),
                    Filter = "Archivo " + ext.Substring(1).ToUpperInvariant() + "|*" + ext,
                    RestoreDirectory = true, OverwritePrompt = true
                })
                {
                    if (dialog.ShowDialog(this) != DialogResult.OK) { e.Cancel = true; return; }
                    e.ResultFilePath = dialog.FileName;
                }
                var item = e.DownloadOperation;
                downloads++;
                EventHandler<object> changed = null;
                changed = (s, a) => {
                    if (item.State == CoreWebView2DownloadState.InProgress) return;
                    item.StateChanged -= changed;
                    downloads--;
                    if (!IsDisposed && item.State == CoreWebView2DownloadState.Interrupted)
                        BeginInvoke(new Action(() => MessageBox.Show(this,
                            "No se pudo guardar el archivo. Prueba otra ubicación.", "NODRA")));
                };
                item.StateChanged += changed;
            }
            catch (Exception ex) { e.Cancel = true; MessageBox.Show(this, ex.Message, "NODRA"); }
            finally { wait.Complete(); }
        }));
    }

    async void CheckSaved(object sender, FormClosingEventArgs e)
    {
        if (approved || !loaded || e.CloseReason == CloseReason.WindowsShutDown) return;
        e.Cancel = true;
        if (closing || fileBusy) return;
        closing = true;
        await Task.Yield();
        bool saved = false;
        try
        {
            // Commit the active inspector/text field before checking IndexedDB.
            await view.CoreWebView2.ExecuteScriptAsync("document.activeElement?.blur()");
            view.Enabled = false;
            for (int i = 0; i < 50; i++)
            {
                await Task.Delay(80);
                var state = await view.CoreWebView2.ExecuteScriptAsync(
                    "document.querySelector('[data-save-state]')?.dataset.saveState");
                if (state == "\"saved\"" && downloads == 0) { saved = true; break; }
                if (state == "\"error\"" || state == "\"dirty\"") break;
            }
        }
        catch (Exception) { /* A stopped renderer cannot confirm persistence. */ }
        if (IsDisposed) return;
        view.Enabled = true;
        approved = saved || MessageBox.Show(this,
            "Hay cambios o exportaciones sin confirmar. ¿Quieres cerrar de todos modos?",
            "NODRA", MessageBoxButtons.YesNo, MessageBoxIcon.Warning, MessageBoxDefaultButton.Button2) == DialogResult.Yes;
        closing = false;
        if (approved && !saved) {
            try { await view.CoreWebView2.ExecuteScriptAsync("window.dispatchEvent(new Event('nodra-discard'))"); }
            catch(Exception) {}
        }
        if (approved) Close();
        else view.Focus();
    }
}
