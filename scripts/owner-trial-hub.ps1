# -Hub is input-only. -OwnerText is an independent one-shot process.
if((!$Hub -and !$OwnerText) -or ($Hub -and $env:NOVELIGHT_AI_PREPUBLISH_TRIAL_KEY) -or $env:NOVELIGHT_LOCAL_PREPUBLISH){throw 'Unavailable'}
$catalogPath=Join-Path $PSScriptRoot 'owner-trial-hub.mjs'
$transientKey=$env:NOVELIGHT_AI_PREPUBLISH_TRIAL_KEY
try{
  $env:NOVELIGHT_AI_PREPUBLISH_TRIAL_KEY=$null
  $catalog=& node $catalogPath --catalog | ConvertFrom-Json
}finally{$env:NOVELIGHT_AI_PREPUBLISH_TRIAL_KEY=$transientKey;$transientKey=$null}
if($LASTEXITCODE -or $catalog.rows.Count -ne 33){throw 'Catalog unavailable'}
$script:marker=$null
$script:busy=$false
$script:cancelled=$false
function Stop-InputBatch {
  $script:cancelled=$true
  if($script:marker -and [IO.File]::Exists($script:marker)){[IO.File]::Delete($script:marker)}
  $message.Text='停止中です。サインアウトまで画面を閉じないでください。'
  $stopButton.Enabled=$false
}
function Invoke-InputBatch($payload){
  # Empty, random cancellation marker. Credentials go only to the child stdin.
  $script:marker=[IO.Path]::GetTempFileName()
  $payload.marker=$script:marker
  $info=[Diagnostics.ProcessStartInfo]::new((Get-Command node.exe -CommandType Application | Select-Object -First 1).Source)
  $info.UseShellExecute=$false
  $info.RedirectStandardInput=$info.RedirectStandardOutput=$info.RedirectStandardError=$true
  $info.StandardInputEncoding=$info.StandardOutputEncoding=[Text.UTF8Encoding]::new($false)
  $info.CreateNoWindow=$true
  $info.ArgumentList.Add($runner)
  if($OwnerText){$info.ArgumentList.Add('--owner-text')}else{$info.ArgumentList.Add('--owner-input')}
  $process=$null
  try{
    $process=[Diagnostics.Process]::Start($info)
    $out=$process.StandardOutput.ReadToEndAsync()
    $err=$process.StandardError.ReadToEndAsync()
    $process.StandardInput.WriteLine(($payload|ConvertTo-Json -Compress))
    $process.StandardInput.Close()
    $payload.Clear()
    while(!$process.WaitForExit(100)){[Windows.Forms.Application]::DoEvents()}
    if($process.ExitCode -or $script:cancelled){throw 'Stopped'}
    return ($out.GetAwaiter().GetResult()|ConvertFrom-Json)
  }finally{
    if($process){$process.Dispose()}
    if([IO.File]::Exists($script:marker)){[IO.File]::Delete($script:marker)}
    $script:marker=$null
  }
}
$window=[Windows.Forms.Form]::new()
$window.Text='NOVELIGHT  |  本人限定・統合試用（Staging）  33機能の記録'
$window.StartPosition='CenterScreen'
$window.ClientSize=[Drawing.Size]::new(1000,704)
$window.AutoScroll=$true
$window.BackColor=[Drawing.Color]::FromArgb(246,248,250)
$window.Font=[Drawing.Font]::new('Yu Gothic UI',10)
function New-HubField($type,$label,$x,$y,$w,$h){
  $control=New-Object "System.Windows.Forms.$type"
  $control.Text=$label
  $control.SetBounds($x,$y,$w,$h)
  $control.ForeColor=[Drawing.Color]::FromArgb(25,50,67)
  $window.Controls.Add($control)
  return $control
}
$title=New-HubField Label 'NOVELIGHT    /    本人限定・統合試用' 23 14 650 44
$title.Font=[Drawing.Font]::new('Yu Gothic UI',17,[Drawing.FontStyle]::Bold)
$mode=New-HubField Label 'STAGING   •   実AI停止中   /   課金なし' 690 23 297 31
$mode.ForeColor=[Drawing.Color]::DarkGreen
$balance=New-HubField Label '' 25 65 953 35
$balance.BackColor=[Drawing.Color]::FromArgb(224,236,243)
$balance.TextAlign='MiddleLeft'
$filter=New-HubField ComboBox '' 25 115 189 34
$filter.DropDownStyle='DropDownList'
$filter.Items.AddRange([object[]]@('全機能','作者','読者','管理者','本人入力 10件','検証用 22件'))
$filter.SelectedIndex=0
$summary=New-HubField Label '' 231 119 740 31
$list=New-HubField ListView '' 25 156 951 286
$list.View='Details'
$list.FullRowSelect=$true
$list.MultiSelect=$false
$list.HideSelection=$false
$list.HeaderStyle='Nonclickable'
$list.AccessibleName='試用機能と接続条件'
[void]$list.Columns.Add('対象',82)
[void]$list.Columns.Add('機能',201)
[void]$list.Columns.Add('状態',126)
[void]$list.Columns.Add('入力範囲・必要条件',512)
$detail=New-HubField Label '' 25 453 950 35
$loginLabel=New-HubField Label 'Staging メール' 25 497 135 25
$passwordLabel=New-HubField Label 'Staging 専用パスワード' 380 497 250 25
$login=New-HubField TextBox '' 25 525 332 30
$secret=New-HubField TextBox '' 380 525 269 30
$secret.UseSystemPasswordChar=$true
$login.AccessibleName='Staging メール'
$secret.AccessibleName='Staging 専用パスワード'
$startButton=New-HubField Button '対象を選択してください' 668 510 206 50
$startButton.BackColor=[Drawing.Color]::FromArgb(18,79,93)
$startButton.ForeColor=[Drawing.Color]::White
$stopButton=New-HubField Button '停止' 885 510 91 50
$stopButton.Enabled=$false
$message=New-HubField Label '12月23日の記録を表示中。本人入力10件と合成入力21件は確認済みです。再確認は不要です。' 25 577 950 48
$footer=New-HubField Label "接続先   https://wmlzjgvxgoyrovdhbqbg.supabase.co   /   確認後に自動サインアウト`n検証用の購読資格・管理者権限は合成データ限定。画像は権利未確認時の拒否のみ。全機能で実行停止中。" 25 635 955 60
$footer.ForeColor=[Drawing.Color]::DimGray
$script:report=$catalog
function Show-HubRows {
  $all=$script:report.rows
  $startButton.Enabled=!$script:busy -and $filter.SelectedIndex -in @(4,5)
  $startButton.Text=switch($filter.SelectedIndex){4{'本人入力のみ再確認'} 5{'合成入力のみ再確認'} default{'確認対象を選択'}}
  $list.BeginUpdate()
  $list.Items.Clear()
  foreach($row in $all){
    if($filter.SelectedIndex -eq 4 -and !$row.input){continue}
    if($filter.SelectedIndex -eq 5 -and ($row.input -or $row.key -eq 'prepublish-check')){continue}
    if($filter.SelectedIndex -in @(1,2,3) -and $row.role -ne $filter.Text){continue}
    $item=[Windows.Forms.ListViewItem]::new([string]$row.role)
    $item.Tag=$row
    [void]$item.SubItems.Add([string]$row.label)
    $shown=switch($row.state){'入力確認待ち'{'本人確認済（記録）'} '条件待ち'{if($row.key -eq 'art-generation'){'権利確認待ち'}else{'合成済（記録）'}} default{$row.state}}
    [void]$item.SubItems.Add([string]$shown)
    [void]$item.SubItems.Add([string]$row.reason)
    if($row.state -eq '入力確認済み'){$item.ForeColor=[Drawing.Color]::DarkGreen}
    if($row.state -eq '入力要確認'){$item.ForeColor=[Drawing.Color]::Firebrick}
    if($list.Items.Count%2){$item.BackColor=[Drawing.Color]::AliceBlue}
    [void]$list.Items.Add($item)
  }
  $list.EndUpdate()
  $summary.Text="全 $($all.Count) 機能    使用済み 1    本人入力 10    合成入力 21    画像保留 1    実行許可 0"
  $kind=if($script:report.status -in @('checked','fixtures')){'照合時点'}else{'引継ぎ値'}
  $balance.Text=('   {0}     保守的累計 ${1:F7}      残予算 ${2:F7}      旧予約 250円を保全    /    追加予約なし' -f $kind,($script:report.prior/1e9),($script:report.remaining/1e9))
  $detail.Text='機能を選択すると識別名と必要条件を確認できます。'
}
$filter.Add_SelectedIndexChanged({Show-HubRows})
$list.Add_SelectedIndexChanged({
  if($list.SelectedItems.Count -eq 1){$row=$list.SelectedItems[0].Tag;$detail.Text="$($row.screen)    /    $($row.key)    /    $($row.reason)"}
})
$window.Add_FormClosing({param($sender,$eventArgs) if($script:busy){$eventArgs.Cancel=$true;Stop-InputBatch}})
$stopButton.Add_Click({Stop-InputBatch})
$startButton.Add_Click({
  if($script:busy -or !$login.Text.Trim() -or !$secret.Text){$message.Text='Staging 専用のメールアドレスとパスワードを入力してください。';return}
  if($OwnerText){
    if($script:attempted -or [Windows.Forms.MessageBox]::Show($window,"$($chosen.label) を実AIで1回だけ実行します。予約上限250円。送信後の停止でも課金される場合があります。",'本人限定の実行確認','YesNo','Warning','Button2') -ne 'Yes'){return}
    $script:attempted=$true;$script:busy=$true;$script:cancelled=$false
    $startButton.Enabled=$login.Enabled=$secret.Enabled=$false;$stopButton.Enabled=$true
    $message.Text='本人認証と今回のセッションに対する個別許可を照合中です。再送しないでください。'
    $window.Refresh()
    try{
      $result=Invoke-NovelightTrial 'owner-text' $login.Text.Trim() $secret.Text
      if($result.status -ne 'complete' -or $result.feature -cne $chosen.key -or !$result.review.kind){throw 'Stopped'}
      $message.Text='終了・サインアウト済み。残高は実行前の記録です。'
      $list.Visible=$false
      $review=New-HubField TextBox '' 25 156 951 286
      $review.Multiline=$true;$review.ReadOnly=$true;$review.ScrollBars='Vertical';$review.Height=286
      $review.Text=($result.review|ConvertTo-Json -Depth 14)
    }catch{$message.Text='停止しました。送信・精算・サインアウトの状態が不明です。再送せず会計を確認してください。'}
    finally{$env:NOVELIGHT_AI_PREPUBLISH_TRIAL_KEY=$null;$login.Clear();$secret.Clear();$secret.ClearUndo();$script:busy=$false;$stopButton.Enabled=$false}
    return
  }
  $script:busy=$true;$script:cancelled=$false
  $startButton.Enabled=$filter.Enabled=$login.Enabled=$secret.Enabled=$false
  $stopButton.Enabled=$true
  $script:report=$catalog;Show-HubRows
  $message.Text='本人認証と入力を確認しています。最大約2分かかります。'
  $window.Refresh()
  try{
    $action=if($filter.SelectedIndex -eq 5){'fixtures'}elseif($filter.SelectedIndex -eq 4){'hub'}else{throw 'Selection'}
    $data=Invoke-NovelightTrial $action $login.Text.Trim() $secret.Text
    if($action -eq 'fixtures'){
      if($data.status -ne 'fixtures' -or $data.synthetic -ne $true -or $data.enabled -ne $false -or $data.rows.Count -ne 22){throw 'Unavailable'}
      $data.rows=@($catalog.rows | Where-Object {$_.input -or $_.key -eq 'prepublish-check'})+@($data.rows)
      $data.status='checked'
    }
    if($data.status -ne 'checked' -or $data.rows.Count -ne 33 -or $data.enabled -ne $false){throw 'Unavailable'}
    $script:report=$data;Show-HubRows
    $message.Text="今回の入力確認済み $(@($data.rows|Where-Object state -in @('入力確認済み','合成入力確認済み')).Count) 件。サインアウト済み。実AIは停止中です。"
  }catch{
    $message.Text='安全のため停止しました。実AIの実行はありません。再送せずセッションの状態をご確認ください。'
  }finally{
    $login.Clear();$secret.Clear();$secret.ClearUndo()
    $script:busy=$false
    $stopButton.Enabled=$false
    $startButton.Enabled=$filter.Enabled=$login.Enabled=$secret.Enabled=$true
  }
})
Show-HubRows
if($OwnerText){
  $chosen=@($catalog.rows|Where-Object {$_.key -ceq $env:NOVELIGHT_OWNER_FEATURE -and $_.input})
  if($chosen.Count -ne 1){throw 'Outside scope'}
  $chosen=$chosen[0];$script:attempted=$false
  $window.Text='NOVELIGHT | 本人限定・実AI個別試用'
  $mode.Text='実AI 個別試用  /  有料・1回限り';$mode.ForeColor=[Drawing.Color]::Firebrick
  $filter.Enabled=$false;$summary.Text="対象  $($chosen.label)   /   $($chosen.screen)   /   本人の合成作品のみ"
  $balance.Text='   1回の予約上限 250円   /   旧予約は保全   /   残予算は送信前にサーバー照合'
  $message.Text="対象  $($chosen.label)   $($chosen.reason)"
  $footer.Text='実行時のみ個別許可を照合します。自動再送なし。終了後は現在のセッションをサインアウトします。'
  $startButton.Text='実AIで1回実行';$startButton.Enabled=$true
}
try{
  if($CheckOnly){
    if(!$secret.UseSystemPasswordChar -or $list.Items.Count -ne 33 -or $stopButton.Enabled){throw 'Invalid form'}
    'Hub ready'
  }else{[void]$window.ShowDialog()}
}finally{$secret.Clear();$window.Dispose()}
