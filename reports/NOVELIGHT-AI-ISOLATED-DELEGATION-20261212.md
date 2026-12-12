# NOVELIGHT 隔離入力・Staging会計の限定結線（2026-12-12）

基準は2119494b02ad231e9615c5e7fe8f683ab38e36e1。正式完成18/33、残15、会計50件（精算済み49・旧250円予約1）、旧不明込み保守的累計$0.5959829を維持する。ここでの合成試験は正式完成へ加算しない。既存18機能、旧代表試験、旧4件・12件・18項目の試験は手動再実行していない。

## 最小差分と信頼境界

- 認証元を移植しない。sourceの実JWTはsource Authで、会計側の実JWTはwmlzjgvxgoyrovdhbqbgのAuthで、それぞれ署名・issuer・audience・role・時刻・実セッションを検証する。source Readerは従来どおりsource getUserと正式RLS/RPCで入力を取得する。
- 既存のservice-role限定 `novelight_ai_trial_scope()` を所有者管理の限定委任設定として再利用する。利用者JSON、user_metadata、JWT2件の存在だけでは委任しない。独自トークン・新規台帳・汎用委任基盤は追加しない。
- scopeは両project・候補SHA・Previewホスト・両actor/session・機能/役割・選択全体のhash・source作品・実在する会計作品・操作ID・原文hash・最長60分を固定する。scope全体の該当bindingをリクエスト中にpinし、予約後/返却前の変更も拒否する。
- 会計actorは検証済み会計JWTのsubそのもの。会計作品はそのJWTを用いた会計側RLS読み取りで所有権を確認する。sourceの作品ID/UIDを会計側FKへ挿入しない。任意UID/架空作品/UIDコピーでFKを通さない。
- **RPCの通信資格は従来のservice_roleを維持する。** `p_actor_id` と検証済み会計JWTのsubを一致させる。authenticatedロールへreserve/claim/settleのEXECUTEや台帳書込権限を追加したものではなく、SQLのauth.uid()をsource主体へ差し替えたものでもない。既存正式サーバーの検証済みactor委任契約を使う。
- Router・予約/claim/精算RPC・外部キー・料金/期限・receiptは変更しない。Routerは会計actor/作品、Readerはsource actor/作品を扱う。再認可時にも両境界を検証し、source hashを再照合する。終端receiptが既知なら回答拒否・切断時も既存の非依存精算を維持する。
- 対象8機能以外、Production、通常Staging、別ブランチ、別Preview、他project、通常AI停止4設定のいずれかがfalse以外の構成では隔離経路を拒否する。既定OFF。

## 必要な設定（秘密値は記載しない）

対象Previewブランチだけに次を設定し、既存環境変数の値/保存先は移動しない。

- `NOVELIGHT_AI_ISOLATED_TEXT_ENABLED=true`
- `NOVELIGHT_AI_ISOLATED_SOURCE_REF=<今回作成したsourceだけ>`
- `SUPABASE_URL` / `NOVELIGHT_STAGING_SUPABASE_URL` はsource URLと完全一致。
- sourceの既存形式のpublishable/secretを各正式設定へ直接格納。公開用にsecretを使わない。
- `NOVELIGHT_AI_ACCOUNTING_SUPABASE_URL=https://wmlzjgvxgoyrovdhbqbg.supabase.co`
- `NOVELIGHT_AI_ACCOUNTING_PUBLISHABLE_KEY` / `NOVELIGHT_AI_ACCOUNTING_SECRET_KEY` は既存会計Staging専用資格をプロセス内で直接格納。source資格との同一値を拒否する。
- 既存 `NOVELIGHT_AI_TEXT_POLICY` は会計主体の限定actorIds・対象機能・固定モデル/料金・有効期限を保持する。
- 通常AI停止4設定はすべてfalse。入力Preview/text hostの限定設定を使用し、通常経路は解禁しない。

会計JWTはローカル検証プロセス内だけに保持し、同一Previewの必要APIにだけ `x-novelight-accounting-authorization: Bearer …` を正式なPlaywrightリクエスト経路で付与する。DOM、ブラウザAuth/storage、URL、例外、trace、ログ、ファイルへ渡さない。source JWTは既存正式Authと画面経路だけに使う。ヘッダー/応答全体を診断出力しない。

## 所有者管理scopeの固定形式

`kind=isolated-text-delegation-v1`、`ownerApproved=true`、`phase=prepare|execute`、`sourceUrl`、`accountingUrl`、`sha`、`previewHost`、`issuedAt`、`expiresAt` と、最大8件のbindingsを使う。

各bindingは `featureKey`、Registryと一致する `sourceRole`、`sourceActorId`、`sourceSessionId`、`financialActorId`、`financialSessionId`、`sourceWorkId`（対象にない場合null）、実所有確認する `financialWorkId`、`selectionHash`、新規固定 `operationId`、`sourceHash` を持つ。選択hashは既存選択オブジェクトのJSONをSHA256する。主体/セッションIDは正式Auth応答と検証結果だけから取得する。

