# prepublish-check限定試験

## 2026-12-03 一般text hostの回答不合格と共通STOP（非課金修正）

一般hostの32契約では既存Readerの認可・原文reload・requestHash一致後だけ回答コード（JSON/SCHEMA/EVIDENCE/DUPLICATE/LENGTH/EMPTY）を許す。認証・RLS/原文取得・hash・未知例外は共通STOP。階層ごとのgeneric catchは固定コードを保持し、raw例外/原文/回答は返さない。今回実回答が残っていないため、旧writing-assistant失敗の具体的内容は未確定のまま。

精算後に個別回答不合格となった一般hostは、既知終端receipt・正式settle成功・失敗後の再認可/原文hash一致・接続/既存review期限成立時だけHTTP422の閉じたrejection metadataを返す。result/raw回答は含めず、既存画面は不合格を表示して結果を消去する。継続判断は実台帳/receipt/operation/source照合・評価metadata記録成功・消去確認後だけ。該当機能FAILとして別機能へ進めるが、同機能の再送/別ID再生成はしない。再認可/照合/精算/記録/消去が成立しなければSTOP。HTTP503を個別不合格へ推測変換しない。

Provider終端usage/モデル検証は維持し、一般hostだけ空テキストの内容判定を正式精算・再認可後の既存validatorへ移す。他経路/代表試験は変更しない。既存15秒review内に失敗後確認も収め、12/15/60/10/15・絶対120・cleanup10・Vercel150・画面160、全予算/claim/直前STOPは変更しない。旧予約1件は250円/claimを保持、現会計18件（settled17/reserved1）・receiptは全保持。今回は実DB/Preview/資格/認証/課金操作0。

最大16機能の次回条件と機能別残件は機能別一覧冒頭を参照する。新候補CIと別途外部一括承認前は実AIへ進まない。一般Gate A NO-GO、#3000 Draftを維持。

## 2026-12-02 品質検証の旧予約保持mode（未適用）

最新条件は `reports/NOVELIGHT-AI-TEXT-COMPLETION-MATRIX-20261201.md` 冒頭の再開候補を優先する。旧e7a12451の250円予約・claimは保持し、精算・サポート回答を必須条件にしない。限定した全4cap588886259と旧行の完全一致に限り既存reserve/claimを利用し、旧行を精算後も250000000で計上する。新規未知は従来どおり次の実行を拒否する。既存会計も含む新規最大$0.90＋旧最大hold$0.515211＋既存公式分の切上げ$0.005100=$1.420311≤$1.50。再開時はProvider設定$1.50・残高・既存利用上限・専用資格・候補CI等の一括承認条件を満たす必要がある。実DB/設定/資格/配備/生成は今回変更しない。通常STOP/予算0/scope無効・全17会計・claim保持、一般Gate A NO-GOを維持する。以下の未精算0件条件や$1制限は以前の工程の履歴で、このmodeの実行条件ではない。代表限定試験自体の設定は変更しない。

## 2026-12-02 一般hostの期限設定と未精算予約（代表試験とは別）

