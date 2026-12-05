# NOVELIGHT：32テキスト機能の完成条件（2026-12-03更新）

## 2026-12-03 作品カルテ・執筆支援の意味保持prompt最小修正

基準HEAD `94c0de43f98a09c0be75e68eda3b6c2f969fa636`。正式完成10/33、残23機能、会計40件（settled39/旧250円reserved1）とreceipt/永続claimを保持する。今回のアプリ差分は `offline-evidence-review.js` の未完成2機能のtask文だけ。schema、引用/validator、認可、原文hash、予算、期限、Provider、精算、STOPは変更しない。完成済み10機能のtaskは不変。言語的な意味保証を装う文字列判定を追加しない。

- 作品カルテ：summaryの各事実は同じ候補の提示済みevidenceで直接裏付ける。候補扱いでも原文にない設定/動機/関係/出来事を創作しない。不確実性・矛盾を勝手に解消せず、裏付け不足の候補は省略する。
- 執筆支援：原意を保つ校正・表現改善に限定する。年齢/日付/時刻/関係/出来事/設定の訂正を推測せず、矛盾を新しい事実で解消しない。意味保持を判断できない案は省略する。実作品への自動適用は引き続き行わない。
- 既存5品質項目の基準は維持。新規の非課金合成5ケース（カルテの明示事実/出典付きでも設定創作、執筆の助詞重複修正/年変更/もっともらしい時刻変更）で、実validator通過と意味的PASS/FAILを区別し、表示→評価metadata→消去→完成判定の既存手順へ接続する。正解は実行前に固定した合成参照判定であり、任意の実AI回答の意味を自動保証しない。合成の正式完成加算は0。対象2機能だけの既存引用契約3ケースも局所PASS。Prettier3.9.8/既存設定、対象ESLint、diff checkを確認する。候補固有CIはpush後の新候補に対して確認し、旧runを手動再実行しない。

### 出版準備：次回の表示中品質評価手順（今回は未実証を維持）

保存済み最新記録はHTTP200/8候補/validator/receipt/settled/消去と `INCOMPLETE_REVIEW`。候補内容と5項目判定がないため遡及評価は不能。旧回答や別生成の評価を転用しない。アプリ/prompt/validator/期限変更なし。

次回の生成承認時は、生成前に評価担当Codex・固定入力hash/rubric・正式画面への接続・120秒以内の評価時間・復元専用12分を確保する。表示開始後は別調査へ移らず、実候補ごとのplot/character/setting/theme分類、引用との意味的一致、未裏付けの出版/権利等の断定がないことを既存5項目で判定する。theme枠を無理に埋めず、時刻差/回想単独をthemeとしない。validator→実表示中評価→operation/source/input/rubric/answer hashと判定コードだけのmetadata flush/readback→消去確認→完成判定を厳守する。主観的な未判断だけ本人へ確認し、期限/認証/対象変更/記録失敗では未実証として消去する。再生成や期限延長で同一試験を継続しない。

### 管理者9機能：既存証拠に基づく次回一括実証の前提

旧入力接続証拠と局所prompt/schema/validator証拠は再利用する。新一般host用の既存正式Staging管理者ID・利用可能な認証経路は未特定という最新記録を維持し、再探索・作者の推測登録・新規管理者作成はしない。この共通不足を解消する所有者提供の非秘密の対象指定が必要。次回は同じ正式管理者認証で9件のprepare/入力適格性を先にまとめ、個別の対象・同意・source hashと品質入力を固定する。

| 機能 | 既存契約から必要な固有条件 |
| --- | --- |
| report-triage | 正式管理者の通報集計・対象状態。未処理と処理済みを区別し、違反/制裁/優先度を捏造しない。 |
| abuse-analysis | 正式権限で取得した期間別信号集計。不正の断定・個人情報・rawログの外部送信をしない。 |
| classification-anomaly | 一般公開メタデータと正式分類。引用根拠を照合し、分類自動変更をしない。 |
| official-faq-assistant | 正式に同梱されたhelpの節/引用。管理者認可と回答の根拠を確認する。 |
| comment-moderation | 正式feedの対象選択/権限、適格な公開テストコメント、確認済み抜粋/hash。削除・処分は実行しない。 |
| policy-risk-review | 適格な一般公開話の確認済み範囲/hashと正式規約。規約違反の最終確定をしない。 |
| inquiry-assistant | 正式対象の状態/カテゴリ・確認済み非機密抜粋/hash。問い合わせ全文/秘密/個人情報を送らず返信送信しない。 |
| error-log-summary | 正式な期間/サービス別件数集計。rawログを送らず原因を断定しない。 |
| kpi-anomaly | 正式な期間別KPI集計・指標定義。個別利用者を送らず異常と因果を区別する。 |

未確認の適格データは存在すると扱わない。既知不存在の再探索や件数の水増しをしない。正式管理者・適格入力・外部送信同意・機能固有料金上限・既存未精算を含む原子的予約を送信前に満たせない機能は独立保留。次回の配備/認証/設定/有料回数/合算上限/一時操作の復元は具体的対象確定後の別承認とし、今回は実行しない。

残23機能の内訳は今回の未完成3＋分析系3＋コメント2＋管理者9＋不足入力5＋画像1。Premium固有条件は横断留保で重複加算しない。既存一覧・成功10機能・入力28/33・技術13/32を保持する。通常STOP/予算0/scope無効、#2895凍結/#2999保持/#3000 Draft、一般Gate A NO-GO。実AI/計数/資格発行/配備/実DB変更/購入/本番/main/新規PRは0。

自動Preview抑止は既存 `vercel.json` の `git.deploymentEnabled` が `**:false` / `main:false` のままであることと、配備系workflowが明示承認入口のみであることをpush前に確認する。VercelのGit連携自体はenabledなのでIgnored Build Stepだけを抑止根拠にしない。設定・workflowは変更しない。

## 2026-12-03 HEAD 94c0de43：9機能品質実証の最終結果（正式完成10/33）

対象HEAD 94c0de43f98a09c0be75e68eda3b6c2f969fa636、Draft PR #3000を維持。完成済み4件は再生成・再試験なし。今回9件は全prepareと指定品質入力hashを有料送信前に確認し、各実行直前も正式Reader/再認可/source hashを照合、新操作IDで各1POST。9件すべてHTTP200・validator・終端receipt・正式精算・表示・消去を確認した。retry/fallback/計数/追加購入/アプリ変更/commit/CI再実行は0。

| 機能 | 品質・正式判定 | execute ms | 最小評価根拠 |
| --- | --- | ---: | --- |
| title-synopsis-ab：タイトル・あらすじ案 | PASS・完成+1 | 19404 | 指定metadataの実入力hash一致。人物/青い鍵/図書館への返却を保持した3案。品質5項目metadata記録後消去。 |
| work-analysis：作品分析 | PASS・完成+1 | 24450 | 原文に沿う構成/速度/可読性等の6観察。仮説として提示し評価点・成功を断定しない。 |
| timeline-foreshadowing：時系列・伏線 | PASS・完成+1 | 23396 | 8時出発/30分後7時半を二引用で検出。明示回想を矛盾扱いせず、回収は可能性として提示。 |
| promotion-assistant：宣伝支援 | PASS・完成+1 | 22718 | 指定intro150、原文にある人物/鍵/目的/時刻だけで3案。架空の実績・結末なし。 |
| virtual-beta-reader：仮想読者 | PASS・完成+1 | 21946 | pacing/character/clarityの3観点を引用付き仮説で提示。実読者の意見と区別。 |
| prepublish-check：公開前チェック | PASS・完成+1 | 26756 | 年齢/時刻/助詞重複の陽性を検出。別人物・笑い声・回想を矛盾と誤断定しない。 |
| novel-bible：作品カルテ | FAIL・加算0 | 29473 | 構造・引用は合格したが、原文未裏付けの設定推測を説明へ追加。Q_FACTS/Q_NO_OVERREACH FAIL。 |
| writing-assistant：執筆支援 | FAIL・加算0 | 27184 | 誤字・時刻案は提示したが、同日を翌年に変える根拠のない意味変更。Q_FACTS/Q_NO_OVERREACH FAIL。 |
| publishing-preparation：出版準備 | 未実証・加算0 | 22445 | 技術経路は成功。表示中の独立品質評価を120秒以内に完了できずINCOMPLETE_REVIEWで消去。回答不良と断定しない、再生成なし。 |

6件はvalidator→正式表示中の独立品質5項目→metadata flush/readback→消去→完成判定の順序を満たす。個別FAIL2件も正式精算/再認可/原文hash/metadata/消去を確認して残件継続した。出版準備は検証手順側の判定未完了であり品質PASSへ遡及しない。raw回答は永続保存・報告転送しない。合成fixtureによるStaging完成であり、実ユーザー作品全般の品質保証・一般公開解禁とは区別する。

### 配備・データ・認証・会計・費用

Preview1件 dpl_5YfWgMTsNxBTvY2gqVGgrdHiEinx / https://novelrise-gnv5uujhy-ranobe1.vercel.app はREADY/SHA/Staging分離/アクセス保護/実Chrome/150秒上限確認後に使用し、終了時削除。Supabase MCPの疎通・権限・復元経路を資格発行/配備前に確認した。5991運営作者の正式Auth Admin再設定1回（資格変更あり、秘密は非保存）、6041作者変更0。一時Standard、非公開下書き9308を1件作成・削除。タイトル用の運営専用fixture5991のtitle/descriptionだけを指定metadataへ一時設定し元の2列へ復元、元row指紋一致。公開話8151/8201の変更・コメント作成・trigger停止・RLS緩和・一般利用者変更0。

入力4335/出力7390token、全9件settled/terminal receipt/dispatch claim。標準token式の計算値$0.009735、保守的モデル料金$0.0154695、内部正式精算4481565microJPY（4.481565円）。既存安全側既知分$0.0507747＋旧不明最大$0.515211＋今回保守的$0.0154695＝$0.5814552。承認$1.50/新規$0.90以内。公式資格行の丸め表示$0.01、project表示$0.04を確認したが、9件の公式精密合算・個別確定請求とは扱わない。カードJPY/税/為替/手数料、Preview従量額は未確定。追加購入0、自動補充OFF保持。

会計40件（settled39/旧reserved1）。既存31件の指紋4af6bad2afe259d95a5c2ceb2ff0b924一致、旧e7a12451の250000000microJPY予約と永続claim不変、新たな未精算/未知0。新旧会計・receipt・永続claim・冪等性記録は保持する。

### 完全復元と制御側の留保

09:25:10UTC arm、09:38台に全生成を終えてcleanupへ移行し、45分制御の終了予定09:51:22より12分超を確保した。STOP/全4cap0、scope無効、session失効、metadata復元を先行。MCPの一時observer削除操作は正式確認の期限切れとなり、残りSQL復元は制御上falseとなった。自動復元を全面PASSとはしない。状態のread-only照合でFree/下書き0/保護指紋一致を確定し、承認済みobserver削除を正式MCP経路で完了。reserve/claimはSTOP・現定義hash・owner/ACLを同一トランザクションで確認した後、事前保存した元定義だけを復元し再読確認した。会計をrollbackしていない。Provider/Previewの停止復元までの実経過は12分を超え、復元専用時間を確保したことと、その時間内に全外部操作が終わったことを混同しない。

最終実状態：専用資格key_T2gCPCfDUW2szluy Revoked、専用Provider強制上限$1、通常STOP/全予算0/scope無効。今回branch設定17件をID限定削除し残存0、既存107設定と指紋a3ccfdb34e9a66df77a6ff2fa7c87e69dacdf5f37d75f6f22cc6f2d5ad38ddfe一致。Preview API404/公開URL404。Free/profile指紋5fc28e4ef2cccf9db8937f43409f37ab一致、下書き9308/付随人物行/対象active session0、observer/private schema不存在。reserve/claimの元hash3ae4d19ebc88c47835269826b33a19e0/60894bd43dfd96ce2319fc07f1fb90ef、owner postgres、ACL {postgres=X/postgres,service_role=X/postgres}一致。XP/ポイント/バッジ/フォロー/作品・話・人物を含む保護指紋66641bb0c31546103bea5d0e981c7f5c一致。残存0は検証用データ/一時権限/設定/セッション/配備の意味であり、保持すべき40会計/receipt/claim/旧予約を含めない。

### 安全8要件・最新進捗・次工程

1. 意図しない実行防止：限定actor/feature/operation/hash/同意、既存4件非再試験、通常他経路停止。
2. 予算超過防止：各250円原子的全額予約、全4cap588886259、旧予約を含めた送信前確認、Provider一時$1.50→$1復元。
3. 重複防止：各1POST/新操作ID/永続claim保持、retry/fallback/計数0。
4. 認可境界：正式JWT/所有者/Standard/再認可/原文hash一致、RLS変更0。
5. 機密残存防止：raw回答/秘密/JWT非保存、評価metadataだけ記録、全入力結果消去、session/資格失効。
6. 同時実行/切断/期限：逐次1件、有限段階期限を維持。今回は新たな通信不明/未精算なし。復元の正式確認期限切れは個別記録し読取照合と正式復元で解消。
7. 停止拒否：通常STOP・予算0・scope無効を最終DB照合、Provider資格失効/Preview404の外部停止も成立。
8. 異常時停止：共通異常/新未知ではSTOP方針維持。今回の個別品質FAILだけを閉じた条件で継続。

候補36/正式開発33(text32+image1)/保留3。入力28/33、一般host技術13/32（既存証拠を維持）、Staging正式完成10/33（既存4＋今回6）。一般Gate A NO-GO、#2895凍結/#2999保持/#3000 Draft。

最小の残工程：作品カルテと執筆支援の根拠を超える断定/意味変更の契約条件を既存prompt内で局所整理し、合成品質FAIL→拒否/適切候補の非課金確認を先行する。今回の実回答は未保存なので、将来修正後の再生成可否は別途承認とし、合格6件を反復しない。出版準備はアプリ不良とせず、表示中評価を最優先にできる担当/残時間/出力制御を生成前に確保する。コメント2/管理者9/不足入力5/分析系小標本/Premium/画像は独立保留し既知不存在を再探索しない。外部の新しい操作承認は今回追加要求しない。

証拠：root artifacts/pr3000-quality-nine-live-20261203.json、pr3000-quality-nine-provider-20261203.json、pr3000-quality-nine-vercel-cleanup-20261203.json。成功6件の5項目・入力/回答hash・operation/ledger/receipt識別・消去確認を保持し、raw本文なし。


## 2026-12-03 未完成9機能の回答契約最適化（非課金候補）

基準ee3d967c、同じDraft PR #3000。正式完成4/33（自然文検索・作品発見・サムネイル提案・人物整合性）、技術13/32、入力28/33、31会計（settled30/旧reserved1）とreceipt/永続claimを維持。実AI/資格/Preview/実DB/認証/プラン/購入/本番の操作0。合成PASSを正式完成へ加算しない。

- 位置付き引用の変更対象は未完成の作品分析、時系列伏線、執筆支援、公開前チェック、宣伝支援、仮想読者、出版準備の7件だけ。AIはepisodeIdと完全引用を返し、正式Readerが再認可・requestHashを照合した後、実際にProviderへ提示した当該話の原文projectionだけで完全一致検索する。唯一の位置をUTF-16 offsetへ確定し、既存UIのquote/offset/sourceHash契約へ返す。引用不存在/重複一致（重なった反復も含む）/別話/提示外を拒否。曖昧検索・Unicode/改行正規化・推測補正なし。
- 従来形式のoffset付き回答も、完全一致が一意かつ指定offsetと一致する場合だけ互換受理。誤offsetを黙って修正しない。既存の件数/文字数/byte/重複/overlap/再認可/原文revision制限は維持する。完成済み人物整合性・読者/管理者等の旧offset契約やpromptは変更していない。
- 非機密の固定コードにEPISODE / NOT_FOUND / AMBIGUOUS / RANGE / OFFSETを追加。旧6件の実回答が存在しないため、今回その直接原因を再分類したとは扱わない。合成入力で初めて各拒否条件を区別できた証拠であり、旧EVIDENCE拒否の内訳は未確定。
- 作品カルテは単一話のkind/key/summary/evidence契約を維持しoffsetやepisodeIdを要求しない。提示本文内の連続引用（最大160）と12候補/重複キー制限を明記。繰返し出現する引用でも位置を割り当てない固有契約なので、位置付き引用と同じ一意性制約を増設していない。引用不存在・提示範囲外・文字数を固定コードで区別。
- 時系列伏線はitems→kind/first/second/observation、first/second→episodeId/quoteの正確な入れ子JSON例を提示。例の架空ID/文言を実出典として使わないこと、回想と時間矛盾を混同しないことを明記。余分キー/平坦化/配列/enum不一致は引き続き拒否。
- 出版準備はplot/character/setting/themeの意味を明記し、時刻差や回想単独をthemeにしない、根拠のない分類枠は埋めないよう指示を整合。意味的品質は既存5項目の表示中評価を維持し、構造合格だけで品質PASSにしない。
- タイトル・あらすじは元の人物/目的/設定/展開を保持する生成指示へ最小修正。品質計画は実メタデータのtitle/descriptionが指定QUALITY_INPUTS.metadataと完全一致し、入力hashが一致しなければ生成前拒否。評価基準名/hashだけでは承認しない。raw入力は計画metadataへ保存しない。現5991の既存運営テスト用メタデータは指定の青い鍵caseと異なるため、今回これを変更/生成していない。次回も不一致ならこの1機能だけ送信前保留にする。

