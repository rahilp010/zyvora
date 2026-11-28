param(
  [string]$OutputPath = (Join-Path $PSScriptRoot '..\src\renderer\public\zyvora.ico')
)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing

function New-PointArray {
  param([float[]]$Coordinates)

  $points = @()
  for ($index = 0; $index -lt $Coordinates.Length; $index += 2) {
    $points += [System.Drawing.PointF]::new($Coordinates[$index], $Coordinates[$index + 1])
  }
  return ,([System.Drawing.PointF[]]$points)
}

function Fill-Facet {
  param(
    [System.Drawing.Graphics]$Graphics,
    [int[]]$Rgb,
    [float[]]$Coordinates
  )

  $brush = [System.Drawing.SolidBrush]::new(
    [System.Drawing.Color]::FromArgb(255, $Rgb[0], $Rgb[1], $Rgb[2])
  )
  try {
    $Graphics.FillPolygon($brush, (New-PointArray $Coordinates))
  } finally {
    $brush.Dispose()
  }
}

function New-BrandPng {
  param([int]$Size)

  $bitmap = [System.Drawing.Bitmap]::new(
    $Size,
    $Size,
    [System.Drawing.Imaging.PixelFormat]::Format32bppArgb
  )
  $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
  $scale = [single]($Size / 256.0)
  $graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $graphics.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality
  $graphics.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
  $graphics.ScaleTransform($scale, $scale)

  $backgroundPath = [System.Drawing.Drawing2D.GraphicsPath]::new()
  $backgroundPath.AddArc(8, 8, 112, 112, 180, 90)
  $backgroundPath.AddArc(136, 8, 112, 112, 270, 90)
  $backgroundPath.AddArc(136, 136, 112, 112, 0, 90)
  $backgroundPath.AddArc(8, 136, 112, 112, 90, 90)
  $backgroundPath.CloseFigure()

  $backgroundBrush = [System.Drawing.Drawing2D.LinearGradientBrush]::new(
    [System.Drawing.Rectangle]::new(8, 8, 240, 240),
    [System.Drawing.Color]::FromArgb(255, 36, 61, 94),
    [System.Drawing.Color]::FromArgb(255, 16, 26, 45),
    [single]135
  )
  $borderPen = [System.Drawing.Pen]::new(
    [System.Drawing.Color]::FromArgb(255, 72, 97, 124),
    [single]3
  )
  $diamondPen = [System.Drawing.Pen]::new(
    [System.Drawing.Color]::FromArgb(190, 217, 255, 245),
    [single]4
  )
  $zPen = [System.Drawing.Pen]::new(
    [System.Drawing.Color]::FromArgb(255, 23, 51, 74),
    [single]10
  )

  try {
    $zPen.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
    $zPen.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
    $zPen.LineJoin = [System.Drawing.Drawing2D.LineJoin]::Round
    $graphics.FillPath($backgroundBrush, $backgroundPath)
    $graphics.DrawPath($borderPen, $backgroundPath)

    Fill-Facet $graphics @(185, 243, 228) @(128, 34, 183, 84, 73, 84)
    Fill-Facet $graphics @(240, 200, 115) @(128, 34, 73, 84, 183, 84)
    Fill-Facet $graphics @(110, 219, 201) @(73, 84, 33, 112, 96, 112)
    Fill-Facet $graphics @(164, 236, 221) @(73, 84, 183, 84, 160, 112, 96, 112)
    Fill-Facet $graphics @(112, 217, 202) @(183, 84, 223, 112, 160, 112)
    Fill-Facet $graphics @(57, 179, 176) @(33, 112, 96, 112, 128, 222)
    Fill-Facet $graphics @(155, 232, 215) @(96, 112, 160, 112, 128, 222)
    Fill-Facet $graphics @(85, 199, 190) @(160, 112, 223, 112, 128, 222)

    $diamondPath = [System.Drawing.Drawing2D.GraphicsPath]::new()
    $diamondPath.AddPolygon(
      (New-PointArray @(128, 34, 183, 84, 223, 112, 128, 222, 33, 112, 73, 84))
    )
    $graphics.DrawPath($diamondPen, $diamondPath)
    $diamondPath.Dispose()
    $graphics.DrawLines($diamondPen, (New-PointArray @(33, 112, 223, 112)))
    $graphics.DrawLines($diamondPen, (New-PointArray @(73, 84, 183, 84)))
    $graphics.DrawLines($zPen, (New-PointArray @(105, 143, 151, 143, 105, 182, 151, 182)))

    $pngStream = [System.IO.MemoryStream]::new()
    try {
      $bitmap.Save($pngStream, [System.Drawing.Imaging.ImageFormat]::Png)
      return ,$pngStream.ToArray()
    } finally {
      $pngStream.Dispose()
    }
  } finally {
    $zPen.Dispose()
    $diamondPen.Dispose()
    $borderPen.Dispose()
    $backgroundBrush.Dispose()
    $backgroundPath.Dispose()
    $graphics.Dispose()
    $bitmap.Dispose()
  }
}

$images = @(
  foreach ($size in @(16, 24, 32, 48, 64, 128, 256)) {
    [pscustomobject]@{
      Size = $size
      Png = New-BrandPng $size
    }
  }
)

$resolvedOutputPath = [System.IO.Path]::GetFullPath($OutputPath)
[System.IO.Directory]::CreateDirectory([System.IO.Path]::GetDirectoryName($resolvedOutputPath)) | Out-Null
$iconStream = [System.IO.MemoryStream]::new()
$writer = [System.IO.BinaryWriter]::new($iconStream)

try {
  $writer.Write([uint16]0)
  $writer.Write([uint16]1)
  $writer.Write([uint16]$images.Count)

  $offset = 6 + (16 * $images.Count)
  foreach ($image in $images) {
    $dimension = if ($image.Size -eq 256) { [byte]0 } else { [byte]$image.Size }
    $writer.Write([byte]$dimension)
    $writer.Write([byte]$dimension)
    $writer.Write([byte]0)
    $writer.Write([byte]0)
    $writer.Write([uint16]1)
    $writer.Write([uint16]32)
    $writer.Write([uint32]$image.Png.Length)
    $writer.Write([uint32]$offset)
    $offset += $image.Png.Length
  }

  foreach ($image in $images) {
    $writer.Write([byte[]]$image.Png)
  }

  [System.IO.File]::WriteAllBytes($resolvedOutputPath, $iconStream.ToArray())
} finally {
  $writer.Dispose()
  $iconStream.Dispose()
}
