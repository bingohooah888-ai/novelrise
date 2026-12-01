# NOVELIGHT：32テキスト機能の完成条件（2026-12-01）

基準：Draft #3000 / `964056a9d685a61a60c241bd2e453efae6d43e10`。第4回代表限定実証は再試験せず固定する。候補36、正式開発33＝テキスト32＋画像1、保留3（翻訳・音声・盗作補助）。一般Gate AはNO-GO。

## 直前回の非課金Staging記録：前提不足でPreview前に停止

候補HEAD `1258d02a1e65f46eb227f403251fe077683eea1a` を保持。新hostの実JWT成功経路は**32件とも未実証**。既存入力28/33・代表限定実証・候補CIのPASSを取り消したものではない。アプリ障害や配備失敗とは判定しない。実行不能な共通前提が事前に確定したため、承認済みPreview1回は未使用のまま保持した。

- Staging `wmlzjgvxgoyrovdhbqbg` のprivate-session observer RPC/専用schemaは不存在。新hostは必須としており、認可迂回・JWT decodeだけへの代替はしない。今回はSQL適用禁止なので解消しない。
- 作品5991/6041の所有者は両方ともapp_metadataの運営テスト属性と既存テスト用アドレス形式が一致。ただし両者の非期限切れsession行は**0件**。ブラウザにもStagingアプリの認証済みタブはなく、既存プロセス資格は前回終了時に失効済み。Productionの管理画面認証やSupabase管理画面の認証をStagingユーザーJWTへ流用しない。
- 対象branch設定0件、共通Preview/対象branchに適用される管理者allowlistも**0件**。他branchの設定を移動せず、テスト作者を推測で管理者へ加えない。
- 将来の有料経路の追加差分：通常claim_dispatch RPCも不存在。現在のreserveは旧期間集計であり、一般hostへ有料接続する前に既存prelimited案の必要差分・権限・復元確認が必要。非課金prepareだけの必要SQLと区別する。
- Chrome158のabout:blank起動/接続/終了PASS。保護Previewへのブラウザ接続・READY・実JWT・source hash・正式画面反映・実遅延・消去は、配備していないため未実施。模擬結果や管理者DB読取を実JWT証拠へ加算しない。
- 会計4件は正式精算済み・予約0。前後の全行fingerprint/claim index fingerprintが一致。旧3件の完全行hashと第4回receipt/343086microJPY/request hashも既存証拠に一致。作品5991/6041、話8151/8201と関連profileのfingerprintは第4回baselineにも今回前後にも一致。
- 通常STOP/予算0・trial scope NULLを確認。DB/資格/プラン/管理者/環境設定変更0、検証データ作成0、Provider POST0。テストsession未作成なので失効操作は非該当。今回Preview未作成のため削除/API・公開URL404は非該当、対象SHA配備0件・新規残存0件を確認した。
- Vercel既存107設定のメタデータfingerprintは第4回baselineと今回前後で一致。接続toolの100件上限で省略された7件は、既存CLIの完全メタデータ応答で照合。秘密値は復号・表示していない。
- 読取診断の最初のSQLでoperation_once indexをtableとして参照して42809となったため、ROLLBACK後pg_get_indexdefへ修正。以後は単一JSON結果で取得した。変更操作は行わず、アプリ不具合として扱わない。

### 既存生成分の公式照合

既存の認証済みOpenAI画面で12月集計を更新：組織の生成2件、入力490/出力1115token。専用projectの支出は約$0.001436（画面丸め$0.0014、level indicator約0.001435999991）、Defaultは$0。前回245/501＋第4回245/614、および$0.0006502＋$0.0007858と合計一致。**集計照合PASS、request別の確定請求・円建て明細は未確認**。確認目的の生成なし。残高表示$5.00、自動補充OFF、専用projectの$1強制制限適用を確認。今回の追加API実行料/購入/Preview利用は0。過去の集計反映増分を今回の新規生成料と混同しない。

