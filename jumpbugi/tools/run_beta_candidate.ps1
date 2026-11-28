# Reviewed, approved existing-VM deployment and candidate browser verification.
# Run from jumpbugi/. No cloud resources or billing settings are created/changed.
$ErrorActionPreference = 'Stop'
$betaBackup = (Get-Content -Raw -LiteralPath output/beta-backup-verification.json | ConvertFrom-Json).backup_directory
if ($betaBackup -notmatch '^/var/backups/jumpbugi/verified-[A-Za-z0-9-]+$') { throw 'Invalid verified backup path' }

function Invoke-BetaPython([string]$betaCode, [string]$betaArguments) {
    $betaResponse = $betaCode | & "$env:WINDIR\System32\OpenSSH\ssh.exe" -o BatchMode=yes -o StrictHostKeyChecking=yes -o ConnectTimeout=10 ubuntu@140.83.82.104 "sudo -n /home/ubuntu/projects/jumpbugi/jumpbugi/.venv/bin/python -B - $betaArguments"
    if ($LASTEXITCODE -ne 0) { throw 'Approved remote beta step failed' }
    return ($betaResponse -join [Environment]::NewLine)
}

$betaNames = @('server/main.py', 'server/schema.sql', 'server/requirements.txt', 'server/ops/nginx.conf.example',
    'web/index.html', 'web/style.css', 'web/favicon.svg', 'web/src/app.js', 'web/src/api.js', 'web/src/engine.js', 'web/src/storage.js')
$betaMapping = @{}
foreach ($betaName in $betaNames) {
    $betaMapping[$betaName] = [Convert]::ToBase64String([IO.File]::ReadAllBytes((Join-Path (Get-Location) $betaName)))
}
$betaPayload = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes(($betaMapping | ConvertTo-Json -Compress)))
$betaCode = "PAYLOAD_B64 = '" + $betaPayload + "'" + [Environment]::NewLine + (Get-Content -Raw -LiteralPath tools/deploy_beta_server.py -Encoding UTF8)
$betaStage = Invoke-BetaPython $betaCode "--backup-dir $betaBackup"
$betaStage | Set-Content -LiteralPath output/beta-staged-deployment.json -Encoding UTF8
$betaVersion = ($betaStage | ConvertFrom-Json).version_directory
if ($betaVersion -notmatch '^/opt/jumpbugi-beta/[A-Za-z0-9_]+$') { throw 'Invalid staged version path' }
Write-Output "Candidate staged at $betaVersion"
$betaActivation = Invoke-BetaPython (Get-Content -Raw -LiteralPath tools/activate_beta_server.py -Encoding UTF8) "--version $betaVersion"
$betaActivation | Set-Content -LiteralPath output/beta-activation.json -Encoding UTF8
Write-Output $betaActivation
& .\.venv\Scripts\python.exe -B tools/verify_beta_api.py
if ($LASTEXITCODE -ne 0) { throw 'External API boundary verification failed' }
& node tools/verify_cloud_backend.mjs --candidate-live-approved
if ($LASTEXITCODE -ne 0) { throw 'Candidate browser verification failed; inspect isolated QA report' }