- 一般の `api/ai-text-review.js` だけは `TEXT_TIMING` を使用する。準備12秒、送信準備15秒、Provider60秒、精算10秒、返却前再認証/監査/validator15秒、絶対120秒、既知receipt cleanup最大10秒、DB通信3秒、Vercelコード設定150秒、画面160秒。段階合計112秒、cleanup込み130秒。scope残130秒未満は予約前拒否し、scopeを延長しない。
- 代表限定試験の `TRIAL_TIMING`、Vercel90秒、画面95秒は変更しない。モデル/出力4096/原子的250円予約/合算$0.90/claim/直前STOP/切断時の既知receipt精算/再認証/retry・fallback禁止を維持する。
- Nodeの新規13局所回帰、正式hostと既存画面のPC/モバイル合成一貫検証PASS。PCはAuth各1.4秒・DB各350ms・Provider35秒で56657ms（絶対上限まで63343ms）、モバイルは35074ms。59.5秒成功と60秒超拒否は仮想時計で区別して確認した。validator→意味的合成評価→metadata flush/readback→消去を確認。実AI/実JWT/RLSの再実証・正式完成には加算しない。
- 今回の503の直接的Provider原因/請求は未確定。対象台帳 `e7a12451-34a6-427d-bfb2-89fcffd8dd5d` は250円reserved、claimあり、receiptなしのまま保持。旧16会計はhash不変。公式表示0件/$0.00、対象エラーデータ利用不可だけでは非課金と判定しない。今回は読取照合のみ、精算は別承認が必要。
- 次の実AI承認前に、対象request hashとProviderの確定個別利用/課金情報または十分な未送信/非課金証拠を照合し、固定料金条件から正式settle RPCの額を決める。証明不足なら保持し、予算引上げや直接更新で解消しない。対象1件の正式精算を承認・実施して予約0を確認できた場合だけ、残り最大16品質ケースの保護Preview/専用資格/必要認証/Standard/非公開下書き/復元を一括承認する。旧操作ID/claim/receiptは再利用・削除しない。
- 将来用ローカル検証制御は150秒/160秒、明示candidate SHA、独立journal、既存17会計・未精算0へ整合。今回はsyntax-only、外部実行0。詳細な品質5項目・対象16機能・データ条件・停止/cleanupは機能別完成表を使用し、コメント2・管理者9・不足入力5・Premium/画像は独立保留。
- Vercel公式のPro通常上限内で150秒を設定でき、新プラン/有料オプションを必要としない。将来の実行時間による従量費は既存credit条件を別途確認する。今回は配備/資格/実DB・認証変更/実AI/追加購入0。通常STOP/予算0/scope無効、一般Gate A NO-GOを維持する。

## 2026-12-01 第4回合格の固定と一般テキスト工程への移行

- 基準 `964056a9d685a61a60c241bd2e453efae6d43e10`。第4回はHTTP200、実JWT、所有権、250円予約、永続claim、送信直前STOP、実AI、validator、正式表示、精算、消去、後片付けPASS。22,119ms・SDK/DB境界28回。既存証拠を固定し、代表試験を再実行しない。
- 既存会計4件はすべて正式精算済み、未精算予約0。台帳・receipt・claim・冪等性を保持。第4回$0.0007858は計算値、公式集計未確定。集計確認のための生成は禁止。以下の過去時点の未精算記録を現在状態と混同しない。
- 今回は実AI/外部変更なし。一般32テキスト経路と固有残条件は [機能別完成表](../NOVELIGHT-AI-TEXT-COMPLETION-MATRIX-20261201.md) を参照。trialの固定本文・作品ID・許可RPCを一般機能へ流用しない。
- 通常STOP・予算0・scope無効、一般Gate A NO-GO、正式AI0/33、Staging入力28/33を維持。新hostの非課金/合成PASSを正式完成や一般解禁へ加算しない。

既定OFF。一般Gate AはNO-GO。基準 `d1f21f4d67f40b4cb96b82aaa9bea34d68760c6f` の証拠は保持する。