証拠：repositoryルートの `artifacts/pr3000-text-staging-readonly-20261201.json`、`pr3000-text-staging-platform-20261201.json`、`pr3000-text-staging-platform-postcheck-20261201.json`、`pr3000-text-staging-postcheck-20261201.json`。SQLはread-only。復元用の現在reserve定義を `pr3000-text-reserve-original-20261201.sql` へ記録（未実行）。

## 実装・検証の範囲

- `api/ai-text-review.js` と `api/_lib/ai/text-execution.js` が既存32契約・9種類のReader・Router・receipt recorder・正式精算・validatorを結線。既存フォーム・renderer・入力消去を再利用する。画像は除外。
- 一般hostは作品5991/話8151・固定架空本文・internal_e2e・trial許可/予約RPCを認可根拠にしない。作品のない検索/全体管理はwork_id=null。所有者・公開・既読・管理者・プランを各Readerで再取得する。
- 既定OFF、当該ブランチのStaging Preview限定。モデル/料金/対象利用者/機能/期限はサーバー設定から取得し、ブラウザの同意では権限を付与しない。確認後のsource hashと操作IDに実行を束縛する。入力確認だけなら通常AI STOP・予算0・Provider資格なしで利用可能。実行は通常設定・原子的予約・永続claim・送信直前STOPが成立しなければ拒否する。外部設定は今回未変更。
- 再認可は予約・claim・監査後の配信で独立。実Readerのreviewが認可/プラン/原文を再取得しhashを照合するため、同じ配信境界でprepareを重ねない。Owner/ReaderEvidenceの署名済みprivate session確認も各境界で実Readerへ集約。Public/Adminは追加のprivate session確認を維持する。初期認証だけ同一requestの初期境界内で1回引き継ぎ、別境界へ再利用しない。
- 新規Node11件（32契約対応を一括検査）＋facts4件。新規画面6シナリオ×PC/モバイル。外部Auth/DB/Providerは合成であり、実JWT/実RLS/実AIの新規合格ではない。
- 初候補CIではE2EジョブのSDK未インストール環境で静的importが失敗。既存正式hostと同じ遅延読込へ修正し、SDK解決を禁止した別プロセスでも合成hostを実行できる回帰検証を追加。依存追加/CI構成変更では回避しない。
- タイトル・あらすじ／作品発見／公式FAQの3群では、新host→実Reader→実prompt→模擬Provider1回→正式精算→実validator→画面表示/消去を確認。別所有者・非管理者・Free・入力hash不一致・STOP・失効・監査中の所有権喪失・不正回答・精算拒否・重複は拒否。古いHTTP200、OFF、実BFCache消去も検証。
- SDK/DB境界の合成計測（POSTのみ、Provider POSTは別枠）は作者60→43、読者45→37、管理者30→25。getClaimsはネットワーク通信とは限らない。実作品を取得しない代表hostの28回へ読み替えない。
- 新一般作者hostはAuth各1.4秒・DB各350ms・Provider9.872秒を注入して31,130msで成功し、75秒まで43,870msの余裕。prepare込みテスト全体37,156ms。全機能の実Staging遅延や長い作品の成功証拠ではない。

## 機能別一覧

「入力PASS」は既存Staging正式入力実証を再利用。「局所」は今回の32契約対応検査＋既存固有prompt/validator/フォーム証拠。全行に共通して、新一般hostの実環境認可・実入力での回答品質/料金/表示/消去が正式完成の残条件。局所PASSを正式完成へ加算しない。

