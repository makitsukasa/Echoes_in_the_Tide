# A task invocation reads only its dedicated DPAPI wallet. No .env lookup.
param([Parameter(Mandatory=$true)][string]$InstallDir)
$ErrorActionPreference='Stop'
$allowed=[IO.Path]::GetFullPath((Join-Path $HOME 'Documents\dot-work'))+[IO.Path]::DirectorySeparatorChar
$dir=[IO.Path]::GetFullPath($InstallDir)
if(-not $dir.StartsWith($allowed,[StringComparison]::OrdinalIgnoreCase)){throw 'operator state outside allowed folder'}
$cfg=Join-Path $dir 'operator.json';$runner=Join-Path $PSScriptRoot 'legacy-refill-runner.mjs'
$c=Get-Content -LiteralPath $cfg -Raw|ConvertFrom-Json
if($c.chainId-ne 137){throw 'wrong chain'}
$log=Join-Path $dir 'run.log'
$node=(Get-Command node -ErrorAction Stop).Source
if($c.enabled-ne $true){& $node $runner --reconcile $cfg *>> $log;exit $LASTEXITCODE}
try {
 $enc=Get-Content -LiteralPath (Join-Path $dir 'operator-key.dpapi') -Raw
 $secure=ConvertTo-SecureString $enc
 $ptr=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
 try{$env:ECHOES_REFILL_PRIVATE_KEY=[Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)}
 finally{[Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)}
 $env:ECHOES_REFILL_ENABLE='1'
 & $node $runner --execute $cfg *>> $log
 $code=$LASTEXITCODE
} finally {
 Remove-Item Env:ECHOES_REFILL_PRIVATE_KEY -ErrorAction SilentlyContinue
 Remove-Item Env:ECHOES_REFILL_ENABLE -ErrorAction SilentlyContinue
}
exit $code
