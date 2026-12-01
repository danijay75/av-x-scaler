$ErrorActionPreference = 'Stop'

$appDir = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$releaseDir = Join-Path $appDir 'release'

$setupExe = Join-Path $releaseDir 'AV-X-Scaler-1.4-windows-setup.exe'
$portableExe = Join-Path $releaseDir 'AV-X-Scaler-1.4-windows-portable.exe'

if (-not (Test-Path $setupExe) -or -not (Test-Path $portableExe)) {
  Write-Error "Binaires Windows manquants dans $releaseDir. Lancez d'abord 'npm run dist:win' depuis $appDir."
  exit 1
}

$setupZip = Join-Path $releaseDir 'AV-X-Scaler-1.4-windows-setup.zip'
$portableZip = Join-Path $releaseDir 'AV-X-Scaler-1.4-windows-portable.zip'
$checksumsPath = Join-Path $releaseDir 'SHA256SUMS.txt'
$stagingRoot = Join-Path $releaseDir '_zip-staging'

$readmeContent = @"
AV X-Scaler v1.4 — Angeli Visions
https://angelivisions.com/fr/av-x-scaler

[FR]
1. Extrayez tout le contenu de cette archive .zip dans un dossier local.
2. Lancez AV-X-Scaler-1.4-windows-setup.exe (ou la version portable).
3. Si Windows SmartScreen affiche un avertissement (build non encore signe),
   cliquez sur "Informations complémentaires" puis "Exécuter quand même".

[EN]
1. Extract all files from this .zip archive to a local folder.
2. Run AV-X-Scaler-1.4-windows-setup.exe (or the portable executable).
3. If Windows SmartScreen displays a prompt, click "More info" then "Run anyway".

[DE]
1. Entpacken Sie den gesamten Inhalt dieses .zip-Archivs in einen lokalen Ordner.
2. Starten Sie AV-X-Scaler-1.4-windows-setup.exe (oder die Portable-Version).
3. Falls Windows SmartScreen warnt: "Weitere Informationen" -> "Trotzdem ausführen".

[ES]
1. Descomprime todo el contenido de este archivo .zip en una carpeta local.
2. Ejecuta AV-X-Scaler-1.4-windows-setup.exe (o la versión portable).
3. Si Windows SmartScreen muestra un aviso, pulsa "Más información" y luego "Ejecutar de todas formas".
"@

$licenseContent = @"
MIT License

Copyright (c) 2026 Angeli Visions (https://www.angelivisions.com)

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
"@

if (Test-Path $stagingRoot) {
  Remove-Item $stagingRoot -Recurse -Force
}

$stageSetup = Join-Path $stagingRoot 'setup'
$stagePortable = Join-Path $stagingRoot 'portable'
New-Item -ItemType Directory -Force -Path $stageSetup | Out-Null
New-Item -ItemType Directory -Force -Path $stagePortable | Out-Null

try {
  Copy-Item $setupExe -Destination (Join-Path $stageSetup 'AV-X-Scaler-1.4-windows-setup.exe') -Force
  Set-Content -Path (Join-Path $stageSetup 'README.txt') -Value $readmeContent -Encoding UTF8
  Set-Content -Path (Join-Path $stageSetup 'LICENSE.txt') -Value $licenseContent -Encoding UTF8

  Copy-Item $portableExe -Destination (Join-Path $stagePortable 'AV-X-Scaler-1.4-windows-portable.exe') -Force
  Set-Content -Path (Join-Path $stagePortable 'README.txt') -Value $readmeContent -Encoding UTF8
  Set-Content -Path (Join-Path $stagePortable 'LICENSE.txt') -Value $licenseContent -Encoding UTF8

  if (Test-Path $setupZip) { Remove-Item $setupZip -Force }
  if (Test-Path $portableZip) { Remove-Item $portableZip -Force }

  Write-Host '[zip] Compression AV-X-Scaler-1.4-windows-setup.zip...' -ForegroundColor Cyan
  Compress-Archive -Path (Join-Path $stageSetup '*') -DestinationPath $setupZip -CompressionLevel Optimal -Force

  Write-Host '[zip] Compression AV-X-Scaler-1.4-windows-portable.zip...' -ForegroundColor Cyan
  Compress-Archive -Path (Join-Path $stagePortable '*') -DestinationPath $portableZip -CompressionLevel Optimal -Force

  $targets = @($setupZip, $portableZip, $setupExe, $portableExe)
  $hashLines = foreach ($file in $targets) {
    $hash = (Get-FileHash -Path $file -Algorithm SHA256).Hash
    "$hash  $(Split-Path -Leaf $file)"
  }
  Set-Content -Path $checksumsPath -Value $hashLines -Encoding ASCII

  Write-Host "[zip] Empreintes SHA-256 ecrites dans $checksumsPath" -ForegroundColor Green

  $webDownloadsDir = 'C:\Users\danij\Projets IA\angeli-visions-website\public\downloads\av-x-scaler'
  if (Test-Path 'C:\Users\danij\Projets IA\angeli-visions-website') {
    New-Item -ItemType Directory -Force -Path $webDownloadsDir | Out-Null
    Copy-Item $checksumsPath -Destination (Join-Path $webDownloadsDir 'SHA256SUMS.txt') -Force
    Write-Host "[zip] SHA256SUMS.txt copie vers $webDownloadsDir" -ForegroundColor Green
  }
} finally {
  if (Test-Path $stagingRoot) {
    Remove-Item $stagingRoot -Recurse -Force
  }
}
