# Escribe una ruta en la ventana de abrir o guardar que ha mostrado NODRA y la acepta.
# Sin ruta, acepta el aviso que esté a la vista y escribe lo que decía.
param([int]$Process, [string]$Title = 'NODRA', [string]$Path)
$ErrorActionPreference = 'Stop'
if ($Path -and !$Path.StartsWith((Resolve-Path 'test-results').Path + '\win-')) { throw 'Solo se puede escribir en la carpeta de pruebas' }

Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using System.Text;
public static class Dialog {
    delegate bool Each(IntPtr handle, IntPtr context);
    [DllImport("user32.dll")] static extern bool EnumWindows(Each each, IntPtr context);
    [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr parent, Each each, IntPtr context);
    [DllImport("user32.dll")] static extern int GetWindowThreadProcessId(IntPtr handle, out int process);
    [DllImport("user32.dll")] static extern int GetDlgCtrlID(IntPtr handle);
    [DllImport("user32.dll")] static extern IntPtr GetDlgItem(IntPtr handle, int id);
    [DllImport("user32.dll")] static extern IntPtr GetParent(IntPtr handle);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr handle);
    [DllImport("user32.dll")] static extern bool PostMessage(IntPtr handle, int message, IntPtr a, IntPtr b);
    [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern int GetClassName(IntPtr handle, StringBuilder text, int size);
    [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern IntPtr SendMessage(IntPtr handle, int message, IntPtr a, StringBuilder text);
    [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern IntPtr SendMessage(IntPtr handle, int message, IntPtr a, string text);
    static string Class(IntPtr handle) { var text = new StringBuilder(256); GetClassName(handle, text, 256); return text.ToString(); }
    public static string Text(IntPtr handle) { var text = new StringBuilder(1024); SendMessage(handle, 13, (IntPtr)text.Capacity, text); return text.ToString(); }
    public static IntPtr Find(int process, string title) {
        IntPtr found = IntPtr.Zero;
        EnumWindows((handle, _) => {
            int owner;
            GetWindowThreadProcessId(handle, out owner);
            if (owner == process && IsWindowVisible(handle) && Class(handle) == "#32770" && Text(handle) == title) found = handle;
            return found == IntPtr.Zero;
        }, IntPtr.Zero);
        return found;
    }
    // El campo del nombre es 1001 al guardar, 1148 al abrir y 1152 al elegir una carpeta.
    public static IntPtr NameField(IntPtr dialog) {
        IntPtr found = IntPtr.Zero;
        EnumChildWindows(dialog, (handle, _) => {
            int id = GetDlgCtrlID(handle);
            if (Class(handle) == "Edit" && IsWindowVisible(handle) && (id == 1152 || ((id == 1001 || id == 1148) && Class(GetParent(handle)) == "ComboBox"))) found = handle;
            return found == IntPtr.Zero;
        }, IntPtr.Zero);
        return found;
    }
    public static string Message(IntPtr dialog) { return Text(GetDlgItem(dialog, 0xFFFF)); }
    // Un aviso con un solo botón se cierra igual con él que con la X.
    public static void Dismiss(IntPtr dialog) { PostMessage(dialog, 16, IntPtr.Zero, IntPtr.Zero); }
    public static void Write(IntPtr field, string text) { SendMessage(field, 12, IntPtr.Zero, text); }
    public static void Accept(IntPtr dialog) { PostMessage(GetDlgItem(dialog, 1), 245, IntPtr.Zero, IntPtr.Zero); }
}
'@
function Wait-Handle($Find, $Missing) {
    for ($i = 0; $i -lt 80; $i++) {
        $handle = & $Find
        if ($handle -ne [IntPtr]::Zero) { return $handle }
        Start-Sleep -Milliseconds 100
    }
    throw $Missing
}
$dialog = Wait-Handle { [Dialog]::Find($Process, $Title) } "No aparece la ventana $Title"
if (!$Path) {
    [Dialog]::Message($dialog)
    [Dialog]::Dismiss($dialog)
    return
}
$field = Wait-Handle { [Dialog]::NameField($dialog) } 'No aparece el campo del nombre'
# La ventana puede volver a escribir su propuesta mientras termina de cargar.
for ($i = 0; $i -lt 20 -and [Dialog]::Text($field) -ne $Path; $i++) {
    [Dialog]::Write($field, $Path)
    Start-Sleep -Milliseconds 200
}
if ([Dialog]::Text($field) -ne $Path) { throw 'No se pudo escribir la ruta' }
[Dialog]::Accept($dialog)
