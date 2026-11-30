# Veille mensuelle Novahiz : etat du systeme, secrets, paquets globaux obsoletes.
# Ecrit un journal horodate dans ~/.config/novahiz/logs/veille/.
# `novahiz upgrade` est lance en mode verification seule : aucune mise a jour auto.
# Place dans scripts/ volontairement : bin/veille-mensuelle.ps1 est un wrapper
# supprime et ne doit pas revenir (tests/install-modes.test.ts).

$ErrorActionPreference = "Continue"
$homeDir = Join-Path $env:USERPROFILE ".config\novahiz"
$logDir = Join-Path $homeDir "logs\veille"
New-Item -ItemType Directory -Path $logDir -Force | Out-Null
$log = Join-Path $logDir ("veille-" + (Get-Date -Format "yyyy-MM-dd_HHmmss") + ".log")

function Write-Step {
    param([string]$Name, [scriptblock]$Run)
    $global:LASTEXITCODE = 0
    Add-Content -LiteralPath $log -Value "==== $Name ====" -Encoding utf8
    try {
        & $Run 2>&1 | ForEach-Object { $_.ToString() } | Add-Content -LiteralPath $log -Encoding utf8
    } catch {
        Add-Content -LiteralPath $log -Value ("ERREUR : " + $_.Exception.Message) -Encoding utf8
    }
    Add-Content -LiteralPath $log -Value ("code=" + $global:LASTEXITCODE) -Encoding utf8
}

Add-Content -LiteralPath $log -Value ("debut=" + (Get-Date -Format o)) -Encoding utf8
Write-Step -Name "novahiz doctor" -Run { novahiz doctor }
Write-Step -Name "novahiz secrets scan" -Run { novahiz secrets scan }
Write-Step -Name "npm outdated -g" -Run { npm outdated -g }
Write-Step -Name "novahiz upgrade (verification seule)" -Run { novahiz upgrade }
Add-Content -LiteralPath $log -Value ("fin=" + (Get-Date -Format o)) -Encoding utf8
Write-Host "veille-mensuelle OK -> $log"