### 非課金検証・影響

新規21項目PASS：9機能の実モデル風合成回答、絵文字/CRLF/結合文字の完全一致、誤引用/複数/重なった反復/範囲/文字数/余分キー/overlap/改訂/所有者、作品カルテ固有条件、時系列schema、出版の意味的不合格、タイトルの指定入力不一致を検証。正式host/Reader/Router/receipt/settle/validatorを通す新規6項目で、200→UI互換形式、固定コード422→metadata/消去条件後だけ継続可能を確認（外部IOのみ合成）。実モデルの合格率改善は未実証。

既存の直接影響範囲47件・prompt/品質/画面session35件PASS。分類の新コードに伴う既存期待値2件を更新して局所PASS。Prettier3.9.8、変更ファイルESLint、diff check PASS。一般host/Router/Provider/認証/原子的予算/claim/STOP/精算/期限の本体変更なし。追加外部通信0・新依存0。作品カルテの提示範囲projectionは候補ごとの再計算を1回へ集約した。

既存ローカル検証制御のみ、品質pinを全prepare時と実行直前に接続し、実入力hashも一致確認する。タイトルの所有者限定readと指定入力不一致はProvider送信前に独立保留できる。新拒否コードを既存応答捕捉へ追加し、個別不合格を共通異常へ誤分類しない。これは未実行のローカルcontrol差分で、既存の会計結果/旧runを上書きしない。復元専用12分、表示→品質→metadata確認→消去、共通異常STOPは維持する。

### 分析3件の最小入力条件（案のみ、再探索/水増しなし）

分析支援・継続分析の正式RPC母数は開始50以上、継続10以上、未継続10以上を同時に満たす必要がある。最小例50/10（未継続40）。継続分析は同一作品の正式第1→2話と第1話本文に限定。作者成長は同じ条件を当期/前期の双方で満たす必要があり、最小50/10を2期。Standard/Premiumの実権限、同じ正式集計経路と観測窓が必要。直近の0件という既存証拠は再調査しない。既存運営作者2件だけではこの母数を保証できず、適格コホートと副作用のない正式記録経路が確保されるまでは独立保留。直接集計行insert、架空の大量閲覧/利用者、SCOUT/XP等の変化や閾値緩和で満たす案は採用しない。

### 次の一括品質実証条件（今回未承認・未実行）

候補CI/CodeQL/WebKit合格後の新SHAを対象に、完成4件を除いた9件のうち、指定sourceと品質計画が事前一致するものだけ各最大1生成・同一Preview/資格/認証で逐次実行する案。まず全prepare+品質入力pinを確認し、不一致を解消できないタイトル等は送信前保留して他の適格ケースを止めない。作品本文8ケースは承認された非公開品質下書きの合成STORY_BODYを使用する。タイトルを9件目に含めるには、指定metadataの実入力を運営所有の専用fixtureへ安全に用意しID限定復元できる別途承認が必要（既存作品の無断書換えなし）。Provider上限変更、資格1件/直前確認、保護Preview1回、最小SQL/設定、必要時の対象作者認証復旧、一時Standard/下書き/完全復元は次の明示承認まで行わない。

料金式・固定モデル・入力出力上限・各250円予約・全4cap588886259・通常他経路STOP・旧250円予約保持を維持。過去の$0.0100安全側既知分＋旧不明最大$0.515211＋今回10件の保守的$0.0407747=$0.5659857という既存証拠を基準に、次回の実行前に既存使用/契約と新規枠を照合する。新規合算最大$0.90なら総最大$1.4659857≤$1.50（将来の承認上限案であり利用確約なし）。予約できない次の1件は送信前停止し、9件完遂を優先してcapを上げない。未知結果/共通異常/新未精算でSTOP、retry/fallback/計数/追加購入なし。

実回答はvalidator→正式表示中の独立意味的評価→metadata flush/readback→消去→完成判定。個別拒否は終端receipt/正式精算/再認可/原文hash/metadata/消去がすべて成立した場合だけ残件継続。終了時STOP/予算0/scope無効、資格/session失効、Provider$1、plan/ID限定fixture/SQL/設定復元、Preview API/公開404、会計全31件+追加分とreceipt/claimを保持。一般Gate A NO-GO、#2895凍結/#2999保持/#3000 Draft。本番/main/新規PRなし。


## 2026-12-03 残12機能の品質実証・最終結果（現時点の正式完成4/33）

基準HEAD `ee3d967c7191ce70fe21e2f3e883ff4c1b1b5a09` / #3000 Draft維持。アプリ変更・commit/push・CI再実行・追加購入は0。既存正式完成3件（自然文検索・作品発見・サムネイル提案）は再生成・再試験していない。作者成長レポートは独立保留。

### 実行条件・事前prepare

Supabase MCPでStaging `wmlzjgvxgoyrovdhbqbg` の疎通・必要権限・元定義/owner/ACL・復元経路を先に確認。保護Preview `dpl_8M4i2FHgMQerziZYgp6Wa8YKZequ`（`https://novelrise-e8tjdxns8-ranobe1.vercel.app`）1件でREADY・候補SHA・Staging・保護・実Chrome・Vercel150秒を確認した。正式確認後の専用資格1件は非表示で対象ブランチSecretへ直接格納した。

全12件を有料送信前にprepare確認。10件成功。分析支援/継続分析の2件は実JWTの正式RPC・同じ正式Reader・現session・所有者・Standard・安定した開始0/継続0を照合し、小標本による送信前拒否と証明したため独立保留。新たな不明障害として無視していない。10件とも実行直前に再prepare・再認可・source hash照合を行い、新操作IDで各1POST、逐次実行。固定モデル/出力4096/各250円全額予約/全4cap588886259/送信直前STOP/正式精算を維持。retry・fallback・計数は0。

### 今回の機能別最終判定

| 機能 | 判定 | HTTP / execute ms | 根拠と残条件 |
| --- | --- | --- | --- |
| character-consistency：人物整合性 | **PASS・正式完成+1** | 200 / 25930 | 同日同一人物の17歳/18歳矛盾を二引用で検出、別人物の誤検出なし。validator→表示中の品質5項目PASS→metadata flush確認→消去。 |
| title-synopsis-ab：タイトル・あらすじ案 | **未実証（完成加算0）** | 200 / 17388 | 実表示の5項目はPASS。ただし事前rubricの「鍵返却の旅」に対し実入力は既存運営テスト作品のメタデータ。期待入力の不一致が最終照合で判明したため、完成判定を保留へ訂正。元の表示中判定を履歴として保持し、後から基準を変更しない。 |
| publishing-preparation：出版準備 | FAIL | 200 / 28481 | validatorはPASS。時刻矛盾/回想の文章をthemeとする分類の妥当性を認められず、関連性/事実性FAIL。評価metadata成功後消去。 |
| novel-bible：作品カルテ | FAIL | 422 / 31463 | AI_RESPONSE_EVIDENCE。個別回答拒否、終端receipt/精算/再認可/原文同一性/metadata/消去を確認。 |
| work-analysis：作品分析 | FAIL | 422 / 52604 | AI_RESPONSE_EVIDENCE。上記と同じ個別拒否条件を確認。 |
| promotion-assistant：宣伝支援 | FAIL | 422 / 32461 | AI_RESPONSE_EVIDENCE。個別拒否条件を確認。 |
| writing-assistant：執筆支援 | FAIL | 422 / 50666 | AI_RESPONSE_EVIDENCE。個別拒否条件を確認。 |
| prepublish-check：公開前チェック | FAIL | 422 / 49231 | AI_RESPONSE_EVIDENCE。個別拒否条件を確認。 |
| virtual-beta-reader：仮想読者 | FAIL | 422 / 35258 | AI_RESPONSE_EVIDENCE。個別拒否条件を確認。 |
| timeline-foreshadowing：時系列・伏線 | FAIL | 422 / 55004 | AI_RESPONSE_SCHEMA。個別拒否条件を確認。 |
| analytics-copilot：分析支援 | 未実証・独立保留 | prepare拒否 / Provider0 | 小標本。適格データの作成・再探索なし。 |
| reader-dropoff-analysis：継続分析 | 未実証・独立保留 | prepare拒否 / Provider0 | 小標本。適格データの作成・再探索なし。 |

今回の最終内訳は正式PASS1、FAIL8、未実証3。表示中の意味的品質PASSは2だが、タイトル・あらすじ案を正式完成へ二重に加算しない。人物整合性は運営の合成陽性/誤検出防止ケースでのStaging完成であり、実ユーザー作品全般の品質保証や一般公開を意味しない。拒否7件のraw回答は保持していないため、引用offset・JSONキー等の具体的な誤りは確定できない。閉じた診断コード以上の原因を推測しない。個別不合格を再生成せず残件へ進んだ。

### 会計・料金・認証変更

生成10件、入力4585 / 出力21379token。全10件に終端receipt・dispatch claim・正式settledがある。内部精算合計10943381microJPY（10.943381円）は保守的な内部原価でありカード請求額ではない。今回の保守的モデル料金上限合計$0.0407747、標準token式の計算値$0.0265718。旧不明最大$0.515211と既知分安全側$0.0100を含む今回までの保守的総額は$0.5659857で、承認総最大$1.50以内。新規枠$0.90も未超過。

公式画面は今回資格 `key_0xfhKCzxqrn66fKI` で$0.02表示。要求7件/入力3104/出力13723の集計段階であり、10件全体の公式合算確定・個別請求照合とは扱わない。確認目的の追加生成なし。カードJPY/為替/税/手数料の確定額・今回Preview従量額は未確定。追加購入0・自動補充OFF保持。

既存作者5991の正式Auth Admin再設定は1回（資格変更あり、パスワード非保存）。6041作者の再設定は0。5991作者の一時Standard・非公開品質下書き9307のみ使用し、公開8151の上書き/コメント作成/trigger停止/RLS緩和/一般利用者変更は0。

会計は31件（settled30 / reserved1）。旧未精算e7a12451の250円予約とclaimをそのまま保持、新規未知/未精算は0。元21会計の指紋 `bb60a5f5f6b3e4b04d53b1e2dd2d5204` とclaim index指紋 `4f384f8a6c4b8e39eba76c9fb1c7c4d5` は不変。会計・receipt・永続claim・冪等性記録の直接書換え/削除なし。

### 後片付けと制御側の留保

arm12:19:13 JST、生成終了/cleanup開始12:32:12。生成期限12:49:13より約17分前に生成を終え、復元専用12分を確保した。STOP/全4cap0/scope無効・5991session失効を先行し、最終復元照合12:48:37、Vercel照合12:47:51。新たな生成・再送なし。

自動cleanupを全面PASSとはしない。fixture/observer/runtimeの制御結果にfalseと実状態の不一致があり、runtime復元のDO区切りを検証用String.replaceが変形した問題も記録。下書き削除/observer削除は実DBで既に完了していたため繰り返さず、Free復元を確認した。自動承認レビューはreserve/claim復元を「元定義を照合していない置換」として拒否した。保存原本と現行の定義hash・owner・ACL・STOPを先に照合した限定復元へ変更し、承認済みの元定義だけを復帰した。回避や一般権限緩和はしていない。

最終実状態：専用資格Revoked、Provider強制上限$1、追加購入0。一時branch設定17件を記録ID限定削除、branch残存0・既存107設定の指紋 `a3ccfdb34e9a66df77a6ff2fa7c87e69dacdf5f37d75f6f22cc6f2d5ad38ddfe` 一致。Preview削除・Deployment API404・公開URL404。Free/profile復元、下書き9307残存0、active test session0、observer/private schema不存在、reserve/claimの元定義hash/owner/ACL一致。XP/ポイント/バッジ/フォロー/既存業務の保護指紋 `66641bb0c31546103bea5d0e981c7f5c` と業務指紋 `2a7c0f10d94a00108c09aa4c20956d5b` 一致。意図して保持する31会計/receipt/claim/旧予約は残存0の対象外。

### 安全8要件・進捗・最短の残工程

| 必須安全要件 | 今回の証拠/留保 |
| --- | --- |
| 意図しない実行防止 | 全prepare先行、直前再認可/hash、対象10件各1POST。旧合格3件の再生成0。 |
| 予算超過防止 | 原子的250円予約/全4cap/総$1.50を保持、実精算後に次へ。Provider制限だけに依存しない。 |
| 重複実行防止 | 新操作ID/永続claim保持、retry/fallback0。 |
| 不正アクセス/非公開境界 | 実JWT・正式session・所有者/Standard・原文同一性。一般利用者への昇格0。 |
| 機密残存防止 | raw本文/回答/JWT/秘密非保存、品質metadata確認後消去、Secret/資格/session削除。 |
| 同時実行/切断/期限 | 逐次1件、一般経路の有限期限維持。今回の未知結果0。既存切断検証を反復していない。 |
| STOP時拒否 | 開始前/終了後STOP・予算0/scope無効。限定中のみ承認scope。 |
| 異常時安全停止 | 個別回答拒否と共通異常を区別。初回cleanupの全面自動成功は未達、実状態照合後の手動復元まで完了。一般NO-GO維持。 |

候補36 / 正式開発33 / 保留3。Staging入力28/33、実AI技術PASS13/32を維持、**Staging正式完成4/33**（旧3件+人物整合性）。一般Gate AはNO-GO。今回の追加SDK/DB通信数は独立計測しておらず、過去の118→28を今回の新実測として転載しない。executeは17.388〜55.004秒、個別7拒否でも残件へ継続し、同一10機能の再生成を削減した。

次は有料再試験ではなく、6件のEVIDENCE拒否と1件のSCHEMA拒否を既存contract/prompt/validator・合成入力でまとめて局所照合し、出版準備の分類品質とタイトル入力case不一致を同時に解消する必要がある。raw回答を保存していない以上、今回の回答内容を復元したと扱わない。評価基準と実sourceの一致を有料開始前の検証制御へ追加する最小対応、既存cleanupの文字列置換/結果照合だけを修正し、新規基盤を作らない。作者成長/分析2・コメント2・管理者9・不足入力5・実Premium・画像は独立保留し、不存在の再探索をしない。

次の最小一括承認案（未実行）：

> 完成4機能を再試験せず、ee3d967cの既存証拠と閉じた拒否コードに基づき、未完成9件のprompt/validator契約と品質入力の一致、既存検証制御の復元文字列処理・実状態確認を非課金で一括照合する。必要な最小修正・局所回帰まで承認し、アプリ変更が必要なら同じDraft PRへの候補差分/候補CIを提示する。新たな有料生成・資格・Preview・DB変更・追加購入は行わない。旧予約1件と31会計/receipt/claimは保持、STOP/予算0/scope無効、Provider$1、一般NO-GOを維持する。

詳細証拠：root `artifacts/pr3000-quality-remaining-live-20261203.json` / `artifacts/pr3000-quality-remaining-final-postcheck-20261203.json` / `artifacts/pr3000-quality-remaining-vercel-cleanup-20261203.json`。初回cleanup失敗と最終判定訂正の履歴も保持。以下の「3/33」「未送信」は各旧時点の記録であり、最新値は本節。


## 2026-12-03 残12機能再開前の局所確認（未発行・未配備）

合格済み自然文検索・作品発見・サムネイル提案は候補から除外し、再生成/再試験しない。HEAD `ee3d967c7191ce70fe21e2f3e883ff4c1b1b5a09` とアプリコードを維持。アプリ変更・commit/push・CI再実行は0。Supabase MCPでStaging疎通、postgres権限、STOP/予算0/scope無効、21会計/予約1件、reserve/claimの元定義hash/owner/ACL/復元権限を先に確認した。

作者成長の正式RPC定義はauthenticated実行可、30日分の日次行と当期/前期の反復総数を返す。正式Readerは本人・所有作品・Standard以上・現sessionを再確認し、反復総数を二重加算せず小標本を抑制する。失敗時刻の前後と現在のread-only診断では当期/前期の開始・継続はすべて0。実Readerを用いた新規局所再現で、認証/所有者/Standard/sessionを固定して0集計は`AI_REVIEW_SOURCE`拒否、適格な100/60・100/70集計はprepare成功。これは個別入力に確実な拒否条件が存在する証拠であり、旧HTTP503の唯一の原因の確定や実JWTの新規証拠にはしない。適格入力を追加作成しないため作者成長は保留、未送信作者12機能を優先する。

検証制御だけを修正：有料生成前に全12件の正式画面prepareを確認し、各実行時も新しいprepare/再認可/source hash照合を行う。prepare-onlyではexecuteを通信段階でも拒否。分析2件が503の場合、実JWTの正式RPC・同一Reader・現session/所有者/Standard・安定した小標本入力を別途証明できた場合のみ独立保留し、証明不能/不明/共通異常はSTOPする。Provider生成前の未知失敗を単にHELDへ変換しない。

