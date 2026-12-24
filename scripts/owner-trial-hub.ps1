# -Hub is input-only. -OwnerText is an independent one-shot process.
if((!$Hub -and !$OwnerText -and !$OwnerSession) -or ($Hub -and $env:NOVELIGHT_AI_PREPUBLISH_TRIAL_KEY) -or $env:NOVELIGHT_LOCAL_PREPUBLISH){throw 'Unavailable'}
$catalogPath=Join-Path $PSScriptRoot 'owner-trial-hub.mjs'
$transientKey=$env:NOVELIGHT_AI_PREPUBLISH_TRIAL_KEY
try{
  $env:NOVELIGHT_AI_PREPUBLISH_TRIAL_KEY=$null
  $catalog=& node $catalogPath --catalog | ConvertFrom-Json
}finally{$env:NOVELIGHT_AI_PREPUBLISH_TRIAL_KEY=$transientKey;$transientKey=$null}
if($LASTEXITCODE -or $catalog.rows.Count -ne 33){throw 'Catalog unavailable'}
$coverMode=$OwnerSession -and $env:NOVELIGHT_LOCAL_EVIDENCE -ceq 'local-image-one-shot'
$script:marker=$null
$script:busy=$false
$script:cancelled=$false
function Stop-InputBatch {
  $script:cancelled=$true
  if($script:marker -and [IO.File]::Exists($script:marker)){[IO.File]::Delete($script:marker)}
  $message.Text='停止中です。サインアウトまで画面を閉じないでください。'
  $stopButton.Enabled=$false
}
function Write-OwnerCommand($command) {
  if(!$script:child -or $script:cancelled){throw 'Closed'}
  $script:child.StandardInput.WriteLine(($command|ConvertTo-Json -Compress))
  $script:child.StandardInput.Flush()
}
function Read-OwnerSession($child){
  $script:child=$child
  $script:stage='waiting'
  $login.Clear();$secret.Clear();$secret.ClearUndo()
  try{
    while($true){
      $task=$child.StandardOutput.ReadLineAsync()
      while(!$task.IsCompleted){[Windows.Forms.Application]::DoEvents();[Threading.Thread]::Sleep(65)}
      $line=$task.GetAwaiter().GetResult()
      if(!$line){throw 'Closed'}
      $eventData=$line|ConvertFrom-Json
      if($eventData.status -eq 'signed-out'){
        $child.StandardInput.Close()
        if(!$child.WaitForExit(5000) -or $child.ExitCode){throw 'Closed'}
        return $eventData
      }
      if($script:cancelled){continue}
      if($eventData.status -eq 'rights' -and $coverMode){
        $script:stage='rights'
        $mode.Text='本人認証済み / 画像生成は停止中'
        $summary.Text="候補 $($eventData.sha.Substring(0,12))   /   表紙1枚・本人の確認が必要です"
        $balance.Text=('   残予算 ${0:F9}   /   予約なし' -f ($eventData.remaining/1e9))
        $login.Visible=$loginLabel.Visible=$passwordLabel.Visible=$secret.Visible=$false
        $rights.Visible=$true
        $startButton.Enabled=$false;$startButton.Text='権利確認待ち'
        $message.Text='「表紙の権利確認」を押してください。この確認で画像生成やキー発行は行いません。'
      }elseif($eventData.status -eq 'authenticated'){
        if($coverMode -and (!$eventData.coverChecked -or !$eventData.cover)){throw 'Stopped'}
        $secret.Visible=$passwordLabel.Visible=$true
        $script:stage='key'
        $mode.Text='本人認証済み  /  実行許可待ち'
        $summary.Text="候補 $($eventData.sha.Substring(0,12))   /   キーはこのセッションだけで使用"
        $balance.Text=('   認証時の残予算 ${0:F9}   /   実行待ち' -f ($eventData.remaining/1e9))
        $login.Visible=$loginLabel.Visible=$false
        $passwordLabel.Text='一時キー（非表示）'
        $secret.Enabled=$true
        $startButton.Text='キーと許可を確認'
        $startButton.Enabled=$true
        $message.Text='本人認証済み。別途許可されたキーだけを入力してください。この操作では実行しません。'
        $rights.Visible=!($eventData.PSObject.Properties['coverChecked'] -and $eventData.coverChecked)
        if($eventData.coverChecked){$message.Text='表紙の本人申告と入力を確認しました。画像生成は無効です。'}
        if($coverMode){$message.Text='権利申告済み。別途実行承認がある場合のみ一時キーを入力してください。画像生成はまだ行いません。';$secret.AccessibleName='一時キー（非表示）'}
        $secret.Focus()|Out-Null
      }elseif($eventData.status -eq 'prepared'){
        $script:choice=$eventData
        $script:stage='prepared'
        $secret.Visible=$passwordLabel.Visible=$false
        $mode.Text='準備完了  /  未開始・実行不可'
        $summary.Text="開始受付 $([DateTimeOffset]::FromUnixTimeMilliseconds($eventData.until).LocalDateTime.ToString('HH:mm:ss')) まで   /   開始後10分間"
        $startButton.Text='試用開始'
        $startButton.Enabled=$true
        $message.Text=if($coverMode){'準備完了から10分以内に「試用開始」を押してください。本人・キー・予算を再確認後、別の10分間が始まります。開始だけでは生成しません。'}else{'「試用開始」で10分間の計測を始めます。生成には機能の選択と個別の確認が必要です。'}
      }elseif($eventData.status -eq 'ready'){
        $script:choice=$eventData
        $script:stage='ready';$mode.Text='本人限定・有料試用 / 個別確認必須'
        $secret.Visible=$passwordLabel.Visible=$false
        $list.Items.Clear()
        foreach($r in $catalog.rows){
          if(!($(if($coverMode){$r.key -ceq 'art-generation'}else{$r.input -or $r.fixture})) -or $r.key -notin $eventData.features){continue}
          $item=[Windows.Forms.ListViewItem]::new($r.role)
          $item.Tag=$r
          foreach($v in @($r.label,'未使用・1回',$(if($r.fixture){'合成データ限定 / '+$r.screen}else{$r.screen}))){[void]$item.SubItems.Add($v)}
          [void]$list.Items.Add($item)
        }
        $list.Enabled=$true
        $end=[DateTimeOffset]::FromUnixTimeMilliseconds($eventData.expires).LocalDateTime
        $lastStart=[DateTimeOffset]::FromUnixTimeMilliseconds($eventData.lastStart).LocalDateTime
        $summary.Text="選択可能 $($list.Items.Count) 件   /   新規受付 $($lastStart.ToString('HH:mm:ss')) まで   /   終了 $($end.ToString('HH:mm:ss'))"
        $balance.Text=('   残予算 ${0:F9}    /    1件の予約上限 250円    /    旧予約保全' -f ($eventData.remaining/1e9))
        $startButton.Text='選択した1件を実行';$startButton.Enabled=$true
        $message.Text='一覧から対象を選んでください。確認後に有料の実AIを1回だけ実行します。'
      }elseif($eventData.status -eq 'cover' -and $coverMode){
        $bytes=[Convert]::FromBase64String($eventData.png)
        $stream=[IO.MemoryStream]::new($bytes)
        try{
          $image=[Drawing.Image]::FromStream($stream,$false,$true)
          if($image.Width -ne 1024 -or $image.Height -ne 1024){throw 'Invalid size'}
          $preview=New-HubField PictureBox '' 25 148 950 404
          $preview.SizeMode='Zoom';$preview.Image=[Drawing.Bitmap]::new($image)
          $preview.BringToFront()
          $window.Add_FormClosed({if($preview.Image){$preview.Image.Dispose()}}.GetNewClosure())
          $balance.Text=('   精算後の残予算 ${0:F9}   /   候補のみ・保存や公開なし。閉じると消去します。' -f ($eventData.remaining/1e9))
        }finally{if($image){$image.Dispose()};$stream.Dispose();[Array]::Clear($bytes,0,$bytes.Length);$eventData.png=$null}
      }elseif($eventData.status -eq 'result'){
        $review.Text=$eventData.display
        $balance.Text=('   精算後の残予算 ${0:F9}    /    旧予約保全' -f ($eventData.remaining/1e9))
      }else{throw 'Stopped'}
    }
  }finally{$script:child=$null;$script:choice=$null;$script:stage='closed'}
}
function Invoke-OwnerChoice {
  if($script:cancelled){return}
  if($script:stage -eq 'key'){
    if(!$secret.Text){return}
    $rights.Visible=$false
    $cmd=@{action='key';value=$secret.Text}
    $secret.Clear();$secret.ClearUndo();$secret.Enabled=$false
  }elseif($script:stage -eq 'prepared'){
    $cmd=@{action='start';challenge=$script:choice.challenge}
  }elseif($script:stage -eq 'ready'){
    if($list.SelectedItems.Count -ne 1){return}
    $row=$list.SelectedItems[0].Tag
    if(!($(if($coverMode){$row.key -ceq 'art-generation'}else{$row.input -or $row.fixture})) -or $row.key -notin $script:choice.features){return}
    $source=if($row.fixture){'合成データ'}else{'本人専用の非公開合成作品'}
    $confirmText=if($coverMode){'表紙案「青い花と灯台。架空の風景。」をOpenAIで1枚生成し、画像を安全審査に送信しますか？ 250円予約。$0.16384は照合基準で請求上限の保証はありません。審査拒否・停止時も課金され得ます。再送なし。'}else{"$($row.label) の入力（$source）を実AIに送信して1回実行しますか？ 予約上限250円。送信後の停止でも課金される場合があります。"}
    if([Windows.Forms.MessageBox]::Show($window,$confirmText,'本人限定の有料試用','YesNo','Warning','Button2') -ne 'Yes'){return}
    $cmd=@{action='run';feature=$row.key;challenge=$script:choice.challenge}
    $review.Clear()
  }else{return}
  $script:stage='waiting';$startButton.Enabled=$list.Enabled=$false
  $message.Text='処理中です。再送せずにお待ちください。'
  if($cmd.action -eq 'key'){$message.Text='許可準備を待っています。「試用開始」が表示されるまで実行できません。'}
  try{Write-OwnerCommand $cmd}catch{Stop-InputBatch}finally{$cmd.Clear()}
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
  if($OwnerSession){$info.ArgumentList.Add('--owner-session')}elseif($OwnerText){$info.ArgumentList.Add('--owner-text')}else{$info.ArgumentList.Add('--owner-input')}
  $process=$null
  try{
    $process=[Diagnostics.Process]::Start($info)
    if(!$OwnerSession){$out=$process.StandardOutput.ReadToEndAsync()}
    $err=$process.StandardError.ReadToEndAsync()
    $process.StandardInput.WriteLine(($payload|ConvertTo-Json -Compress))
    if($OwnerSession){$payload.Clear();return Read-OwnerSession $process}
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
$message=New-HubField Label 'テキスト32件は本人処理済みです。画像は権利確認と別途許可が必要です。' 25 577 950 48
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
    if($coverMode -and $row.key -cne 'art-generation'){continue}
    if($filter.SelectedIndex -eq 4 -and !$row.input){continue}
    if($filter.SelectedIndex -eq 5 -and ($row.input -or $row.key -eq 'prepublish-check')){continue}
    if($filter.SelectedIndex -in @(1,2,3) -and $row.role -ne $filter.Text){continue}
    $item=[Windows.Forms.ListViewItem]::new([string]$row.role)
    $item.Tag=$row
    [void]$item.SubItems.Add([string]$row.label)
    $shown=switch($row.state){'入力確認待ち'{'使用済み（記録）'} '条件待ち'{if($row.key -eq 'art-generation'){'権利確認待ち'}else{'使用済み（記録）'}} default{$row.state}}
    [void]$item.SubItems.Add([string]$shown)
    [void]$item.SubItems.Add([string]$row.reason)
    if($row.state -eq '入力確認済み'){$item.ForeColor=[Drawing.Color]::DarkGreen}
    if($row.state -eq '入力要確認'){$item.ForeColor=[Drawing.Color]::Firebrick}
    if($list.Items.Count%2){$item.BackColor=[Drawing.Color]::AliceBlue}
    [void]$list.Items.Add($item)
  }
  $list.EndUpdate()
  $summary.Text="全 $($all.Count) 機能    本人処理済み 32    画像保留 1    実行許可 0"
  $kind=if($script:report.status -in @('checked','fixtures')){'照合時点'}else{'引継ぎ値'}
  $balance.Text=('   {0}     保守的累計 ${1:F9}      残予算 ${2:F9}      旧予約 250円を保全    /    追加予約なし' -f $kind,($script:report.prior/1e9),($script:report.remaining/1e9))
  $detail.Text='機能を選択すると識別名と必要条件を確認できます。'
}
$filter.Add_SelectedIndexChanged({Show-HubRows})
$list.Add_SelectedIndexChanged({
  if($list.SelectedItems.Count -eq 1){$row=$list.SelectedItems[0].Tag;$detail.Text="$($row.screen)    /    $($row.key)    /    $($row.reason)"}
})
$window.Add_FormClosing({param($sender,$eventArgs) if($script:busy){$eventArgs.Cancel=$true;Stop-InputBatch}})
$stopButton.Add_Click({Stop-InputBatch})
$startButton.Add_Click({
  if($OwnerSession){
    if($script:busy){Invoke-OwnerChoice;return}
    if(!$login.Text.Trim() -or !$secret.Text -or $script:stage -eq 'closed'){return}
    $script:busy=$true;$startButton.Enabled=$login.Enabled=$secret.Enabled=$false
    $stopButton.Enabled=$true;$message.Text='本人認証と会計を照合中です。';$window.Refresh()
    try{
      $done=Invoke-NovelightTrial 'owner-session' $login.Text.Trim() $secret.Text
      if($done.status -ne 'signed-out'){throw 'Stop'}
      $message.Text='サインアウト済み。キーの失効とサーバー側の停止を確認してください。'
    }catch{$message.Text='安全停止しました。再送せず、セッション・キー・会計を確認してください。'}
    finally{
      $login.Clear();$secret.Clear();$secret.ClearUndo();$script:busy=$false
      $script:stage='closed';$startButton.Enabled=$stopButton.Enabled=$list.Enabled=$secret.Enabled=$false
      $rights.Visible=$false
      $mode.Text='セッション終了・実行停止';$summary.Text='追加実行はできません';$list.Items.Clear()
    }
    return
  }
  if($script:busy -or !$login.Text.Trim() -or !$secret.Text){$message.Text='Staging 専用のメールアドレスとパスワードを入力してください。';return}
  if($OwnerText){
    if($script:attempted -or [Windows.Forms.MessageBox]::Show($window,"$($chosen.label) を実AIで1回だけ実行します。予約上限250円。送信後の停止でも課金される場合があります。",'本人限定の実行確認','YesNo','Warning','Button2') -ne 'Yes'){return}
    $script:attempted=$true;$script:busy=$true;$script:cancelled=$false
    $startButton.Enabled=$login.Enabled=$secret.Enabled=$false;$stopButton.Enabled=$true
    $message.Text='本人認証と今回のセッションに対する個別許可を照合中です。再送しないでください。'
    $window.Refresh()
    try{
      $result=Invoke-NovelightTrial 'owner-text' $login.Text.Trim() $secret.Text
      if($result.status -ne 'complete' -or $result.feature -cne $chosen.key -or !$result.display){throw 'Stopped'}
      $message.Text='終了・サインアウト済み。残高は実行前の記録です。'
      $list.Visible=$false
      $review=New-HubField TextBox '' 25 156 951 286
      $review.Multiline=$true;$review.ReadOnly=$true;$review.ScrollBars='Vertical';$review.Height=286
      $review.Text=$result.display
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
if($OwnerSession){
  $rights=New-HubField Button '表紙の権利確認のみ（任意）' 25 510 330 50
  $rights.Visible=$false
  $rights.Add_Click({
    if($script:stage -notin @('key','rights') -or $script:cancelled -or $secret.Text){return}
    if([Windows.Forms.MessageBox]::Show($window,'本人専用作品の表紙案「青い花と灯台。架空の風景。」の利用権利を確認しましたか？ この場で入力のみ確認し、生成・保存はしません。','画像の権利確認','YesNo','Question','Button2') -ne 'Yes'){return}
    $script:stage='waiting';$rights.Visible=$startButton.Enabled=$secret.Enabled=$false
    try{Write-OwnerCommand @{action='cover-rights';confirmed=$true}}catch{Stop-InputBatch}
  })
  if($coverMode){$rights.Text='表紙の権利確認'}
  $script:stage='login'
  $window.Text='NOVELIGHT | 本人限定・統合試用'
  $mode.Text='実AI有料試用  /  本人認証待ち';$mode.ForeColor=[Drawing.Color]::Firebrick
  $filter.Enabled=$false;$summary.Text='準備は認証後最大10分・試用開始から10分・各機能1回まで'
  if($coverMode){$mode.Text='表紙候補1枚 / 本人認証待ち';$summary.Text='青い花と灯台。架空の風景。 / 1024角・PNG・low・自動保存なし'}
  $list.Height=159;$list.Enabled=$false
  $review=New-HubField TextBox '' 25 323 950 122
  $review.Multiline=$true;$review.ReadOnly=$true;$review.ScrollBars='Vertical';$review.Height=122
  $startButton.Text='本人認証のみ';$startButton.Enabled=$true
  $stopButton.Text='終了'
  $message.Text='Stagingの本人アカウントで認証します。認証だけで生成や予約は行いません。'
  $footer.Text='同じ本人セッションで1件ずつ選択します。自動実行・再送なし。終了時にサインアウトします。'
}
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
    if(!$secret.UseSystemPasswordChar -or $stopButton.Enabled){throw 'Invalid form'}
    if($coverMode){
      if($list.Items.Count -ne 1 -or $list.Items[0].Tag.key -cne 'art-generation' -or $list.Enabled -or $script:stage -ne 'login' -or $startButton.Text -ne '本人認証のみ'){throw 'Invalid cover form'}
    }elseif($list.Items.Count -ne 33){throw 'Invalid catalog'}
    'Hub ready'
  }else{[void]$window.ShowDialog()}
}finally{$secret.Clear();$window.Dispose()}
