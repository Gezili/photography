$workspace = Split-Path $PSScriptRoot -Parent
$nodePath = Join-Path $workspace ".tools/node-v26.14.0-win-x64"
if (-not (Test-Path (Join-Path $nodePath "node.exe"))) {
  throw "Local Node.js runtime is missing. Install Node.js 20 or newer, or restore the ignored .tools runtime."
}
$env:PATH = "$nodePath;$env:PATH"
$wranglerPath = Join-Path $workspace ".wrangler"
foreach ($folder in @("config", "cache", "data", "logs")) {
  New-Item -ItemType Directory -Force -Path (Join-Path $wranglerPath $folder) | Out-Null
}
$env:XDG_CONFIG_HOME = Join-Path $wranglerPath "config"
$env:XDG_CACHE_HOME = Join-Path $wranglerPath "cache"
$env:XDG_DATA_HOME = Join-Path $wranglerPath "data"
$env:WRANGLER_LOG_PATH = Join-Path $wranglerPath "logs"
$env:ASTRO_TELEMETRY_DISABLED = "1"
$terraformPath = Join-Path $workspace ".tools/terraform_1.17.3_windows_amd64"
if (Test-Path (Join-Path $terraformPath "terraform.exe")) {
  $env:PATH = "$terraformPath;$env:PATH"
}
if (-not (Get-Command git -ErrorAction SilentlyContinue)) {
  # Fall back to the git bundled with GitHub Desktop (newest installed version).
  $desktopGit = Get-ChildItem (Join-Path $env:LOCALAPPDATA "GitHubDesktop") -Directory -Filter "app-*" -ErrorAction SilentlyContinue |
    Sort-Object { [version]($_.Name -replace '^app-', '') } -Descending |
    ForEach-Object { Join-Path $_.FullName "resources/app/git/cmd" } |
    Where-Object { Test-Path (Join-Path $_ "git.exe") } | Select-Object -First 1
  if ($desktopGit) { $env:PATH = "$desktopGit;$env:PATH" }
}
Write-Host "Using repository-local Node.js from $nodePath"