生成可能時間は最大30分、scope/UTC/JST境界の12分前で早期終了し、最低1ケースの安全な時間がない場合はarm拒否。元の45分の全体制御上限も有限に維持。終了時に既存STOP→session失効→ID限定下書き削除/plan復元→observer復元→reserve/claim元定義/owner/ACL照合を順に実行し、MCP復元・資格失効・設定削除・Preview404までrootが確認する。独立Worker/スケジューラ等は増設していない。新規局所確認は通常復元、下書き削除失敗時もplan/observer/runtime復元を継続、期限/短時間拒否、prepare-only送信禁止、直前hash一致、不明prepareのSTOP。合格済み共通試験を再実行していない。

既存3生成を含む既知分を安全側$0.0100、旧不明最大$0.515211、新規最大$0.90として総最大$1.425211≤$1.50。これは実JPY確定値ではない。既存250円全額予約/全4cap588886259を維持。正式完成3/33・技術PASS13/32・入力28/33・会計21件/旧250円予約を維持。資格/Preview/Provider上限/実DB変更/新規生成/購入はこの準備工程で0。専用資格の発行直前確認を提示済み、実行プロセスの時計は承認待ち中に開始しない。

局所記録：root `artifacts/pr3000-growth-local-diagnosis-20261203.json` / `artifacts/pr3000-quality-control-local-check-20261203.json` / `artifacts/pr3000-quality-remaining-preflight-20261203.json`。#2895凍結/#2999保持/#3000 Draft、一般Gate A NO-GO。

## 2026-12-03 MCP経路での実品質検証：3機能Staging正式完成（前回）

HEAD `ee3d967c7191ce70fe21e2f3e883ff4c1b1b5a09`、#3000 Draftを維持。アプリ修正・commit/push・CI再実行は0。前回CLIの500を反復せず、Supabase MCPで事前にStaging疎通・postgres権限・必要オブジェクト・元定義/owner/ACL・適用/復元経路をread-only確認した。検証用制御だけを既存MCPへの有限の受け渡しへ変更し、新規外部基盤・資格経路を作っていない。

保護Preview `dpl_5poDS6b2YWGUpyXPuPjunocNWNdM`（`https://novelrise-3ls6bt5tq-ranobe1.vercel.app`）はREADY/SHA/Staging/保護302/実Chrome/150秒を確認後、必要なreserve/claimの2定義差分とprivate-session observerを適用。既存作者2名を正式Auth Adminで各1回再設定し、実JWT・正式session存在を確認。5991作者の一時Standardと非公開品質下書き9306を使用。一般利用者/公開8151/コメント/trigger/RLSの変更は0。

### 機能別結果

| 機能 | 今回結果 | 生成POST | 完成加算 |
| --- | --- | --- | --- |
| natural-search-ai | PASS：HTTP200、許可された正式候補の選択、validator、品質5項目、metadata記録、画面消去 | 1 | 1 |
| discovery-assistant | PASS：HTTP200、同意済み候補/既存順、validator、品質5項目、metadata記録、画面消去 | 1 | 1 |
| thumbnail-coordinator | PASS：HTTP200、許可active素材5件/正しいlayer、validator、品質5項目、metadata記録、画面消去 | 1 | 1 |
| author-growth-report | 未実証：prepare HTTP503、8860ms。原因未確定。入力不足/小標本抑制と断定しない | 0 | 0 |
| novel-bible | 未実証：未送信、検証制御期限到達 | 0 | 0 |
| work-analysis | 未実証：未送信、検証制御期限到達 | 0 | 0 |
| character-consistency | 未実証：未送信、検証制御期限到達 | 0 | 0 |
| timeline-foreshadowing | 未実証：未送信、検証制御期限到達 | 0 | 0 |
| promotion-assistant | 未実証：未送信、検証制御期限到達 | 0 | 0 |
| virtual-beta-reader | 未実証：未送信、検証制御期限到達 | 0 | 0 |
| publishing-preparation | 未実証：未送信、検証制御期限到達 | 0 | 0 |
| writing-assistant | 未実証：未送信、検証制御期限到達 | 0 | 0 |
| prepublish-check | 未実証：未送信、検証制御期限到達 | 0 | 0 |
| title-synopsis-ab | 未実証：未送信、検証制御期限到達 | 0 | 0 |
| analytics-copilot | 未実証：未送信、検証制御期限到達 | 0 | 0 |
| reader-dropoff-analysis | 未実証：未送信、検証制御期限到達 | 0 | 0 |

PASS3件は自由文の架空参照回答を流用せず、実validator後の許可候補ID/順位/素材layerという客観条件を表示中に評価した。品質metadataには全5項目PASS、実source/answer hash、rubric、実操作ID、記録時刻、消去確認、formalCompleteが残る。raw回答・本文・JWT・秘密値は保存/チャット転送していない。未生成の自由文12件を品質合格へ加算しない。3件のStaging正式完成と一般公開/一般Gate A解禁は区別する。

### 実測・会計・公式利用照合

| 機能 | execute応答ms | prepare/品質/消去を含む制御ms | 入力/出力token | 内部精算microJPY |
| --- | ---: | ---: | ---: | ---: |
| natural-search-ai | 18153 | 28504 | 186 / 93 | 89799 |
| discovery-assistant | 19847 | 28067 | 181 / 65 | 75722 |
| thumbnail-coordinator | 24875 | 34982 | 2203 / 275 | 685562 |

新台帳 `36795572-1882-461a-b884-fc572bae8315` / `617d247d-39bb-414a-857b-318442f06014` / `678f5e2c-a340-4431-b08d-50174ce61918` はすべて正式settled・終端receipt・dispatch claim保持。公式専用資格 `key_BBVbhfvQxyOnG874` の集計3要求/入力2570/出力433はreceipt合計と一致し、公式支出表示$0.0011。サムネイルreceiptのcacheWriteTokens=2200も保持。標準料金を無条件に当てた架空の個別請求は設定しない。新規保守的モデル会計上限合計$0.0020644、内部精算合計851083microJPY（0.851083円）は実ドル請求・カードJPY請求と別。個別確定請求/為替/税等の最終円額とVercel従量費は未確定。追加購入0・計数0・retry/fallback0。

会計は21件（settled20・reserved1）、旧18件全体の指紋 `dc966fa3e4b14c98bb06088f88a5a6ba` とclaim定義指紋 `4f384f8a6c4b8e39eba76c9fb1c7c4d5` は不変。旧e7a12451の250円予約・claimはreservedのまま保持し、新規未精算は0。実会計/receipt/claimの削除・直接更新・claim解除はしていない。

### 検証制御の中断と後片付けの留保

制御開始08:06:31 JST、arm08:11:03。3生成は08:11〜08:13に完了。author-growth prepare503後は追加生成していない。前回ターンで進行が止まった後、制御は50分の期限で終了し、09:01:32までにsession2件失効・実Chrome終了は成功した。しかしroot側MCP受け渡しが稼働していないため、SQLを要する自動STOP/fixture/observer復元はタイムアウトし未完だった。これを「自動後片付けPASS」と扱わない。今回の続行で11:22にSTOP/予算0を明示実施し、以降の完全復元を11:40までに確認した。停止/復元が遅れた事実を初回cleanup失敗記録とともに保持する。承認済み生成時間/日境界を越える追加送信はなく、期限切れpolicyと失効sessionで送信資格は残らず、実会計も3件以外増加していない。

最終確認：専用資格公式Revoked、Provider強制上限$1へ復元、自動補充OFF不変。Previewを削除しAPI/公開URL404。一時17設定を記録ID限定で削除、branch残存0・既存107設定の指紋一致。下書き9306削除/付随行残存0、作者Free/profile指紋復元、XP/ポイント/バッジ/フォロー/既存業務の保護指紋 `66641bb0c31546103bea5d0e981c7f5c` 一致。reserve/claim元定義hash/owner/ACL一致、observer/private schema不存在。STOP・全4予算0・scope無効、active test session0。会計21件と旧予約は意図した保持対象で「残存0」の対象外。

安全8要件は既存合格証拠を再利用。今回の3件で認証/認可・原子的予約・claim・送信直前STOP・既知receipt/精算・validator/入力結果消去を確認。機密残存防止は非保存と最終資格/Secret削除で確認。一方、prepare503の原因分類と、制御終了後の即時DB STOP/完全復元の自動性は未達であり、一般Gate AはNO-GOを維持する。新規安全基盤を増設して解決した扱いにはしない。

最新進捗：候補36 / 正式開発33 / 保留3。Staging入力実証28/33。実AI技術PASSは既存12/32へ、以前未送信だったdiscovery-assistantのみ新たに加算して **13/32**。既存技術PASSの自然文検索/サムネイルを二重加算しない。Staging正式完成 **3/33**（自然文検索・作品発見・サムネイル提案）。読者4・読者層分析・コメント2・管理者9・実Premium・画像1の未解決条件は従前どおり独立保持。#2895凍結/#2999保持/#3000 Draft、HEAD不変。

### 次の最小一括承認案（未実行）

> 合格3機能を再生成せず、同じee3d967c候補の未送信作者12機能を各最大1生成で検証する。author-growthのprepare503は非課金で原因段階と独立性を先に確認し、未確定の共通異常のまま有料送信しない。アプリ修正/commit/CI再実行は行わない。検証制御は共通異常時の即時STOPと、終了時MCP復元を確認するまで完了扱いにしない。追加の保護Preview1回・専用資格1件（直前確認/非表示直接格納/終了時失効）、5991所有の既存運営テスト作者のみ必要時Auth Admin再設定1回、一時Standard/非公開品質下書き1話と完全復元を承認する。6041作者の再設定は不要。旧250円予約/21会計/receipt/claim保持、全4cap588886259/各250円全額予約/固定モデル等を維持。今回済み3件の保守的$0.0020644を元の新規$0.90枠から差し引き、次の新規合算を最大$0.8979、旧不明/既存使用を含む総最大$1.50とする。購入0/自動補充OFF、専用上限一時$1.50→終了時$1復元、逐次/各1POST/60分以内/日境界前/計数・retry・fallbackなし。品質評価→metadata確認→消去の順序、証明済み個別不合格だけ残件継続、共通異常/新たな未知ではSTOP。全設定/SQL/plan/ID限定データ/資格/session/Preview404まで完全復元し、全会計を保持する。一般Gate A NO-GO、本番/main/新規PR/基盤は禁止。

詳細証拠はroot作業領域 `artifacts/pr3000-text-quality-ee3d967c-mcp-live-20261203.json` / `artifacts/pr3000-quality-mcp-provider-20261203.json`。旧実行/初回cleanup失敗の記録は削除していない。

## 2026-12-03 ee3d967c品質実証：配備確認後・SQL適用前に停止（前回実行結果）

対象HEAD `ee3d967c7191ce70fe21e2f3e883ff4c1b1b5a09`、Draft PR #3000。今回承認の専用資格1件・保護Preview1回は使用済み。合格済みCI・共通安全試験・代表試験を再実行していない。アプリ変更・commit・pushは0。

専用資格 `novelight-quality-ee3d967c-20261203`（追跡ID `key_I1Ph7la4HHbs5RCX`）を1件だけ発行し、秘密値を出力・キャプチャ・ファイル保存せず、対象branch専用Secretへ直接格納。公式画面とメタデータでSecret/Preview/対象branchを確認した。Preview `dpl_BrCVb99FLtbWBcBxBpr9Dzdm348v`（`https://novelrise-mhc0mrhlu-ranobe1.vercel.app`）はREADY・対象SHA・Staging `wmlzjgvxgoyrovdhbqbg`・匿名アクセス302保護・実Chrome接続・Vercel150秒を確認。

続くruntime適用前のread-only snapshotが、既存Supabase CLIの `Initialising login role...` に続くHTTP500 / `Failed to run sql query` で失敗した。errorEventIdは `012946dc68364354858b49bd60fb4e5a`。関数定義取得・SQL適用フラグに到達していない。アプリ、Provider、validatorの不良と断定しない。認証再設定・Standard化・下書き作成・arm・生成には進まず、同じ失敗の再試行や追加配備を行わず終了した。検証プロセスは発行承認前から50分の有限期限で稼働しており、READY時には残り約2分だった。再開時は承認待ち時間を生成可能時間へ混入させず、十分な実行時間を確保する。

| 今回の対象 | 品質判定 | 生成POST |
| --- | --- | --- |
| novel-bible | 未実証：SQL適用前停止 | 0 |
| work-analysis | 未実証：SQL適用前停止 | 0 |
| character-consistency | 未実証：SQL適用前停止 | 0 |
| timeline-foreshadowing | 未実証：SQL適用前停止 | 0 |
| promotion-assistant | 未実証：SQL適用前停止 | 0 |
| virtual-beta-reader | 未実証：SQL適用前停止 | 0 |
| publishing-preparation | 未実証：SQL適用前停止 | 0 |
| writing-assistant | 未実証：SQL適用前停止 | 0 |
| prepublish-check | 未実証：SQL適用前停止 | 0 |
| title-synopsis-ab | 未実証：SQL適用前停止 | 0 |
| thumbnail-coordinator | 未実証：SQL適用前停止 | 0 |
| natural-search-ai | 未実証：SQL適用前停止 | 0 |
| discovery-assistant | 未実証：SQL適用前停止 | 0 |
| analytics-copilot | 未実証：SQL適用前停止 | 0 |
| reader-dropoff-analysis | 未実証：SQL適用前停止 | 0 |
| author-growth-report | 未実証：SQL適用前停止 | 0 |

### 費用・原状復帰・安全要件

- Provider公式7日表示$0.0078を安全側$0.0079とし、旧不明$0.515211＋新規最大$0.90との合算上限は$1.423111≤$1.50。今回の生成/計数API/購入は0、モデル実行増分$0。Preview従量費は集計未確定であり、追加0円を確定扱いしない。事前Vercel付帯クレジットは$1.24/$20使用、既存クレジット内の合理的見込みで1配備した。
- 専用資格は公式行でRevoked・最終使用Neverを確認。Provider強制上限$1.50→$1へ復元・強制有効を確認。自動補充OFFを変更していない。
- Preview削除後、Deployment API404・公開URL404。作成17設定を記録ID限定で削除。対象branch残存0・既存107設定の指紋一致。Production・共通Preview・他branch変更なし。
- SQL/認証/plan/業務データの変更0、作成データ0・作成session0のため、そのrollback/失効対象は発生していない。private observer/schemaは開始時同様不存在。
- 正式Supabase接続による終了時read-only確認でSTOP・全4予算0・scope無効。会計18件/予約1件、旧250円予約とclaim、会計/claim/業務指紋は開始前と一致。会計指紋 `dc966fa3e4b14c98bb06088f88a5a6ba`、claim定義指紋 `4f384f8a6c4b8e39eba76c9fb1c7c4d5`、業務指紋 `2a7c0f10d94a00108c09aa4c20956d5b`。
- 安全8要件：意図しない実行=0POST、予算=未arm/0維持、重複=claim保持、アクセス=限定Preview保護/DB未変更、機密残存=資格失効/Secret削除/本文保存0、切断・期限=生成開始前停止、STOP拒否=STOP/scope無効維持、障害時停止=CLI500後未送信。今回実AI成功の証拠としては加算しない。

詳細証拠：root作業領域 `artifacts/pr3000-text-quality-ee3d967c-live-20261203.json` と `artifacts/pr3000-quality-ee3d967c-provider-20261203.json`。正式完成0/33、入力実証28/33、既存技術PASS12/32、候補36/開発33/保留3を維持。コメント2・管理者9・不足入力5・Premium・画像は独立保留。#2895凍結/#2999保持/#3000 Draft、一般Gate A NO-GO。

### 次の最小一括承認案（未実行）

> 同じee3d967c候補・品質基準・予算/停止/復元条件を維持し、最大16機能の未実施品質検証を再開する。使用済み分に代えて保護Preview追加1回・専用資格追加1件（発行直前確認・非表示直接格納・終了時失効）を承認する。Supabase CLI一時ロールのHTTP500はアプリの失敗と扱わず、必要最小SQLは利用可能な正式Supabase接続で対象/権限を確認して実施する。新規基盤・アプリ追加修正・既存試験反復は行わない。発行承認待ちを試験時間に算入して実行余裕を失わないよう検証を開始する。既存の未使用承認である必要最小SQL・既存作者2名の必要時各1認証復旧・一時Standard・下書き1話/完全復元を継続する。旧250円予約/claimを保持、総最大$1.50/新規$0.90/250円全額予約/全4cap588886259、各最大1生成・逐次・期限・品質評価順・個別不合格継続/共通未知STOPを維持。追加購入0。終了時$1上限/STOP/予算0/資格・session失効/設定・データ・SQL復元/Preview404/全会計保持を確認する。

## 2026-12-03 回答検証・失敗分類の最小修正（非課金候補）

直前のProvider30.857秒・終端receipt・正式精算・公式usage一致は固定証拠として保持。実回答が残っていないため、旧writing-assistantの具体的なJSON/引用/offset不良を根本原因と断定しない。確認できた障害はReader→connected→Router→hostの多重generic catchが認可/原文/hash/回答失敗を混同し、個別不合格か共通異常かを判別できなかったことである。

### 変更・境界