| 機能 | 固有の認可・入力・回答条件 | 既存入力 | 今回の証拠／固有残条件 | 今回の新host Staging |
| --- | --- | --- | --- | --- |
| work-analysis | 本人の選択話、引用と観察候補 | PASS | 局所。実作品の改善候補品質 | 未実証：observer・実JWTなし |
| novel-bible | 本人1話、人物/設定の出典付き候補、確定保存しない | PASS | 局所。カルテ品質・採用との分離 | 未実証：observer・実JWTなし |
| character-consistency | 本人選択話、2引用の不整合候補 | PASS | 局所。人物同一性・誤検出 | 未実証：observer・実JWTなし |
| timeline-foreshadowing | 本人選択話、時系列/伏線の2引用 | PASS | 局所。未回収の断定防止 | 未実証：observer・実JWTなし |
| writing-assistant | 本人1話、引用と差分案 | PASS | 局所。文体/意味保持、無断上書きなし | 未実証：observer・実JWTなし |
| prepublish-check | 本人1話、引用付き校正候補、公開自動阻止なし | PASS | 第4回架空入力・実AI全経路PASSを保持。実作品入力/品質は別途必要 | 未実証：observer・実JWTなし |
| promotion-assistant | 本人選択話、用途別長さ制限・出典付き文案 | PASS | 局所。用途別品質 | 未実証：observer・実JWTなし |
| analytics-copilot | 本人・Standard/Premium・公開話・正式露出集計と仮説の分離 | PASS | 新hostでFree拒否/Standard・Premium準備を合成確認。実Premium未実証 | 未実証：observer・実JWTなし |
| reader-dropoff-analysis | 本人・Standard/Premium・第1話、正式第1→2話集計 | PASS | 局所。原因/全話継続率と混同しない | 未実証：observer・実JWTなし |
| target-reader-analysis | 本人・Standard/Premium・正式cohort RPC・標本抑制 | 未実証 | 既存小標本抑制は維持。適格2群の成功入力不足 | 保留：既知データ不足＋共通前提未成立 |
| virtual-beta-reader | 本人選択話、3観点の出典付き仮想感想 | PASS | 局所。実読者反応と混同しない | 未実証：observer・実JWTなし |
| thumbnail-coordinator | 本人・正式テンプレート/素材・テーマ、テキスト素材候補 | PASS | 局所。画像生成とは別。URL捏造/無断生成なし | 未実証：observer・実JWTなし |
| title-synopsis-ab | 本人の現メタデータ、タイトル/あらすじ案 | PASS | 新host→実Reader/validator→PC/モバイル表示/消去PASS | 未実証：observer・実JWTなし |
| comment-summary | 本人公開作品・正式feedの公開コメント、ID/引用照合 | PASS | 局所。以前のBFCache条件留保を維持。要約品質 | 未実証：observer・実JWTなし |
| comment-reply-assistant | 本人公開作品・他者コメント・can_moderate、返信下書き | PASS | 局所。以前のBFCache条件留保を維持。自動送信なし | 未実証：observer・実JWTなし |
| author-growth-report | 本人・Standard/Premium・正式時系列、期間総数の重複加算禁止 | PASS | 局所。実Premium・観察品質 | 未実証：observer・実JWTなし |
| publishing-preparation | 本人選択話、出典付き構成要素 | PASS | 局所。構成品質。外部出版なし | 未実証：observer・実JWTなし |
| natural-search-ai | 実認証・正式中立検索/メタデータ/非表示除外、公開一般作品のみ | PASS | 局所。私的情報を送らず根拠付き検索 | 未実証：observer・実JWTなし |
| discovery-assistant | 実認証・公開一般メタデータのみ、既存順位を維持 | PASS | 新host→実Reader/validator→PC/モバイル表示/消去PASS | 未実証：observer・実JWTなし |
| who-is-this-character | 本人既読・公開一般作品・正式人物feed・原文中の人物名 | 未実証 | 固有合成証拠を再利用。副作用のない既読/人物参照データが不足 | 保留：既知データ不足＋共通前提未成立 |
| spoiler-safe-recap | 本人正式既読・選択話だけ、原文引用 | 未実証 | 正式認証・適格既読データ | 保留：既知データ不足＋共通前提未成立 |
| spoiler-safe-glossary | 本人既読・原文由来用語、未読情報を除外 | 未実証 | 正式既読・人物/用語出典の実照合 | 保留：既知データ不足＋共通前提未成立 |
| spoiler-comment-detection | 最高既読・公開済み未読後続話・非非表示/非ネタバレコメント | 未実証 | 予約話不可。完全な正式履歴・feed・原文が揃う安全な経路 | 保留：既知データ不足＋共通前提未成立 |
| report-triage | 正式管理者・通報集計、自動処分なし | PASS | 局所。集計解釈と候補品質 | 未実証：observer・実JWT・既存管理者許可なし |
| abuse-analysis | 正式管理者・信号集計、不正断定/制裁なし | PASS | 局所。事実/仮説の分離 | 未実証：observer・実JWT・既存管理者許可なし |
| classification-anomaly | 正式管理者・一般公開メタデータ・公式分類 | PASS | 局所。分類変更せず引用付き候補 | 未実証：observer・実JWT・既存管理者許可なし |
| official-faq-assistant | 正式管理者・同梱正式help、節/引用照合 | PASS | 新host→実Reader/validator→PC/モバイル表示/消去PASS | 未実証：observer・実JWT・既存管理者許可なし |
| comment-moderation | 正式管理者・正式feed権限・公開コメント・確認済み抜粋/hash | PASS | 局所。削除/処分なし、候補品質 | 未実証：observer・実JWT・既存管理者許可なし |
| policy-risk-review | 正式管理者・一般公開話・確認済み範囲/hash・正式規約 | PASS | 局所。違反の最終確定なし | 未実証：observer・実JWT・既存管理者許可なし |
| inquiry-assistant | 正式管理者・対象状態/カテゴリ・確認済み抜粋/hash、機密依頼を除外 | PASS | 局所。全文を送らず返信下書きだけ | 未実証：observer・実JWT・既存管理者許可なし |
| error-log-summary | 正式管理者・期間/サービス別件数だけ、rawログなし | PASS | 局所。原因を推測で確定しない | 未実証：observer・実JWT・既存管理者許可なし |
| kpi-anomaly | 正式管理者・正式期間集計、個別ユーザーなし | PASS | 局所。異常と因果を区別 | 未実証：observer・実JWT・既存管理者許可なし |

