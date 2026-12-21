param([int]$EditorProcess,[string]$Destination,[switch]$Manual,[switch]$OpenProject)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
$auto = [Windows.Automation.AutomationElement]
$children = [Windows.Automation.TreeScope]::Children
$descendants = [Windows.Automation.TreeScope]::Descendants
function Find-NodraDialog([int]$Owner,[string]$Caption) {
    $filter = [Windows.Automation.PropertyCondition]::new($auto::ProcessIdProperty,$Owner)
    for ($i=0; $i -lt 50; $i++) {
        $windows = $auto::RootElement.FindAll($children,$filter)
        foreach ($dialog in $windows) {
            if ($dialog.Current.Name -eq $Caption) { return $dialog }
            $nameFilter = [Windows.Automation.PropertyCondition]::new($auto::NameProperty,$Caption)
            $nested = $dialog.FindFirst($children,$nameFilter)
            if ($nested) { return $nested }
        }
        Start-Sleep -Milliseconds 100
    }
    throw "No se encontro el dialogo $Caption"
}
if (!$EditorProcess) {
    # Preview the UI database without executing the MSI installation sequence.
    $installer = New-Object -ComObject WindowsInstaller.Installer
    $db = $installer.OpenDatabase((Resolve-Path 'release/NODRA-v2.8-Windows-x64.msi').Path,0)
    $preview = $db.EnableUIPreview()
    $preview.ViewDialog('Setup')
    try {
        $dialog = Find-NodraDialog $PID 'Instalar NODRA'
        $names = $dialog.FindAll($descendants, [Windows.Automation.Condition]::TrueCondition) | ForEach-Object {$_.Current.Name}
        if ($names -notcontains 'Instalar' -or $names -notcontains 'Cancelar') {throw ($names -join ', ')}
        Write-Output 'OK vista previa de la pantalla inicial del MSI'
    } finally { $preview.ViewDialog('') }
    return
}

$root = (Resolve-Path 'test-results').Path + '\win-'
if (!$Destination.StartsWith($root) -or [IO.Path]::GetFileName($Destination) -notin @('salida.json','manual.json','copia.json') -or ((Test-Path -LiteralPath $Destination) -ne [bool]$OpenProject)) {throw 'Ruta de prueba no valida'}
$title=if($OpenProject){'Abrir proyecto NODRA'}elseif($Manual){'Guardar proyecto NODRA'}else{'Exportar desde NODRA'}
$dialog = Find-NodraDialog $EditorProcess $title
# Use the filename edit of the temporary editor's own SaveFileDialog.
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class NodraTest {
    [DllImport("user32.dll")] public static extern IntPtr GetDlgItem(IntPtr hwnd,int id);
    [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr hwnd,int message,IntPtr wp,IntPtr lp);
    public delegate bool Each(IntPtr handle, IntPtr context);
    [DllImport("user32.dll")] public static extern bool EnumChildWindows(IntPtr parent, Each each, IntPtr context);
    [DllImport("user32.dll",CharSet=CharSet.Unicode)] public static extern int GetClassName(IntPtr hwnd,System.Text.StringBuilder text,int max);
    [DllImport("user32.dll", CharSet=CharSet.Unicode)]
    public static extern IntPtr SendMessage(IntPtr hwnd, int msg, IntPtr param, System.Text.StringBuilder text);
    [DllImport("user32.dll", CharSet=CharSet.Unicode)]
    public static extern IntPtr SendMessage(IntPtr hwnd, int msg, IntPtr param, string text);
    [DllImport("user32.dll", CharSet=CharSet.Unicode)]
    public static extern IntPtr SendMessage(IntPtr hwnd, int msg, IntPtr param, IntPtr last);
    public static string EnterName(IntPtr edit, string path) {
        SendMessage(edit,0xB1,IntPtr.Zero,(IntPtr)(-1));
        SendMessage(edit,0xC2,(IntPtr)1,path);
        if(SendMessage(edit,14,IntPtr.Zero,IntPtr.Zero)==IntPtr.Zero)SendMessage(edit,12,IntPtr.Zero,path);
        var result = new System.Text.StringBuilder(512);
        SendMessage(edit,13,(IntPtr)result.Capacity,result);
        return result.ToString();
    }
    [DllImport("user32.dll")] public static extern int GetDlgCtrlID(IntPtr hwnd);
    [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hwnd);
    [DllImport("user32.dll")] public static extern IntPtr GetParent(IntPtr hwnd);
    [DllImport("user32.dll")] public static extern bool IsWindowEnabled(IntPtr hwnd);
    public static IntPtr Filename(IntPtr parent, bool opening) {
        if (parent == IntPtr.Zero) throw new Exception("No dialog handle");
        IntPtr found = IntPtr.Zero;
        EnumChildWindows(parent, delegate(IntPtr h, IntPtr unused) {
            var name = new System.Text.StringBuilder(256);
            var kind = new System.Text.StringBuilder(256);
            GetClassName(h,kind,256);
            if (kind.ToString() != "Edit" || !IsWindowVisible(h) || !IsWindowEnabled(h)) return true;
            SendMessage(h,13,(IntPtr)name.Capacity,name);
            var container = new System.Text.StringBuilder(256);
            GetClassName(GetParent(h),container,256);
            if (name.ToString().StartsWith("nodra-proyecto") || (opening && container.ToString()=="ComboBox" && GetDlgCtrlID(h)==1148)) { found = h; return false; }
            return true;
        }, IntPtr.Zero);
        return found;
    }
}
'@
# The Windows shell may populate the filename after showing the window.
for ($i=0; $i -lt 60; $i++) {
    $handle = [NodraTest]::Filename([IntPtr]$dialog.Current.NativeWindowHandle,[bool]$OpenProject)
    if ($handle -ne [IntPtr]::Zero) { break }
    Start-Sleep -Milliseconds 100
}
if (!$handle) { throw 'Falta el campo de nombre de archivo' }
if ($OpenProject) { Start-Sleep -Milliseconds 500 }
$actual = [NodraTest]::EnterName($handle,$Destination)
Start-Sleep -Milliseconds 250
if ($actual -ne $Destination) {throw ("Destino incorrecto " + $actual)}
$button = [NodraTest]::GetDlgItem([IntPtr]$dialog.Current.NativeWindowHandle,1)
if (!$button) {throw 'No se encuentra Guardar'}
if (![NodraTest]::PostMessage($button,245,[IntPtr]::Zero,[IntPtr]::Zero)) {throw 'No se pudo pulsar Guardar'}
