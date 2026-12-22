# Enseña la primera pantalla del instalador sin instalar nada y comprueba sus botones.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
$auto = [Windows.Automation.AutomationElement]
$msi = (Resolve-Path "release/$((node scripts/version.mjs | ConvertFrom-Json).msiName)").Path
$preview = (New-Object -ComObject WindowsInstaller.Installer).OpenDatabase($msi, 0).EnableUIPreview()
$preview.ViewDialog('Setup')
try {
    $title = [Windows.Automation.PropertyCondition]::new($auto::NameProperty, 'Instalar NODRA')
    # La primera vez tarda más: el antivirus revisa el instalador recién hecho.
    for ($i = 0; $i -lt 250 -and !$dialog; $i++) {
        $dialog = $auto::RootElement.FindFirst([Windows.Automation.TreeScope]::Children, $title)
        Start-Sleep -Milliseconds 100
    }
    if (!$dialog) { throw 'No aparece la pantalla del instalador' }
    $names = $dialog.FindAll([Windows.Automation.TreeScope]::Descendants, [Windows.Automation.Condition]::TrueCondition) | ForEach-Object { $_.Current.Name }
    foreach ($button in 'Instalar', 'Cancelar') { if ($names -notcontains $button) { throw "Falta $button" } }
    'OK primera pantalla del instalador'
} finally { $preview.ViewDialog('') }