prepare中はsourceHash=nullを許すが生成は拒否する。全適格prepareと品質入力pin完了後、所有者管理の正式SQL経路で同じbindingsのsourceHashを固定しphase=executeにする。別操作ID、別原文、別選択、期限切れでは実行しない。所有者scopeの原本/owner/ACLを確保してから一時差分を適用し、最後に既存定義へ戻す。

管理者候補はsource側の承認済み合成管理者だけを指定する。`admin-access` とAI Readerの限定認可はbindingから導き、会計作者を管理者へ昇格しない。既存の管理画面対象取得APIには通常のsource管理者allowlistも必要であり、その正式設定/認証順序が安全に成立しない場合は管理者2機能だけを保留する。画面の認可済みGETを合成データ注入で代用しない。

## 今回の局所非課金証拠

- `tests/ai-isolated-text-delegation.test.mjs`：正式host/Reader/Router/claim/receipt/精算/validatorを使用し、外部Auth・DB・ProviderのIOのみ合成。両主体相違、8対象のRegistry役割、誤project/主体/セッション/操作/原文、STOP不明、予約拒否、予約後委任取消、返却前権限喪失/原文変更、重複操作、セッション期限を確認する。
- 入力専用hostでも正式Reader/history経路を通し、誤会計資格では読み取り前に拒否する。
- 追加の200ms/IO遅延下でprepare/実行が既存の段階期限内に完了し、模擬Provider POST1回、既知receipt精算が成立する。既存の生成期限を変更していない。
- `tests/e2e/specs/ai-isolated-text-boundary.spec.js`：実ブラウザのPC/モバイルで、既存正式画面コードの実マウント→実host/Reader→模擬生成→validator→表示中の合成参照評価→metadata flush/readback→対象変更消去→ログアウト消去を確認。会計資格はページへ渡さない。source/accounting facts不一致では入力欄を開かない。
- 合成評価は実回答の品質PASSではない。実JWT・実環境の二境界観測・全8機能の固有fixture/品質はクラウド実証前には未実証とする。

## 外部操作へ進む前の条件

1. 新境界の局所試験、候補固有CI/CodeQL/WebKitがすべて合格し、自動配備OFFを維持する。
2. 実作成見積と既存Pro組織、Micro、8GB標準disk、削除権限/期限、必要なschema-only転送と越境副作用防止が成立する。MCP見積は月額10USD、公式ComputeはMicro時間単価0.01344USD（月額約10USD表示）。24h Compute0.32256USD、既存の保守的計画0.35481USD＋税等と区別する。ComputeはSpend Cap外、端数時間は切上げ。正式な費用確認画面は迂回しない。
3. sourceは必要な正式定義・RLS・trigger・owner/ACLだけを再現し、実データ/既存秘密/Storage/cron job行/外部Worker/Edge設定をコピーしない。副作用は新source内で完結させ、共有Stagingに業務fixtureを書かない。
4. 新PreviewのREADY/SHA/保護/接続先/150秒上限/実ブラウザ成立後、必要なAuthと両実JWT/実sessionと所有権を検証する。既存作者の有効認証を優先し、不可の場合だけ承認済み1回の正式復旧を行う。管理者allowlistやAuth準備順序がこの条件内で成立しなければ当該機能は独立保留する。
5. 実scope/両session/全prepare/品質pin/同意/非機密合成入力・最新利用額・次の最大額予約を確認する。Provider資格はそれ以外の非課金前提成立後に直前正式確認を経て1件だけ発行し、直接格納する。
6. 新規Provider合算0.90USD、旧不明を含む総額1.50USD、各250000000microJPY予約・全4cap588886259を維持する。旧予約・既存50会計は除外しない。各機能最大1生成、逐次、retry/fallback/計数/追加購入なし。次の全額最大予約が成立しなければ送信しない。
7. 正式画面表示中に全候補を品質5項目で評価し、metadata flush/readback後に消去する。正式精算・receipt・消去も成立したものだけを『隔離Staging正式完成』へ加算する。一般公開/任意実作品/Premiumの証明へ拡大しない。

## 保持・削除

復元専用20分を確保し、24h期限より前に停止/削除する。STOP/全予算0/scope無効、Provider資格と両側session失効、必要な合成Auth無効化、Provider上限1USD、親SQL/owner/ACL/一時ブランチ設定復元、Preview削除とAPI/公開URL404を確認する。共有Stagingの50既存会計の指紋と旧予約を保持し、新規正式会計/receipt/claimも同じ正本に残す。両realm・承認binding・対象ID・hash・時刻の閉じた非機密manifestを保持し、raw回答/JWT/鍵/本文を残さない。

会計をsourceへコピーせず、source削除による親会計FK消失を起こさない。sourceだけの完全削除とproject消滅/Compute停止を確認する。削除拒否・未知結果は再作成/無条件再送せず所有者へ報告する。

#2895凍結、#2999保持、#3000 Draft、通常STOP/予算0/scope無効、一般Gate A NO-GO。本番/merge/新PR/新汎用基盤/追加購入なし。
