# Build the Windows icon from the official artwork ("NODRA Icon.png" in the project root).
param([string]$Destination)
Add-Type -AssemblyName System.Drawing
$source = Join-Path (Split-Path $PSScriptRoot -Parent) 'NODRA Icon.png'
if (-not (Test-Path -LiteralPath $source)) { throw "No se encontro $source" }
$art = [Drawing.Bitmap]::FromFile($source)
# Square crop around the opaque area so the rounded panel fills the icon.
$data = $art.LockBits([Drawing.Rectangle]::new(0,0,$art.Width,$art.Height), 'ReadOnly', [Drawing.Imaging.PixelFormat]::Format32bppArgb)
$bytes = [byte[]]::new($data.Stride * $art.Height)
[Runtime.InteropServices.Marshal]::Copy($data.Scan0, $bytes, 0, $bytes.Length)
$art.UnlockBits($data)
# The pixel scan runs as compiled C#: a PowerShell loop over 1.5 million pixels takes minutes.
if (-not ('NodraIcon' -as [type])) {
    Add-Type -TypeDefinition @'
public static class NodraIcon {
    public static int[] Find(byte[] px, int width, int height, int stride) {
        int minX = width, minY = height, maxX = -1, maxY = -1;
        for (int y = 0; y < height; y++) {
            int row = y * stride;
            for (int x = 0; x < width; x++) {
                if (px[row + x * 4 + 3] == 0) continue;
                if (x < minX) minX = x;
                if (x > maxX) maxX = x;
                if (y < minY) minY = y;
                if (y > maxY) maxY = y;
            }
        }
        return new int[] { minX, minY, maxX, maxY };
    }
    // Icon bitmap: BITMAPINFOHEADER, bottom-up 32-bit BGRA rows, then the 1-bit AND mask.
    public static byte[] ToDib(byte[] bgra, int size, int stride) {
        int maskStride = ((size + 31) / 32) * 4;
        byte[] dib = new byte[40 + size * size * 4 + maskStride * size];
        System.BitConverter.GetBytes(40).CopyTo(dib, 0);
        System.BitConverter.GetBytes(size).CopyTo(dib, 4);
        System.BitConverter.GetBytes(size * 2).CopyTo(dib, 8);
        System.BitConverter.GetBytes((short)1).CopyTo(dib, 12);
        System.BitConverter.GetBytes((short)32).CopyTo(dib, 14);
        System.BitConverter.GetBytes(size * size * 4 + maskStride * size).CopyTo(dib, 20);
        int maskStart = 40 + size * size * 4;
        for (int y = 0; y < size; y++) {
            int source = (size - 1 - y) * stride;
            System.Array.Copy(bgra, source, dib, 40 + y * size * 4, size * 4);
            for (int x = 0; x < size; x++) {
                if (bgra[source + x * 4 + 3] == 0) dib[maskStart + y * maskStride + x / 8] |= (byte)(0x80 >> (x % 8));
            }
        }
        return dib;
    }
}
'@
}
$minX, $minY, $maxX, $maxY = [NodraIcon]::Find($bytes, $art.Width, $art.Height, $data.Stride)
if ($maxX -lt 0) { throw "El icono $source no tiene pixeles visibles" }
$side = [Math]::Max($maxX - $minX + 1, $maxY - $minY + 1)
$crop = [Drawing.Rectangle]::new([int](($minX + $maxX + 1 - $side) / 2), [int](($minY + $maxY + 1 - $side) / 2), $side, $side)
$sizes = @(16, 20, 24, 32, 40, 48, 64, 128, 256)
$images = @()
foreach ($size in $sizes) {
    # Hand-drawn pixel art for 16 px: scaling the artwork down blurs the nib's hole and slit.
    $pixelArt = Join-Path $PSScriptRoot "icon-$size.png"
    if (Test-Path -LiteralPath $pixelArt) {
        $loaded = [Drawing.Bitmap]::FromFile($pixelArt)
        $bmp = [Drawing.Bitmap]::new($loaded)
        $loaded.Dispose()
    } else {
        $bmp = [Drawing.Bitmap]::new($size, $size, [Drawing.Imaging.PixelFormat]::Format32bppArgb)
        $g = [Drawing.Graphics]::FromImage($bmp)
        $g.InterpolationMode = 'HighQualityBicubic'
        $g.PixelOffsetMode = 'HighQuality'
        $g.SmoothingMode = 'AntiAlias'
        $g.CompositingQuality = 'HighQuality'
        $attrs = [Drawing.Imaging.ImageAttributes]::new()
        $attrs.SetWrapMode('TileFlipXY')
        $g.DrawImage($art, [Drawing.Rectangle]::new(0,0,$size,$size), $crop.X, $crop.Y, $crop.Width, $crop.Height, 'Pixel', $attrs)
        $attrs.Dispose(); $g.Dispose()
    }
    if ($size -ge 256) {
        # Only the 256 px image is PNG-compressed, as in Windows' own icons.
        $stream = [IO.MemoryStream]::new()
        $bmp.Save($stream, [Drawing.Imaging.ImageFormat]::Png)
        $images += ,$stream.ToArray()
        $stream.Dispose()
    } else {
        # Smaller images stay as classic bitmaps: the MSI dialog cannot read PNG ones
        # and would stretch whichever image it can use.
        $data = $bmp.LockBits([Drawing.Rectangle]::new(0,0,$size,$size), 'ReadOnly', [Drawing.Imaging.PixelFormat]::Format32bppArgb)
        $pixels = [byte[]]::new($data.Stride * $size)
        [Runtime.InteropServices.Marshal]::Copy($data.Scan0, $pixels, 0, $pixels.Length)
        $bmp.UnlockBits($data)
        $images += ,[NodraIcon]::ToDib($pixels, $size, $data.Stride)
    }
    $bmp.Dispose()
}
$art.Dispose()
$writer = [IO.BinaryWriter]::new([IO.File]::Create($Destination))
try {
    $writer.Write([uint16]0)
    $writer.Write([uint16]1)
    $writer.Write([uint16]$sizes.Count)
    $offset = 6 + 16 * $sizes.Count
    for ($i = 0; $i -lt $sizes.Count; $i++) {
        $writer.Write([byte]($sizes[$i] % 256))
        $writer.Write([byte]($sizes[$i] % 256))
        $writer.Write([uint16]0)
        $writer.Write([uint16]1)
        $writer.Write([uint16]32)
        $writer.Write([int]$images[$i].Length)
        $writer.Write([int]$offset)
        $offset += $images[$i].Length
    }
    foreach ($png in $images) { $writer.Write([byte[]]$png) }
} finally { $writer.Dispose() }