## データ・認証・プランと復元条件

| 条件 | 必要なもの | 影響/復元 |
| --- | --- | --- |
| 共通 | 既存運営テスト利用者の実JWT・private session正式観測・明示同意。管理者は正式allowlist | trialの運営属性だけで認可しない。認証回復/一時allowlistは対象を含む次の承認が必要。終了時セッション失効/一時設定復元 |
| 読者4 | 公開一般作品、正式既読RPC、完全な履歴/最高既読話、正式人物feedと原文中の名前。コメント注意には公開済み未読後続話と適格コメント | 不存在の既知範囲は再調査しない。SCOUT/XP/ポイント/バッジ/フォローを変える既読等の作成は未承認。安全な作成/削除経路未確定のため今回は作成せず。対象ID・依存/通知・復旧が事前に確定しなければ保留 |
| 読者層分析 | 本人Standard/Premium、2群それぞれstarted≥50、continued≥10、補集合≥10 | 正常抑制と成功入力を区別。大量架空集計を投入しない。既知不足は再検索しない |
| Premium | 本人所有の適格な既存Premiumテスト作者 | ローカルの許可分岐は実Premium証拠ではない。不在なら一時変更対象・事前値・付随データ・完全復元の別途承認。実決済/Stripeなし |
| SQL | 通常reserve_usage/claim_dispatch/settle_usage、private-session observerの現在定義と権限の適合 | 実DB未接続。trial許可を転用しない。次に現在定義の差分だけread-only確認し、変更は必要差分のみ別途承認。4会計/receipt/claimを消すrollback禁止 |

## 画像は別枠

既存 `offline-art-review.js` の2026-11-30公式確認記録を再利用し、料金調査を反復しない。モデルgpt-image-2.5-sunburst-2026-09-08、1枚/1024角/low/PNG/moderation:auto、text入力$5/M・image出力$30/Mは準備用記録。最大予約額null・生成OFFを維持。仕様上の最大入力/出力、契約加算、第三者素材/人物/権利、保持/削除条件を確定するまで生成禁止。権利チェックは権利保証ではなく、store:falseは監視保持/ZDRと別。画像の未確定をテキストの停止理由にしない。

## 安全8要件