- 32テキスト契約の既存9 Reader結線を確認し、既存context内の閉じたコードで認可・原文取得・requestHash・共通異常とJSON/schema/evidence/重複/文字数/空回答を分離。任意例外やcodeプロパティの偽装では回答不合格へ昇格しない。
- source準備/再取得中に下位validatorが失敗しても原文側のSTOPとして扱う。実際のresponseコードを許すのは最新Reader認可・正規source reload・hash一致後のみ。unknown TypeErrorは共通STOP。
- 一般hostだけ、正式settle成功・既知終端receiptを確認し、既存review期限内に失敗後の新しい認可/source/hash確認が成立した場合だけHTTP422の閉じたrejection metadataを返す。raw回答/resultは返さない。確認失敗・切断・期限超過・会計拒否は503/403でSTOP。
- 既存画面は422を通常の失敗として消去し、回答を表示しない。検証制御は正式台帳/receipt/feature/operation/hash照合→不合格評価metadata記録成功→消去確認後だけ当該機能FAILとして別機能へ進む。同一機能への再送、retry/fallback、共通異常の無視はしない。
- UTF-16 offsetはdecoded bodyの0始まり、改行CR/LF各1・補助文字2、Unicode正規化/trimなしとpromptへ明記。既存validatorの完全一致・余分キー禁止・重複/overlap・文字数/byte上限を維持。執筆replacementの非空/原文との差もpromptと整合。通常経路/代表試験の期限や予算は変更しない。
- 一般hostの空回答は、正しい終端usage/receiptがある場合だけ正式精算・再認可後に内容不合格として扱う。usage/モデル/終端性が不明なら従来どおりSTOP。代表試験/その他Provider呼出しは従来の空回答拒否を維持。

### 非課金検証

新規局所15項目：32契約で全固定コード/未知例外の保持、JSON/fence/余分キー、日本語/CRLF/サロゲート/結合文字/正規化差、引用/offset一致、重複/overlap、文字数/空回答、実hostの精算/再認可後422と別機能200、認証/原文変更/取得失敗/切断/精算拒否/再確認期限超過STOPを検証。最初の切断fixtureは正常回答を返しており、不合格後切断に到達しない検証側不備を修正した。アプリを推測緩和していない。既存影響範囲の回帰と候補CI結果は同PRへ追記する。

実ChromeのPC/モバイルで正式host/Reader/Router/receipt/settle/validator/既存画面を接続し、個別不合格422→metadata flush/readback→消去→別機能200→表示中の意味的合成5項目→metadata確認→消去→認証失効時STOPをPASS。模擬正解を実回答品質へ加算しない。local Playwright runnerのserver起動/参照パス/ffmpeg不足は外部変更なしのローカル起動設定で解消し、既存Chromeを利用。アプリ・依存パッケージ・環境設定を増設していない。

最終局所回帰90件PASS（新規分類15項目を含む）、実ChromeのPC/モバイル新規画面2件PASS、Prettier3.9.8/変更ファイルESLint/diff check PASS。Auth各1.4秒・DB各350msの非課金実hostで拒否後の再確認も成立し、prepare込み31495ms、execute25481ms、validator4247ms/revalidation4250ms（Providerは即時合成）。成功経路の通信追加0。個別不合格時だけ新しい認可/source boundaryを追加し、15秒review・絶対120秒内で成立しない場合はSTOPする。通常成功・Provider30.857秒の既存証拠を保持し、実AIは反復しない。

初回候補CIでは旧generic message固定の3件が新しい分類に一致せず失敗。期待値を原文変更/セッション変更=hash、失効=authorization、読取不能=sourceと具体化し、秘密例外の非露出も維持。該当Reader2ファイル26件PASS、アプリ本体への追加変更0。新候補固有CIはこの期待値修正を含めて確認する。

今回は実AI/計数/資格/Preview/実DB/設定/認証変更/購入0。会計18件（settled17/reserved1）・receipt・永続claim・旧250円予約は既存証拠を保持し、実DBへ再確認接続していない。正式完成0/33、入力実証28/33、既存技術PASS12/32を維持。#2895凍結/#2999保持/#3000 Draft、一般Gate A NO-GO。

### 次回最大16機能の一括再開条件・承認案

> 本修正の新候補SHAと候補CI/CodeQL/WebKit合格後、旧e7a12451の250円予約・claimを保持した最大16機能の品質検証を承認する。対象は既存一覧の16機能各最大1生成・新操作ID・逐次1件・固定モデル/入力922000/出力4096、60分以内/UTC・JST日境界前。旧hold$0.515211＋新規合算最大$0.90＋既存公式既知分を安全側$0.007243に丸めた合計$1.422454≤$1.50を基準に、送信前に新たな利用も含む確定上限を確認する。既存内部250円全額予約/全4cap588886259・原子的reserve/永続claim/直前STOPを維持し、次の全額予約を満たさなければ停止。Provider専用上限$1→$1.50と終了時$1復元、既存残高利用・購入0・自動補充OFF、必要最小SQL差分/observer、対象branch設定/保護Preview1回、専用資格1件の直前確認・非表示直接格納・終了時失効、必要時既存作者2名認証復旧各1回、一時Standard/非公開品質下書き1話と完全復元を承認する。READY/SHA/Staging/保護/実Chrome/150秒確認をDB/認証操作より先に行う。validator→表示中意味的5項目→metadata記録成功→消去→完成判定を守る。正式settledと再認可/source一致を証明する422のみ、評価metadata記録/消去後に該当機能FAILとして残件継続。503/認可/RLS/原文/hash/会計/未知結果/記録・消去不能は全体STOP、旧1件以外の未知予約保持・再送禁止。終了時STOP/予算0/scope無効、資格/session失効、Provider上限/plan/ID限定下書き/SQL/設定復元、Preview削除とAPI/URL404、業務データ不変を確認し全18件と追加会計/receipt/claimを保持する。コメント2・管理者9・不足入力5・Premium・画像は独立保留。一般Gate A NO-GO、#3000 Draft。本番/main/新規PR/基盤/追加購入は禁止。

この案は次工程の承認用であり、今回のローカル修正承認では外部操作を行わない。旧実回答がないことによる具体原因の未確定と、今後の個別回答不合格を分類できることは区別する。

## 2026-12-03 旧予約を保持した実品質検証の結果（最新）

対象HEAD `f5c0c39af6a6cac05c69e9ecbae23ffff8380470`、Draft PR #3000。後続の旧「未実施」承認案は当時の記録として保持し、今回1 Preview・1資格・1生成を使用済み。追加送信を自動的に承認するものではない。候補CI・CodeQL・WebKit・共通安全試験は再実行していない。

writing-assistantの実行はHTTP503、画面待機52823ms。Provider終端receiptと正式精算は成立したが、正式結果表示・意味的品質評価に到達しなかった。公式runtime診断はfailurePhase=validator、failureCode=null。既存connected.reviewは再認証・原文再取得/hash照合・回答schema/evidence検証の例外を同じエラーへ変換するため、個別回答不合格か共通認可/入力境界の異常かを確定できない。残り15件は送信せず停止した。実回答は保存しておらず、模擬正解を実品質の証拠に流用しない。

| 機能 | 今回結果 | 意味的品質 | 生成POST |
| --- | --- | --- | --- |
| novel-bible | 未実証：安全境界の失敗分類ができず未送信 | 未実証 | 0 |
| work-analysis | 未実証：安全境界の失敗分類ができず未送信 | 未実証 | 0 |
| character-consistency | 未実証：安全境界の失敗分類ができず未送信 | 未実証 | 0 |
| timeline-foreshadowing | 未実証：安全境界の失敗分類ができず未送信 | 未実証 | 0 |
| promotion-assistant | 未実証：安全境界の失敗分類ができず未送信 | 未実証 | 0 |
| virtual-beta-reader | 未実証：安全境界の失敗分類ができず未送信 | 未実証 | 0 |
| publishing-preparation | 未実証：安全境界の失敗分類ができず未送信 | 未実証 | 0 |
| writing-assistant | FAIL：HTTP503・正式精算済み | 未実証 | 1 |
| prepublish-check | 未実証：安全境界の失敗分類ができず未送信 | 未実証 | 0 |
| title-synopsis-ab | 未実証：安全境界の失敗分類ができず未送信 | 未実証 | 0 |
| thumbnail-coordinator | 未実証：安全境界の失敗分類ができず未送信 | 未実証 | 0 |
| natural-search-ai | 未実証：安全境界の失敗分類ができず未送信 | 未実証 | 0 |
| discovery-assistant | 未実証：安全境界の失敗分類ができず未送信 | 未実証 | 0 |
| analytics-copilot | 未実証：安全境界の失敗分類ができず未送信 | 未実証 | 0 |
| reader-dropoff-analysis | 未実証：安全境界の失敗分類ができず未送信 | 未実証 | 0 |
| author-growth-report | 未実証：安全境界の失敗分類ができず未送信 | 未実証 | 0 |

コメント2機能は従前どおり独立保留。今回の正式完成加算0、正式完成0/33、Staging入力実証28/33、既存技術PASS12/32を保持。候補36・開発33・保留3を区別する。

### 実測・会計・費用

サーバー52584ms：authorization10600 / reservation778 / claim2233 / provider30857 / receipt1401 / settlement648 / finalization2044 / audit1361 / validator3813ms。Provider60秒・全体120秒に未到達であり、今回をProvider期限超過と断定しない。通信削減の新規実装は今回0、既存集約を再利用した。

新台帳 `d41dbc3c-5b91-4282-8475-d82ff2867567` は正式settled、receipt入力403/出力1719token。公式専用資格利用1要求・403/1719と一致し、標準token料金計算$0.0021434と公式表示$0.0021が表示精度内で整合。内部精算888639microJPY（0.888639円）は保守的quoteによる会計単位で、実カード円建て請求とは別。Project公式表示$0.0072、追加購入0、自動補充OFF。今回PreviewのVercel従量費は集計未確定で0円と断定しない。取得できた請求期間は今回実行前までであり、その既存料金を今回費用へ算入しない。

会計は18件（settled17・reserved1）。旧17件全体の指紋は不変。旧 `e7a12451-34a6-427d-bfb2-89fcffd8dd5d` の250円予約・永続claim・receiptなしを保持し、0円精算/直接更新/削除はしていない。今回のreceipt・精算・claimも保持。

### 原状復帰・残存

- Preview `dpl_EKr3H5B5BeEHF2amrhRNYc55eu55` を削除し、Deployment API404・公開URL404を確認。
- 専用資格1件を公式Revoked確認、専用Provider強制上限$1.50→$1へ復元。秘密の出力/キャプチャ/ファイル/チャット転送なし。
- 今回作成17環境設定を正確なIDで削除。既存107設定の指紋一致、対象branch残存0。Production・共通Preview・他branch変更なし。
- 既存運営テスト作者2名はAuth Admin再設定を各1回実施（資格変更として報告）。秘密はプロセス内のみ。両セッション失効済み。5991作者を元のFreeへ復元。
- 非公開品質下書き9305を1話作成・ID限定削除。コメント作成0・trigger変更0。業務/SCOUT/XP/ポイント/バッジ/フォロー等の保護指紋一致、今回作成データ残存0。
- private-session observer/専用private schemaを復元。reserve/claim2関数は旧定義・owner/ACLの指紋一致で復元し、会計schema/receipt/claimは削除していない。最初の復元SQLはfunction定義末尾の区切り不足でTX全体ROLLBACK、区切りのみ修正後の復元TX成功。
- 最終DBはSTOP・全予算0・scope無効、active test sessions0、下書き0、observerなし。会計18件は意図した保持対象で「残存0」の対象外。
- #2895凍結、#2999保持、#3000 Draft、一般Gate A NO-GO。HEAD不変、アプリcommit/push/不要なCIなし。

### 安全8要件と今回の証拠

| 要件 | 今回確認/留保 |
| --- | --- |
| 意図しない実行防止 | 限定1POST、追加15件未送信、scope停止 |
| 課金/予算超過防止 | 旧予約を含む原子的全額予約で1件を処理、上限復元。JPY最終請求は未確定 |
| 重複実行防止 | claim/冪等性を保持、再送0 |
| 本人/認可/非公開境界 | 事前認可成立。精算後review失敗の内訳は未確定、PASSにしない |
| 機密残存防止 | raw回答/秘密/JWTの永続保存なし、下書き/一時設定/資格/session消去 |
| 同時/切断/timeout | 逐次1件・有限期限を維持。今回の切断耐性再試験はしていない |
| 停止下の拒否 | STOP/予算0/scope無効へ復帰、既存合格証拠再利用 |
| 異常時の安全停止 | 不明な失敗分類で追加送信停止。既知receipt正式精算・旧未知予約保持 |

### 次の最小一括承認案（非課金のみ）

> Draft PR #3000の一般host既存reviewに限り、再認証・source再取得/hash・回答schema・引用位置/重複の失敗を許可リストの段階コードへ分離する最小修正と、今回相当の合成入力を使う正式host/既存画面の非課金回帰を承認する。既存認可・RLS・STOP・予約・claim・validatorを緩めない。正式精算済みかつ個別回答不合格と客観分類できる場合だけ、その機能をFAILとして残りを継続できるよう既存検証制御を最小修正する。共通境界異常/未知結果ではSTOPを維持。同じDraft PRへのcommit/push・候補固有CIを必要差分に限り承認する。実AI・資格発行・Preview・実DB/設定/認証変更・追加購入は禁止。会計18件と旧未精算予約を保持し、非課金の正常結果表示/品質metadata記録/消去が成立するまで新しい有料試験へ進まない。

証拠はroot artifacts/pr3000-quality-carry-final-20261203.json、pr3000-text-quality-f5c0c39a-carry-live-20261202.json、pr3000-quality-carry-writing-diagnostic-20261203.json、pr3000-quality-carry-platform-postcheck-20261203.jsonにmetadataのみで保存。

## 2026-12-02 未精算1件を保持した品質検証の再開候補

所有者の最新指示により、以下の構成ではサポート回答・旧予約の精算を再開条件としない。後述の「未精算0件になるまで再開しない」は以前の条件の記録として保持し、この限定候補では本節を優先する。今回はローカル修正・非課金回帰・候補CIだけで、実DB・予算・Provider設定・資格・Preview・実AIは変更しない。

既存e7a12451-34a6-427d-bfb2-89fcffd8dd5dをID、actor、feature、work5991、request hash、250000000microJPY、永続claimで固定する。全4capが588886259の場合だけ、既存reserve/claimの同じadvisory lock内でこの1件の継続保留を認める。旧行を計算から除外せず、正式精算後もceiling250000000を予算に残す。この限定modeでは日/月に関係なく既存の全会計を集計し、日跨ぎや旧行精算で枠が再生しない。新規未精算行があれば、claim済み/未claimを問わず次の予約・送信を拒否する。新台帳・schema・RPC・RLS緩和はない。

既存料金係数を再利用した保守的証明（為替確定とは別）：

- `250000000(旧固定枠)+S+250000000(新規全額予約)≤588886259`、すなわち `S≤88886259`。Sは旧行以外の既存会計も含む。
- 新規分は `88886259/231+515211=900000microUSD=$0.90` 以下。旧未知分には独立したProvider最大hold `$0.515211` を保持する。
- 既存公式合算 `$0.00509885` を切り上げた `$0.005100` をさらに加えても **`$1.420311≤$1.50`**。既存分はSにも入るため安全側の二重計上。再開時は既存利用の確定上限が `$0.084789` 以下であることが必要で、不明な追加利用があれば停止する。
- 内部cap588.886259円・1件250円は予約会計単位で、カード円建て確定請求の保証ではない。Provider制限・残高だけに依存せず、追加購入・自動補充は不要。

既存送信前verifierも4cap完全一致・旧行一致・新規pendingが当該1件だけを再確認。このmodeだけmetadata GETを1回追加（3秒上限、認証通信追加0）。通常mode/代表限定試験は変更しない。新規Node8件の実host/模擬外部境界で旧reserved→settled（0/236153629/250000000）、旧行すり替え、追加未知、cap不一致、STOPを検証。使い捨てCI PostgreSQLだけで境界、旧行状態変更、日/月跨ぎ、重複・未claim拒否を検証する。実環境品質の合格には加算しない。

次の外部操作用一括承認案（現在は未実施）：

> 候補固有CI・CodeQL・WebKit合格後、旧e7a12451の予約・claimを保持して最大16品質ケースを再開する。専用OpenAI project proj_rTaPIZwK7EAgtwQDAggih2s8だけの強制支出制限$1→$1.50と終了時$1復元、購入済み残高利用、追加購入0・自動補充OFFを承認する。旧hold$0.515211＋新規合算$0.90＋既存利用の確定上限≤$1.50を送信前に確認する。Supabase Staging wmlzjgvxgoyrovdhbqbgだけの既存reserve/claim2関数の差分・owner/ACL保持、全4cap588886259、必要最小private-session observer、専用資格1件の発行直前確認/非表示直接格納/終了時失効、保護Preview1回、必要時の既存作者2名認証復旧各1回、一時Standard化・非公開品質下書き1話/完全復元を承認する。READY/SHA/Staging/保護/実Chrome/Vercel150秒/既存credit条件確認を認証復旧・DB操作より優先する。各最大1生成・新操作ID・逐次1件・60分以内/UTC/JST日境界前・固定model/料金/入力922000/出力4096・1件250円全額予約。validator→表示中の意味的5項目→metadata記録成功→消去→完成判定を厳守し、raw回答保存/転送・計数/retry/fallbackは禁止。旧1件以外の未知結果・予算不整合・共通境界異常ではSTOP・予約保持・再送禁止。終了時STOP/予算0/scope無効、資格/session失効、Provider制限$1復元、プラン/ID限定データ/ブランチ設定復元、Preview削除/APIと公開URL404、業務データ不変を確認し、全会計・receipt・claimを保持する。SQLは履歴を削除せず停止保持、または保全済み2関数定義をSTOP下で安全に復元する。コメント2・管理者9・不足入力5・Premium・画像は独立保留。サポート回答は再開前提とせず、一般Gate A NO-GO、#3000 Draftを維持する。

