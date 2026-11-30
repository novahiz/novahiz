# Option admin : enregistre le daemon comme tache planifiee Windows.
# Non retenu ici (acces refuse sans elevation) : voir le VBS du dossier Demarrage.
$ErrorActionPreference = "Stop"
$script = Join-Path $PSScriptRoot "clepsydre-daemon.ps1"
$action = New-ScheduledTaskAction -Execute "powershell.exe" `
  -Argument ('-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File "{0}"' -f $script)
$trigger = New-ScheduledTaskTrigger -AtLogOn
Register-ScheduledTask -TaskName "Novahiz Clepsydre Daemon" -Action $action -Trigger $trigger -Force | Out-Null
Start-ScheduledTask -TaskName "Novahiz Clepsydre Daemon"
Get-ScheduledTaskInfo -TaskName "Novahiz Clepsydre Daemon" |
  Select-Object TaskName, LastRunTime, LastTaskResult, NextRunTime