- 新経路は運営所有作品5991・話8151の実JWT／署名済みsession／RLS所有者メタデータを再確認する。既存本文は取得しない。Provider入力はソース固定の架空本文のみで、既存prompt・validator・Router・描画・破棄を利用する。これを実作品本文の品質実証と数えない。
- `NOVELIGHT_AI_PREPUBLISH_TRIAL_APPROVED=true` とserver-only `NOVELIGHT_AI_PREPUBLISH_TRIAL_SCOPE`、専用Secret `NOVELIGHT_AI_PREPUBLISH_TRIAL_KEY` は承認後に対象Previewブランチだけへ設定する。共通AI停止4設定はfalseのまま。
- scopeは actorId、UUIDv4 operationId、候補sha、workId=5991、episodeId=8151、model=gpt-5.6-luna、capMicros=250000000、maxOutputTokens=4096、input/outputMicrosPerMillion、既存providerProjectId=proj_rTaPIZwK7EAgtwQDAggih2s8、providerPrerequisitesVerified=true、expiresAt（最大60分）。runtimeのSHA・branch・Previewホストを検証する。専用プロジェクトを再作成しない。
- 2026-12-01の限定例外：計数APIは使わず、Provider仕様の最大課金対象で上限を証明する。[モデル仕様](https://developers.openai.com/api/docs/models/gpt-5.6-luna)は文脈全体1,050,000 token・最大入力922,000 token。入力のroles/format等もこの入力枠に含め、生成は全出力（不可視reasoning含む）4,096 tokenに固定する。[料金表](https://developers.openai.com/api/docs/pricing)は入力$0.20/M・出力$1.20/M、長文入力2倍・出力1.5倍。[既存のキャッシュ仕様証拠](https://developers.openai.com/api/docs/guides/prompt-caching#cache-lifetime-gpt-5-6-and-later)では既定30m書込は入力1.25倍、明示12h指定は2.5倍。今回の固定payloadはcache設定を指定せず既定30mなので、最大入力$0.50/M・出力$1.80/Mとする。入力／cached／writeは総入力内の区分であり重複加算しない。12h設定を後から追加してこの証明を流用してはならない。
- 今回の最大モデル費用は `(922000 × 0.5 + 4096 × 1.8) / 1000000 = $0.4683728`、安全余裕10%込み$0.51521008で$0.52以下。旧$0.9293728は全入力を12h cache-write扱いした保守的計算で、今回の既定payloadには該当しない。既存の内部料金係数254100000／457380000 microJPY/M tokenと250円全額予約は引き下げない。その係数による最大予約試算236153629microJPYは内部管理値であり、実決済の確定為替・契約原価を示さない。円建て実費は明細確定後に照合する。通常Routerの入力サイズ制限・通常予算・STOPは変更しない。
- READY・正しいSHA・Staging・保護・ブラウザ起動の後、SQLの衝突・既存権限・baselineを確認する。private-session proposalと本proposalだけが必要。通常prelimited runtime proposalを別途有効化する必要はない。
- 本SQLはscope=NULLで不活性。所有者が確認したscopeのみ、service-only `novelight_ai_trial_scope()` の固定JSONへ安全に設定する。DBキーは actor_id、work_id=5991、固定request_hash（actor+operationのSHA256）、cap_micros<=250000000、issued_at、expires_at。SQL/RPCに未検証の要求値からscopeを発行させない。
- 通常runtimeはSTOP／全予算0を保つ。専用reserve/claimだけが完全一致の1操作を原子的に認める。同じadvisory lockと既存台帳・永続unique indexを再利用し、別利用者・別機能・再実行・結果不明の並走を拒否する。2026-12-01の限定試験は1件の予約・claim・Provider終端receiptを記録したが、正式hostは403で結果未反映。一般解禁の証拠にはしない。
- 画面GETは読取のみ。選択が一致した利用者の明示ボタン操作1回でPOSTする。秘密・prompt・raw回答をブラウザに返さない。返すのは固定架空本文、validated候補、許可リストのusage/receiptだけ。
- Providerは固定project header、store:false、default tier、tools無し、非stream/background。store:falseは標準監視保持をなくさない。標準最大30日等の契約条件を確認する。fallback/retryはない。
- レシートは既存台帳のtrial_receiptへ許可フィールドのみ保存。HTTP request ID受信時に保存を開始し、本文読取をDB待機で止めない。header→terminal receipt→正式精算のDB処理は直列化し、結果返却前に完了を確認する。応答／worker不明時は全額予約を保持して照合する。JPY台帳額は保守的予約／精算額であり、請求書・実FX原価確定とは区別する。
- 終了時はまずSTOP.sqlで専用scope=NULLと通常STOP／予算0を確定し、専用資格失効、session失効、branch設定復元、Preview削除/API404を確認する。
- 台帳・receipt・冪等性記録が残ったらrollbackで消さない。停止したスキーマを保持し、照合対象を報告する。完全に空の場合だけROLLBACK_PROPOSALを適用できる。dispatch_claimed/indexは適用前のbaselineに従い、依存関係を確認して復元する。

CIは既存の使い捨てPostgreSQLで専用scopeの正常予約／claim・通常STOP・別作品・上限・重複・精算後再実行拒否を検証する。StagingやProviderへは接続しない。

## 2026-12-01の403後処理と再発防止

- 基準SHA `cd37d8e3de7353dcc7f7f7f0bfadef3669cde1a9` の生成は1回だけ。入力245・出力425、計算$0.000559、Provider表示$0.00056でreceiptと一致。回答本文は保持しておらず、validator・画面反映・実回答の消去は未実証。模擬回答の合格を実回答へ移し替えない。
- 台帳 `ea0b341c-751e-4b38-8019-521b6206332c` はSTOP／予算0／scope=NULL下で、既存正式 `novelight_ai_settle_usage` による1回の照合精算を実施。内部原価256641microJPY。receipt、dispatch claim、request hash、永続冪等性は保持する。台帳直接書換え・削除・再送はしない。
- 歴史的403の正確な例外はログ欠落で確定不能。確認した欠陥は、認証・claimを含むRouter全体20秒と、Providerへ再付与する20秒の不整合、および期限切れと同じ制御下にある精算・失敗監査。terminal receipt後の未精算を模擬遅延で再現可能。空回答など別のpost-receipt失敗も同じ状態を作るため、タイムアウトを断定しない。
- Routerの期限を延長せず、Providerへ残時間を渡し、送信直前claim/STOP確認後にも残時間・切断を再確認する。既知の完了usageのみ、receiptを永続保存後、切断から独立した各3秒上限のDB要求で正式精算する。同一精算の成功・拒否promiseを共有し自動再試行しない。未知の結果・不正receipt・精算拒否は予約保持。財務処理の完了は回答validator合格や結果配信を意味しない。worker自体の消失では引き続き手動照合が必要。
- 失敗ログは許可リストのstage・code・経過msだけ。本文・JWT・秘密値・任意の例外メッセージ／stackは出さない。認証拒否403と実行処理障害503を区別する。検証側は実POST応答のcloneから許可項目だけをページ内で捕捉し、CDP本文取得失敗のために再送しない。
- この修正のStaging配備・追加生成は今回の承認外。通常STOP／予算0、専用scope無効、資格失効、Preview削除状態を維持する。正式AI完成数0/33、正式入力28/33、Gate A一般解禁NO-GO。

## HTTP503後の段階期限（非課金候補）

- 実証基準 `f7d6df34c78257d3b458f204ee1bdb3b0b37bd3c` は入力245・出力501tokenの生成1回と正式精算に到達したが、`settlement / AI_EXECUTION_INTERRUPTED / 27091ms` でHTTP503。精算済み `de7fb8f9-0f9c-46ed-8637-50447bf64e3d`（内部291402microJPY）と前回台帳は変更しない。$0.0006502はtoken料金計算値で、公式利用照合は未確定。過去のSQL精算所要時間は記録がなく断定できない。
- 今回は必要な認証を省略せず、限定hostだけの時間管理を変更する。準備12秒、事前認可・予約・claim・送信直前STOP確認15秒、Provider通信20秒、receipt保存と正式精算待機10秒、実行後の再認証・監査・validator・結果返却15秒。各段階は全体絶対上限75秒とscope expiryの早い方で打ち切る。段階予算合計72秒は75秒以内。Provider期限内の終端応答がある場合に限り、後続の精算・検証段階へ進める。
- Provider通信の20秒にはDB保存・精算待機を含めない。Provider完了後の通常経路ではreceipt保存と既存精算promiseを待ち、拒否・不明を成功に変換しない。client切断時も、既知の終端receiptについては独立した各3秒のDB要求で保存・精算を継続し、応答前のcleanup待機は最大10秒。worker自体の消失では引き続き予約保持と手動照合が必要。
- 75秒＋cleanup10秒はVercel関数上限90秒未満、画面POST待機95秒未満。GETはhost12秒／画面15秒。Vercel上限はこの関数だけのコード設定であり、配備・実設定変更は今回行わない。scope expiry後や認可喪失後に結果を返さない。停止後の新規dispatch、retry、fallbackは引き続き禁止。
- 診断に許可リストの段階別経過msを追加する。`settlement` は正式精算RPC、`finalization` はreceipt＋精算promise全体の待機時間。非同期処理の測定は重複するため単純合算しない。記録は最大64件、本文・JWT・秘密値・raw回答・任意の例外文字列は含めない。
- 非課金一貫検証は実際の正式host、owner/session Reader、Router、Provider adapter、receipt recorder、validator、既存画面コードを使用する。外部Auth・DB・Provider境界だけを合成データへ差し替え、実JWT／実RLS／実AIの合格とは扱わない。Provider約19秒＋各DB要求2.9秒＋認証待機で27秒超となる成功、HTTP200、validator、表示・対象変更／logout／pagehide時の消去を確認する。期限を超えたProviderは成功にせず、未知の結果の全額予約を保持する。
- 実AI・Preview・実DB・資格変更なし。通常STOP／予算0／scope無効を維持し、正式AI0/33・Staging入力28/33・一般Gate A NO-GOを変更しない。次の有料試験には新候補CIとこの非課金一貫検証の合格、および新しい操作ID・資格1件・Preview1回等の別途限定承認が必要。

## 第3回の送信準備期限と全経路の集約（2026-12-01）

- 実証基準 `89683adde793fc8118346640cec3e9ca994f708e` の第3回は `claim / AI_EXECUTION_INTERRUPTED / 21751ms`。Router内の認可6207ms＋予約280ms＋再認可8143ms＋claim371msが15,001msとなり、Provider段階へ到達前に拒否した。receiptなしの `4e937333-1a31-4bb2-87bb-b77c3e4187ce` は250円予約・永続claimを保持。精算済み既存2件も保持し、直接変更・削除・再送しない。前回245/501tokenと$0.0006502は公式使用量・支出と一致したが、第3回の追加使用量は集計時点で未反映であり最終課金0を断定しない。
- 対症的な期限延長は行わない。12／15／20／10／15秒、絶対75秒、cleanup10秒、DB3秒、Vercel90秒、画面95秒を維持する。固定架空入力のため不要な全話カタログ・タイトル・原稿読み取りを、正式hostの実JWT/RLSによる作品5991・話8151の所有者メタデータ確認へ置き換える。
- GETは独立して認可する。POSTは入力取得、予約前、送信直前、結果返却前の4境界でそれぞれ新しい利用者・署名済みclaims・RLS所有者を確認し、その読み取り後に既存private session照合で失効と期限を検証する。同じ境界の独立した読み取りだけを並列化し、他の境界・request・GETの認可結果を再利用しない。Freeで利用可能なprepublish-checkだけの限定hostであり、一般Readerや他機能のプラン制限は変更しない。
- Routerの精算後処理内へ既存validatorをまとめ、監査通信後に最新認可を取り直してから検証・返却する。監査は精算済み実行の記録であり配信成功の証拠ではない。監査中の失効でも配信拒否する。通常のReaderは自身の再取得・ハッシュ照合を維持し、raw回答はhost外へ返さない。
- 合成の外部境界呼び出しを同じ成功経路で計測：getUser33→4、getClaims22→4、REST/RPC63→20、合計118→28（90削減）。getClaimsはSDKによりローカル署名検証となるため、118件を実ネットワーク要求数と呼ばない。ネットワークを伴うgetUserとREST/RPCは96→24。実Stagingの削減時間・成功は未実証。
- 過去の遅延を組み合わせた新しい非課金検証：Auth各2.5秒、読取/RPC各350ms、Provider19秒、header/terminal receipt/正式精算各2.9秒。正式hostのPC40,658ms・モバイル40,657ms、絶対75秒まで34秒超の余裕。HTTP200・実装validator・既存renderer・対象変更／logout／pagehide・実BFCache復元後消去を確認。外部境界は合成であり実JWT・実RLS・実AI合格には加算しない。BFCacheはpersisted:trueと同じページのマーカーで確認し、load待機や単なるページ再読込で代用しない。
- 失効・所有者変更は次の境界で拒否し、STOPはclaim後でも送信直前照合で拒否。切断・20秒超・scope/絶対期限・空回答・receipt/精算拒否・重複は安全側へ停止し、未知の予約を返金せず再試行しない。既存3台帳・250円予約・永続claimを含め、実DB・資格・Preview・設定・追加購入・実AIの変更は今回0件。
- 残工程は、候補CI後の代表限定実環境のHTTP200／実回答validator／正式表示／消去／正式精算／公式課金照合。成立後は共通安全経路の証拠を再利用し、32テキスト機能は固有の認可・入力境界・schema/validator・結果表示・料金条件を機能群でまとめて検証する。共通安全試験を32回繰り返さない。読者4機能、読者層分析の成功入力、Premium固有条件、画像最大料金は別の不足条件として保持し、代表試験の前提にしない。一般Gate A NO-GO、Staging入力28/33、正式AI0/33を維持する。
