# Run only on the authorized Windows operator computer, after owner approval.
# Keeps the dedicated signer outside the checkout, encrypted with current
# Windows user's DPAPI, and never prints the private key.
[CmdletBinding()]
param(
  [Parameter(Mandatory=$true)][ValidateSet('Prepare','Activate','Stop','Status')][string]$Mode,
  [string]$InstallDir=(Join-Path $HOME 'Documents\dot-work\Echoes-refill'),
  [string]$MaxFeeWei,
  [string]$TotalBudgetWei
)
$ErrorActionPreference='Stop'
if ($env:OS -ne 'Windows_NT') { throw 'Windows DPAPI operator only' }
$allowed=[IO.Path]::GetFullPath((Join-Path $HOME 'Documents\dot-work'))+[IO.Path]::DirectorySeparatorChar
$dir=[IO.Path]::GetFullPath($InstallDir)
if (-not $dir.StartsWith($allowed,[StringComparison]::OrdinalIgnoreCase)) { throw 'Operator state must be under Documents/dot-work' }
$cfg=Join-Path $dir 'operator.json';$secret=Join-Path $dir 'operator-key.dpapi'
$taskName='Echoes-Tide-Refill'
$runner=(Resolve-Path -LiteralPath (Join-Path $PSScriptRoot 'legacy-refill-runner.mjs')).Path
$invoke=(Resolve-Path -LiteralPath (Join-Path $PSScriptRoot 'refill-operator-invoke.ps1')).Path
$node=(Get-Command node -ErrorAction Stop).Source
if($Mode-eq'Prepare'){
 if($MaxFeeWei-notmatch'^[1-9][0-9]+$' -or $TotalBudgetWei-notmatch'^[1-9][0-9]+$' -or [Numerics.BigInteger]::Parse($MaxFeeWei) -gt [Numerics.BigInteger]::Parse($TotalBudgetWei)){throw 'Explicit positive POL-wei limits are required'}
 if(Test-Path -LiteralPath $dir){throw 'Operator state already exists; do not overwrite or recreate a funded wallet'}
 New-Item -ItemType Directory -Path $dir | Out-Null
 # Generate only this new gas-only operator wallet after an explicit Prepare.
 $bytes=[Security.Cryptography.RandomNumberGenerator]::GetBytes(32)
 $key='0x'+[Convert]::ToHexString($bytes).ToLowerInvariant()
 [Array]::Clear($bytes,0,$bytes.Length)
 try {
  if(Test-Path Env:ECHOES_REFILL_PRIVATE_KEY){throw 'Dedicated signer env already exists; refuse to inspect it'};$env:ECHOES_REFILL_PRIVATE_KEY=$key
  Push-Location -LiteralPath (Split-Path -Parent $PSScriptRoot)
  try {$operator=& $node -e "const {privateKeyToAccount}=require('viem/accounts'); console.log(privateKeyToAccount(process.env.ECHOES_REFILL_PRIVATE_KEY).address)"}
  finally {Pop-Location;Remove-Item Env:ECHOES_REFILL_PRIVATE_KEY -ErrorAction SilentlyContinue}
  if($LASTEXITCODE-ne 0 -or $operator-notmatch'^0x[0-9a-fA-F]{40}$'){throw 'Operator derivation failed'}
  ConvertTo-SecureString $key -AsPlainText -Force | ConvertFrom-SecureString | Set-Content -LiteralPath $secret -Encoding utf8NoBOM
 } finally {$key=$null}
 $c=[ordered]@{chainId=137;operator=$operator;maxFeeWei=$MaxFeeWei;totalBudgetWei=$TotalBudgetWei;ledgerPath=(Join-Path $dir 'ledger.json');enabled=$false}
 $c|ConvertTo-Json|Set-Content -LiteralPath $cfg -Encoding utf8NoBOM
 & $node $runner --init $cfg;if($LASTEXITCODE-ne 0){throw 'Ledger initialization failed'}
 Write-Output "Prepared only; no task/transaction. Dedicated Polygon operator public address: $operator"
 return
}
if(-not(Test-Path -LiteralPath $cfg)){throw 'Run Prepare after approval first'}
$c=Get-Content -LiteralPath $cfg -Raw|ConvertFrom-Json
if($c.chainId-ne 137){throw 'Wrong production chain'}
function Set-Enabled([bool]$enabled){$c.enabled=$enabled;$t=$cfg+'.tmp';$c|ConvertTo-Json|Set-Content -LiteralPath $t -Encoding utf8NoBOM;Move-Item -LiteralPath $t -Destination $cfg -Force}
if($Mode-eq'Activate'){
 if(-not(Test-Path -LiteralPath $secret)){throw 'Dedicated encrypted signer missing'}
 if(Get-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue){throw 'Task already exists; inspect it rather than duplicate'}
 # Check real public state without loading the signing key. Budget may
 # correctly yield not-empty; owner must fund the dedicated wallet separately.
 $report=& $node $runner --plan $cfg;if($LASTEXITCODE-ne 0){throw 'Read-only plan failed'};$read=$report|ConvertFrom-Json
 if([Numerics.BigInteger]::Parse($read.operatorBalanceWei)-lt [Numerics.BigInteger]::Parse($c.maxFeeWei)){throw 'Dedicated gas wallet not funded to the per-mint cap'}
 if($read.status-in @('pending','budget','changed')){throw 'Refill is not eligible; check the pending journal or budget before activating'}
 $pwsh=(Get-Command pwsh -ErrorAction Stop).Source
 $a=New-ScheduledTaskAction -Execute $pwsh -Argument ('-NoProfile -NonInteractive -File "'+$invoke+'" -InstallDir "'+$dir+'"')
 $trigger=New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(2) -RepetitionInterval (New-TimeSpan -Hours 1) -RepetitionDuration (New-TimeSpan -Days 3650)
 $principal=New-ScheduledTaskPrincipal -UserId ([Security.Principal.WindowsIdentity]::GetCurrent().Name) -LogonType Interactive -RunLevel Limited
 $settings=New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes 5)
 Register-ScheduledTask -TaskName $taskName -Action $a -Trigger $trigger -Principal $principal -Settings $settings -Description 'Echoes V1 dedicated gas-only operator, empty-only, max one JST day'|Out-Null
 Set-Enabled $true
 Write-Output 'Activated hourly when this Windows user is logged on; cap and pending journal enforced.'
} elseif($Mode-eq'Stop'){
 Set-Enabled $false
 if(Get-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue){Disable-ScheduledTask -TaskName $taskName|Out-Null}
 & $node $runner --reconcile $cfg
 Write-Output 'Further scheduled sends disabled. A transaction already broadcast may still settle.'
} else {
 Write-Output ("Enabled: "+$c.enabled+"; operator: "+$c.operator+"; max fee wei: "+$c.maxFeeWei+"; total budget wei: "+$c.totalBudgetWei)
 Get-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue|Select-Object TaskName,State
 & $node $runner --plan $cfg
}