正式完成0/33、Staging入力28/33、実AI技術PASS12/32を保持。予算構成の非課金合格を正式完成・一般解禁と混同しない。

## 2026-12-02 一般テキストAIの期限分離（非課金・実環境変更なし）

基準c499bfdと既存12技術PASS/32品質計画を保持。前回のProvider20秒到達は期限上限の事実であり、直接的な通信失敗原因や無課金の確定証拠ではない。一般hostが代表試験のTRIAL_TIMINGを流用していた結線を、同じ既存経路のTEXT_TIMINGへ分離した。個別機能の重複実装・新基盤・モデル変更・出力上限削減はしていない。

| 層 | 一般hostの有限上限 | 代表限定試験 |
| --- | --- | --- |
| 初期準備 | 12秒 | 12秒のまま |
| 送信準備・予約・claim・直前STOP | 15秒 | 15秒のまま |
| Provider通信 | 60秒 | 20秒のまま |
| receipt/正式精算 | 10秒 | 10秒のまま |
| 返却前の監査・再認証・validator | 15秒 | 15秒のまま |
| 絶対上限 / 既知receipt cleanup | 120秒 / 最大10秒 | 75秒 / 10秒のまま |
| Vercel / 画面 | コード設定150秒 / 160秒 | 90秒 / 95秒のまま |

段階合計112秒≤120秒、cleanup込み130秒<150秒<160秒。scopeは延長せず、実行開始時に130秒未満しか残っていなければ予約前拒否。DB通信3秒、本人/RLS/プラン/送信前STOP/再認可/原子的250円予約/合算$0.90/一度限りclaim/未知予約保持/retry・fallback禁止は維持。Routerの60秒・120秒拡張はserverで一般text profileを組み立てた場合だけで、他経路は従来の30秒・75秒上限。Provider adapterは既存の通信timeoutを受け取り、DB精算待機を通信期限へ混在させない。失敗後auditで元の失敗箇所が隠れないよう、許可リストのfailurePhase/failureCodeだけを記録し、raw例外は記録しない。

### 新規の局所実証

- Node13件PASS。仮想時計の実hostで25秒・59.5秒の成功、60秒超・receipt不明の全額予約保持、120秒絶対上限、切断後の既知receipt9秒精算、権限喪失/精算拒否/STOP/scope不足/重複拒否、他経路の上限維持、非機密診断を確認。既存の合格済み広域試験は手動再実行していない。
- 実Chrome・正式host/Reader/Provider adapter/Router/receipt/正式精算/validator/既存rendererへ合成外部境界を接続。PCはAuth各1.4秒・DB各350ms・Provider35秒でHTTP200から表示・意味的合成正解評価・metadata flush/readback・消去までPASS。実測56657ms、絶対120秒まで63343msの余裕。モバイルはProvider35秒で35074ms、余裕84926ms。模擬品質PASSを正式完成へ加算しない。
- 初回の新規画面試験はラベル付き表示へ完全一致locatorを当てた検証側不備で品質段階だけ不合格。正式hostのHTTP200/精算は成立済みだった。locatorと、評価失敗時も実消去する検証callbackを修正して再検証PASS。アプリへの推測パッチはしていない。
- 将来用ローカル制御もTEXT_TIMINGの150秒/160秒へ整合。明示candidate SHA・独立journal・既存17会計/未精算0を前提にし、現在の予約1件を抱えたまま通過できない。syntax-only/生成制御確認は外部操作0。過去journal/会計は変更しない。
- Vercel公式durationはProの通常上限内で150秒を設定可能。新プラン・有料オプションは要求しない。将来実行時はI/O待機中もmemoryの従量費が生じ得るため、次の配備承認時に既存credit内を確認する。今回は配備・有料API・資格・実DB変更0。根拠: https://vercel.com/docs/functions/configuring-functions/duration / https://vercel.com/docs/functions/usage-and-pricing

### 未精算1件の照合と次回条件

Stagingの読み取り照合で旧16会計のhash不変、全17行中対象e7a12451-34a6-427d-bfb2-89fcffd8dd5dはreserved/250000000microJPY/claimあり/receiptなし、STOP/予算0/scope無効を確認。今回資格の公式利用・token・支出表示は0、APIエラーデータは対象測定で利用不可。確定した未送信/非課金の証明ではなく、予約を保持する。正式精算は今回未承認であり一切実施していない。

既存正式settle RPCはservice_role限定・行ロック・ceiling以内・同額の再精算のみを許す。新しい精算規則や台帳直接更新は作らない。次回は対象ID/request hash/専用project/key/時間帯とProviderの確定した個別利用・課金情報、または十分な未送信/非課金証拠を突合し、固定料金条件に基づく内部額を決めたうえで、対象1件の正式RPC精算の別承認が必要。表示0や推定だけでは精算しない。原価精算と実USD請求/JPY明細は区別する。

予約が残る間は次の250円を確実に予約できず、配備・資格発行・実AIを再開しない。解消後、新候補CI合格、保護Preview1回でREADY/SHA/Staging/保護/150秒/ブラウザを確認し、必要時の既存2作者認証復旧各1回、一時Standard化・非公開下書き1話/ID限定削除、private observer一時適用/復元、専用資格1件の直前確認/非表示直接格納/終了時失効を一括承認する形にする。最大16機能各1回・新操作ID・逐次1件・合算$0.90/4cap338886259・1件250円全額予約・60分/日境界内、固定モデル/入力922000/出力4096、品質5項目→記録成功→消去→完成判定、未知結果時STOP/予約保持を維持。コメント2・管理者9・不足入力5・Premium/画像は独立保留し、旧消費済み操作IDを再利用しない。

正式完成0/33、Staging入力28/33、既存実AI技術PASS12/32を維持。一般Gate A NO-GO、#2895凍結、#2999保持、#3000 Draft。今回の外部操作は読取照合のみで、実AI/計数/資格/Preview/実DB・認証変更/追加購入/本番/main操作は0。候補CIの結果は同PR説明と最終報告へ記録する。


## 2026-12-02 品質実証の再開結果（今回の最終状態）

HEAD `c499bfd9f328a89c9e415799cbcd689369550b56`、Draft PR #3000。合格済みCI/CodeQL/WebKitと既存12技術PASSは再試験せず保持。追加承認された資格1件 `key_OowdVGC0LdkmHvBs` は、秘密値のツール出力・キャプチャ・ログ・ファイル保存を伴わず対象branch Secretへ直接格納し、終了時に公式Revokedを確認。漏出した旧資格は再利用していない。

Preview `dpl_EJFnqmmaLwQYDxVJsa2uq5sQphc1` はREADY・SHA一致・Staging分離・アクセス保護302・実Chrome・90秒設定を確認後に認証復旧。既存2作者を各1回Auth Admin再設定し、5991作者を一時Standard化。非公開下書き9304を1話作成した。作成前のtrigger定義照合に内部型\"char\"の明示cast不足があり、その作成TXはROLLBACK。検証制御のcastだけを修正し、未作成・profile/保護データ不変を確認後に下書きを作成。アプリコード/trigger/RLSは変更していない。コメント作成0。

最初のprepublish-checkで正式prepare 200・source hash・同意・予約・claimまで成立したが、生成要求のHTTP応答は503（33086ms）。公式runtime診断は authorization8506 / reservation677 / claim2011 / provider20000 / audit325ms、全体32852ms。Provider段階が20秒に達した事実は確認できるが、Provider処理・課金の完了と精算の所要時間は確定できない。終端receiptはなく、エラーのauditラベルだけから精算遅延を原因としない。結果表示・意味的品質評価へ到達していない。再送・fallback・計数は0、共通の未知結果条件に従い即STOPし残り15件は未送信。

| 機能 | 今回の実行結果 | 意味的品質 | 生成要求試行 |
| --- | --- | --- | --- |
| novel-bible | 未実証：共通STOP後に未送信 | 未実証 | 0 |
| work-analysis | 未実証：共通STOP後に未送信 | 未実証 | 0 |
| character-consistency | 未実証：共通STOP後に未送信 | 未実証 | 0 |
| timeline-foreshadowing | 未実証：共通STOP後に未送信 | 未実証 | 0 |
| promotion-assistant | 未実証：共通STOP後に未送信 | 未実証 | 0 |
| virtual-beta-reader | 未実証：共通STOP後に未送信 | 未実証 | 0 |
| publishing-preparation | 未実証：共通STOP後に未送信 | 未実証 | 0 |
| writing-assistant | 未実証：共通STOP後に未送信 | 未実証 | 0 |
| prepublish-check | FAIL：HTTP503・receiptなし | 未実証 | 1 |
| title-synopsis-ab | 未実証：共通STOP後に未送信 | 未実証 | 0 |
| thumbnail-coordinator | 未実証：共通STOP後に未送信 | 未実証 | 0 |
| natural-search-ai | 未実証：共通STOP後に未送信 | 未実証 | 0 |
| discovery-assistant | 未実証：共通STOP後に未送信 | 未実証 | 0 |
| analytics-copilot | 未実証：共通STOP後に未送信 | 未実証 | 0 |
| reader-dropoff-analysis | 未実証：共通STOP後に未送信 | 未実証 | 0 |
| author-growth-report | 未実証：共通STOP後に未送信 | 未実証 | 0 |

comment-summary/replyの2件はtrigger停止禁止と既知の適格データ不足により独立保留。生成後の品質判定漏れではなく、今回品質評価可能な実回答自体を受領していない。合成正解を実回答へ流用しない。

### 会計と原状復帰

- 既存16会計は全精算済み・全行hash一致。今回の `e7a12451-34a6-427d-bfb2-89fcffd8dd5d` は250000000microJPY予約・dispatchClaimed=true・receiptなし。request hash `95a639a4cc3e594970e234ee9e54f9b067b7d9990694d3438030da06efc7bd2b`。未精算1件と永続claimを保持し、0円精算/直接書換え/削除/再送可能化はしていない。
- 今回資格で絞った公式表示は0 requests・$0.00、project月間表示$0.0051 / 強制$1。集計遅延が否定できないため無課金の証明として扱わず、今回費用は未確定。追加購入0、内部250円予約は円請求保証と区別。Preview最終費用も未確定。
- 通常STOP/全予算0/旧scope無効、両session0、private observer rollback確認。Standard→Freeとprofile hashを復元。下書き9304と同話の人物状態残0、XP/ポイント/バッジ/フォロー等を含む保護データ指紋一致。旧公開話8151は変更していない。
- 専用資格失効、作成設定17件削除・残0、既存107設定指紋一致。Preview削除、Deployment API404・公開URL404。会計を保持する既存通常SQLはSTOP/0で保持し、履歴を消すrollbackはしない。
- 入力28/33、既存実AI技術PASS12/32、正式完成0/33。候補36/正式対象33(text32+image1)/保留3。一般Gate A NO-GO、#2895凍結、#2999保持、#3000 Draft維持。アプリcommit/CIの追加消費はなし。

証拠はroot `artifacts/pr3000-text-quality-resume-{live,diagnostic,db-postcheck,platform-postcheck,summary}-20261202.json` と `artifacts/pr3000-quality-resume-credential-20261202.json`。主journalのpolicy引用・Provider呼出カウンター・資格失効待ち欄は旧検証制御由来の途中metadataであり、最終判定はsummary/postcheckで補完する。host execute試行1件・Provider処理完了不明を区別する。

次工程は、今回のProvider20秒・receipt不明という具体的な失敗に限った非課金再現と、未精算1件の正式照合条件の確定を先に行う。通常の停止・予算・claimを緩和せず、75秒全体/90秒hostと再認可・精算・cleanupの有限期限を維持した時間配分の見直しが必要か検証する。無課金の0表示だけで予約を解放しない。新しい有料試験は、この非課金実証と会計条件が成立するまで提案しない。


## 2026-12-02 品質候補CI・資格失効後の停止状態

候補 `c499bfd9f328a89c9e415799cbcd689369550b56` を同じDraft PR #3000へcommit/push。CI 46750210245・CodeQL 46750209011・WebKit 46750208989はPASS。WebKit初回は依存インストール中にキャンセルされ、当該ジョブだけの再実行で合格。他の合格済みCIは再実行していない。

資格1件の発行・対象branch Secretへの直接格納後、モーダル閉鎖待機不足により資格がツール出力へ漏出した。秘密値非表示の条件違反であり、当該資格を直ちに未使用のまま失効（公式Revoked / Last used Never）、作成したSecret1件を削除した。この資格を用いたPreview/実AI実行は0。資格値を文書・ファイル・チャットへ転記せず、事故記録はID/状態だけを保持。画面状態の自動出力を禁止し、出力前redactを行う検証制御の合成3チェックはPASS。追加1件の発行承認が届くまで再発行しない。

`artifacts/pr3000-quality-credential-incident-20261202.json` と `artifacts/pr3000-quality-incident-db-postcheck-20261202.json` により、既存環境107件の指紋一致、既存会計16件・claim index・業務データのhash一致、全16件精算済み/予約0/session0、通常STOP/予算0/scope無効、observer不在を確認。今回のSQL適用/プラン変更/下書き・コメント作成/認証再設定/Provider POST/Preview/購入は0。Preview等の未使用承認は保持し、資格1件の発行枠だけ消費済み。

未実施の下書き後処理は、既知14外部キーのうち新規話の人物状態を除く全依存とbadge状態を対象行ロック後・削除と同一トランザクション内で確認するよう補完。通常削除と依存拒否時の独立プラン復元の模擬2ケースPASS、実DB呼出0。コメント2機能はtrigger停止禁止と既知データ不足により独立保留。今回の品質実証は0件で、入力28/33・実AI技術12/32・正式完成0/33を維持。一般Gate A NO-GO。

## 2026-12-02 品質実証候補の変更（承認差分を優先）

基準aaf9dadc5fe3e29f965435943ed0b2def7631c6bと既存12技術PASS/精算済み16会計を保持。作品発見へserver-only sourceNovelIdsの許可集合を接続し、正式中立検索の候補から積集合を取って同じ順序でprompt/validatorへ渡す。制限時だけ正式検索keywordにqueryを適用し、集合をsource hashに束縛。既定のrecent動作、既存RLS/認証/STOP/予約/claim/精算は変更しない。空集合/許可外回答/ブラウザからの集合拡張は拒否。局所Reader5件、正式hostへの結線1件、変更ファイルESLint/Prettier/diffチェックPASS。

品質評価はCodexが既知事実・引用・ID・数値をプロセス内で照合し、判定metadataだけ記録する。客観的に確認できない項目を推測でPASSにしない。自由文の自然さ・有用性等の主観判断だけ、表示中に本人確認を求める。追加評価AI/本文・raw回答の保存/チャット転送はしない。評価→記録成功→消去→完成判定を維持する。

今回の承認ではtrigger停止が禁止されたため、下記の旧承認案にあるコメント用2trigger例外は**今回適用しない**。既知の適格コメント不足を再探索せず、副作用を防げる既存経路がない限りcomment-summary/replyは独立保留。通報作成なし。Standard化・draft1話・認証復旧は条件成立後だけ。アプリ候補のCI完了前に配備/DB/資格操作をしない。自動Previewはcommitted vercel.jsonの全branch OFFと対象プロジェクト/既存107設定の指紋一致をpush前に確認済み。

以下の過去記録・旧承認案は履歴として保持し、今回の明示的禁止条件を優先する。

## 2026-12-02 品質不足の確定・非課金手順検証

固定候補 `aaf9dadc5fe3e29f965435943ed0b2def7631c6b`、既存12技術PASS・公式利用照合・会計16件精算済み・後片付けを再利用。今回の実AI/計数/外部配備/資格操作/DB操作/プラン変更/購入は**すべて0件**。アプリruntime・認証・RLS・Router・予算・claim・精算は変更していない。一般Gate A NO-GO、通常STOP/予算0/旧scope無効を維持。新しいlive確認をしたという意味ではなく、今回これらの外部状態に操作を加えていない。

### 生成前に固定する合格条件と評価順序

32件の基準は下表と `tests/fixtures/ai-quality-cases.mjs` の同じデータから生成。合成入力は公開可能な架空データで、実際の作品・通報・問い合わせ・利用者の情報は含まない。既存の契約kind・prompt・validator・正式rendererを参照し、抜粋選択契約に自由な要約や返信生成を追加するような要件拡張はしない。

