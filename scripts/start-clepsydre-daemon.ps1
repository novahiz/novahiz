# Demarre le daemon clepsydre en arriere-plan (sans droits admin).
$ErrorActionPreference = "Stop"
$script = Join-Path $PSScriptRoot "clepsydre-daemon.ps1"
$proc = Start-Process -FilePath "powershell.exe" `
  -ArgumentList @("-NoProfile", "-WindowStyle", "Hidden", "-ExecutionPolicy", "Bypass", "-File", ('"{0}"' -f $script)) `
  -WindowStyle Hidden -PassThru
Write-Output "DAEMON_PID=$($proc.Id)"
