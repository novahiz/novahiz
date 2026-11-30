# Lance l'ordonnanceur clepsydre hors OpenCode (tache planifiee Windows).
# Le daemon tourne en permanence ; les taches sont declenchees meme si OpenCode est ferme.

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$dataDir = Join-Path $env:USERPROFILE ".novahiz\clepsydre"
New-Item -ItemType Directory -Path $dataDir -Force | Out-Null
$log = Join-Path $dataDir "daemon.log"

# Rotation simple : un journal de 5 Mo max, une archive conservee.
if ((Test-Path -LiteralPath $log) -and ((Get-Item -LiteralPath $log).Length -gt 5MB)) {
    Move-Item -LiteralPath $log -Destination (Join-Path $dataDir "daemon.log.1") -Force
}

$node = (Get-Command node).Source
$entry = Join-Path $root "mcp\clepsydre\index.mjs"
# stderr du daemon (demarrage, heartbeat) ne doit pas arreter le script :
# PowerShell 5 le transforme en ErrorRecord des qu'il est redirige.
$previous = $ErrorActionPreference
$ErrorActionPreference = "Continue"
& $node --experimental-strip-types $entry --daemon 2>&1 | ForEach-Object {
    Add-Content -LiteralPath $log -Value $_.ToString() -Encoding utf8
}
$ErrorActionPreference = $previous