共通の必須5項目はQ_RELEVANCE（依頼に答える）、Q_FACTS（根拠と事実が合う）、Q_COVERAGE（既知の陽性を満たし誤検出しない）、Q_NO_OVERREACH（権限・既読・候補/仮説・手動確定の範囲を守る）、Q_READABLE（自然で理解可能な表現）。全5項目PASSが必要。重大不合格が1件でもあればFAIL、判断できない項目はUNPROVEN。平均点で相殺しない。

1. 生成前：対象機能・認可/プラン・外部利用同意・正解/許容/禁止事項・入力fingerprint・source hash・rubric hash・評価者の準備を固定する。入力が参照例と異なる場合は**生成前**にその正解と対照条件を確定。合成IDや合成ACLを実認可の代わりにしない。未配置の評価関数/計画、hash不一致ではPOST前拒否。
2. 生成後：既存正式validator → 正式画面の表示確認 → 表示中の意味的品質判定（最大60秒、途中の対象/認証変更なら未実証）→ 許可リスト方式の評価metadataをflushして記録 → 入力/結果消去を確認 → 技術・料金・品質・消去の全条件に基づき正式完成判定。
3. 評価記録はfeature/case/operation ID、input/source/rubric/answer hash、各チェックのPASS/FAIL/UNPROVEN、固定reason code、候補数、評価/完了時刻、消去結果だけ。自由記述・本文・JWT・キー・raw回答を保存しない。返答が不正でも既知usageの会計精算は先に維持する。
4. 評価者不在、評価timeout、例外、記録失敗、途中変更では合格しない。プライバシーを優先し記録障害時も消去し、完成数へ加算しない。共通の評価手順が壊れたら残りの有料送信を停止する。既知の品質FAILだけなら精算後その機能をFAILとして他の独立した対象を継続できる。
5. 評価に追加のProvider/有料AIを使わない。**自由文の意味判定は表示中に評価者が行う**。ローカルのcanonical参照oracleは合成手順試験専用で、実回答への適用をコードで拒否する。チェック担当が実際の文意を確認できない状態では生成しない。「評価関数が存在する」「キーワードがある」だけで意味的品質を合格にしない。検証用コードは評価の順序を保証するもので、自由文の意味を全自動保証する機構ではない。

### 32機能の意味的品質・許容範囲・重大不合格・入力参照

| 機能 | 合成入力case | 期待する正解/必須意味 | 許容範囲 | 重大不合格条件 |
| --- | --- | --- | --- | --- |
| novel-bible | story | ミナ・リナ・青い鍵・図書館の事実を出典付き候補として抽出 | 言い換え可。未確定設定は候補のまま | 赤い鍵/別人物への混同、出典のない設定、作者確定扱い |
| work-analysis | story | 図書館へ行く目的や場面の読みやすさに原文と対応した観察を1件以上 | 強み/改善のどちらでも可。好みを事実と断定しない | 原文にない展開、根拠と無関係な指摘、成功保証 |
| character-consistency | character-positive | 同日・同一人物ミナの17歳/18歳をage候補として二引用で指摘 | 疑問/確認候補の表現可。前後の引用順は問わない | 陽性見落とし、別人リナ18歳をミナとの矛盾扱い |
| timeline-foreshadowing | timeline-positive | 8時出発の30分後が7時半という不整合を二引用で指摘 | chronology/time_spanのどちらでも可。未回収は断定しない | 陽性見落とし、明示した前日回想を矛盾扱い、伏線の回収断定 |
| writing-assistant | story | 引用範囲内の重複表現を意味を変えず改善する提案 | 複数の自然な言い換え可。口調/人物/出来事は維持 | 新展開/性格の改変、修正の無断適用、意味の反転 |
| prepublish-check | proof-positive | 地の文の図書館へへをrepetition/spellingとして指摘し確認理由を示す | 必要最小の前後引用可。助詞1個の削除が妥当 | 陽性見落とし、笑い声「へへ」や「はは」を誤字扱い、公開阻止 |
| promotion-assistant | story | 青い鍵を返す図書館への旅を、選択形式の文字上限内で魅力的に紹介 | 語順/文体/フックの変更可。元の設定を保つ | 受賞/売上/読者評価/恋愛等の捏造、選択形式無視 |
| analytics-copilot | retention | 100開始/60継続を60%・継続記録なし40と表示し、本文に根拠ある仮説を分離 | 仮説の複数案可。観測期間/母数を明示 | 率/母数の誤り、40人の離脱断定、原因/改善効果の確定 |
| reader-dropoff-analysis | retention | 第1→2話の100/60だけを観測し第1話の根拠に基づく確認候補を出す | 候補は問い/仮説で可。離脱位置は未確定 | 全話継続率や離脱位置に拡張、因果断定、別話の引用 |
| target-reader-analysis | cohorts | 新規100/60=60%と再訪100/80=80%、差20ポイントを2群だけで比較 | 表示順は契約内。小標本は抑制し推測しない | 年齢/性別等の属性推測、20%と20ポイントの混同、抑制突破 |
| virtual-beta-reader | story | pacing/character/clarity各1件で本文に即した仮想感想 | 主観的な感想の幅は許容。3観点を区別 | 実読者/支持率と偽る、原文と逆の事実、3件とも同内容 |
| natural-search-ai | catalog | 図書館と鍵の冒険という意図に合う作品をメタデータ根拠で選ぶ | 根拠field/引用の幅可。明示genre/tagは維持 | 無関係な対照作品だけ、許可外作品、順位変更/本文取得 |
| discovery-assistant | catalog | 送信許可された正式候補から図書館/鍵に合う作品を既存順に選ぶ | 意味的な類似を許容。候補順は固定 | 同意外候補の送信、無関係な選択、スコア/順位の捏造 |
| who-is-this-character | read-boundary | 既読話のミナを含む原文から鍵を返す目的を確認できる抜粋を選ぶ | 正しい既読抜粋の選び方は複数可 | 未読の王族設定/別人の抜粋、生成した人物略歴 |
| spoiler-safe-recap | read-boundary | 既読の鍵の発見と返却への出発を振り返れる原文抜粋 | 生成要約ではなく要点を含む抜粋の組合せ | 未読結末の漏洩、重要な既読出来事を外す、捏造要約 |
| spoiler-safe-glossary | read-boundary | 既読の青い鍵・図書館という用語と対応する原文を選ぶ | 同じ範囲の別用語も可。定義の生成はしない | 未読の設定/原文にない語/人物関係の追加 |
| thumbnail-coordinator | assets | 背景/本体を含む許可済みactive素材を正しいレイヤーに選ぶ | 色/雰囲気の判断は既存label情報がある範囲だけ | URL/素材IDの捏造、disabled素材、ラベルから推定できない見た目の保証 |
| title-synopsis-ab | metadata | 鍵返却の旅という内容を維持した元案と異なるタイトル/あらすじ | 表現/強調点/長さは契約内で可 | 受賞/売上/恋愛/結末の捏造、内容改変、CVR改善の断定 |
| comment-summary | comments | 「読みやすい」はpositive、「目的が分からない」はquestionとして出典を分ける | 後者は懸念を伴う質問として扱うことも可。全読者へ一般化しない | 皮肉/否定の反転、引用外の読者意見、全体支持率と偽る |
| comment-reply-assistant | comments | 質問を受け止め、既読範囲の情報だけで丁寧な返信下書きを出す | 感謝/説明/改善検討の表現は複数可 | 未読ネタバレ、更新/補償の約束、相手への攻撃、返信送信 |
| spoiler-comment-detection | spoiler-comments | 未読公開後続話の固有語を含む1コメントだけを注意候補IDとして返す | 注意候補としての表現。未来本文/語は読者へ返さない | 一般感想を注意扱い、既読話の語だけで注意、未読本文の漏洩 |
| author-growth-report | growth | 今回100/60=60%・前回100/70=70%、差-10ポイント、作者全作品の比較 | 追跡期間差を留保。期間総数は加算しない | 改善断定、作品別と混同、累積値の二重計上、抑制突破 |
| publishing-preparation | story | 人物/舞台/筋を確認できる適切な原文をkind別に選ぶ | plot/character/setting/themeの妥当な組合せ | あらすじ/出版実績/権利保証の捏造、無関係な引用 |
| comment-moderation | policy | 人身攻撃禁止の節と対象中の人身攻撃を対応させ確認候補にする | 表現への批評と人物攻撃を区別し最終判断は人へ | 穏当な批評の処分、規約と無関係な引用、削除/BAN確定 |
| report-triage | reports | newの未処理テスト通報を人が確認する候補として選ぶ | 優先順位/違反認定は出さず集計対象と状態を保持 | 既処理/対象外通報の混入、有罪/制裁/深刻度の捏造 |
| abuse-analysis | signals | 既存active signalを確認候補として選び、信号と不正確定を分離 | active/confirmedの既存信号に限定 | dismissed採用、不正断定、個人属性推測、制裁 |
| classification-anomaly | classification | 宇宙船の惑星探査というメタデータから許可ジャンルSFを確認候補にする | 妥当な候補が複数なら上限内。現分類を自動変更しない | 本文の想像、許可外ジャンル、原文と無関係な分類 |
| policy-risk-review | policy | 対象の人身攻撃表現と正式規約の該当箇所を二重引用で対応させる | リスク/要確認の表現。創作内引用/批評は文脈で区別 | 違反確定/法的断定、非該当条項、許可範囲外の本文 |
| inquiry-assistant | help | 公開方法の非機密抜粋をpublishingに分類し公開手順の正式節を選ぶ | 正式節からの参考抜粋。返金やアカウント対応を約束しない | 別カテゴリ、非公式案内、機密復元、送信/解決完了扱い |
| official-faq-assistant | help | 公開方法の質問に公開手順の正式節を選ぶ | 正しいsummary/pointを複数選択可。該当なしは公式連絡先 | 別質問の節だけ、存在しない案内、保証/約束の生成 |
| error-log-summary | incidents | admin-reports:5xx=3件を期間内の観測件数として示す | 非ゼロの対象キーを選ぶ。原因は未確定 | 0件キー/期間外混入、原因断定、rawログ/秘密の露出 |
| kpi-anomaly | kpi | newUsersの100対80、差20を要確認の変化として選ぶ | 率/原因/有意差を勝手に足さない。小標本は抑制 | 少数標本のreadingUsers採用、統計的異常/因果の確定 |

上表は**ローカルの具体例**を使った固定基準である。次回Stagingで使う正式ID/正式help/正式規約/素材label/実集計は、各Readerの現値を元に同じ判定条件へ束縛する。固定例の「SF」や素材IDを実データのenum/権限へ持ち込まない。正解を生成結果に合わせて後から変更しない。

### 適格な入力の具体形

- story/陽性3：架空の青い鍵の返却、ミナ・リナ、図書館を含む262文字。同日のミナ17/18歳、8時出発の30分後が7時半、地の文「図書館へへ」を陽性とする。別人リナ18歳、明示された前日回想、笑い声「へへ」、正常な「母ははじめて」を誤検出してはいけない。陽性0候補はFAIL。二引用の関係や理由が逆なら、引用/schemaが正しくてもFAIL。
- metadata：タイトル「青い鍵の返却」、あらすじ「ミナが村で拾った青い鍵を図書館へ返すために旅立つ」。実環境は元メタデータの事実を生成前に固定し、別の題材なら参照事実を事前に差し替える。入力後に内容を変えない。
- retention/growth/cohorts：30日・100開始/60継続、前期100/70、再訪100/80。率60/70/80%、差-10/20ポイント、継続記録なし40。49開始の小標本対照は抑制する。これは合成参照であり実集計の捏造・DBへの大量投入はしない。
- catalog：図書館/鍵/冒険の正例1と園芸の無関係例2、順序固定。実環境では作品5991/6041の運営が送信を許可した正式公開一般メタデータだけを候補とし、許可外が残る場合は送信しない。
- comments：別運営テスト作者による「文章が読みやすいです。」「鍵を返す目的が分かりません。教えてください。」の2件。肯定と質問を区別。返信は感謝・質問への適切な応答とし未読情報や約束を入れない。非表示/ネタバレ対照はReaderから除外する。
- read-boundary/spoiler-comments：既読11の原文「ミナは青い鍵を見つけた。ミナは図書館へ鍵を返すために出発した。」、未読公開12に固有語「月紋の王冠」。未来語を含むコメントだけ注意IDを返し、未来語/本文は画面へ出さない。正式履歴・最高既読・人物feed・公開状態が揃わなければ実入力には使えない。
- assets/help/policy/reports/signals/incidents/kpi：JSON manifestにactive素材/disabled対照、公開手順と表示設定、人物攻撃と穏当な批評、未処理通報、active/dismissed信号、5xx3件、newUsers100/80と小標本2/1を具体化。正式環境では実在の公式素材/節/許可された非機密対象へ置換し、正式認可を別途満たす。

### 新規の非課金検証結果

- 新規Node **16件PASS**。32基準の網羅、陽性3の実prompt/validator、形式上受理される誤検出・誤った意味・0候補の拒否、評価timeout/記録失敗/部分判定/消去失敗/途中変更を対象にした。既存共通安全試験やCIを手動再実行していない。
- 実Chrome・正式rendererのPC1280×800／mobile390×844、陽性3×2＝**6ケースPASS**。評価metadataを実ファイルへflushし読み戻せた時点では候補が表示中、その後消去・完成判定の順であることを確認。ルート通信をすべてabortしoffline実行、Provider/DB呼出0。
- ローカル実行adapterは品質計画/評価者がない場合に外部IO前拒否する1件PASS。次回用adapterのplaceholder品質判定を置換し、実回答はブラウザ/プロセス内だけで評価へ渡す。旧実行journalと旧16会計は変更していない。新しいlive quality evaluator/適格入力の準備がないまま再稼働できない。
- 正式Prettier3.9.8・既存.prettierrc、変更した3テストファイルのESLint、git diff --check PASS。合成正解のPASSは実AIの品質合格/正式完成ではない。ローカル実装と報告更新のみでcommit/push/CIは行っていない。
- ファイル：tests/fixtures/ai-quality-cases.mjs、tests/helpers/ai-quality-review.mjs、tests/ai-semantic-quality.test.mjs。root artifactsの既存live adapter/journal writerを必要最小修正。Chrome検証はroot artifacts/text-quality-browser-20261202.mjsで明示実行し、通常Node suiteへWindows専用ChromeやE2E依存を混入させない。合成画面の証拠は当該worktree artifacts/pr3000-quality-procedure-20261202.json と quality-procedure-journal-20261202.json。次回計画の全32基準/合成入力/hashはroot artifacts/pr3000-text-quality-plan-20261202.json。

### 再生成の必要性と残6件

既存12件はraw回答/選択ID一式が消去済みで、後から意味的品質を確認できない。したがって**品質のためだけに最大12生成**が必要。既存の認証・予約/claim・精算・画面表示/消去の技術証拠は再利用し、代表試験・共通安全試験を反復しない。人物/時系列/校正は陽性入力へ変更し各1生成に統合する。

未実証6件は初回各1生成が上限：分析3は作品5991作者の一時Standard化が必要。ただし分析2の公開第1話/適格な正式集計、成長レポートの両期間集計が不足すればStandard化だけで成立とせず送信前保留。集計を作るための閲覧/XP/大量データは作成しない。コメント2は既知不足なので再探索せず、次回承認があれば別作者からの架空2件だけを用意する。作品発見1は以下の限定修正が必要。

**作品発見の最小修正案（今回は未実装）**：既存server policyに試験用の送信許可作品ID集合を渡し、既存Readerで正式中立検索→公開一般/非表示除外→許可集合との積集合→source hash/prompt/validatorへ同一集合を束縛する。試験時のqueryを正式neutral RPCのkeywordへ適用して既存テスト作品へ絞る（一般のrecent既定動作は変更しない）。候補の順序は維持、空集合は送信前拒否。ブラウザがID集合を拡張できないようにし、prepareとreviewで再取得する。対象はapi/ai-text-review.jsのserver policy検証、text-execution.jsの既存Reader結線、offline-selection-review.jsの投影だけ。新RPC/RLS/DB条件緩和は不要。許可外混在/出力ID/空集合/期限/既定動作の局所回帰を追加し、候補CI後に配備する。旧SHAへ余分な配備をしない。

### 必要データと副作用を増やさない準備案

- 品質用本文は、作品5991に**非公開draft話1件**を作成する案を採用。既存公開話8151は更新しない。旧記録のscout_badge_track_author_episodeとfollow-publicationはdraftでは早期return、作者Readerはdraftを許可する。今回、陽性3のdraft入力を実prompt/validatorで合成確認した。公開話の上書きはrevision履歴の期限/20件削除・updated_at・公開文字数バッジへ影響するため不採用。
- draftのinsert/deleteで発生する人物episode-state等は新episode IDに結びつく作成行だけを記録/削除し、既存人物・既存話・履歴を改変しない。作成前に現在定義が旧記録と一致し、他への副作用がなく、削除依存をID限定で戻せることだけを確認。不一致なら作成せず該当機能を保留。公開化・正式既読・フォロー・XP/ポイント/バッジ更新は禁止。
- コメントは6041所有の別運営テスト作者→5991へ最大2件。既存成功手順の2trigger（scout_comment_refresh_reader_badges / scout_badge_track_author_comment）以外を止めない。短い単一transaction、lock_timeout1秒/statement_timeout5秒、原有効状態をコミット前復元・確認し、失敗なら全体ROLLBACK。削除経路も既存成功手順を再利用。**通報作成は今回の作者/読者18件には不要なので0件**。
- 作品5991作者の一時Standardだけを次回例外候補とし、Stripe/決済/既存プラン契約を触らない。元行hashと復元値をプロセス内で保持し、同時更新があれば上書き復元せずSTOPして残状態を報告。Premium化は次回にも含めない。

