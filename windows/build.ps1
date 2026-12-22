$ErrorActionPreference = 'Stop'
# Llamado desde PowerShell 7 (como en GitHub) hereda sus módulos y se queda sin Get-FileHash.
$env:PSModulePath = "$PSHOME\Modules;$env:PSModulePath"
Set-Location (Split-Path $PSScriptRoot -Parent)
$tools = Join-Path $PSScriptRoot '.tools'
$out = Join-Path $PSScriptRoot 'build'
New-Item -ItemType Directory -Force $tools,$out,'release' | Out-Null
Add-Type -AssemblyName System.IO.Compression.FileSystem

function Get-NodraBuildTool($Part, $Uri, $Sha) {
    $archive = Join-Path $tools "$Part.zip"
    if (-not (Test-Path -LiteralPath $archive)) {
        & curl.exe -fsSL --retry 2 -o $archive $Uri
        if ($LASTEXITCODE) { throw "No se pudo descargar $Part" }
    }
    if ((Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash -ne $Sha) {
        throw "La huella de $archive no coincide. Revisa la descarga antes de continuar."
    }
    $dir = Join-Path $tools $Part
    if (-not (Test-Path -LiteralPath $dir)) {
        [IO.Compression.ZipFile]::ExtractToDirectory($archive,$dir)
    }
}
Get-NodraBuildTool 'webview2' 'https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/1.0.4402.50/microsoft.web.webview2.1.0.4402.50.nupkg' 'CE932A5FC2E49A050839434EEC3D31F8FF0B7CB8E2FFCC79CB541B256F4B1F2B'
Get-NodraBuildTool 'wix' 'https://github.com/wixtoolset/wix3/releases/download/wix3141rtm/wix314-binaries.zip' '6AC824E1642D6F7277D0ED7EA09411A508F6116BA6FAE0AA5F2C7DAA2FF43D31'

$release = node scripts/version.mjs | ConvertFrom-Json
$version = $release.version
$compiler = "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
& "$PSScriptRoot\icon.ps1" "$out\NODRA.ico"
Copy-Item "$tools\webview2\lib\net462\Microsoft.Web.WebView2.Core.dll","$tools\webview2\lib\net462\Microsoft.Web.WebView2.WinForms.dll","$tools\webview2\runtimes\win-x64\native\WebView2Loader.dll" -Destination $out
$licenses = @("$tools\webview2\LICENSE.txt","$tools\webview2\NOTICE.txt")
foreach ($module in 'react','react-dom','scheduler','lucide-react','@fontsource-variable/geist','@fontsource-variable/geist-mono','tailwindcss') {
    $licenses += "node_modules/$module/LICENSE"
}
$notices = foreach ($file in $licenses) {
    Split-Path (Split-Path $file -Parent) -Leaf
    Get-Content -Raw -Encoding UTF8 $file
}
$notices | Set-Content -Encoding UTF8 "$out\Licencias.txt"
"[assembly: System.Reflection.AssemblyVersion(""$version.0"")]" | Set-Content -Encoding UTF8 "$out\Version.cs"
# El lector de textos se compila contra las definiciones que ya trae Windows, sin instalar su SDK.
$framework = Split-Path $compiler -Parent
$references = @('System.Web.Extensions.dll',"$framework\System.Runtime.dll","$framework\System.Runtime.WindowsRuntime.dll",
    "$out\Microsoft.Web.WebView2.Core.dll","$out\Microsoft.Web.WebView2.WinForms.dll")
$references += 'Foundation','Globalization','Graphics','Media','Storage' | ForEach-Object { "$env:WINDIR\System32\WinMetadata\Windows.$_.winmd" }
$references = $references | ForEach-Object { "/reference:$_" }
& $compiler /nologo /target:winexe /platform:x64 /optimize+ /codepage:65001 "/out:$out\NODRA.exe" "/win32icon:$out\NODRA.ico" /win32manifest:windows\app.manifest "/resource:$($release.htmlName),editor.html" $references "$out\Version.cs" windows\*.cs
if ($LASTEXITCODE) { throw 'Fallo al compilar NODRA.exe' }

& "$tools\wix\candle.exe" -nologo "-dVersion=$version" -out "$out\Setup.wixobj" windows\Setup.wxs
if ($LASTEXITCODE) { throw 'Fallo al compilar el instalador' }
$msi = "release\$($release.msiName)"
& "$tools\wix\light.exe" -nologo -ext "$tools\wix\WixUIExtension.dll" -cultures:es-es -spdb -out $msi "$out\Setup.wixobj"
if ($LASTEXITCODE) { throw 'Fallo al empaquetar el instalador' }
Get-FileHash $msi -Algorithm SHA256 | Format-List Path,Hash