| 要件 | 実装/既存証拠/今回局所確認 | 未実証 |
| --- | --- | --- |
| 意図しない実行防止 | 代表限定実証、新host既定OFF・期限付き対象設定・明示操作・準備/実行分離 | 一般hostの実環境結線 |
| 予算超過防止 | 原子的予約の既存証拠を再利用、全250円予約、最大入力922000/出力4096、固定モデル/価格期限 | バッチ合算USD予算と既存1ドル制限の整合。内部円予約≠円請求保証 |
| 重複防止 | operation hash・永続claim・正式RPC、重複を送信前拒否、retry/fallbackなし | 一般host実DB |
| 不正アクセス防止 | 本人/既読/管理者/プランReaderを再利用。偽actor/モデル/料金を拒否 | 残5入力・実Premium・一般host実JWT |
| 機密残存防止 | 本文/prompt/JWT/raw回答は永続保存せず、receiptはmetadata。新UIの消去と実BFCache局所PASS | 実作品による新host画面 |
| 競合/切断/時間切れ | 通常claim原子性、有限段階期限、切断非依存精算、未知結果は予約保持 | 複雑な入力/実Stagingの遅延余裕 |
| STOP時拒否 | 通常STOP/予算0と送信直前照合、無資格の実行拒否 | 一般host実環境の限定有効化/停止 |
| 障害時安全停止 | 不正回答/失効/監査中の所有者喪失/精算拒否では非配信。一回限り精算・未知結果の返金なし | 全機能固有の実環境失敗条件 |

## 進捗・費用・最短順序

- Staging入力28/33＝テキスト27/32＋画像準備1。正式AI完成0/33。既存26機能・架空入力の代表実AI成功1件を再試験せず維持。共通安全試験を32回繰り返さない。
- 会計4件すべて精算済み・未精算予約0を引き継ぐ。第4回$0.0007858は当初集計未確定だったが、今回12月合計と一致（上記参照）。個別確定請求/JPYは未確認。確認目的の追加生成なし。今回の実AI/購入/Preview/実DB/資格/設定変更0件、新規API費用0。候補CIは既存枠、請求額の新規照合は未実施。
- 候補CI → 一般hostの差分だけの非課金Staging確認/実遅延 → 機能固有の実入力/回答/品質を群単位で実証。15秒dispatch余裕が不足する群だけ止め、他群を停止しない。
- 32×$0.52＝最大$16.64の無条件承認は求めない。既存残高/1ドル制限に合わせ、逐次実行・既知usage精算・不明予約保持・合算費用の条件を先に確定する。

### 旧一括承認案（承認済み、Previewは未使用）

> #3000新候補CI合格後、当該SHAの保護Preview1回を既存クレジット内で承認する。通常AI停止4設定・予算0・scope無効を維持し、Provider資格を発行しない。新hostの入力専用設定だけを対象ブランチへ適用する。既存運営テスト認証を再利用し、利用不可なら不足条件をまとめ、無断再設定しない。READY・SHA・Staging分離・保護・実ブラウザ成立を先に確認する。現在の必要SQL/権限の差分だけread-only確認し、再適用・業務データ作成・プラン変更をしない。既存データで成立する作者/読者/管理者3群の新host固有の認可・source hash・STOP下prepare・拒否・消去・実遅延をまとめて確認する。既存26入力と代表有料試験は再試験しない。不存在の既知範囲を再調査しない。不足する読者4・読者層分析・Premiumは独立保留し、必要データ/副作用/復元条件をまとめる。終了時セッション失効・一時設定復元・Preview削除・API/公開URL404・4会計と業務データ不変を確認する。実AI・計数API・資格発行・追加購入・実DB変更・本番・main統合は禁止。
## 次回の有料群：機能固有条件と合算予算の条件付き算定

今回の最小差分では、既存claim verifierの送信直前確認へ全4capの整数/上限338886259チェックを追加し、既存prelimited SQL案にも同じ上限を予約と同じロック内で確認する条件を追加した。後者は今回Stagingへ適用しない。既存の原子的予約・会計台帳を使い、新しい基盤/台帳/課金経路は作らない。上限外設定は予約または送信前に拒否する局所回帰を追加。使い捨てCI DBだけで超過cap時の予約拒否を検証する。通常STOP・予算0のまま実環境検証する。

