# NOVELIGHT：32テキスト機能の完成条件（2026-12-01）

基準：Draft #3000 / `964056a9d685a61a60c241bd2e453efae6d43e10`。第4回代表限定実証は再試験せず固定する。候補36、正式開発33＝テキスト32＋画像1、保留3（翻訳・音声・盗作補助）。一般Gate AはNO-GO。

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

| 機能 | 固有の認可・入力・回答条件 | 既存入力 | 今回の証拠／固有残条件 |
| --- | --- | --- | --- |
| work-analysis | 本人の選択話、引用と観察候補 | PASS | 局所。実作品の改善候補品質 |
| novel-bible | 本人1話、人物/設定の出典付き候補、確定保存しない | PASS | 局所。カルテ品質・採用との分離 |
| character-consistency | 本人選択話、2引用の不整合候補 | PASS | 局所。人物同一性・誤検出 |
| timeline-foreshadowing | 本人選択話、時系列/伏線の2引用 | PASS | 局所。未回収の断定防止 |
| writing-assistant | 本人1話、引用と差分案 | PASS | 局所。文体/意味保持、無断上書きなし |
| prepublish-check | 本人1話、引用付き校正候補、公開自動阻止なし | PASS | 第4回架空入力・実AI全経路PASSを保持。実作品入力/品質は別途必要 |
| promotion-assistant | 本人選択話、用途別長さ制限・出典付き文案 | PASS | 局所。用途別品質 |
| analytics-copilot | 本人・Standard/Premium・公開話・正式露出集計と仮説の分離 | PASS | 新hostでFree拒否/Standard・Premium準備を合成確認。実Premium未実証 |
| reader-dropoff-analysis | 本人・Standard/Premium・第1話、正式第1→2話集計 | PASS | 局所。原因/全話継続率と混同しない |
| target-reader-analysis | 本人・Standard/Premium・正式cohort RPC・標本抑制 | 未実証 | 既存小標本抑制は維持。適格2群の成功入力不足 |
| virtual-beta-reader | 本人選択話、3観点の出典付き仮想感想 | PASS | 局所。実読者反応と混同しない |
| thumbnail-coordinator | 本人・正式テンプレート/素材・テーマ、テキスト素材候補 | PASS | 局所。画像生成とは別。URL捏造/無断生成なし |
| title-synopsis-ab | 本人の現メタデータ、タイトル/あらすじ案 | PASS | 新host→実Reader/validator→PC/モバイル表示/消去PASS |
| comment-summary | 本人公開作品・正式feedの公開コメント、ID/引用照合 | PASS | 局所。以前のBFCache条件留保を維持。要約品質 |
| comment-reply-assistant | 本人公開作品・他者コメント・can_moderate、返信下書き | PASS | 局所。以前のBFCache条件留保を維持。自動送信なし |
| author-growth-report | 本人・Standard/Premium・正式時系列、期間総数の重複加算禁止 | PASS | 局所。実Premium・観察品質 |
| publishing-preparation | 本人選択話、出典付き構成要素 | PASS | 局所。構成品質。外部出版なし |
| natural-search-ai | 実認証・正式中立検索/メタデータ/非表示除外、公開一般作品のみ | PASS | 局所。私的情報を送らず根拠付き検索 |
| discovery-assistant | 実認証・公開一般メタデータのみ、既存順位を維持 | PASS | 新host→実Reader/validator→PC/モバイル表示/消去PASS |
| who-is-this-character | 本人既読・公開一般作品・正式人物feed・原文中の人物名 | 未実証 | 固有合成証拠を再利用。副作用のない既読/人物参照データが不足 |
| spoiler-safe-recap | 本人正式既読・選択話だけ、原文引用 | 未実証 | 正式認証・適格既読データ |
| spoiler-safe-glossary | 本人既読・原文由来用語、未読情報を除外 | 未実証 | 正式既読・人物/用語出典の実照合 |
| spoiler-comment-detection | 最高既読・公開済み未読後続話・非非表示/非ネタバレコメント | 未実証 | 予約話不可。完全な正式履歴・feed・原文が揃う安全な経路 |
| report-triage | 正式管理者・通報集計、自動処分なし | PASS | 局所。集計解釈と候補品質 |
| abuse-analysis | 正式管理者・信号集計、不正断定/制裁なし | PASS | 局所。事実/仮説の分離 |
| classification-anomaly | 正式管理者・一般公開メタデータ・公式分類 | PASS | 局所。分類変更せず引用付き候補 |
| official-faq-assistant | 正式管理者・同梱正式help、節/引用照合 | PASS | 新host→実Reader/validator→PC/モバイル表示/消去PASS |
| comment-moderation | 正式管理者・正式feed権限・公開コメント・確認済み抜粋/hash | PASS | 局所。削除/処分なし、候補品質 |
| policy-risk-review | 正式管理者・一般公開話・確認済み範囲/hash・正式規約 | PASS | 局所。違反の最終確定なし |
| inquiry-assistant | 正式管理者・対象状態/カテゴリ・確認済み抜粋/hash、機密依頼を除外 | PASS | 局所。全文を送らず返信下書きだけ |
| error-log-summary | 正式管理者・期間/サービス別件数だけ、rawログなし | PASS | 局所。原因を推測で確定しない |
| kpi-anomaly | 正式管理者・正式期間集計、個別ユーザーなし | PASS | 局所。異常と因果を区別 |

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
- 会計4件すべて精算済み・未精算予約0を引き継ぐ。第4回$0.0007858は計算値で公式集計未確定。確認目的の追加生成なし。今回の実AI/購入/Preview/実DB/資格/設定変更0件、新規API費用0。候補CIは既存枠、請求額の新規照合は未実施。
- 候補CI → 一般hostの差分だけの非課金Staging確認/実遅延 → 機能固有の実入力/回答/品質を群単位で実証。15秒dispatch余裕が不足する群だけ止め、他群を停止しない。
- 32×$0.52＝最大$16.64の無条件承認は求めない。既存残高/1ドル制限に合わせ、逐次実行・既知usage精算・不明予約保持・合算費用の条件を先に確定する。

### 次の一括承認案（今回は実施しない）

> #3000新候補CI合格後、当該SHAの保護Preview1回を既存クレジット内で承認する。通常AI停止4設定・予算0・scope無効を維持し、Provider資格を発行しない。新hostの入力専用設定だけを対象ブランチへ適用する。既存運営テスト認証を再利用し、利用不可なら不足条件をまとめ、無断再設定しない。READY・SHA・Staging分離・保護・実ブラウザ成立を先に確認する。現在の必要SQL/権限の差分だけread-only確認し、再適用・業務データ作成・プラン変更をしない。既存データで成立する作者/読者/管理者3群の新host固有の認可・source hash・STOP下prepare・拒否・消去・実遅延をまとめて確認する。既存26入力と代表有料試験は再試験しない。不存在の既知範囲を再調査しない。不足する読者4・読者層分析・Premiumは独立保留し、必要データ/副作用/復元条件をまとめる。終了時セッション失効・一時設定復元・Preview削除・API/公開URL404・4会計と業務データ不変を確認する。実AI・計数API・資格発行・追加購入・実DB変更・本番・main統合は禁止。