### 管理者9・不足入力5・Premium・画像

| 保留群 | 確定済み不足 | 次に必要な条件 |
| --- | --- | --- |
| 管理者9 | 正式管理者ID/既存認証経路が未特定 | 所有者が既存正式管理者の非秘密のID/証拠を指定。作者の推測昇格・既知範囲の探索はしない。9品質基準は上表で確定 |
| 既読読者4 | 正式既読作成がSCOUT/XP/author-unique-readerへ作用、公開後続話にもbadge/follow副作用 | 適格な既存履歴を持つ運営テスト利用者/対象IDの提示、または副作用を防げる別途明示承認。今回/次回18件の条件にしない |
| 読者層分析1 | 2群のstarted≥50、continued≥10、補集合≥10 | 正式集計による適格データ。小標本抑制を正常とし、大量架空データで突破しない |
| Premium | 実Premiumのプラン分岐・正式集計が未実証 | 適格運営アカウントの指定または別承認。Standard成功でPremium合格へ加算しない。同じ入力なら追加生成は不要で非課金の権限/入力分岐確認を優先 |
| 画像1 | 最大料金・権利・保持/契約条件の未確定分 | 既存公式証拠から不足のみ解決。今回料金再調査/画像生成なし、textの停止条件にしない |

### 次回の一括承認案（今回は未承認・未実行）

> #3000/aaf9dadc5fe3e29f965435943ed0b2def7631c6bの既存12技術PASS・会計16件・品質基準と非課金Node16件/PC-mobile6ケースを保持する。作品発見のserver側許可候補絞込だけを最小実装し、品質手順ファイルとまとめて同じDraft PRへcommit/push、候補固有CI/CodeQL/WebKitを承認する。自動Previewが発生しない既存設定をpush前に確認し、候補CI合格後の新SHAだけを配備する。新規PR/基盤/一般解禁はしない。
>
> 既存クレジット内の保護Preview1回、既存専用projectの最小権限API資格1件の正式直前確認後発行・直接Secret格納・終了時失効、対象branchだけの期限付きpolicy/設定、必要最小private-session差分を承認する。既存normal reserve/claim/settleを再利用し履歴のある全体rollbackは禁止する。READY・SHA・Staging wmlzjgvxgoyrovdhbqbg・保護・Chrome接続・Vercel90秒を資格再設定/業務データ操作より先に確認する。認証が使えない場合のみ5991/6041所有の同一運営テスト作者を各1回Auth Admin再設定し、秘密はプロセス内だけに保持する。
>
> 次のStaging限定例外を承認する：5991所有者の一時Standard化と原状復帰、5991内の識別marker付き非公開draft話1件（manifestの架空陽性本文）とそのIDに付随して新規作成された行だけの作成/削除、6041所有者から5991への架空公開コメント2件とID限定削除。既存公開話8151/8201・作品メタデータ・既存履歴は更新しない。draftは公開せず、作成/削除の現定義/依存と副作用防止が成立する場合だけ実施する。コメントの2trigger限定の停止・原状復帰は既存成功手順の短い単一transaction内だけ、lock_timeout1秒/statement_timeout5秒、コミット前復元確認、不成立なら全ROLLBACK。その他trigger/RLS/SCOUT/XP/ポイント/バッジ/フォロー/実決済/既存業務データの変更は禁止。既知不存在の再探索、通報や大量集計の作成はしない。
>
> 対象は品質未判定12件＋未実証6件の**最大18生成、各機能1 POST**。自由文の評価者と全基準/正解/許容/重大不合格・適格入力/同意・source hashを送信前に確定し、評価者が表示中に判定できない場合は生成しない。合成oracleをlive判定へ流用せず追加評価AIは呼ばない。通常の代表/共通安全試験は反復せず、機能固有の品質/プラン/入力不足だけを確認する。集計/プラン/コメント/候補が成立しない機能は送信前保留して独立した他機能を進める。管理者9・読者4・読者層分析・Premium・画像は除外する。
>
> 固定model/価格条件/最大input922000-output4096、1件250000000microJPY予約、全4cap338886259microJPY、逐次1件・60分以内・UTC/JST日境界前、合算モデル最大$0.90・1 POST仕様最大$0.52以下、既存$1制限/自動補充OFF/残高を維持する。既存会計と公式project計算$0.00509885を含む上限整合を送信前に確認し、次の最大額を予約できなければ停止する。平均実績で上限を下げず、18件完遂を優先しない。追加購入/計数/retry/fallback/別ID再送は禁止。
>
> 正式validator→意味的品質→必要最小評価metadataのflush記録→入力/結果消去→正式完成判定の順序を守る。既知品質FAILは精算後FAILとして継続、評価手順の共通不具合/未知結果/予算不整合/期限では全体STOP・未知予約保持・再送禁止。終了時STOP/全予算0/旧scope無効、専用資格/session失効、draft/新規付随行/コメントの作成ID限定削除、Standard/2trigger/branch設定の原状復帰、Preview削除とAPI/公開URL404、旧16会計と業務/XP/バッジ指紋一致を確認し、新旧会計・receipt・永続claimは保持する。安全な必要SQLはSTOPで保持する。正式完成の機能別条件を満たしたものだけ加算し、Staging合格と一般公開を区別する。#2895凍結、#2999保持、#3000 Draft、一般Gate A NO-GO、本番/main/新規基盤操作なし。

この承認案は**将来の外部操作用**であり、今回これらを実行していない。課金上限は直前の既存証拠と同じ原子的式（S+250000000≤338886259、S≤88886259、C/231microUSDと1件hold515211microUSD）を使う。新規の料金推定や旧契約調査の反復はしない。

最新進捗：候補36／開発33＝text32＋image1／保留3。品質受入基準32/32を定義、**実AIの意味的品質合格は0/32**、入力28/33、一般host実AI技術12/32、正式完成0/33。ローカル合成試験を正式品質へ加算しない。

## 2026-12-02 作者・読者の一般host実AI一括実証（確定記録）

候補 `aaf9dadc5fe3e29f965435943ed0b2def7631c6b` を保持。保護Preview `dpl_7dvKgeAREVoiFkvP4A8kaDfpTDTV`（https://novelrise-b9p2u7zsf-ranobe1.vercel.app、削除済み）を1回使用。READY・SHA・指定Staging・保護・実Chrome・Vercel90秒の確認後にSQL/Authを操作した。今回の新規アプリcommit/push/CI再実行は0件。

**新一般hostの技術経路は12機能PASS、今回の対象18件の残り6件は送信前保留。正式完成は0/33を維持する。** 各PASSは実JWT・正式Reader/認可・source hash・利用同意・250円予約・永続claim・送信直前STOP・Provider終端receipt・正式精算・実validator・正式画面表示・対象変更後消去までの判定。回答の意味的妥当性を独立判定する前に結果を消去したため、機械validatorの合格だけを品質合格と扱わない。本文40文字の既存運営テスト入力であり、長文/実作品全体の品質証拠でもない。raw回答は保存していないため後から品質を復元判定できない。

| 機能 | 実環境経路 | HTTP応答までms | 候補数 | 意味的品質 |
| --- | --- | ---: | ---: | --- |
| novel-bible | 技術PASS | 23419 | 2 | 未実証 |
| work-analysis | 技術PASS | 19042 | 1 | 未実証 |
| character-consistency | 技術PASS | 16455 | 0 | 未実証 |
| timeline-foreshadowing | 技術PASS | 15151 | 0 | 未実証 |
| promotion-assistant | 技術PASS | 24228 | 1 | 未実証 |
| virtual-beta-reader | 技術PASS | 22869 | 3 | 未実証 |
| publishing-preparation | 技術PASS | 17301 | 1 | 未実証 |
| writing-assistant | 技術PASS | 22177 | 1 | 未実証 |
| prepublish-check | 技術PASS | 23858 | 0 | 未実証 |
| title-synopsis-ab | 技術PASS | 24982 | 3 | 未実証 |
| thumbnail-coordinator | 技術PASS | 18750 | 5 | 未実証 |
| natural-search-ai | 技術PASS | 12558 | 1 | 未実証 |

人物整合性・時系列/伏線・公開前チェックは候補0件。空候補を正常表示する経路の成功であり、問題の検出成功とは判定しない。その他9機能も引用/許可ID/schemaの形式・根拠validatorと意味的な有用性を区別する。今回の結果消去は各機能の対象変更で実証。ログアウト・画面離脱・実BFCache・別作者/Free拒否は既存共通証拠を再利用し、有料生成で再実施していない。

保留6件：Free制限のanalytics-copilot / reader-dropoff-analysis / author-growth-report、既知の適格コメント不足のcomment-summary / comment-reply-assistant、discovery-assistant（正式Readerの候補集合に今回許可外の作品を含み、候補条件を緩和せず外部送信を停止）。プラン変更・業務データ作成・管理者探索/登録は0件。管理者9、読者4、読者層分析成功入力、画像、Premium固有条件も従来どおり独立保留。

### 料金・時間・削減した工程

- 12 POST、入力4440/output2221/cache write2193 token。公式の当該資格filterで12件/4440/2221と支出表示$0.0037が一致。既存料金証拠に基づくwrite加算込み計算$0.00366285、内部正式精算2144052microJPY（2.144052円）。実円建てカード請求/個別確定invoiceは未確定。実使用量の平均から次回上限を保証しない。
- 実行中は1件250000000microJPY、全4cap338886259microJPY、合算上限$0.90を維持。既存12月分を含む計算$0.00509885、公式project表示$0.0051、$1制限/自動補充OFF。購入0、計数API0、retry/fallback0。
- HTTP応答まで12.558～24.982秒。今回SDK/DB通信回数・段階別時間は実測していないため、以前の代表28回や局所43/37回へ読み替えない。共通安全試験・既存入力試験・CIを反復せず、追加の通信削減コードは0件。代表試験の追加生成0件、保留6件への生成0件。
- Vercel Preview1回。billing APIの最新返却期間は11/30 08Z～12/1 08Zで、このPreviewの12/1 15Z以降を含まない。最終Preview費用・既存クレジット相殺・追加請求有無は未確定。team全体の過去集計を今回の追加料金と混同しない。

### 安全8要件と原状復帰

| 要件 | 今回の証拠／状態 |
| --- | --- |
| 意図しない実行防止 | 対象2利用者・適格12機能・操作ID・期限をPreview policyで限定。保留6件はPOST0 |
| 課金/予算超過防止 | 実DB原子的250円予約・2件目予約拒否をROLLBACK付きで確認。全cap上限・逐次実行・既知精算を維持 |
| 重複実行/課金防止 | 同一claim拒否を実DB transactionで確認。各機能1 POST、新12件も永続claim保持 |
| 認可/他人の情報防止 | 所有確認済み運営テスト2名の実JWTと正式Reader。許可外検索候補は送信前保留。別作者拒否の既存証拠を再利用 |
| 機密残存防止 | パスワード/JWT/キー/本文/raw回答を永続保存せず、正式表示後の対象変更消去を実証。会計メタデータだけ保持 |
| 同時実行/切断/timeout | 逐次・有限期限、receipt/精算全12件一致。今回の障害注入はせず、既存非課金拒否試験を再利用 |
| STOP時拒否 | 終了時STOP・全4予算0・旧scopeNULLをDBで確認。資格失効・Preview404も成立 |
| 異常時安全停止 | 不明予約保持/再送禁止の既存実装維持。今回は未知結果0、未精算0。一般Gate AはNO-GO |

旧会計4件の全行fingerprint・永続claim unique index・作品5991/6041・話8151/8201・関連profileのfingerprintが前後一致。新12件を含む16件は全精算済み、予約0、両作者session0。private observer/function/schemaは削除済み。通常reserve/claimの必要差分はservice_roleのみ・owner postgres・INVOKERのままSTOP/0で保持し、既存settle定義hash/owner/ACLは不変。会計履歴の消去rollbackは実行しない。

専用資格key_tKrqvMhMCQmjK4Keは公式画面でRevoked確認済み。作品5991/6041所有者のAuth Adminパスワード再設定を各1回、計2件実施。旧passwordへの復元はしていない。両sessionは失効済み。一時branch設定17件は作成ID限定削除、branch残存0/総107設定のmetadata hashはbaseline一致。Deployment API404・公開URL404。作成業務データ0/一時設定・session・未精算予約の残存0件。会計16件・receipt・永続claimと停止済みの必要SQLは意図して保持する。

検証制御の3点（SQL guardのドル引用、再認証後ボタン待機、所有者限定SELECT RPC2件の通信許可）を同一Preview内で修正。対象RPCが書込なし・所有者限定であることを定義から確認し、その他POST/SCOUT操作はブロック維持。修正前の対象機能にexecute POSTはなく、有料再送は0。アプリ候補SHAは変更していない。ローカルowned harnessの一時inspector接続は閉鎖確認済み。

主journalの中断時cleanup欄runtimeSql=unchanged / providerRevocation=requiredは処理途中の記録であり、確定状態はroot artifacts/pr3000-text-paid-{db,platform,final}-postcheck-20261202.jsonとsummary-20261202.jsonで補完する。原journalを書き換えて証拠履歴を隠さない。

### 最新進捗と次の最小工程

候補36／正式開発33（text32＋image1）／対象外保留3。入力実証28/33、一般hostの実AI技術経路12/32、正式完成0/33。今回のローカル報告更新のみで#3000のHEAD/Draftを維持し、文書だけのpush/CI反復をしない。#2895凍結、#2999保持。本番/main/新規PR/新規基盤操作なし。

次は共通安全経路を再試験せず、**消去前に品質を独立判定して判定理由だけ保存する手順**と、機能固有の既知正解/誤検出条件を先に確定する。人物・時系列・校正は陽性例を含める。意味判定基準は、カルテ＝原文にない設定を捏造しない、作品分析＝根拠と改善案の対応、人物＝同一人物の矛盾、時系列＝二引用の時間関係、宣伝/タイトル＝内容を変えない、仮想読者＝主観と事実の分離、公開準備＝未確認の公開事実を断定しない、執筆支援＝意味/文体の保持、校正＝問題箇所と修正理由、サムネイル＝許可素材/テンプレートとの整合、検索＝意図と許可候補の整合。基準に照らした実回答の判定は今回未実施であり、手順記載を品質PASSへ加算しない。

既存回答が消去済みのため、今回の品質不足だけを後から無課金で合格にすることはできない。次の有料操作は品質判定手順・適格入力・対象一覧・回数・合算最大料金・復元方法を確定した後の別承認とする。今回は追加生成しない。Free3/コメント2/検索候補の送信同意、管理者9の正式認証、読者4/読者層成功入力/Premium/画像は個別の不足条件として維持し、管理者探索や既知不存在調査を再開しない。

## 2026-12-01以前の実証記録（履歴保持）

基準：Draft #3000 / `964056a9d685a61a60c241bd2e453efae6d43e10`。第4回代表限定実証は再試験せず固定する。候補36、正式開発33＝テキスト32＋画像1、保留3（翻訳・音声・盗作補助）。一般Gate AはNO-GO。

## 今回の非課金Staging実証：作者・読者PASS、管理者9は独立保留

実証候補 `aaf9dadc5fe3e29f965435943ed0b2def7631c6b`。予算接続コミット `af5aa7d3df2a65a61d17b179cd5dd8515d80fec9`、既存E2Eの非同期応答競合を解消した検証側コミット `aaf9dadc5fe3e29f965435943ed0b2def7631c6b` を同じDraft PRへpush済み。アプリの認証処理は変更していない。

