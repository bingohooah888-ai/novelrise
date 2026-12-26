#requires -Version 7.2
param([switch]$CheckOnly,[switch]$Hub,[switch]$OwnerText,[switch]$OwnerSession,[switch]$LocalPages,[switch]$OwnerContinuation)
$ErrorActionPreference='Stop'
if($OwnerSession -and ($Hub -or $OwnerText -or $env:NOVELIGHT_AI_PREPUBLISH_TRIAL_KEY -or (!$CheckOnly -and $env:NOVELIGHT_LOCAL_OWNER_TEXT -cne 'approved-session'))){throw 'Owner session unavailable'}
if($OwnerText -and ($Hub -or $CheckOnly -or $env:NOVELIGHT_LOCAL_OWNER_TEXT -cne 'approved-once' -or !$env:NOVELIGHT_OWNER_OPERATION -or !$env:NOVELIGHT_OWNER_FEATURE -or !$env:NOVELIGHT_AI_PREPUBLISH_TRIAL_KEY)){throw 'Owner trial unavailable'}
# Detached Windows PowerShell hosts can otherwise decode Node output as OEM text.
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
if ($env:NODE_OPTIONS -or $env:NODE_TLS_REJECT_UNAUTHORIZED -eq '0' -or $env:VERCEL -or $env:VERCEL_ENV) { throw 'Unsafe runtime' }
$runner=Join-Path $PSScriptRoot 'local-prepublish.mjs'
function Invoke-NovelightTrial([string]$action,[string]$email,[string]$password) {
  $cli=(Get-ChildItem "$env:LOCALAPPDATA/npm-cache/_npx/*/node_modules/.bin/supabase.cmd" | Sort-Object LastWriteTime -Descending | Select-Object -First 1).FullName
  if (!$cli) { throw 'Existing Supabase CLI required' }
  $temporary=$env:NOVELIGHT_AI_PREPUBLISH_TRIAL_KEY
  try{
    $env:NOVELIGHT_AI_PREPUBLISH_TRIAL_KEY=$null
    $raw=& $cli projects api-keys --remote=wmlzjgvxgoyrovdhbqbg --reveal -o json 2>$null
  }finally{$env:NOVELIGHT_AI_PREPUBLISH_TRIAL_KEY=$temporary;$temporary=$null}
  if ($LASTEXITCODE) {throw 'Staging unavailable'}
  try {
    $keys=($raw -join "`n"|ConvertFrom-Json)
    $pub=($keys|Where-Object {$_.type -eq 'publishable' -and $_.name -eq 'default'}).api_key
    $srv=($keys|Where-Object {$_.type -eq 'secret' -and $_.name -eq 'default'}).api_key
    $OutputEncoding=[Text.UTF8Encoding]::new($false)
    $payload=@{pub=$pub;srv=$srv;action=$action;email=$email;password=$password}
    if($OwnerContinuation){
      if($action -cne 'owner-continuation' -or $LocalPages -or $CheckOnly -or $OwnerSession -or $Hub -or $OwnerText -or $env:NOVELIGHT_AI_PREPUBLISH_TRIAL_KEY -or $env:NOVELIGHT_LOCAL_OWNER_TEXT -cne 'approved-session'){throw 'Owner continuation unavailable'}
      if(!$env:NOVELIGHT_LOCAL_EVIDENCE){
        # Text window. No secrets in argv, files, the browser, or app logs.
        $info=[Diagnostics.ProcessStartInfo]::new((Get-Command node.exe).Source)
        $info.UseShellExecute=$false
        $info.CreateNoWindow=$true
        $info.RedirectStandardInput=$true
        $info.RedirectStandardOutput=$true
        $info.StandardInputEncoding=[Text.UTF8Encoding]::new($false)
        foreach($arg in @($runner,'--owner-continuation','--text-window')){$info.ArgumentList.Add($arg)}
        $child=[Diagnostics.Process]::Start($info)
        try {
          $child.StandardInput.WriteLine(($payload|ConvertTo-Json -Compress))
          $sent=$false
          while($null -ne ($line=$child.StandardOutput.ReadLine())){
            $eventData=$line|ConvertFrom-Json
            Write-Output $line
            if(!$eventData.authenticated -or $sent){continue}
            Add-Type -AssemblyName System.Windows.Forms
            $form=[Windows.Forms.Form]::new()
            $form.Text='NOVELIGHT | Staging 本人限定・テキスト'
            $form.ClientSize=[Drawing.Size]::new(540,154)
            $form.StartPosition='CenterScreen'
            $form.Topmost=$true
            $label=[Windows.Forms.Label]::new()
            $label.SetBounds(18,16,504,40)
            $label.Text='一時キー（非表示）　本人専用の制限付きキー1件のみ。格納では利用時間も生成も開始しません。'
            $secret=[Windows.Forms.TextBox]::new()
            $secret.UseSystemPasswordChar=$true
            $secret.SetBounds(18,62,504,26)
            $ok=[Windows.Forms.Button]::new()
            $ok.Text='このプロセスに格納'
            $ok.SetBounds(322,102,200,36)
            $ok.DialogResult='OK'
            $form.Controls.AddRange(@($label,$secret,$ok))
            $watch=[Windows.Forms.Timer]::new()
            $watch.Interval=1000
            $watch.Add_Tick({if($child.HasExited){$form.Close()}})
            try {
              $watch.Start()
              if($form.ShowDialog() -ne 'OK' -or !$secret.UseSystemPasswordChar -or $secret.Text -cnotmatch '^sk-proj-[A-Za-z0-9_-]{20,}$'){throw 'Key entry cancelled'}
              $child.StandardInput.WriteLine($secret.Text)
              $sent=$true
            }finally{
              $watch.Dispose()
              $secret.Clear()
              $form.Dispose()
            }
          }
          $child.WaitForExit()
          if($child.ExitCode){throw 'Window stopped'}
        }finally{
          $child.StandardInput.Close()
          if(!$child.HasExited){$child.Kill()}
          $child.Dispose()
        }
        return
      }
      $hidden=Read-Host 'Staging only - separately approved temporary key' -AsSecureString
      try {
        $payload.continuationKey=[Net.NetworkCredential]::new('', $hidden).Password
        $payload | ConvertTo-Json -Compress | node $runner --owner-continuation
        if($LASTEXITCODE){throw 'Continuation stopped'}
      } finally {
        $payload.continuationKey=$null
        $hidden.Dispose()
      }
      return
    }
    if($LocalPages){
      if($action -cne 'local-pages' -or $OwnerSession -or $Hub -or $OwnerText -or $temporary){throw 'Input only'}
      $payload | ConvertTo-Json -Compress | node $runner --local-pages
      if($LASTEXITCODE){throw 'Local pages stopped'}
      return
    }
    if($OwnerSession){
      if($action -cne 'owner-session'){throw 'Unavailable'}
      return Invoke-InputBatch $payload
    }
    if($OwnerText){
      if($action -cne 'owner-text'){throw 'Unavailable'}
      $payload.feature=$env:NOVELIGHT_OWNER_FEATURE
      $payload.confirmedOperation=$env:NOVELIGHT_OWNER_OPERATION
      return Invoke-InputBatch $payload
    }
    if($Hub){
      if($action -notin @('hub','fixtures')){throw 'Input only'}
      return Invoke-InputBatch $payload
    }
    $output=$payload|ConvertTo-Json -Compress|node $runner 2>$null
    if ($LASTEXITCODE) {throw 'Denied'}
    return ($output|ConvertFrom-Json)
  } catch {throw 'Staging check failed'}
}
if($OwnerContinuation){Invoke-NovelightTrial 'owner-continuation' '' '';return}
if($LocalPages){Invoke-NovelightTrial 'local-pages' '' '';return}
Add-Type -AssemblyName System.Windows.Forms
[Windows.Forms.Application]::EnableVisualStyles()
if($Hub -or $OwnerText -or $OwnerSession){
  . (Join-Path $PSScriptRoot 'owner-trial-hub.ps1')
  return
}
$form=[Windows.Forms.Form]::new()
$form.Text='NOVELIGHT  |  投稿前チェック'
$form.StartPosition='CenterScreen'
$form.BackColor=[Drawing.Color]::FromArgb(248,248,242)
$form.ClientSize=[Drawing.Size]::new(610,636)
$form.AutoScroll=$true
$form.Font=[Drawing.Font]::new('Yu Gothic UI',11)
function Add-TrialControl($kind,$label,$x,$y,$width,$height) {
  $c=New-Object "System.Windows.Forms.$kind"
  $c.Text=$label
  $c.SetBounds($x,$y,$width,$height)
  $c.ForeColor=[Drawing.Color]::FromArgb(20,57,61)
  $form.Controls.Add($c)
  return $c
}
$title=Add-TrialControl Label 'NOVELIGHT    /    投稿前チェック' 24 16 560 38
$title.Font=[Drawing.Font]::new('Yu Gothic UI',17,[Drawing.FontStyle]::Bold)
$notice=Add-TrialControl Label "運営者本人限定   ·   Staging 専用   ·   本番の資格は入力しないでください。`n接続先   https://wmlzjgvxgoyrovdhbqbg.supabase.co" 24 60 560 52
$sample=(node $runner --text | ConvertFrom-Json).text
if (!$sample -or !$sample.StartsWith('架空の村に')){throw 'No fixed input'}
$fixture=Add-TrialControl Label $sample 24 118 560 94
$fixture.Padding=[Windows.Forms.Padding]::new(10)
$fixture.BackColor=[Drawing.Color]::White
$details=Add-TrialControl Label "送信対象は上記の架空文のみ。作品本文は使用しません。`n1回限定・許可後10分以内・会計予約上限250円。自動再送なし。" 24 226 560 54
$state=Add-TrialControl Label '会計の停止状態を確認しています。' 24 287 560 58
$state.ForeColor=[Drawing.Color]::FromArgb(142,70,25)
$eLabel=Add-TrialControl Label 'Staging メール' 24 355 150 30
$login=Add-TrialControl TextBox '' 178 350 400 32
$pLabel=Add-TrialControl Label 'パスワード' 24 397 150 30
$secret=Add-TrialControl TextBox '' 178 392 400 32
$secret.UseSystemPasswordChar=$true
$consent=Add-TrialControl CheckBox '架空文の外部送信と1回分の費用に同意します。' 24 435 560 36
$check=Add-TrialControl Button '本人確認のみ・無料' 24 482 218 49
$run=Add-TrialControl Button '架空入力で公開前チェックを1回実行' 256 482 328 49
$footer=Add-TrialControl Label "確認・実行の終了時にサインアウトします。結果不明の場合は再送せず、`nこの画面を閉じて会計記録を確認してください。" 24 551 560 58
$script:ready=$false
$script:used=$false
$run.Enabled=$consent.Enabled=$check.Enabled=$false
function Get-TrialReadiness {
  try {
    $result=Invoke-NovelightTrial 'status' '' ''
    $script:ready=$result.status -eq 'ready'
    $state.Text=if ($script:ready) {'本人認証後、許可されている1回だけ実行できます。'} else {"実AIは停止中です。会計の通常実行はOFF、予算は0です。`n現在は実行許可がありません。本人確認は試用直前で構いません。"}
    $check.Enabled=$true
    $consent.Enabled=$script:ready
  } catch { $state.Text='会計の停止状態を確認できません。操作を停止しました。' }
}
$consent.Add_CheckedChanged({$run.Enabled=$script:ready -and !$script:used -and $consent.Checked})
function Submit-Trial([string]$action) {
  if (!$login.Text -or !$secret.Text) {$state.Text='Staging専用の認証情報が必要です。';return}
  if ($action -eq 'execute') {
    if (!$script:ready -or $script:used -or !$consent.Checked){return}
    $script:used=$true
  }
  $run.Enabled=$check.Enabled=$consent.Enabled=$false
  $state.Text='確認中です。ウィンドウを閉じないでください。'
  $form.Refresh()
  try {
    $r=Invoke-NovelightTrial $action $login.Text $secret.Text
    if ($r.status -eq 'verified') {
      $state.Text='本人確認に成功し、サインアウトしました。課金はありません。'
      $check.Enabled=$true
      $consent.Checked=$false
      $consent.Enabled=$script:ready
    } elseif ($r.status -eq 'complete') {
      $state.Text='1回の実行を終了し、サインアウトしました。'
      $message=if ($r.items.Count) {$r.items -join "`n"} else {'確認候補はありません。'}
      [void][Windows.Forms.MessageBox]::Show($form,$message,'確認結果')
    } else {throw 'Denied'}
  } catch {$state.Text="安全のため停止しました。再送しないでください。`n実行操作の後は会計とセッションの状態を確認してください。"}
  finally {$secret.Clear();$login.Clear()}
}
$check.Add_Click({Submit-Trial 'check'})
$run.Add_Click({Submit-Trial 'execute'})
$form.Add_Shown({
  $form.Show()
  $form.Activate()
  $form.Refresh()
  Get-TrialReadiness
})
try {
  if ($CheckOnly) {
    Get-TrialReadiness
    if (!$check.Enabled -or $run.Enabled -or $consent.Enabled -or !$secret.UseSystemPasswordChar){throw 'Unexpected state'}
    Write-Output 'Staging connected, trial disabled'
  } else {[void]$form.ShowDialog()}
} finally {$secret.Clear();$form.Dispose()}
