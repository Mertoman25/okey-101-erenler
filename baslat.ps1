param(
  [int]$Port = 8101,
  [switch]$LocalOnly
)

$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path

$MimeTypes = @{
  '.html'        = 'text/html; charset=utf-8'
  '.css'         = 'text/css; charset=utf-8'
  '.js'          = 'application/javascript; charset=utf-8'
  '.json'        = 'application/json; charset=utf-8'
  '.webmanifest' = 'application/manifest+json; charset=utf-8'
  '.svg'         = 'image/svg+xml'
  '.png'         = 'image/png'
  '.ico'         = 'image/x-icon'
}

$listener = New-Object System.Net.HttpListener
$listener.Prefixes.Add("http://127.0.0.1:$Port/")
$listener.Prefixes.Add("http://localhost:$Port/")

$lanListening = $false
if (-not $LocalOnly) {
  try {
    $listener.Prefixes.Add("http://+:$Port/")
    $listener.Start()
    $lanListening = $true
  } catch {
    $listener = New-Object System.Net.HttpListener
    $listener.Prefixes.Add("http://127.0.0.1:$Port/")
    $listener.Prefixes.Add("http://localhost:$Port/")
    $listener.Start()
  }
} else {
  $listener.Start()
}

Write-Host ""
Write-Host "Okey 101 Erenler sunucusu calisiyor!" -ForegroundColor Green
Write-Host "Bilgisayardan acmak icin: http://localhost:$Port" -ForegroundColor Cyan

if ($lanListening) {
  try {
    $ips = Get-NetIPAddress -AddressFamily IPv4 | Where-Object {
      $_.IPAddress -notlike '127.*' -and $_.IPAddress -notlike '169.254.*' -and $_.PrefixOrigin -ne 'WellKnown'
    } | Select-Object -ExpandProperty IPAddress -Unique
    foreach ($ip in $ips) {
      Write-Host "Ayni Wi-Fi'deki telefondan acmak icin: http://${ip}:$Port" -ForegroundColor Yellow
    }
  } catch {}
} else {
  Write-Host "Not: Yerel ag (Wi-Fi) erisimi icin yonetici izni veya sadece bilgisayar erisimi icin http://localhost:$Port kullanilabilir." -ForegroundColor DarkGray
}
Write-Host "Kapatmak icin Ctrl+C veya bu pencereyi kapatin." -ForegroundColor Gray
Write-Host ""

try {
  while ($listener.IsListening) {
    $context = $listener.GetContext()
    $request = $context.Request
    $response = $context.Response

    $relPath = $request.Url.AbsolutePath.TrimStart('/')
    if ([string]::IsNullOrWhiteSpace($relPath)) {
      $relPath = 'index.html'
    }

    $safeRel = $relPath -replace '/', [IO.Path]::DirectorySeparatorChar
    $fullPath = [IO.Path]::GetFullPath((Join-Path $Root $safeRel))

    if (-not $fullPath.StartsWith($Root, [StringComparison]::OrdinalIgnoreCase) -or -not (Test-Path $fullPath -PathType Leaf)) {
      $response.StatusCode = 404
      $bytes = [Text.Encoding]::UTF8.GetBytes('404 Not Found')
      $response.OutputStream.Write($bytes, 0, $bytes.Length)
      $response.Close()
      continue
    }

    $ext = [IO.Path]::GetExtension($fullPath).ToLowerInvariant()
    $response.ContentType = if ($MimeTypes.ContainsKey($ext)) { $MimeTypes[$ext] } else { 'application/octet-stream' }
    $response.Headers.Add('Cache-Control', 'no-cache')
    $data = [IO.File]::ReadAllBytes($fullPath)
    $response.ContentLength64 = $data.Length
    $response.OutputStream.Write($data, 0, $data.Length)
    $response.Close()
  }
} finally {
  $listener.Stop()
  $listener.Close()
}