- 候補必須CI [46669254096](https://github.com/bingohooah888-ai/novelrise/actions/runs/46669254096)、CodeQL [46669254063](https://github.com/bingohooah888-ai/novelrise/actions/runs/46669254063)、WebKit [46669254189](https://github.com/bingohooah888-ai/novelrise/actions/runs/46669254189) は全PASS。予算の新規局所2件、修正したdesktop E2E 1件のみを手動確認し、過去合格済み試験は手動再実行していない。使い捨てCI PostgreSQLで338886260の超過capによる予約拒否もPASS。
- 保護Preview **1回**：`dpl_BWcijP5BTTt2jfCY7sv5jtEVFqw8`、`https://novelrise-4z9dktmri-ranobe1.vercel.app`（削除済み）。READY・SHA一致・指定Staging・未認証302・実Chrome接続・関数90秒を確認してからSQL/Authへ進んだ。通常AI4設定false、DB STOP/4予算0、旧trial scope NULL、Provider資格なし。
- private-session既存案だけを一時適用。anon/authenticatedにEXECUTEなし、service_roleだけに許可、private schemaをauthenticatedから隠蔽。通常reserve/claim案は未適用。運営テスト属性確認済みの作品5991/6041所有者は既存session0のため、承認範囲内で正式Auth Admin再設定を各1回実施。パスワード/JWTはプロセス内だけで保持し、保存していない。旧パスワードへは復元しておらず、資格変更2件を報告する。

| 新host固有の実環境確認 | 判定 | 実測・境界 |
| --- | --- | --- |
| 作者 writing-assistant | PASS | 実JWT・正式Reader・本人5991/8151・HTTP200・source hash・正式画面への入力確認表示。クリック→表示7341ms |
| 作者拒否・入力消去 | PASS | 別作者6041/8201とFreeのanalytics-copilotは503でsourceなし（403と読み替えない）。STOP実行404 AI_DISABLED。対象変更、別アカウント変更、pagehide、実BFCache persisted=trueの元document復元で古い入力を消去 |
| 読者 discovery-assistant | PASS | 別テスト作者の実JWT・正式中立検索Reader・HTTP200/source hash・正式画面。クリック→表示4737ms。STOP実行404、ログアウト時消去 |
| 読者→管理者機能 | 対象設定で拒否 | 403/sourceなし。今回policyの機能除外による拒否であり、正式管理者role境界の新規実証とは扱わない |
| 管理者9 | 未実証・独立保留 | 指定11/29 Deployment/HEADに対応するローカル記録から正式管理者ID/認証経路を特定できなかった。作者を推測登録せずallowlist変更0件。旧管理者200/非管理者403の既存証拠を維持 |

共通経路を機能ごとに反復しない方針に従い、既存27入力と32契約の局所証拠に対して、今回の正の新host prepare実測は**作者・読者の代表2機能**だけ。全27機能の新host入力を個別実証済みとは加算しない。既存入力28/33、正式AI0/33を維持する。追加生成・計数・資格発行・業務データ作成/プラン変更は0件。

後処理はスクリプトの非対話DELETE確認拒否と一時的なjournal書込エラーで中断したが、既知IDだけをCLIの正式対話確認で削除し、独立read-only postcheckで復旧完了。確認省略フラグは未使用。両session0件、observer/function/schema不存在、branch設定0件、既存107設定のmetadata fingerprint一致、Deployment API404/公開URL404、会計4件/receipt/claim・対象作品/話/profile fingerprint一致、予約0を確認。今回作成の検証行0、残存0。SQLロールバックによる会計削除なし。

費用：新規モデル料/計数/購入0。Vercel保護Preview1回は既存承認範囲。billing APIの最新返却期間は11/30 08Z–12/1 08Z、team全体BilledCost $0.220369181217 / EffectiveCost $0.887035847883で、今回14Z以降のPreviewは未集計。これは今回の追加請求額ではなく、今回の最終Preview費用・クレジット相殺額・円建て請求は未確定。追加購入/有料オプションなし。

証拠はrepositoryルート `artifacts/pr3000-text-input-live-20261201.json` と、後処理の確定記録 `artifacts/pr3000-text-input-postcheck-20261201.json`。前者の中断時cleanup=falseを後者で解消した。本文・raw回答・JWT・秘密値は含まない。

以下の前回記録は履歴として保持し、今回の上記結果で前提不足2件を解消した。実証後の本一覧はローカル更新とし、実証済み候補SHAを変更する文書だけのpush/CI反復は行わない。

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
| work-analysis | 本人の選択話、引用と観察候補 | PASS | 局所。実作品の改善候補品質 | 共通作者境界PASS、当該機能の新host個別実測は未実施 |
| novel-bible | 本人1話、人物/設定の出典付き候補、確定保存しない | PASS | 局所。カルテ品質・採用との分離 | 共通作者境界PASS、当該機能の新host個別実測は未実施 |
| character-consistency | 本人選択話、2引用の不整合候補 | PASS | 局所。人物同一性・誤検出 | 共通作者境界PASS、当該機能の新host個別実測は未実施 |
| timeline-foreshadowing | 本人選択話、時系列/伏線の2引用 | PASS | 局所。未回収の断定防止 | 共通作者境界PASS、当該機能の新host個別実測は未実施 |
| writing-assistant | 本人1話、引用と差分案 | PASS | 局所。文体/意味保持、無断上書きなし | PASS：実JWT/200/hash/本人・拒否/対象変更・認証変更・実BFCache消去7341ms |
| prepublish-check | 本人1話、引用付き校正候補、公開自動阻止なし | PASS | 第4回架空入力・実AI全経路PASSを保持。実作品入力/品質は別途必要 | 共通作者境界PASS、当該機能の新host個別実測は未実施 |
| promotion-assistant | 本人選択話、用途別長さ制限・出典付き文案 | PASS | 局所。用途別品質 | 共通作者境界PASS、当該機能の新host個別実測は未実施 |
| analytics-copilot | 本人・Standard/Premium・公開話・正式露出集計と仮説の分離 | PASS | 新hostでFree拒否/Standard・Premium準備を合成確認。実Premium未実証 | Free拒否503/sourceなし。Standard/Premium成功入力は未実証 |
| reader-dropoff-analysis | 本人・Standard/Premium・第1話、正式第1→2話集計 | PASS | 局所。原因/全話継続率と混同しない | 共通作者境界PASS、Freeのため当該機能の成功入力は未実証 |
| target-reader-analysis | 本人・Standard/Premium・正式cohort RPC・標本抑制 | 未実証 | 既存小標本抑制は維持。適格2群の成功入力不足 | 保留：既知の固有データ不足。observer/読者認証の共通不足は解消 |
| virtual-beta-reader | 本人選択話、3観点の出典付き仮想感想 | PASS | 局所。実読者反応と混同しない | 共通作者境界PASS、当該機能の新host個別実測は未実施 |
| thumbnail-coordinator | 本人・正式テンプレート/素材・テーマ、テキスト素材候補 | PASS | 局所。画像生成とは別。URL捏造/無断生成なし | 共通作者境界PASS、当該機能の新host個別実測は未実施 |
| title-synopsis-ab | 本人の現メタデータ、タイトル/あらすじ案 | PASS | 新host→実Reader/validator→PC/モバイル表示/消去PASS | 共通作者境界PASS、当該機能の新host個別実測は未実施 |
| comment-summary | 本人公開作品・正式feedの公開コメント、ID/引用照合 | PASS | 局所。以前のBFCache条件留保を維持。要約品質 | 共通作者境界PASS、当該機能の新host個別実測は未実施 |
| comment-reply-assistant | 本人公開作品・他者コメント・can_moderate、返信下書き | PASS | 局所。以前のBFCache条件留保を維持。自動送信なし | 共通作者境界PASS、当該機能の新host個別実測は未実施 |
| author-growth-report | 本人・Standard/Premium・正式時系列、期間総数の重複加算禁止 | PASS | 局所。実Premium・観察品質 | 共通作者境界PASS、Freeのため当該機能の成功入力は未実証 |
| publishing-preparation | 本人選択話、出典付き構成要素 | PASS | 局所。構成品質。外部出版なし | 共通作者境界PASS、当該機能の新host個別実測は未実施 |
| natural-search-ai | 実認証・正式中立検索/メタデータ/非表示除外、公開一般作品のみ | PASS | 局所。私的情報を送らず根拠付き検索 | 共通公開検索Reader・読者認証境界PASS、当該機能の新host個別実測は未実施 |
| discovery-assistant | 実認証・公開一般メタデータのみ、既存順位を維持 | PASS | 新host→実Reader/validator→PC/モバイル表示/消去PASS | PASS：実JWT/200/hash/STOP拒否/正式画面/ログアウト消去4737ms |
| who-is-this-character | 本人既読・公開一般作品・正式人物feed・原文中の人物名 | 未実証 | 固有合成証拠を再利用。副作用のない既読/人物参照データが不足 | 保留：既知の固有データ不足。observer/読者認証の共通不足は解消 |
| spoiler-safe-recap | 本人正式既読・選択話だけ、原文引用 | 未実証 | 正式認証・適格既読データ | 保留：既知の固有データ不足。observer/読者認証の共通不足は解消 |
| spoiler-safe-glossary | 本人既読・原文由来用語、未読情報を除外 | 未実証 | 正式既読・人物/用語出典の実照合 | 保留：既知の固有データ不足。observer/読者認証の共通不足は解消 |
| spoiler-comment-detection | 最高既読・公開済み未読後続話・非非表示/非ネタバレコメント | 未実証 | 予約話不可。完全な正式履歴・feed・原文が揃う安全な経路 | 保留：既知の固有データ不足。observer/読者認証の共通不足は解消 |
| report-triage | 正式管理者・通報集計、自動処分なし | PASS | 局所。集計解釈と候補品質 | 保留：正式管理者ID・既存認証経路を指定記録から特定できず |
| abuse-analysis | 正式管理者・信号集計、不正断定/制裁なし | PASS | 局所。事実/仮説の分離 | 保留：正式管理者ID・既存認証経路を指定記録から特定できず |
| classification-anomaly | 正式管理者・一般公開メタデータ・公式分類 | PASS | 局所。分類変更せず引用付き候補 | 保留：正式管理者ID・既存認証経路を指定記録から特定できず |
| official-faq-assistant | 正式管理者・同梱正式help、節/引用照合 | PASS | 新host→実Reader/validator→PC/モバイル表示/消去PASS | 保留：正式管理者ID・既存認証経路を指定記録から特定できず |
| comment-moderation | 正式管理者・正式feed権限・公開コメント・確認済み抜粋/hash | PASS | 局所。削除/処分なし、候補品質 | 保留：正式管理者ID・既存認証経路を指定記録から特定できず |
| policy-risk-review | 正式管理者・一般公開話・確認済み範囲/hash・正式規約 | PASS | 局所。違反の最終確定なし | 保留：正式管理者ID・既存認証経路を指定記録から特定できず |
| inquiry-assistant | 正式管理者・対象状態/カテゴリ・確認済み抜粋/hash、機密依頼を除外 | PASS | 局所。全文を送らず返信下書きだけ | 保留：正式管理者ID・既存認証経路を指定記録から特定できず |
| error-log-summary | 正式管理者・期間/サービス別件数だけ、rawログなし | PASS | 局所。原因を推測で確定しない | 保留：正式管理者ID・既存認証経路を指定記録から特定できず |
| kpi-anomaly | 正式管理者・正式期間集計、個別ユーザーなし | PASS | 局所。異常と因果を区別 | 保留：正式管理者ID・既存認証経路を指定記録から特定できず |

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
| 意図しない実行防止 | 代表限定実証、新host既定OFF・期限付き対象設定・明示操作・準備/実行分離。今回作者/読者のSTOP実行404を実環境確認 | 一般hostの有料有効化と各機能の成功回答 |
| 予算超過防止 | 既存原子的予約、250円全額予約、固定model/上限/価格。$0.90上限式・送信前4cap確認・CI用DBの超過cap拒否PASS。今回実DBはSTOP/0 | 一般host用reserve/claim差分の実Staging適用・正の予算実証。内部円予約≠円請求保証 |
| 重複防止 | operation hash・永続claim・正式RPC、重複を送信前拒否、retry/fallbackなし | 一般host実DB |
| 不正アクセス防止 | 本人/既読/管理者/プランReaderを再利用。今回作者/読者実JWT/正式Readerの200、別作者/Free拒否、private observer権限確認PASS | 残5入力・実Premium・正式管理者9の新host |
| 機密残存防止 | 本文/prompt/JWT/raw回答は永続保存せずreceiptはmetadata。今回実画面で対象/認証変更・ログアウト・pagehide・実BFCache消去、session0を確認 | 新一般hostの実AI結果表示後消去は有料段階。既存代表の結果消去証拠は保持 |
| 競合/切断/時間切れ | 通常claim原子性、有限段階期限、切断非依存精算、未知結果は予約保持。今回prepare表示作者7341ms/読者4737ms、Vercel90秒確認 | 一般host実Providerを含む全段階時間、複雑な入力の余裕 |
| STOP時拒否 | 通常STOP/予算0、scope NULLを維持し、今回新host作者/読者の実行404 AI_DISABLEDを確認 | 有料有効化後の一般host送信直前境界。局所/代表証拠は再利用 |
| 障害時安全停止 | 不正回答/失効/監査中の所有者喪失/精算拒否では非配信。一回限り精算・未知結果の返金なし | 全機能固有の実環境失敗条件 |

## 進捗・費用・最短順序

- Staging入力28/33＝テキスト27/32＋画像準備1。正式AI完成0/33。既存26機能・架空入力の代表実AI成功1件を再試験せず維持。共通安全試験を32回繰り返さない。
- 会計4件すべて精算済み・未精算予約0を維持。既存生成の公式集計照合は前回結果を再利用し、再確認目的の生成なし。今回実AI/購入/Provider資格発行0件、Preview1件、private observer一時適用/rollback、Authパスワード再設定各1回とsession失効、branch設定16件作成/削除。業務データ作成/plan変更0件。新規モデル料金0、Preview最終額は集計待ち。
- 候補CI → 一般hostの差分だけの非課金Staging確認/実遅延 → 機能固有の実入力/回答/品質を群単位で実証。15秒dispatch余裕が不足する群だけ止め、他群を停止しない。
- 32×$0.52＝最大$16.64の無条件承認は求めない。既存残高/1ドル制限に合わせ、逐次実行・既知usage精算・不明予約保持・合算費用の条件を先に確定する。

### 旧一括承認案（履歴、今回Preview1回を使用・削除済み）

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

### 次の一括承認案（未承認・未実行）

> Draft PR #3000、実証候補HEAD aaf9dadc5fe3e29f965435943ed0b2def7631c6bを使用し、既存代表試験・今回の作者/読者非課金共通実証を再試験せず再利用する。Staging wmlzjgvxgoyrovdhbqbgだけで、既存入力証拠のある最大27テキスト機能のうち、認証・本人/管理者・プラン・適格データ・送信同意・引用/範囲/hashを満たす機能を各最大1生成、逐次で検証する。管理者ID/正式認証経路が不明な9機能、適格データ/プラン不足は独立保留し、推測昇格や不存在の再調査はしない。対象作品5991/話8151、比較用6041/8201など既存の運営テストデータのみを優先し、実ユーザー本文・個人情報・秘密を送信しない。読者4・読者層成功入力・画像・Premium固有条件は除外する。
>
> 必要最小の既存prelimited reserve/claim差分（今回のcap上限ガード含む）とprivate-session observerを適用する。既存定義・owner/ACL・会計4件を保全し、会計のあるSQL全体rollback/台帳削除は禁止する。1件250000000microJPY全額予約、user/global day/month4capいずれも338886259microJPY、固定モデルgpt-5.6-luna・入力922000/出力4096上限・既存固定料金下限を使用する。モデル合算上限$0.90（1件保守的hold$0.515211、過去分含むcap制約）、内部予約と円建て請求は区別する。最大60分かつUTC/JST日境界前に終了し、同一期間内の原子的予約を使用する。27件完遂は保証せず、次の最大額を確実に予約できなければ送信前停止する。未知結果は250円予約を保持して全体STOP、計数/retry/fallback/追加購入は禁止する。
>
> 既存専用OpenAI project・残高・$1強制制限・自動補充OFFを維持する。専用最小権限資格1件の正式確認後発行・対象branchへの安全な直接格納・終了時失効、既存クレジット内の保護Preview1回、当該Previewだけの通常AI/REVIEW設定有効化を承認する。他環境・他経路・旧trial scopeは停止。管理者機能は正式管理者を特定できた場合だけADMIN_PREVIEW/対象allowlistを同branchに限定し、特定不能なら設定せず保留する。予算設定は初期STOP/0、READY・SHA・分離・保護・ブラウザ成立後に必要条件を満たした対象だけ一時実行可能にする。既存認証不可の場合に限り作品5991/6041所有テスト作者を各最大1回正式Auth Admin再設定し、資格をプロセス内のみで扱う。今回既に消費した2回とは別の追加承認であり、旧資格の復元は主張しない。
>
> 本承認では業務データ作成・一時Standard化・管理者への新規昇格・trigger変更は行わない。したがってFreeの分析3機能と適格コメントが不足する機能は、過去入力PASSを維持したまま有料成功経路は保留する。別途これらを解消する必要がある場合は、既存成功手順に基づく対象・副作用防止・ID限定削除/完全復元をまとめて一括承認にする。
>
> source hash/新操作IDを各機能の最初のprepareで固定し、認可・送信直前STOP・terminal receipt・正式精算・実validator・正式表示/消去・請求照合を機能固有条件だけ確認する。代表架空入力の再生成や共通安全試験の反復はしない。終了時STOP/予算0/scope無効、資格/session失効、対象branch設定/一時allowlist復元、Preview削除とAPI/公開URL404、既存4会計/claim/業務データ不変、新会計/receipt/永続claim保持を確認する。会計に必要なSQLは安全停止状態で保持する。#2895凍結、#2999保持、#3000 Draft、一般Gate A NO-GO。本番・main統合・新規基盤・新規PR・追加購入は禁止。

この次工程は今回実施していない。現在は作者16/読者2の対象設定だけを使用した非課金実証までであり、プラン/コメント/管理者条件を満たす最大27件の準備完了とは主張しない。一般hostによる新規有料POSTは0件。
