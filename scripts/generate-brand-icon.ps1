param(
  [string]$SvgPath = (Join-Path $PSScriptRoot 'zyvora.svg'),
  [string]$OutputPath = (Join-Path $PSScriptRoot '..\src\renderer\public\zyvora.ico')
)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing

function Find-HeadlessBrowser {
  $candidates = @(
    "$env:ProgramFiles\Google\Chrome\Application\chrome.exe",
    "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe",
    "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe",
    "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe"
  )
  foreach ($candidate in $candidates) {
    if ($candidate -and (Test-Path $candidate)) {
      return $candidate
    }
  }
  throw 'Could not locate chrome.exe or msedge.exe to rasterize scripts/zyvora.svg.'
}

function Render-TransparentSvgMasterPng {
  param(
    [string]$SourceSvgPath,
    [string]$TargetPngPath
  )

  $browser = Find-HeadlessBrowser
  $svgMarkup = Get-Content -Path (Resolve-Path $SourceSvgPath) -Raw -Encoding UTF8
  $tempHtml = [System.IO.Path]::ChangeExtension($TargetPngPath, '.html')
  $html = @"
<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <style>
      html, body {
        margin: 0;
        padding: 0;
        width: 512px;
        height: 512px;
        background: transparent;
        overflow: hidden;
      }
      svg {
        width: 512px;
        height: 512px;
        display: block;
      }
    </style>
  </head>
  <body>$svgMarkup</body>
</html>
"@
  [System.IO.File]::WriteAllText($tempHtml, $html, [System.Text.UTF8Encoding]::new($false))
  $url = ([System.Uri]$tempHtml).AbsoluteUri
  $args = @(
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--hide-scrollbars',
    '--default-background-color=00000000',
    '--window-size=512,512',
    "--screenshot=`"$TargetPngPath`"",
    "`"$url`""
  )
  $proc = Start-Process -FilePath $browser -ArgumentList $args -Wait -NoNewWindow -PassThru
  if ($proc.ExitCode -ne 0 -or -not (Test-Path $TargetPngPath)) {
    throw "Failed to rasterize $SourceSvgPath via $browser (exit code $($proc.ExitCode))."
  }
}

function New-BrandPng {
  param(
    [int]$Size,
    [System.Drawing.Image]$Artwork
  )

  $bitmap = [System.Drawing.Bitmap]::new(
    $Size,
    $Size,
    [System.Drawing.Imaging.PixelFormat]::Format32bppArgb
  )
  $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
  $graphics.Clear([System.Drawing.Color]::Transparent)
  $graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $graphics.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality
  $graphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $graphics.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality

  $pad = [single]($Size * 0.04)
  $drawSize = [single]($Size - (2 * $pad))

  try {
    $graphics.DrawImage(
      $Artwork,
      [System.Drawing.RectangleF]::new($pad, $pad, $drawSize, $drawSize),
      [System.Drawing.RectangleF]::new(0, 0, $Artwork.Width, $Artwork.Height),
      [System.Drawing.GraphicsUnit]::Pixel
    )

    $pngStream = [System.IO.MemoryStream]::new()
    try {
      $bitmap.Save($pngStream, [System.Drawing.Imaging.ImageFormat]::Png)
      return ,$pngStream.ToArray()
    } finally {
      $pngStream.Dispose()
    }
  } finally {
    $graphics.Dispose()
    $bitmap.Dispose()
  }
}

$tempDir = Join-Path ([System.IO.Path]::GetTempPath()) ("zyvora-icon-" + [guid]::NewGuid().ToString('N'))
[System.IO.Directory]::CreateDirectory($tempDir) | Out-Null
$masterPngPath = Join-Path $tempDir 'master.png'

try {
  Render-TransparentSvgMasterPng -SourceSvgPath $SvgPath -TargetPngPath $masterPngPath
  $masterImage = [System.Drawing.Image]::FromFile($masterPngPath)
  try {
    $images = @(
      foreach ($size in @(16, 24, 32, 48, 64, 128, 256)) {
        [pscustomobject]@{
          Size = $size
          Png = New-BrandPng -Size $size -Artwork $masterImage
        }
      }
    )
  } finally {
    $masterImage.Dispose()
  }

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
} finally {
  Remove-Item -Path $tempDir -Recurse -Force -ErrorAction SilentlyContinue
}