対象候補は既存入力証拠のある27テキスト機能（各最大1生成）：
`work-analysis`、`novel-bible`、`character-consistency`、`timeline-foreshadowing`、`writing-assistant`、`prepublish-check`、`promotion-assistant`、`analytics-copilot`、`reader-dropoff-analysis`、`virtual-beta-reader`、`thumbnail-coordinator`、`title-synopsis-ab`、`comment-summary`、`comment-reply-assistant`、`author-growth-report`、`publishing-preparation`、`natural-search-ai`、`discovery-assistant`、`report-triage`、`abuse-analysis`、`classification-anomaly`、`official-faq-assistant`、`comment-moderation`、`policy-risk-review`、`inquiry-assistant`、`error-log-summary`、`kpi-anomaly`。

prepublish-checkは残る実作品入力/品質だけを対象とし、固定架空入力の代表再試験はしない。読者4・読者層分析は除外、実Premium/画像は別保留。27件すべてが現在のデータで実施可能だとは主張しない。各行の所有者・プラン・正式feed/抜粋/範囲/hash・privacy/同意・validatorを満たした対象だけ実行し、不足はその機能を保留する。

**現候補は全32機能とも固定model、最大入力922000/出力4096を共用する。過去の小さな使用量やUTF-8文字数だけから機能別の小さい課金上限を保証することはできない。** そのため架空の個別単価を設定せず、逐次バッチの合算上限を既存の原子的予約へ結び付ける。32×$0.52の承認は求めない。

- 既存料金証拠による1生成の仕様上最大$0.4683728。10%余裕込み$0.51521008を安全側に$0.515211へ丸める。
- 試行の合算最大を**$0.90**、1件の内部予約を従来どおり250000000microJPYとする。試験中のuser/global・day/monthの4capをいずれも **338886259microJPY** とする計算案（現在は0のまま、未適用）。
- 予約直前の既知精算額Sは、原子的な `S+250000000≤338886259` によりS≤88886259microJPY。二重予約は `2×250000000>338886259` なので入らない。
- 内部料金係数と10%込みUSD上限係数は、入力254100000≥231×550000、出力457380000=231×1980000。したがって既知精算額CmicroJPYに対して、安全側USD費用はC/231 microUSD以下。**231は料金係数の比であり実為替ではない。**
- よって次の1件が最大まで課金されても、合算は `88886259/231+515211=900000microUSD=$0.90` 以下。既存12月集計と合わせても約$0.901436<$1。予約拒否・結果不明・scope失効では停止し、残りを終えるために上限を上げない。
- 成立条件：通常prelimited SQLの原子的予約/一件claim・全未知予約持越し、固定の価格下限以上の内部係数、全250円予約、既知terminal receipt/正式精算だけによる予約解放、最大1件ずつ、UTC/JSTの日境界を越えない60分以内、同じ専用project、他経路STOP。現在DBではnormal claimがないため**運用成立とは未判定**。
- 既知失敗のvalidator拒否でも既知usageを精算して費用に含める。不明結果は250円全額を保持し、次を実行しない。計数API/retry/fallbackなし。27機能すべて完了する保証ではなく、予算不足時は未完了のまま終了する。
- 新規の純算術確認は `artifacts/pr3000-text-batch-budget-20261201.mjs/.json` に保存。現候補のsource hash、16端点確認、予算式はPASS。外部実行/実DB試験なし。実行時の契約/価格/残高が既存証拠と不一致ならこの案は使用しない。

### 次の一括承認用指示文案（追加例外。未実行）

