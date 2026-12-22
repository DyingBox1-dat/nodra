# Lee con el OCR de Windows los PNG de una carpeta y guarda en lecturas.json cada
# linea con sus palabras y su sitio, en pixeles de la imagen original.
# Ampliar la imagen antes de leerla mejora mucho las letras de 11 a 14 px.
param([Parameter(Mandatory)][string]$Folder, [double]$Scale = 2, [string]$Language = 'es-ES')
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Storage.StorageFile, Windows.Storage, ContentType = WindowsRuntime]
$null = [Windows.Media.Ocr.OcrEngine, Windows.Foundation, ContentType = WindowsRuntime]
$null = [Windows.Graphics.Imaging.BitmapDecoder, Windows.Foundation, ContentType = WindowsRuntime]
$null = [Windows.Globalization.Language, Windows.Foundation, ContentType = WindowsRuntime]
$asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and
    $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
  })[0]
function Wait-Operation($operation, [type]$type) {
  $task = $asTask.MakeGenericMethod($type).Invoke($null, @($operation))
  $task.Wait()
  $task.Result
}
$engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage([Windows.Globalization.Language]::new($Language))
if (-not $engine) { throw "Windows no tiene instalado el lector de textos en $Language." }
$out = [ordered]@{}
Get-ChildItem $Folder -Filter '*.png' | Sort-Object Name | ForEach-Object {
  $file = Wait-Operation ([Windows.Storage.StorageFile]::GetFileFromPathAsync($_.FullName)) ([Windows.Storage.StorageFile])
  $stream = Wait-Operation ($file.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])
  $decoder = Wait-Operation ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
  # El lector no admite imagenes de mas de 10 000 px, y las muy pequenas las lee mal.
  $k = [Math]::Min($Scale, [Windows.Media.Ocr.OcrEngine]::MaxImageDimension / [Math]::Max($decoder.PixelWidth, $decoder.PixelHeight))
  $transform = [Windows.Graphics.Imaging.BitmapTransform]::new()
  $transform.ScaledWidth = [Math]::Round($decoder.PixelWidth * $k)
  $transform.ScaledHeight = [Math]::Round($decoder.PixelHeight * $k)
  $transform.InterpolationMode = [Windows.Graphics.Imaging.BitmapInterpolationMode]::Cubic
  $bitmap = Wait-Operation ($decoder.GetSoftwareBitmapAsync(
      [Windows.Graphics.Imaging.BitmapPixelFormat]::Bgra8,
      [Windows.Graphics.Imaging.BitmapAlphaMode]::Premultiplied,
      $transform,
      [Windows.Graphics.Imaging.ExifOrientationMode]::IgnoreExifOrientation,
      [Windows.Graphics.Imaging.ColorManagementMode]::DoNotColorManage)) ([Windows.Graphics.Imaging.SoftwareBitmap])
  $watch = [Diagnostics.Stopwatch]::StartNew()
  $result = Wait-Operation ($engine.RecognizeAsync($bitmap)) ([Windows.Media.Ocr.OcrResult])
  $lines = @($result.Lines | ForEach-Object {
      , @($_.Words | ForEach-Object {
          $r = $_.BoundingRect
          , @($_.Text, [Math]::Round($r.X / $k, 1), [Math]::Round($r.Y / $k, 1), [Math]::Round($r.Width / $k, 1), [Math]::Round($r.Height / $k, 1))
        })
    })
  $out[$_.BaseName] = @{ ms = $watch.ElapsedMilliseconds; lines = $lines }
  $stream.Dispose()
}
[IO.File]::WriteAllText((Join-Path $Folder 'lecturas.json'), ($out | ConvertTo-Json -Depth 6 -Compress))
