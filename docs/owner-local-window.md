# 通常画面の本人限定利用枠

対象は承認済みのクリーンな SHA、ローカルの通常画面、本人専用 Staging、既存の非公開合成入力のみ。一般 Gate A は NO-GO。通常の公開・編集・管理操作は無効のまま。実行権は既存の試用履歴から独立し、承認のない起動は課金不可。承認データと生成 SQL を Git、ブラウザ、ログ共有先に置かない。

## 利用ごとの手順

1. 同じ承認済み SHA を使う。既存の local-prepublish.ps1 -OwnerContinuation で本人認証する。テキストは従来の非表示フォーム、画像専用モードは既存の非表示プロンプトを使う。用途別に明示承認された最小権限の一時キーだけを使い、秘密値を SQL や引数に渡さない。
2. Staging の接続先を照合し、supabase/checks/novelight_ai_owner_window_snapshot.sql を読み取り専用で実行。held が旧予約の1件だけであること、rows が 104 ＋ counts の合計であること、remaining・totalMicros・counts が本人認証時の ledgerBase と一致することを確認。不一致、未精算追加、照合不能なら停止。
3. 管理者が承認した下記 JSON を標準入力から node scripts/owner-local-approval-sql.mjs に渡す。引数は backup、dry、apply のいずれか。ツールは SQL だけを出力し、DB 接続はしない。確定した同一入力を維持する。先に backup の SQL を Staging で実行し、返る restore_sql を復元完了まで安全に保持する。dry は既定でロールバックする。適用の明示承認後のみ apply の SQL を同じ Staging で実行する。対象は既存の trial_scope と trial_allowed の2関数のみ。常設の設定テーブルや権限追加は不要。
4. 本人が開始ボタンを押す。終了は承認期限、開始からの秒数、認証期限の最も早い時点。準備中は利用秒数を消費しない。既存の最大60分と1操作最大10分は安全上限。各回とも入力と送信条件を本人が確認する。精算完了までは次を実行しない。通信断・異常・消費不明なら停止し、再送しない。
5. 終了時はサインアウト、ローカル停止、一時キー失効、保存した restore_sql の実行、既存2関数の定義・権限復元、本人セッション失効、会計再照合を行う。期限切れでも手動復元を省略しない。照合エラー時は強制上書きしない。旧250円予約の状態、claim、receipt と既存精算は変更しない。次回は新しいプロセス・セッション・最新台帳で承認を取り直す。設定変更だけならコード変更や再 CI は不要。

## 管理者用入力

- 最上位は sha（40桁）、runPin と sessionPin（起動時と認証時の64桁ハッシュ）、approval。JWT やセッション ID を含めない。
- approval は mode、from、until、seconds、uses、cap、features、base、image のみ。from と until は UTC Unix ミリ秒、seconds は開始後の秒数、uses は今回の合計回数、cap は今回使える nano USD の整数。features は許可する機能キー別の上限回数のオブジェクト。未指定機能は無効。
- base は最新照合結果の remaining、totalMicros、counts、digest の4項目。counts は過去の継続利用件数。初回33件は別の固定履歴として保全する。毎回の可否は今回の残枠と台帳残高の両方で判定し、円建て予約上限も独立して確認する。
- text は画像以外の32機能から選択し image は null。既存の1回分の安全確保額は 515211000 nano USD。実際の消費を精算後に控除する。
- image は art-generation のみ、1回1枚。既存の10分の画像処理期限を確保するため seconds は600超。開始後10分以内かつ残り10分以上で個別確認する。固定素材・固定モデル・審査・単発例外の明示承認と画面での権利確認が必要。image 内の paidContractVerified、modelEntitlementVerified、retentionAccepted、adultOperatorOnly、currencyQuoteVerified は個別に確認して全て true の場合のみ使用する。既存の換算条件と一致しない場合は停止。163840000 nano USD は審査基準であり請求上限は保証されない。審査拒否でも課金され得る。
