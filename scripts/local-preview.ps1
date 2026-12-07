param(
  [ValidateSet('start', 'stop')][string]$Action = 'start',
  [ValidateSet('3d', '2d')][string]$View = '3d',
  [switch]$NoBrowser
)
$ErrorActionPreference = 'Stop'
$projectRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$previewUrl = 'http://127.0.0.1:5189/'
$viteFile = Join-Path $projectRoot 'node_modules/vite/bin/vite.js'
$runtimeDirectory = Join-Path $projectRoot 'artifacts/local-preview'
$stateFile = Join-Path $runtimeDirectory 'server.json'

function Test-CityPreview {
  try {
    $response = Invoke-WebRequest -Uri $previewUrl -UseBasicParsing -TimeoutSec 1
    return $response.StatusCode -eq 200 -and $response.Content.Contains('id="world"') -and $response.Content.Contains('id="story-dialog"')
  } catch { return $false }
}

if ($Action -eq 'stop') {
  if (!(Test-Path -LiteralPath $stateFile)) { Write-Host 'No launcher-owned preview is running.'; exit 0 }
  $record = Get-Content -LiteralPath $stateFile -Raw | ConvertFrom-Json
  if ($record.projectRoot -ne $projectRoot) { throw 'The saved preview belongs to another project.' }
  $serverProcessId = [int]$record.processId
  $serverProcess = Get-Process -Id $serverProcessId -ErrorAction SilentlyContinue
  if ($null -ne $serverProcess) {
    $commandLine = (Get-CimInstance Win32_Process -Filter "ProcessId = $serverProcessId").CommandLine
    $sameStart = $serverProcess.StartTime.ToUniversalTime().ToString('o') -eq $record.startedAt
    $sameScript = $commandLine -and $commandLine.Replace('\', '/').Contains($viteFile.Replace('\', '/'))
    if (!$sameStart -or !$sameScript) { throw 'The recorded process has changed. It was not stopped.' }
    Stop-Process -Id $serverProcessId -Force
  }
  Remove-Item -LiteralPath $stateFile
  Write-Host 'Vladikavkaz local preview stopped.'
  exit 0
}

if (!(Test-CityPreview)) {
  if (!(Test-Path -LiteralPath $viteFile)) { throw 'Run start.cmd first to install the project dependencies.' }
  $nodeFile = (Get-Command node.exe -ErrorAction Stop).Source
  Push-Location -LiteralPath $projectRoot
  try {
    & $nodeFile --experimental-strip-types scripts/prepare-models.mjs
    if ($LASTEXITCODE -ne 0) { throw 'Model preparation failed.' }
  } finally { Pop-Location }
  New-Item -ItemType Directory -Force -Path $runtimeDirectory | Out-Null
  $serverProcess = Start-Process -FilePath $nodeFile -ArgumentList @('"' + $viteFile + '"', '--host', '127.0.0.1', '--port', '5189', '--strictPort') -WorkingDirectory $projectRoot -WindowStyle Hidden -RedirectStandardOutput (Join-Path $runtimeDirectory 'server.log') -RedirectStandardError (Join-Path $runtimeDirectory 'server-error.log') -PassThru
  @{ projectRoot = $projectRoot; processId = $serverProcess.Id; startedAt = $serverProcess.StartTime.ToUniversalTime().ToString('o') } | ConvertTo-Json | Set-Content -LiteralPath $stateFile -Encoding UTF8
  $ready = $false
  for ($attempt = 0; $attempt -lt 30; $attempt++) {
    if (Test-CityPreview) { $ready = $true; break }
    if ($serverProcess.HasExited) { break }
    Start-Sleep -Milliseconds 250
  }
  if (!$ready) { throw "Preview did not start. See $runtimeDirectory/server-error.log" }
}
$openUrl = if ($View -eq '2d') { $previewUrl + 'prototypes/lenina-2d/index.html' } else { $previewUrl }
Write-Host "Local preview: $openUrl"
Write-Host 'No account or authorization required. Use stop.cmd to stop the server.'
if (!$NoBrowser) { Start-Process $openUrl }