> #3000、HEAD1258d02a1e65f46eb227f403251fe077683eea1aを維持する。既存未使用の保護Preview1回承認を再利用し、次の追加例外を条件付きで承認する。Staging wmlzjgvxgoyrovdhbqbgだけとする。現在不存在のprivate-session observer案の一時適用/rollbackと、有料段階に必要な既存prelimited reserve/claim案の最小差分適用を許可する。旧reserve定義/owner/ACL・既存4会計/receipt/claimを先に記録し、履歴があるため空台帳専用rollbackは実行しない。正常起動をDB・Auth変更より先に確認する。運営テスト属性確認済みの作品5991所有者と6041所有者について、既存認証が使えなければ正式Auth Admin再設定を各最大1回許可する。新規アカウントは作らない。旧パスワードへの復元は保証せず変更を報告し、新資格はプロセス内だけに保持、終了時に試験sessionを失効する。
>
> 作品5991所有テスト作者1名だけを対象branch Previewの一時管理者allowlistへ加え、終了時に解除することを許可する。DB上の役割/本番/共通Previewは変更しない。必要な場合の同作者の一時Standard化・完全復元、およびコメント3機能に必要な不足データ（作品6041所有テスト作者から5991への架空コメント最大2件と架空通報最大1件）の作成/ID限定削除を承認する。過去に成功した安全手順だけを再利用する。既存適格データが既知に使える場合は作らない。専用マーカー/対象IDを直ちに記録する。scout_comment_refresh_reader_badges と scout_badge_track_author_comment の2triggerだけ、元定義/有効状態を確認し、短いlock_timeout/statement_timeoutの単一transaction内で停止・コミット前に復元確認する限定例外とする。不成立ならROLLBACKする。その他のtrigger/RLS・SCOUT/XP/ポイント/バッジ/フォロー・外部通知への変更は禁止。読者4・読者層分析の大量集計・Premium固有不足は保留し、再探索しない。
>
> 同一Preview1回で非課金確認から条件付き有料段階へ移るため、このPreviewに限り配備時からNOVELIGHT_AI_ENABLED/REVIEW_ENABLED/ADMIN_PREVIEW_ENABLEDを有効にする例外を明示承認する。初期DB runtimeはSTOP/全予算0、旧trial scope NULLを維持する。旧経路のNOVELIGHT_AI_MODEL_TRIAL_ENABLED、NOVELIGHT_AI_EXTERNAL_PROCESSING_APPROVED、NOVELIGHT_AI_020705_ONE_SHOT_ENABLEDはfalseに固定し、他環境/他経路はSTOPとする。専用projectに試験資格最大1件（Models Read・Responses Write・他None・最短1日期限）を発行し、秘密を表示/保存/ログ/転送せず対象branch Secretへ直接格納、終了時失効する。資格発行直前の正式確認は遵守する。配備に必要なので資格格納は配備前、Auth再設定はREADY後とする。追加購入/自動補充/Default資格流用は禁止する。
>
> READY・SHA・分離・保護・実ブラウザ・認可・source hash・STOP下の実行拒否・画面消去・実遅延を3群で非課金確認し、一般hostの前提がすべて成立した場合だけ有料段階へ進む。未成立なら生成せず後片付けする。上記27機能のうち固有入力が適格なものだけ各最大1生成、固定model/上限922000・4096、1件250円全額予約、4つの原子的cap338886259microJPY、合算最大$0.90、60分以内かつUTC/JSTの日境界前に限定する。Provider1ドル強制制限は変更しない。既存会計を含めた予算条件を満たす場合だけ予約する。各機能で最初に取得した新操作IDを実行前に固定・記録し、別IDで再実行しない。terminal receipt・正式精算・validator・正式表示/消去を確認して次へ進む。代表固定架空入力の再試験、計数API、retry/fallback、結果不明時の返金は禁止する。予約拒否/未知結果/期限超過/不一致ではSTOPし、完了件数のために上限を変えない。
>
> 成功失敗を問わずruntime STOP/全予算0、旧scope NULL、専用資格/session失効、一時管理者/plan/2trigger/作成ID限定データの原状復帰、branch設定復元、Preview削除・API/公開URL404、既存4会計・業務データ/XP/バッジ不変、新会計/receipt/永続claim保持を確認する。会計に必要なSQL定義は安全停止で保持し、履歴を消すrollbackはしない。#2895凍結、#2999保持、#3000 Draft、一般Gate A NO-GO、本番/main統合/新規基盤/新規PRは禁止する。

この追加例外を承認しない場合、現行の禁止条件内では3群の実JWT成功経路を進められない。Preview・資格・SQLを無駄に消費せず停止を維持する。
