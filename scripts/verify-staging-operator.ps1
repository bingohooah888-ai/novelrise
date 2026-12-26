# PowerShell 7, local terminal only. No browser, callback URL or service key.
$ErrorActionPreference = 'Stop'
if (-not [Environment]::UserInteractive -or [Console]::IsInputRedirected) {
  throw 'Run from a private interactive terminal.'
}
if ($env:NODE_OPTIONS -or $env:NODE_TLS_REJECT_UNAUTHORIZED -eq '0') {
  throw 'Use a clean Node environment with TLS verification.'
}
$cli = Get-Command supabase -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty Source
if (-not $cli) {
  $cli = Get-ChildItem "$env:LOCALAPPDATA/npm-cache/_npx/*/node_modules/.bin/supabase.cmd" |
    Sort-Object LastWriteTime -Descending | Select-Object -First 1 -ExpandProperty FullName
}
if (-not $cli) { throw 'Existing Supabase CLI required.' }
$raw = & $cli projects api-keys --remote=wmlzjgvxgoyrovdhbqbg -o json 2>$null
if ($LASTEXITCODE) { throw 'Staging configuration unavailable.' }
try {
  $key = (($raw -join "`n" | ConvertFrom-Json) |
    Where-Object { $_.type -eq 'publishable' -and $_.name -eq 'default' }).api_key
} catch { throw 'Unexpected Staging configuration.' }
$raw = $null
if ($key -isnot [string] -or $key -notmatch '^sb_publishable_[a-zA-Z0-9_-]{25,}$') {
  throw 'Staging publishable key unavailable.'
}
Write-Host 'NOVELIGHT Staging only. Never enter production credentials.'
Write-Host 'Destination: https://wmlzjgvxgoyrovdhbqbg.supabase.co'
$login = Read-Host 'Staging email' -AsSecureString
$password = Read-Host 'Staging password' -AsSecureString
try {
  $OutputEncoding = [Text.UTF8Encoding]::new($false)
  @{
    email = ([pscredential]::new('input',$login)).GetNetworkCredential().Password
    password = ([pscredential]::new('input',$password)).GetNetworkCredential().Password
    key = $key
  } | ConvertTo-Json -Compress | node "$PSScriptRoot/verify-staging-operator.mjs" 2>$null
  if ($LASTEXITCODE) { throw 'Operator verification failed. No permission granted.' }
} finally {
  $login.Dispose()
  $password.Dispose()
  $key = $null
}
