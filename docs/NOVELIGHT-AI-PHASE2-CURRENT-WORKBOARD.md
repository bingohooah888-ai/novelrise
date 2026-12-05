# NOVELIGHT AI 工程②（02-07-05）— 継続用・唯一の現状ボード

## 2026-11-30 継続候補：33機能の入力画面・Reader・既定OFF hostを接続

**この節が最新。下の「ローカル候補」節は直前作業の記録。** OWNERは今回、隔離worktreeの追加実装、`codex/ai-minimum-20261130` へのcommit/push、新Draft PR1件、候補CI/CodeQL、既存CIの使い捨てPostgreSQLだけの試験を承認した。Staging/本番DB・設定・Secret・配備・資格・実AI・追加課金は引き続き未承認、Gate AはNO-GO。

### 今回追加した利用者の導線

- 作品カルテを `story-notes.html`、読者層分析を `analytics.html`、既読範囲の人物確認・振り返り・用語集・コメント注意の4機能を既存 `episode.html` へ接続。既存のフォーム、所有者/プラン確認、認証イベント・ページ離脱・履歴復元時の消去を再利用した。画像の用途・架空説明・権利確認は `novel-edit.html` の同じフォーム部品へ接続した。
- 追加6テキストと画像準備は、入力確認時だけ同一originの `POST /api/ai-input-preview` へ選択ID等を渡す。正式Readerが読み直したscope hashと選択を返し、prompt/原文/JWT/セッションIDは返さない。取得・応答の期限は8秒。既定OFF、Previewの指定Staging URL/同一publishable設定とAI停止4設定を厳密に要求する。
- 公開default handlerは既存の署名/issuer/subject/session証拠モジュールへ接続した。`NOVELIGHT_AI_INPUT_PREVIEW_ENABLED` は新しい既定OFFの入力専用設定名であり、今回登録・有効化していない。既存Staging Secretのserver clientだけが呼ぶ、正確なsession ID＋actor IDの存在/期限booleanに限定したSQL案を追加した。private schemaの固定SELECT helperのみがdefiner、公開facadeはinvokerかつservice_role限定で、auth schema公開・生テーブル権限付与・JWT decodeによる代用はしない。コードの供給は完了したが、実StagingではSQL未適用。設定不足は503、RPC/証拠不足は拒否、OFF/本番/分離違反は404。
- 既存の内部handoffにserver-only `execute` を接続した。既定OFF、別の外部処理承認、信頼するscope解決を要求し、同じReaderを実行前後に再読込して最小Routerへ渡し、機能別validatorの結果だけを返す。生のmodel textを画面へ渡さない。Providerを公開入力専用APIへ接続していない。
- 画像は固定の1枚/1024角/low/PNG/非stream/通常moderationのリクエスト準備、上限付きbase64応答の検査、既存owner再確認、信頼するサーバーmoderation能力、ローカルPNG表示までを接続。表示には外部URLを使わずBlob URLを使い、clear/離脱/履歴復元/認証変化で破棄する。生成・upload・保存・自動公開は実装の稼働範囲に含めない。

### 工程別進捗（母数を混同しない）

| 工程 | 現在状態 |
| --- | --- |
| MASTER候補／正式開発対象／保留 | 36／33／3。翻訳・音声・盗作補助は保留維持 |
| 旧「部分実装34/36」 | 撤回を維持。実装の有無だけを正式完成数へ変換しない |
| テキストprompt/回答validator | 32/32の既存合格を維持、今回変更部分を局所回帰 |
| 認可付き取得 | 従来31対象の残5 Readerを実装済み。target-reader-analysisもReader/集計SQL案あり。実JWTの新規合格は0件 |
| 内部handoff | テキスト32機能＋画像専用候補レビュー。実AI/実保存は停止 |
| 入力フォーム・正式画面入力接続コード | 既存26＋追加6テキスト＋画像準備1＝33。新規分はオフライン合成検証のみ |
| 今回の局所試験 | Node108件＋SEO同期回帰19件PASS、追加PC/モバイル14件PASS、Prettier3.9.8/変更対象ESLint/差分検査PASS |
| 既存Staging正式入力接続 | 26/26を維持。今回の追加7は未配備・実環境未実証 |
| 正式AI完成 | **0/33**、候補全体 **0/36**。Premium固有・コメントBFCacheの既存条件も維持 |

今回のBrowser試験は全外部要求を遮断する合成fixture。文字コード不足によるボタン名不一致はfixtureのUTF-8指定で修正し、アプリの認証処理変更で解決したとは扱わない。離脱イベントの局所試験は実BFCache/Staging証拠の追加ではない。画像は合成PNGであり実AIの出力ではない。

### 公式情報と外部依存条件（2026-11-30確認、実行許可ではない）

- 最新の画像候補にはGPT-Image-2.6 Sunburst/Flareがある。既存の保持条件表でZDR対象として明示される2.5のdated snapshot `gpt-image-2.5-sunburst-2026-09-08` をローカル準備方針へ固定した。2.6の同表への未記載から非対応と断定せず、採用時には確認する。[画像API](https://developers.openai.com/api/reference/resources/images/methods/generate)、[2.5モデル](https://developers.openai.com/api/docs/models/gpt-image-2.5-sunburst)、[2.6モデル](https://developers.openai.com/api/docs/models/gpt-image-2.6-sunburst)
- 2.5 Standardはtext入力$5/百万token・画像出力$30/百万token。固定size/qualityのcalculatorは推定であり、実行前の厳密な最大画像token数を証明したとは扱わない。画像policyは `executionEnabled:false`、`maximumReservationMicros:null` のまま。未知の最大額を推定単価だけで実行可能にしない。[公式料金/画像費用](https://developers.openai.com/api/docs/guides/image-generation#calculating-costs)
- 代表テキスト候補の既存guardは `gpt-5.6-luna`。現行公式の入力$0.20/百万token・出力$1.20/百万token、cache writeは入力の1.25倍。Routerの入力上限36,000token/出力4,096tokenに対し、入力単価$0.25を使うと最大USD0.0139152。仮に為替上限200円/USD・追加余裕2倍を満たせるなら予約5,566,080microJPY（約5.566円）、試行cap6円以内という参考計算になる。現時点の実行予算は0円、為替・税/地域加算・契約/実model利用資格は未確認なので有効な価格quoteではない。実行直前に再確認し期限付きquoteへ固定する。[Luna公式モデル情報](https://developers.openai.com/api/docs/models/gpt-5.6-luna)
- テキストの最小経路は `service_tier:default` を明示し、アカウントのauto選択による料金tier変更を避ける。応答のmodel/完了状態/usage不一致や不明な結果は全額予約を保持して停止する。[Responses仕様](https://developers.openai.com/api/reference/resources/responses/methods/create)
- 通常のabuse monitoringは30日、Imagesのapplication stateはなし。ZDRは対象modelに加え実アカウント側の適格性/設定が必要で、画像入力には安全審査の保持例外がある。`store:false` や対象model名だけで保持0とは宣言しない。最初の合成試行は機密・個人情報・資格を含めず、保持条件を同意に明示する。実アカウント条件は未確認。[公式データ管理](https://developers.openai.com/api/docs/guides/your-data)
- OpenAIとの間のOutput所有権と、第三者の著作権・商標・肖像等の非侵害は別。説明の利用権限確認と候補の人による確認を要求し、独占性や法的保証を表示しない。画像のprovenanceとmetadata処理方針も実モデル採用前の条件として保持する。[公式Services Agreement](https://openai.com/policies/services-agreement/)

### 配備停止・候補検証・最小残条件

- GitHub #2999はHEAD `7c6ff401e527cba741d4458e6b28a537960dbe8a`、#2895は `f674bf5ffeeb426568c17175a4d7d0e9dbc10488` のopen Draftを確認し保持。最新mainと候補の `vercel.json` は `git.deploymentEnabled` が `**:false, main:false`。Vercel CLIのread-only GETでproject ID、Repository ID1335499017、rootDirectory=nullを照合した。projectのGit連携自体はenabledだが、rootの全branch停止設定が適用される。[Vercel公式仕様](https://vercel.com/docs/project-configuration/git-configuration)
- 今回の候補ではVercel設定を変更せず、自動Previewを止める既存設定を維持してpush/PR/CIを行う。新しいPreview/Cloudflare/本番配備は作成しない。
- CIのSQL試験は `CI=true` と127.0.0.1の固定 `novelight_migration_replay` を要求し、新proposal、同時claim、STOP、日跨ぎ、worker終了後の不明予約保持、role、空台帳rollbackを確認する。候補固有CI/CodeQLの実結果はこの候補のPRを正本とする。この文書のcommit時点では未実行。
- Draft PR #3000の初回CIでは静的品質、全Browser、RLS/rollbackが合格し、Nodeで話ページとSEO同梱templateの不一致4件を検出した。実配信経路のtemplateを同期し、関連19件が局所合格。候補のSQL試験には上限を争う2接続予約・同一操作の競合・非空台帳のrollback拒否・権限喪失時の拒否、集計RPCの実所有者Standard成功/Free・別作者拒否/小標本両群抑制と残存0確認を補った。更新候補の最終結果はPR #3000を参照する。
- `8c5cc5a8` 候補で必須CI/CodeQL/WebKit、強化したPostgreSQL予約/claim/集計/rollbackが合格。その後、入力hostの最後の未供給だったsession observerを、既存署名検証＋service-only boolean RPCへ結線した。これは通常の認可取得に必要な最小DB関数であり、新しい外部基盤・復旧Controller・Auth schema公開はない。`novelight_ai_private_session_PROPOSAL.sql` と対応rollbackは未適用。CIでは最小Auth互換tableを使い、直接Auth SELECTなしのservice成功、subject不一致、削除/期限切れ、browser拒否、rollbackと残存0を検証する。互換fixtureの合格を実Supabase権限や実JWTの証拠とはしない。[公式session仕様](https://supabase.com/docs/guides/auth/sessions)、[関数の権限とprivate helper](https://supabase.com/docs/guides/database/functions)
- Gate Aの8要件は前節の対応を維持し、今回のhost/画面/Provider制限を追加した。Node/Browser局所合格と、CIの実PostgreSQL証拠、Stagingの実JWT証拠、Providerの契約/課金/保持証拠を区別する。使い捨てDBで合格してもStaging適用・実AI・本番GOにはしない。
- 代表機能の実AI前に残る最小条件は、最終候補CI/CodeQL、今回3種SQLの隔離Staging適用とrole/STOP確認、exact SHAの保護Preview一回と新経路の実JWT確認、当日価格/為替/保持同意/一回capの確定、既存一回限りguardと最小hostを選択する正式な実行承認。これらをまとめて別承認し、最初は非機密の合成一話・一POST・fallback/自動retryなしに限定する。画像の未確定最大額やPremium固有条件を、この代表テキスト試行と混同して足止めしない。

## 2026-11-30 現状：対象33機能の不足解消／Gate A事前制限型のローカル候補

この節を現状の正本とし、以下の11月11日以前の段落は履歴として保持する。OWNERの今回承認は既存コード確認・不足実装・Gate A再評価とローカル検証まで。実行状態は **NO-GO**。配備、DB/設定/Secret変更、実AI、課金、資格変更、commit/push、新規PRは実施していない。

### 母数の訂正と進捗

- MASTERの候補は36、Registryの正式開発対象は33。24「AI翻訳」、25「AI音声」、30「盗作補助」は対象外・保留を維持し、Registryは変更しない。
- 従来の「部分実装34/36」「残り2機能」は、候補・保留機能・非AI補助処理を分離した機能別根拠がなく、正式開発対象33を超えるため撤回する。代わりに、以下の工程別の証拠を使う。数合わせの追加実装はしない。
- テキスト32機能には既存prompt/回答validatorがあり、画像1機能はRegistryのみだった。今回の画像処理は準備・候補検証までであり、正式機能完成には数えない。「コードが存在する」と「UI/API/実AIまで完成」を区別する。

| 工程 | 最新の根拠付き状態 |
| --- | --- |
| MASTER候補／正式開発対象／保留 | 36／33／3 |
| テキストprompt・回答検証 | 32/32、既存合格を再利用。今回の変更部分だけ回帰検証 |
| 従来の認可付き取得31機能群 | 26件の実証済み経路＋残5件のローカルReader接続。残5件の実JWT・実ページは未実証 |
| 32テキスト機能全体の取得 | 上記31件＋target-reader-analysisのReader・未適用集計RPC。実DB/RLS未実証 |
| オフライン内部接続 | 既存26件を維持、追加6件は内部handoff接続の局所検証済み（公開画面には未接続） |
| 入力フォーム／実ページ入力接続／PC・モバイル模擬 | 従来対象26/26を維持。追加6件の画面はこの母数に含めない |
| 読者・管理者／作者／Staging正式入力接続 | 11/11、15/15、26/26。既存証拠を再利用し、再試験なし |
| 画像生成 | 所有者に束縛したbrief準備、PNG検査・metadata除去・要手動確認まで。model・価格・権利/moderation能力・UI未接続 |
| 正式AI完成 | 開発対象 **0/33**、MASTER候補 **0/36**。実AI未実行 |

Staging入力26件の正本は `artifacts/pr2999-remaining-six-staging-retry-7c6ff401-20261129.json`。Premium固有条件は未実証。コメント2機能は通常URLではno-storeでBFCacheへ入らず、新documentの履歴reloadで入力0。既存の正式公開revision URLでは同一documentの `pageshow.persisted=true` と入力消去を確認した、という条件を維持する。今回これらの証拠を強めたとは扱わない。

### 今回の機能実装（未mount・保存なし・外部呼出しなし）

1. `novel-bible`：既存owner Readerへ接続し、原文hashと引用範囲を確認して既存inference validatorへ渡す。作者確定事実への自動昇格・保存はしない。
2. `who-is-this-character`、`spoiler-safe-recap`、`spoiler-safe-glossary`：JWTに束縛した既存 `novelight_reader_history_stats` と公開原文のみを使用。サーバー上の実セッション、既読所属、公開/公開予約日時、原文再読込、レビュー時のhash再照合で失効・変更を拒否する。
3. `spoiler-comment-detection`：同じ既読境界、正式feedのUUID、公開参照話の人物登場条件を使用。未読の名前・本文・コメント本文をpromptへ渡さず、検査対象のopaque pairのみを使用。履歴100件を超える等で完全な既読境界を証明できなければ拒否する。
4. `target-reader-analysis`：本人作品とStandard/Premiumを確認するReaderと集計SQL案を実装。既存の露出経由10秒閲覧を作品内の新規/再訪群で集計し、両群まとめて小標本・補集合を抑制する。全読者・読了・属性・因果関係とは表示しない。SQLは未適用。
5. `art-generation`：既存owner metadata Readerを再利用する画像候補の境界のみを実装。最大4MiB/4Mi pixelsの単一PNG、metadata除去、信頼するサーバーmoderation能力の必須注入、処理後の所有者再確認。画像Provider・upload・保存・公開・有料呼出しはない。

### Gate A最小構成の判定

**条件付きで成立可能。現在の実行解禁は不可。** 既存Router・runtime settings・原価予約台帳・service-only RPC・監査・owner/reader Reader・一回限りProviderガードを再利用する。新しい外部基盤は要らない。Routerの明示的な `prelimited:true` 分岐だけに新方針を実装し、旧構成は凍結・保持する。既定 `enabled:false`、現在のhostは未変更であり自動的に新経路へ切り替わらない。

最小実行順序は、本人/同意/対象認可 → 期限付きの単一model・価格・入出力上限 → 原子的な最大額予約 → 認可再確認 → STOPと同じロック下の一度限りdispatch claim → Provider POST一回 → 完了・usageの確認 → 原価確定 → 本人/対象再確認 → 既存の機能別回答検証・同一画面への表示。最初の実AIは既存のowner一回限りガードも再利用する。新しいoperation IDはサーバーが明示操作へ束縛し、再送時は同じIDを使う必要がある。

| 必須安全要件 | ローカル候補での処理 | 実環境で残る証拠 |
| --- | --- | --- |
| 1 意図しない実行防止 | 既定OFF、明示起動、信頼する認可、操作ID、単一経路 | 正式hostへの接続、同意・対象SHA・一回限りガード |
| 2 課金・予算上限 | UTF-8＋固定overheadの保守的入力上限、出力16〜4096 tokens、期限付き価格、整数切上げ、予約RPC | model固有の入力計数上限、最新単価・為替余裕・契約課金条件、実DB cap競合 |
| 3 重複実行防止 | actor＋操作IDの永続unique、日付やsource/model変更でも再実行不可、fallbackなし | PostgreSQLで複数接続・再起動・日/月跨ぎの実証 |
| 4 不正/非公開取得防止 | 既存認可・RLS、取得前後/結果表示前の再確認、hash検証 | 追加6経路の実JWT・SQL/RLS、正式hostの本人/対象束縛 |
| 5 異常時の機密残存防止 | prompt/本文/JWT/回答を台帳・監査・cacheへ保存しない、画像はmemoryのみ | Providerの保持契約、実host/ログ/エラー/ブラウザ配送条件 |
| 6 同時実行・切断・timeout | 全待機に期限、原子的claimで全体一件、切断時は結果破棄・再試行なし | 実ロック、プロセスkill、切断の実接続試験 |
| 7 STOPで拒否 | 予約とclaimは同じruntime行/ロックを確認 | STOP対claimの線形化実証。claim済みの外部処理は取消保証しない |
| 8 障害時fail-closed | 結果/usage不明は全額予約を保持、以降のdispatchを全体拒否、手動照合のみ | 実DBの権限/障害、照合担当・確認方法。TTLによる自動返金/再開は禁止 |

未解決予約は期間を跨いでも全額を数える。確定が遅れた課金は予約日と確定日の両方の期間に保守的に数える。停止後も既にdispatchされた外部処理は課金し得るため、予約を消したり自動再試行したりしない。未dispatchの予約が残る場合も安全側に保持し、可用性より予算上限を優先する。

OpenAIの `max_output_tokens` は推論tokenも含む上限（[公式API仕様](https://developers.openai.com/api/reference/resources/responses/methods/create)）。この仕様は結果不明時の取消保証ではない。`store:false` をProvider側の全保持免除と解釈せず、契約・対象model・価格の確認は実AI承認前に必要。画像はこのテキスト料金経路では拒否する。

従来のCloudflare Watchdog/Controller、GitHub Actions独立復旧、Supabase独立STOP/census、Preview停止権限、Access/Service Tokenの多サービス連携は、上記の耐久予約・一件claim・結果不明時の全体停止が実証された最小試行では必須手段から外せる。既存コード・PR #2895・調査結果は削除しない。外部処理の即時取消、kill後の自動削除や無停止復旧を保証する構成ではない。それらを要求するリリース範囲へ拡大する場合は再評価する。

### 変更・検証・次工程

- 隔離detached worktree `.codex-worktrees/ai-minimum-20261130`、基準 `7c6ff401e527cba741d4458e6b28a537960dbe8a`。PR #2999の実証済みHEADとPR #2895のHEADは保持。commit/pushなし。
- 変更に直結するNode局所試験73件PASS、Prettier 3.9.8と既存設定、変更JS/testのESLintを使用。候補固有CI/CodeQLは未実行であり、既存HEADのPASSを新変更のPASSとは扱わない。
- `reports/sql/novelight_ai_reader_cohorts_PROPOSAL.sql` と `novelight_ai_prelimited_runtime_PROPOSAL.sql` は未適用。後者のrollback案はOFF/4予算0/台帳空を要求し、実課金履歴があれば削除せず停止・照合を要求する。静的契約試験は実DBの構文・権限・並行実行の証拠ではない。
- 既存の使い捨てDB検証 `scripts/run-rls-integration.sh` に `scripts/check-ai-prelimited-postgres.sh` と `tests/rls/ai-prelimited-runtime.sql` を接続した。CIかつ127.0.0.1の固定replay DBだけで、今回のSQLの役割境界・日/月跨ぎ・遅延確定・2接続claim競合・worker終了後の未確定保持・空台帳rollback・集計SQLのcompileを確認する候補。Bash構文のみローカル確認、実DB試験はまだ実行していない。モデル呼出しは含まれない。
- 未接続の具体点：追加6テキスト機能の公開入力/結果画面、画像のProvider/権利確認/価格/画面、最小Routerと正式host/機能別reviewの結線、未適用SQLの実DB検証、Premium固有条件。これらを正式完成として加算しない。
- 最短の次工程はこのローカル候補を独立branchでcommitし、既存2 DraftのHEADを動かさない新Draft候補として必須CI/CodeQL・レビューへ進めること。使い捨てPostgreSQLを使う既存CI内で、今回のSQLだけのrole/競合/STOP/日跨ぎとrollbackを検証する。資格やStagingの変更、Preview、実AIはこの段階に含めない。A1/SQLite等の旧試験は繰り返さない。
- その後、正式host・不足画面との結線と承認済みの非課金Staging検証をまとめ、安全8要件を満たしたexact候補に対してだけ、最新model/価格/最大金額/一回/再試行なしを指定した別の実AI承認へ進む。実AI合格後は共通経路の証拠を再利用し、各機能固有条件をまとめて確認する。
- MASTER更新候補：36候補と33開発対象の明記、Gate Aの手段を独立復旧型から要件ベースへ見直す今回方針。MASTER本文は今回変更していない。

**最終内容確認：2026-11-11 JST／Git追跡の継続ボード（source_mainは監査時点の基準SHA）。** 次のチャットでこの文書を必ず最新main・MASTER・AGENTSと照合してから使用する。ここに書かれた過去の承認は再利用不可。これは新たなCloudflare／Staging／Production実行承認ではない。

<!-- CONTINUITY_FINGERPRINT_START -->
source_main: 545042b9429d1023ea1488a15188c45b8497012c
source_master_blob: e2501f9ed0722964e76fd0a49bf200717850b81d
phase: 02-07-05
last_reviewed_jst: 2026-11-11
<!-- CONTINUITY_FINGERPRINT_END -->

## 2026-11-11 NLO恒久機能追加（Supabase Stagingデプロイ履歴・失敗ログ診断／新Draft）

- **基準**：main `545042b9429d1023ea1488a15188c45b8497012c`（PR #2850統合済み）、MASTER blob `e2501f9ed0722964e76fd0a49bf200717850b81d` 不変。旧ボードの#2850未統合記述は履歴であり最新状態ではない。
- **主要な実装**：NLO `tools/novelight-commander` の直接MCPとOWNER専用GitHub Bridgeへ `supabase_staging_actions` / `supabase_staging_action_logs` を追加。公式Management API `GET /v1/projects/{ref}/actions` / `GET /v1/projects/{ref}/actions/{run_id}/logs` の静的GETだけを利用。Staging `wmlzjgvxgoyrovdhbqbg` と既知Branch UUIDへ固定。Production `fiepaguycecrredwrcwx` は接続不可。ログ原文・SQL・個人情報・Secretは返さず、確定済みrunのステップ、エラー分類、SQLSTATE、Migration版番号だけを返す。
- **資格と権限**：既存ローカルのManagement API用 `SUPABASE_ACCESS_TOKEN` が利用でき、`action_runs_read` 権限がある場合のみ。新しいtoken生成、GitHub PATやservice_roleの代用、資格値の出力、今回のSecret追加は不可。`NLO_SUPABASE_STAGING_READONLY_ENABLED` は既定false。別の実Staging読取承認とNLOローカル更新までOFF。
- **試験／未実証**：現Draftは一切の実Management API・Staging DBを呼ばず合成応答で認証拒否、対象Branchのrun限定、他Branch/Production拒否、ログ漏洩、401/403/429、本文容量上限、API形状不一致を検証。実APIがStaging refを受け付けるか、資格がNLO稼働プロセスに存在するか、`action_runs_read` が承認されているか、現行Branchの実失敗ログが残っているかは**未確認**。
- **継続**：このDraftはmain未統合・NLO未展開。PRのmain統合、Vercel Production自動デプロイ可能性、ローカルNLO更新、実API読取は別の承認境界。Preview新規作成、DBクエリ、Migration実行・repair、Secret変更、実JWT、有料AI、Watchdog/Runner実稼働禁止。AI正式Gate A〜E **0/5**。


## 2026-11-11 継続：確認状態Staging接続前の権限・Migration・rollback一括監査（Draft未統合）

- **基準と統合後証跡**：main `fe1f5fffaf738d3fea1ee78959bc07598fce207a`、PR #2848統合済み、CodeQL run #43003951093 SUCCESS、MASTER blob `e2501f9ed0722964e76fd0a49bf200717850b81d` 不変。過去段落の「新Draft／未統合」は当時の履歴であり現在状態ではない。
- **既知Migration分岐**：Staging ref `wmlzjgvxgoyrovdhbqbg` のremote-only `20261110080421`（SCOUT）とmain local-only `20261110172000`（作者閲覧維持）は過去の読取診断証拠。現行Staging再取得は未承認のため行わない。既存 `scripts/audit-staging-migration-recovery.mjs` を活用し、両方向差分と修復禁止を維持。
- **SQL権限の具体的P0**：PostgreSQL `FOR SHARE` には対象テーブル列のSELECTだけでなくUPDATE権限が必要。`service_role` のRLS bypassと `auth.sessions` の参照・ロック可否は別。現行の確認状態PROPOSALには `service_role` のauth schema usage、auth.sessionsのid/user_id SELECT・UPDATE（ロック用）、novelsのSELECT・UPDATEを事前に検証するfail-closedガードを追加。権限自動追加・SECURITY DEFINER化・Auth Data API公開はしない。
- **オフラインでの実装**：service_role readerは確認状態のread後、返却直前にも `novels(id,user_id)` の作品所有権を再検証する。`reports/sql/novelight_ai_owner_review_state_READONLY_PREFLIGHT.sql` はauth行／JWTを取得せず権限booleanだけを返す未実行SELECT。`reports/sql/novelight_ai_owner_review_state_ROLLBACK_PROPOSAL.sql` は孤立Stagingの空テーブルに限定した未実行の別途破壊的承認必須案（DROP CASCADEなし）。関連合成テストと `docs/NOVELIGHT-AI-PHASE2-REVIEW-STATE-STAGING-READINESS.md` を追加。
- **次の承認候補S0**：隔離Staging `wmlzjgvxgoyrovdhbqbg`、その時点のexact SHAを条件に、①Migration history **版番号のみ**読取1回、②pg_catalog権限SELECT **1回**、合計2回まで。Preview/JWT/SQL mutation/DB書込/AIはゼロ。移行履歴不一致または権限不足・対象違いならNO-GOとし修復は別承認。S1/S2のStaging write・Migration・実JWTと本番公開はこの承認に含まない。Gate A〜Eは **0/5**。
- **今回禁止の境界**：main統合、Preview生成、Staging/Production設定・データ変更、DB接続、Migration実行/repair、Secret、実Auth/JWT、有料AI、Watchdog/Runner、本番API有効化を行わない。S0でも対象プロジェクトと承認条件を再照合し、ログから個人情報・Secretを排除する。



## 2026-11-11 継続：作品カルテ確認状態の永続化用SQL提案・service-role CAS repository・既存セッション検証接続を一括オフライン実装（新Draft）

- **最新正本**：main `a3da5374ea31da483da17c3701e476c2813b8f2c`（PR #2846 squash統合済み）。MASTER blob `e2501f9ed0722964e76fd0a49bf200717850b81d` 不変。継続ボードの旧PR未統合記述は履歴。過去の本番承認は再利用しない。
- **SQL設計のみ・未適用**：`reports/sql/novelight_ai_owner_review_state_PROPOSAL.sql` は **Migrationではない**。専用 `novelight_ai_owner_review_states`（actor_id+novel_id主キー、revision、最大100件のreviewed_ids、novels外部キー）、service_role以外の権限剥奪、RLS有効化、SECURITY INVOKERでservice_role専用 `novelight_ai_owner_review_state_cas` の原子的初回INSERT/UPDATEを設計。`FOR SHARE`でnovels所有者と `auth.sessions(id,user_id)` の行を保護し、トランザクション内のrevision比較と衝突時0行返却を定義。実DBのSQL構文・実権限・ロック挙動は**未実証**。
- **永続化repository**：新規 `api/_lib/ai/owner-bible-review-state-repository.js` は、既存AI候補保存と同じservice-role限定のSupabase `.from` / `.rpc` パターンに準拠し、作者本人・作品ID・署名付きセッション証拠・妥当なIDとrevision・RPC返却値の形式を検証。bearerはRPCへ送らず、署名済みsession_idのみサーバー内で渡す。競合時はnull、拒否・異常応答では失敗として扱う。`api/_lib/ai/owner-bible-review-state-offline.js` がtokenをrepositoryへ非公開注入し、既存のサーバー側認可も維持。
- **サーバー接続**：新規 `api/_lib/ai/owner-bible-review-state-offline-wiring.js` は既存 `createOfflineOwnerSessionCheck` / `createOfflinePrivateSessionReader` と、署名・発行者等を検証すべき `serviceClient.auth.getClaims`、権限限定 `lookupOneSession`（存在booleanのみ）、trusted server clock、既存Owner workflowを合成接続。public `api/*.js` と `story-notes.html` はimportしない。default OFF。実 `lookupOneSession` とprivileged session observerは**未供給**。
- **合成検証**：初回revision0→1、2回目更新、競合、他作者・違う作品、旧revision、不正ID、欠落権限、署名不正、セッション失効（読取り中も含む）、RPCエラー、偽造receipt、ユーザー向けプレビュー・候補採否の分離、SQL権限・RLS・セッションロック・Migration非混入をテスト。環境を伴うSQL/RLS/本番接続の動作実証ではない。
- **継続的禁止と次工程**：本Draftをmainへ統合しない。Preview生成、実DB書込、Migration/repair、Staging/Production、実JWT、Secret変更、有料AI、Runner/Watchdog稼働、公開API有効化を行わない。Supabase Previewの既知migration divergenceはREAD ONLY。`auth.sessions`のservice_role参照権限とPostgres上の実CAS/RLS、実作者JWT、公開ルート・フラグ、Staging実動作の証拠は独立承認までNO-GO。正式Gate A〜Eは **0/5**。



## 2026-11-11 継続：作者「確認済み」状態のサーバー側CAS・Owner HTTP／Browser契約をオフライン一括実装（新Draft）

- **正本・対象**：main `9546af76e6b1100737c17966312440fd9077da69`（PR #2845統合済み）。MASTER blob `e2501f9ed0722964e76fd0a49bf200717850b81d` 不変。新規隔離branchから1 Draft PRのみ作成し、本番・Preview・Staging・DB・Secretは変更しない。
- **既存部品の再利用**：既存の作者作品カルテ `localReviewSummary` による同じ確認ポイントIDをサーバー側でも計算。既存 `createOwnerBibleReviewWorkflow` と同様に `auth.getUser(token)`、管理人ID allowlist、`novels(id,user_id)` の作品所有権再確認を利用した専用の未mount workflowを実装。`readOwnerPreview` はクライアント申告ではなく独立して作品所有権を確認するサーバー専用readerとして注入する。既存AI候補の `accepted/rejected` は作者の「確認済み」と意味が異なるため、`novelight_ai_review_decide` を転用しない。
- **作者体験の一括実装**：`GET`で `version:1,novelId,revision,reviewedIds` だけを取得し、本人／作品／現在の確認ポイントIDを照合して復元。`POST`は明示操作・現在のrevision・100件以下の妥当なIDを要求。保存前に認証再確認し、保存repositoryの原子的 `compareAndSwap` 契約へ引き渡す。旧revision不一致、同時書込負け、古い確認ポイント、別作者・別作品、権限失効では失敗を返し、保存成功と誤表示しない。確認済みはAI候補の採用や正式設定への転記ではない。
- **HTTP／Browserオフライン接続**：新規 `api/_lib/ai/owner-bible-review-state-offline-api.js`（公開API未mount・既定OFF）は明示フラグ2件と `enabled=true` を要求し、Same-Origin、Bearer、POST Origin・追加ヘッダ、JSON形式・上限を検査。`novelight-ai-bible-owner-review-state-offline-http.js` も未importの独立モジュールで、作者・トークン一致の前後確認、GET/POST、409競合検出を行う。既存 `OwnerStudio.attach` → `OwnerPanel.createOfflineReader` → `AuthorWorkspace.render` への任意注入を使い、架空作者の保存・再開を一連で検証。`story-notes.html` 等公開UIは変更なし。
- **未完成・未実証**：実保存テーブル／transactional RPC・DB/RLS、実 `auth.sessions` 有効性確認、実作者JWT、実HTTP route、Preview、Staging、本人試用、AI Providerは未接続。`readSnapshot` / `compareAndSwap` は将来の永続化driverの注入口のみ。同時CASの証明は合成メモリrepositoryであり、今回のコードだけで実データは保存されない。Productionの機能スイッチはOFF。正式Gate A〜Eは **0/5**。
- **残工程**：専用の原子的永続化repository＋DB/RLSを別途承認のうえ整備し、既存の実セッション検証・所有権RPCと結線してStaging実JWT／ブラウザ検証／Gate A〜Eへ進む。Supabase Previewの既知Migration分岐は **READ ONLY**、修復・再実行なし。新DraftのCI・CodeQL結果を実証正本とし、main統合は禁止。



## 2026-11-11 継続：作者チェックリストの再開契約と保存失敗時表示を一括オフライン接続（本Draftのみ）

- **起点**：main `1d3f3f3cae61cbe0e06682ff06e6aeed8f4ca882`（PR #2844統合済み）。MASTER blob `e2501f9ed0722964e76fd0a49bf200717850b81d` 不変。隔離ブランチで実装し、main/Production・Preview・Stagingは変更しない。
- **機能**：既存の確認ポイントへ安定したopaque UI IDを割り当て、作者の確認済みID・作品ID・revisionを検証する。元データが変化して古い確認ポイントが消えた場合、無関係な確認済みを転用しない。独立して認可される外部保存Reader/Writerを明示注入したときだけ保存・再開・CAS receiptの検証を行う。保存失敗・版競合・セッション変更時に保存成功や確認状態を偽表示しない。注入なしでは従来どおり「画面だけの確認済み（保存されません）」。
- **接続範囲**：既存AuthorWorkspace→OwnerPanel.createOfflineReader→OwnerStudio.attachの注入契約を再利用。studio側で毎回本人と同一セッションを確認し、作者画面・本番HTMLには注入しない。AI抽出候補の自動確定・本文変更はしない。既存章ナビ・owner preview・offline HTTP・認証基盤の作り直しなし。
- **未実装・未実証**：実保存repository、サーバーCAS書込、DB/RLS、実JWT/session capability、新owner review HTTP route、story-notes.html mount、実Staging browserは別途実装・承認が必要。本Draftは外部実接続・有料AI・Production変更なし。正式Gate A〜Eは0/5、Supabase Preview既知Migration不一致はREAD ONLY維持。
- **テスト**：snapshotの所有作品一致、ID安定性、古い項目除外、保存成功・失敗・revision競合、reload/dispose、別Owner切替、非永続モード回帰、機密を返さないことを合成fixtureで局所検証。CI/CodeQLは新Draft HEADの実際の結果を正本とする。


## 2026-11-11 継続：作者が章→話数→出典記録へ絞り込む操作をオフライン改善（本番未接続・新Draft）

- **正本**：main `2df08620f917de3935eeda21f287f00bc994f80b`（PR #2843は統合済み）、MASTER blob `e2501f9ed0722964e76fd0a49bf200717850b81d` 変更なし、main CI/CodeQL SUCCESS。Vercel Productionは既存 `600b8855682b5ab562f57d1c26b102d4d7fb6ded` READY、test-only最新mainのビルドは既存ignore stepにより意図的CANCELED。
- **機能ギャップと優先順位**：
  1. **P0 本Draftで改善**：既存作者作品カルテでは話数選択欄が章選択より先に出ており、章を選択しても全章の話数が残る。既存 `AuthorWorkspace.render` のみ調整し、章→当該章の出典話数だけ表示、章未設定にも対応、章変更で古い選択を解除、フォーカスとクリアでも選択肢を同期。未参照の話は追加しない。
  2. **P1 本Draftで改善**：出典別記録の「同じ見出しを検索」は残しつつ、検証済み章・話数が存在する記録には**出典話数限定のフォーカスボタン**を追加。同じ見出しの別話記録を混入させない。本文ページへの遷移や編集、保存はしない。
  3. **P2 次回の判断**：画面だけのレビュー確認は現在非永続。確認結果を保存・再開する作者体験は別の永続化契約と実Auth/DB/RLS承認が必要。未承認なので新しい保存/SQLを推測で作らない。
  4. **P3 公開直前の必須接続**：既存 `OwnerStudio`・`OwnerPanel`・owner-only GETと章情報HTTP offline readerは合成で連結済み。本番 `story-notes.html` の章情報Reader未mount、サーバー `lookupOneSession` 実capability欠如。実JWT・権限限定session lookup・RLS・作者HTTPルート・Staging確認と正式Gate A〜Eは未実証0/5。
- **安全/範囲**： `novelight-ai-bible-author-workspace.js` と関連表示テストのみのUI変更。既存UIや作品カルテGETは作り直さない。 `story-notes.html`、`OwnerStudio`、`OwnerPanel`、公開API、AI Runner/Watchdog、Workflow、Migration、Secretを変更しない。章情報は既存のサーバー認可済み投影だけを使用し、候補の確定・原稿読取・課金・外部通信は行わない。既定OFF・OFFLINE preflight only。
- **検証**：既存章の表示順、章ごとの話数候補、未設定章、出典別ショートカット、全解除、別章非表示、元データ不変を合成fixtureで確認。CI・CodeQLは本DraftのHEADを正本とする。Supabase Previewの既知Migration不一致はREAD ONLY。Preview生成、DB書込/修復、実JWT、Staging/Production、本番API有効化、main統合は承認なしに行わない。



## 2026-11-11 継続：作品カルテ実GET＋章情報GETの接続部品をオフライン完成（新Draft・本番未mount）

- **正本**：main `7c58b707270d1c7e1e29253e0fbc0c686dfb0563`（PR #2840統合済み）、MASTER blob `e2501f9ed0722964e76fd0a49bf200717850b81d`（不変）、mainのNOVELIGHT CI/CodeQL SUCCESS、Vercel Production同SHA READY。
- **サーバー側の残接続**：新規 `api/_lib/ai/owner-bible-outline-offline-wiring.js` は既存 `createOwnerNovelBiblePreviewHandler` から本人認証・作品所有者検証済みプレビューを**サーバー内だけで**取得するReaderを合成し、PR #2838の未mount `createOfflineOwnerBibleOutlineApiHandler` へ渡す。既存 `owner-bible-offline-navigation`、`owner-outline-internal-adapter`、`owner-session-evidence`、`owner-private-session-reader` をそのまま再利用。`serviceClient.auth.getClaims(token)` と、**独立してサーバー側で許可されるべき** `lookupOneSession` (exact session ID + actor IDのboolean attestation) を注入する。新しい認証基盤／AuthDBアクセス／SQLは追加していない。
- **作者HTTP境界**：新規 `novelight-ai-bible-owner-outline-offline-http.js` は必ず明示注入された `fetcher`＋`client.auth.getSession`＋`enabled=true` を要する任意のReader。固定Same Origin `GET /api/ai-owner-bible-outline?novel_id=...` を模擬環境のみで読取り、作品ID/返却列を検証し、途中で作者/トークンが変わればnullを返す。プレビューを作者が自己申告する権限grantには使わず、既存Studio/Panel/Workspaceの認可・表示を維持。本文や下書きタイトル・セッション内部情報を渡さない。
- **実装・安全境界**：新ファイルはそれぞれ `api/_lib` と**本番HTMLからimportされない独立ブラウザモジュール**。公開 `api/*.js`、`story-notes.html`、`OwnerStudio`、`OwnerPanel`、Workflow、Migrationは変更なし。サーバー `enabled=false` が初期値で、OFFLINE PREFLIGHT ONLY維持。本番API有効化・実JWT/DB/通信接続なし。作者向け実利用は未提供。
- **合成fixture検証**：既存preview handlerでの本人・所有権確認→ `getClaims` と `lookupOneSession`（合成）→作者RPC二重読取（合成）→サニタイズ済み章列をReaderのHTTPレスポンスとして受信→`OwnerStudio.attach`→既存の章・話UI→ログアウト/失効時旧データ消去までの一括オフライン導線を検証。初期無効、匿名/別作品、欠損能力、署名NG、セッション失効、異常レスポンス、トークン変更も検証。テスト結果は本DraftのCI/CodeQL証拠参照。
- **未接続／未実証**：実環境の権限限定 `auth.sessions` boolean observerは**未実装**（本ファクトリーには注入口のみ）。実Supabase `auth.getClaims` の署名/発行者/時刻/失効証拠、StagingのRLSやRPC、実JWT、作者HTTPルート、実ブラウザ表示、有料AIは一切確認していない。正式Gate A〜E **0/5**。実公開の別承認が必要。
- **Supabase Preview読み取り専用**：Staging-only `20261110080421`（SCOUT）、main-only `20261110172000`（作者閲覧維持）という既知のMigration不一致を記録するのみ。番号変更・history repair・Preview生成・DB変更なし。今回のDraft PRはmain統合禁止、Preview/Staging/Production/Secret/実JWT/有料AI/独立Watchdog操作禁止。



## 2026-11-11 継続：作品カルテ→章→話→非公開設定のオフライン作者操作を完成（新Draft、未統合）

- **最新正本**：main `b8a5f955eccefe1061132080c219af22abe814f3`（#2838統合済み）、MASTER blob `e2501f9ed0722964e76fd0a49bf200717850b81d`。mainのCI・CodeQL・Production Readiness SUCCESS、Vercel Production同SHA READY。今回の変更は隔離Draftのみ。
- **機能実装**：既存 `novelight-ai-bible-author-workspace.js` の作者専用・閲覧専用UIに、既存の許可済み `episodeById` と `OwnerOutline.project` を利用した**章セレクト**を追加。作者は章→話数を順に選び、その章/話が実際の出典である確定設定と未確定候補だけを、既存の人物・世界観・伏線・出来事等のカードとして探せる。章位置は創作内時系列と混同せず、参照のないメモは章で勝手に紐づけない。章未設定の話も明示的に選べる。章切替時に古い話数選択を解除し、全文検索／作者確定状態／カテゴリー等と併用可能。既存の一括フィルター解除や各フォーカス操作が章セレクトを解除する。
- **一連のオフライン動作検証**：`OwnerStudio.attach` → 既存の管理人プレビューGET模擬応答 → `readOutline` 注入 → PR #2838の `createOfflineOwnerBibleOutlineApiHandler` → 既存 `OwnerBibleNavigation`／作者限定RPC／セッション照合の模擬経路 → `OwnerPanel.createOfflineReader`／`AuthorWorkspace.render` → 章/話選択 → 非公開設定表示 → ログアウト消去を一つのテストで実証。すべて合成fixtureで、実Auth、実JWT、実DB、実RPC、外部通信、実課金はゼロ。追加で複数章、章未設定、別の章の情報非表示、リセット、元データ不変、欠損参照拒否も検証。
- **境界**：本番の `story-notes.html`／`OwnerStudio`／`OwnerPanel`／public `api/*.js`／Workflowは変更しない。本番画面は `readOutline` を注入しておらず新APIは未mount・既定404。作者向け実利用はまだ不可。秘密原稿・JWT・セッション情報は外部出力しない。
- **Supabase Preview（READのみ）**：Staging-only `20261110080421`（SCOUT）、local-only `20261110172000`（作者閲覧維持率）を維持。Migration repair/実行、Preview生成はしない。
- **必須残工程とNO-GO**：実環境のサーバー専用プレビュー取得、署名・セッション存在チェック、作者専用HTTPルート、Browser接続、Staging実証・最終品質の承認が必要。MASTER方針に従って次も機能完成を優先しつつ、承認前に実接続しない。正式Gate A〜Eは**0/5**。main統合、Preview、Staging/Production操作、DB書込、Migration、Secret、実JWT・実Auth/DB・有料AI・独立Watchdogは引き続き禁止。



## 2026-11-11 継続：作者専用章情報HTTP境界をオフライン接続（本番未接続）

- **基準**：main `4abbb30721ace3d7a74560e235d53d28b4273601`（PR #2837統合済み）、MASTER blob `e2501f9ed0722964e76fd0a49bf200717850b81d`。該当mainのNOVELIGHT CI/CodeQL SUCCESS、Vercel Production READY。今回の変更は別Draftのみ、main/Productionを更新しない。
- **作者向け機能**：既存 `OwnerStudio.attach` → `OwnerPanel.createOfflineReader` → `OwnerOutline.project` の表示経路は前PRでオフライン接続済み。今回、`api/_lib/ai/owner-bible-outline-offline-api.js` に**非公開・未mountのHTTP handler factory**を追加。`GET` + Same Origin + bearer形式 + 正数novel_idを検査し、サーバー専用の注入 `readOwnerPreview` で取得した正しい作品プレビューを既存 `createOfflineOwnerBibleNavigation` に引き渡す。内部では既存 `owner-outline-internal-adapter`／`owner-session-evidence`／`owner-private-session-reader` を再利用し、返却値は `novelId, aiGenerated:false, outlineRows` の章／話数表示列だけとする。非公開原稿本文、話タイトル、下書き状態、JWT、セッション情報は返さない。
- **実行境界**：既定の `enabled=false` と既存のプレビュー許可フラグ・個別の章フラグがそろわなければ404。public `api/*.js` と `story-notes.html` は新handlerをimportせず、Browserでの新しいoutline fetchもなし。Auth/DB接続、JWT検証機能やprivileged session queryの実実装、Staging資格は今回追加していない。注入が不足・失敗ならプレビューや章情報を出さない。これは**将来の専用APIに必要なオフラインHTTP契約完成**であり、本番接続完成／作者利用可能を意味しない。
- **テスト**：合成JWT相当の架空文字列・模擬Auth／owner／auth.sessions存在判定・既存RPC fixtureのみ。入力遮断、同一作品の章情報の投影、署名・セッション三点照合、RPC二重読取、途中失効・改変拒否、秘密文字列を返さないこと、既存作者画面が新API未接続であることを検証。実JWTやDB/APIリクエストは0。Node関連テスト、CI/CodeQLは新Draft HEAD結果を参照。
- **Supabase Preview（READのみ）**：リモート専有 `20261110080421`（`formal_scout_level_staging_2762_20261110`）とリポジトリ専有 `20261110172000`（`author_reader_retention_cross_visit`）が別機能として分岐。自動rename/repairやMigration実行をせず、差分とエラーを継続記録。
- **残る必須接続**：実環境では `readOwnerPreview` と、署名検証・限定privileged `auth.sessions` 存在確認のサーバー専用capabilityが未供給。これらを勝手に仮定してGOしない。次工程もMASTERの機能完成優先で既存部品の再利用を検討。Staging実JWT/DB/Preview/Secret/有料AI/Watchdogとmain統合は別途明示承認のみ。正式Gate A〜E **0/5**。



## 2026-11-11 作者向け章情報のオフライン表示接続（新Draft候補・実環境OFF）

- **正本**：最新main `148524993c0c96d0432cec1380cf2c01263b7cc3`、MASTER blob `e2501f9ed0722964e76fd0a49bf200717850b81d`。PR #2835・#2825はともに統合済み。Vercel Productionは同SHAでREADY、CI/CodeQL/Production ReadinessはSUCCESS。ただし本番の管理人プレビューフラグを有効にした事実や実JWT検証を意味しない。
- **ユーザー機能の既存経路**：`story-notes.html` が作者の作品・セッションを確認後、既存 `NovelightAiBibleOwnerStudio.attach` を起動し、管理人フラグがONの場合だけ `GET /api/ai-owner-novel-bible` の非公開設定を表示する。レビュー採否、下書きへの明示転記、同意と管理人試用の画面は既存部品を使用。一般作者向け公開・有料AI実行とは異なる。
- **不足・今回の最小実装**：章／話数を正規の順序で表示する既存 `NovelightAiBibleOwnerOutline.project` と `OwnerPanel.createOfflineReader` の読取契約が、作者Studioの呼び出し境界では未接続だった。Studioに**任意の外部注入 `readOutline`** を追加し、受け取る前後の現在セッション一致を確認して既存Readerへ渡す。**公開済みstory-notes側は `readOutline` を一切渡さない**ため、未承認のHTTP・RPC・Auth・DB・AI呼び出しを増やさない。偽の話順や作者判定は行わず、合成fixture上だけで既存の章表示UIを動かす。
- **オフライン試験**：読み取り依存の注入、章・話数の表示、途中ログアウト／主体変更、無効な入力と読取失敗の遮断を検証。開発中のテスト成功は将来のserver-owner-outline GETの実接続承認ではない。
- **Supabase Preview failure（READのみ）**：Stagingのremote 215版とmain local 215版の差は remote-only `20261110080421`（`formal_scout_level_staging_2762_20261110`）、local-only `20261110172000`（`author_reader_retention_cross_visit`）。**別機能のMigrationが分岐した状態**であり、番号だけ変更する処理は禁止。リモート適用状態・修復方針は未確定で、DB・Preview・Migration変更は個別承認までNO-GO。
- **次の境界**：Draft PRでのオフライン実装・CI/CodeQLのみ。main統合・Vercel Production自動デプロイは別途本番承認、Staging／Preview／実JWT／DB／Secret／有料AI／独立Watchdog実行はさらに別承認が必要。Gate A〜Eは**0/5**。これ以前のボード文中の「未統合」は履歴であって最新状態ではない。



## 2026-11-11 継続：#2835 main統合後の #2825 オフライン再同期（本番実行なし）

- **最新基準**：main `fd651701e8bc810db8523e629024d9bde23ca6be`（#2835 squash統合済み）、MASTER blob `e2501f9ed0722964e76fd0a49bf200717850b81d`（不変）。#2825 の同期前HEAD `f636bfa917fc024caddb6da84e395b44790ab6ec`。#2835の旧本番承認は消費済みで#2825に流用しない。mainとProductionはこの同期で更新しない。
- **競合と選択**：ローカル `origin/main` を既存Draft #2825の隔離worktreeへmergeし、競合は本ボードと `tests/ai-020705-candidate-runtime-contract-offline.test.mjs` のみ。新mainの制御コードはそのまま保持。候補SHAテストは #2825 側のAPI互換shimと制御Providerの**同一関数identity**を検証する仕様を維持し、認証・nonce・scopeの拒否条件を緩和しない。新mainの制御面独立テストは他の専用テストに残る。
- **#2835の確認済み結果**：main CI / CodeQL SUCCESS。Vercelの新main Productionデプロイは既存ignore commandにより意図的CANCELEDで、`novelight.jp` のREADYは旧Production SHA `95f9ddff7fb882ae4f3edaa89ef77ec79d52bcf3`。Productionで#2835の新コードが稼働したとみなさない。
- **Supabase READ ONLY**：GitHub連携のSupabase Preview checkはFAILURE（`Remote migration versions not found in local migrations directory.`）。Staging `wmlzjgvxgoyrovdhbqbg` から取得したremote 215版と新main `supabase/migrations` のlocal 215版を名前の先頭14桁で比較すると、remote専有 `20261110080421`、local専有 `20261110172000`。同番号ではなく、migrationの実体・適用状態や安全な同期方法は未確認。DB/Branch修復、Migration実行、Preview作成をしない。Staging Branch一覧の古い `MIGRATIONS_FAILED` と `ACTIVE_HEALTHY` は継続観測扱い。
- **残る境界**：#2825はDraftのオフライン再同期・回帰試験・GitHub CI/CodeQL確認のみ。新mainへの統合、Staging/Productionの変更、Secret・DB書込、実JWT、有料AI、独立Watchdog稼働は別途明示承認まで禁止。Gate A〜Eは **0/5**。AI工程②のオフライン実装進捗と実証完了を混同しない。



## 2026-11-10 継続：制御コード分離のオフライン実装（本Draft PR内／実環境OFF）

- **観測基準**：main 95f9ddff7fb882ae4f3edaa89ef77ec79d52bcf3、MASTER blob e2501f9ed0722964e76fd0a49bf200717850b81d、作業開始時PR #2825 HEAD 5f210513dc13c6fe73fa6b585819cf8080fc0531。新しいHEADはGitHub PRを優先。NLO resume BASELINE_MATCH、AUTHORIZATION NONE。
- **実装**：API側に残っていた一回限り有料Providerガードの実装を変更せずに既存 `.github/staging-ai-02-07-05` 制御フォルダへ移動。保護Runnerの2箇所のimportをローカル制御モジュールへ変更。API側は3 exportの互換shimとし、WeakMapとDB claimの実装は一箇所のみ。
- **検証**：既存のOwner/署名Watchdog/候補SHA/Runner/Provider試験を局所実行。追加した静的import閉包とAPI互換identityの試験が成功。GitHub CI/CodeQLは更新HEADの最新実行結果を参照。既存PASSの無関係な再実行禁止は維持。
- **次の作業**：この制御フォルダの候補SHA関連差分だけを独立審査できる小PRの範囲として整理する。現時点で別PR作成・main統合・保護Workflow live化はしない。実Controller/nonce、OWNER認証、Staging専用資格・Preview、実JWT/DB、有料Modelは未実証。Gate A〜E **0/5**、本番未公開。詳細は同PRの接続計画書§9。

## 2026-11-10 継続：制御面分離・Gate A〜C READ-ONLY判断（新しい実行権限なし）

- **基準**：main 95f9ddff7fb882ae4f3edaa89ef77ec79d52bcf3、MASTER blob e2501f9ed0722964e76fd0a49bf200717850b81d、Draft PR #2825 事前HEAD 96515f16b81f47e952e864e0162fc32115eb0b30。NLO resume BASELINE_MATCH、Runtime Gate start PASS（degraded）。コード/Workflow未変更、Gate A〜E 0/5。
- **設計判断**：既存mainの02-07-05 workflowはOFFLINE PREFLIGHT ONLY。候補SHA対応の権限契約はDraft PR内にあり、信頼済みmain上の実制御jobからは未使用。後段では制御面だけを審査した小PRで信頼済みmainへ分離配置する案を第一候補とするが、PR作成・main統合・実行接続はいずれも別承認。候補PRのNode/workflowをSecrets付きで直接動かさない。
- **Gate B READ**：旧Staging branch HEAD 0e4f3f594193d137d582fb693703ffdfe1d1cfd3。Vercel SSO Protectionは有効、対象旧branchおよび候補SHAのPreviewはそれぞれ0件。旧branch専用9キー中6名、未確認3名は SUPABASE_SECRET_KEY / SUPABASE_PUBLISHABLE_KEY / NOVELIGHT_STAGING_SUPABASE_PUBLISHABLE_KEY。共通Previewや他branchのキーを代用しない。値の復号/変更なし。
- **Supabase READ**：Staging ref wmlzjgvxgoyrovdhbqbg はbranch一覧に存在。古い branch status MIGRATIONS_FAILED と preview_project_status ACTIVE_HEALTHY が併記され、個別project GETはNotFound。一方、同refのmigration一覧READは成功し215件、one-shot claim版20261101060000あり。実DBの操作権限・稼働・接続分離はこれだけで保証されない。矛盾するAPI結果は実接続前に解消する。
- **Gate A/C未証明**：外部独立Watchdogの実kill/revoke/cleanup/zero census、保護jobのOWNER真正性・永続nonce、実JWTと原子claim、Provider利用資格と実費10円上限はいずれも未実証。既知の合成PASS・SQL6件・Cron停止・DO3件凍結は再実行/変更しない。
- **次の境界**：制御面の最小差分とProductionデプロイ影響を別承認前に審査。Staging branch/Preview/Secrets/Watchdog/JWT/DB/有料AIは対象SHAとscope別の明示承認までNO-GO。詳細は本Draft PR内の接続計画書§8。新HEADはPRを再取得して判断。

## 2026-11-10 継続：候補SHA方式を既存権限契約へオフライン整合（本PR内、実環境OFF）

- **最新基準**：main 95f9ddff7fb882ae4f3edaa89ef77ec79d52bcf3、MASTER blob e2501f9ed0722964e76fd0a49bf200717850b81d。NLO隔離コピーでorigin/mainを再取得後、resume=BASELINE_MATCH（AUTHORIZATION=NONE、CLOUD_MUTATIONS=0）。mainやStaging branchは変更しない。
- **変更箇所**：既存のOwner paid trial ledger、独立署名Watchdog/原子nonce、保護Runner、6種のread-only証明、one-shot Providerの候補SHA契約を整合。main基準は別フィールドに残し、候補SHA、専用Staging branch、Preview、OWNER承認コメント・Issue #294・run ID、合成対象、費用上限を同一試行に結び付ける。追加の監視基盤は作らない。
- **重要なDB契約**：原子claimの既存 p_main_sha 列へ「試験する候補SHA」を渡す（旧main方式は従来通りmain SHA）。DB schema・Migration・RLS変更なし。Owner台帳・Watchdog・Runnerは元のmainと候補を別々に照合する。
- **対象試験**：旧main限定契約43/43、新規候補限定契約5/5合格（隔離ローカル）。幅広い局所テストは依存未導入の1件以外合格、GitHub CI/CodeQLで最終判定する。新たな実JWT、Staging/Preview、Secret、外部Watchdog、課金、DB、Production操作はゼロ。
- **残る真の阻害要因**：信頼済み制御コードをmain側へ安全に配置する方法、Owner承認の実API真正性、独立した署名鍵・永続atomic nonce、実Watchdog kill/revoke/cleanup、Staging専用資格、実JWT/実DB/費用上限の証明。PR全体をmainへ先行統合せず、別途の対象限定承認で解決する。現行有料WorkflowはOFFLINE PREFLIGHT ONLY、Gate A〜Eは0/5。
- **詳細**：Draft PR #2825に含めた「Gate A〜C実環境接続・実証計画書」の§7。main未統合の文書であり、最新HEADはGitHub PRを優先。

## 2026-11-10 OWNER採用：候補SHA限定Staging先行方式（オフライン実装）

- **設計方針の承認のみ**：現行main `95f9ddff7fb882ae4f3edaa89ef77ec79d52bcf3` を本番基準SHAとして維持し、検証対象のPR候補SHAとは**別値**で照合する。OwnerはStaging先行の候補SHA方式を採用したが、**実環境・main統合・Preview生成・Secret・実JWT・有料AI等は承認していない**。
- **最小オフライン実装**：既存 `preview-precreation-readonly.mjs` に候補SHAの任意スコープと `inspect020705CandidateStagingOffline` を追加。mainの実SHA観測は変えず、Staging branchとPreview SHAは候補SHAに固定。OWNER/Issue #294/承認ID/run/モデル/10円上限・1回/停止計画を同じ候補に束縛。共通Preview資格情報と不一致はNO-GO。**実承認認証・独立停止・実Provider利用資格は常に未確認、実行許可はfalse**。
- **既存ライブ系はOFF**：保護Runner/OWNER paid ledger/署名Watchdogの現行 main SHA 固定と Workflow `OFFLINE PREFLIGHT ONLY` は**未変更**。候補SHAの実行に必要な台帳・署名・DB claim側の変更／実証は次の**一括レビュー**対象であり、今回は制約を外さない。Gate A〜Eは**0/5**。
- **詳細**：本Draft PR #2825内の実環境接続・実証計画書に、OWNER採用決定、具体的な候補SHA読取り契約、残る正式アダプター接続境界を追記。GitHub Actions結果はPR本文の当該HEADを参照。


## 2026-11-10 実環境接続の依存・実証手順を一括固定（コード再作成なし）

- 実証手順の詳細：このDraft PRに追加したGate A〜C実環境接続計画書（PR変更ファイル参照）。**承認不要の接続設計とREAD証拠の整理のみ**。新しいWatchdog/Runner/承認レイヤー・実LIVEアダプターを追加しない。
- このチャットで観測したmainは`95f9ddff7fb882ae4f3edaa89ef77ec79d52bcf3`、PR #2825は作業着手時`368914c919e3b057cba0b7dd9a17b39d865d9326`（Draft・未統合）。新しいHEADはPR本文と実行時GitHubから必ず再取得。Staging branchは当時mainより**43コミット古く**Preview作成は未実施。
- **工程②の実装側**：既存の作品カルテ一連の模擬操作およびGate A/B/Cオフライン連結は既存PR内で合格済み。実認証・実DB・外部AI・独立Watchdogを動かした証拠ではなく、Gate A〜Eは**0/5**。
- **A/B/Cの実接続に必要**：(A) Runnerとは独立したController/heartbeat・真正性・最小停止権限と独立zero census、(B) Production非共有のStaging秘密値とSSO保護のexact SHA Preview、(C) Protected Workflow、合成Auth/JWT、Owner一回限り承認・実原子DB claim、料金/同意とcleanup。全てに費用・資格・期限を固定。
- **重要なSHA循環依存**：既存Runnerの`trustedRef=refs/heads/main`と`Preview SHA == main SHA`を守ると、未統合PRの新コードをStaging先行検証する前にmain/Productionへ入れる必要が生じる。**候補SHA限定Staging実証方式をOWNERが先に選択し、正式な別PR/承認で検証契約を変更することを推奨。勝手なSHA条件緩和やmain統合はしない。**
- **2026-11-10公式Provider参考**：`gpt-5.6-luna`の公開モデル資料と標準料金は確認できた。ただしアカウントの利用資格・為替・実請求・上限10円以内は未実証。ユーザーの課金承認前に再確認する。
- 今回は**既存PASSの再実行不要**。文書のみの変更なら、無関係の実JWT・Staging・ブラウザ試験を起動しない。新たな承認要求は、候補SHA設計のOWNER判断と実環境・費用・停止権限・回数の確定後に限定する。



## 2026-11-10 オフラインでのGate A〜C統合（管理人承認前）

- **最新確認**：main `95f9ddff7fb882ae4f3edaa89ef77ec79d52bcf3`。PR #2825のHEADは作業着手時`14b9a0773a042f833e2d3d4f830eacf8a0e6f329`（Draft）。直近main追加差分はAnalytics CSSのみでGate A〜Cの検査コードとの競合なし。Staging `staging/ai-02-07-05-gatebc-20261105` はmainより**43コミット古い**。PRへのmain同期やStagingブランチの変更は禁止のまま。
- **実装**：既存`protected-runner-offline-drill.mjs`に`inspect020705CombinedGateABCOffline`を追加。既存のPreview事前確認、独立Supervisor観測、保護Runnerの6証拠を**同じmain SHA・Staging ref・Preview・管理人・作品・承認コメント・run ID**で整合させる。既知のブランチ不一致・共通PreviewのSecret未分離があれば後段の観測コールバックを呼ばず`PREVIEW_PRECONDITIONS_NO_GO`。スコープ混同・不正観測では機密を伏せた一律拒否。既存のSupervisorやRunnerは再実装していない。
- **新規対象試験**：A〜Cの合成証拠整合、旧SHA、共通Previewキー、Owner/Previewスコープ混同、観測例外でのfail-closedを**5/5 PASS**。オフライン・純粋な合成入力で、ネットワーク/Watchdog起動/DB/Secret/外部Modelアクセスなし。既存の有効な合格試験を無意味に再実行しない。
- **正確な完了区別**：これは**オフラインの照合処理が動作する状態**であり、独立Watchdogの実配備・revoke/cleanup、認証済み観測源、Vercel Previewの資格分離、実JWT、保護された実行Workflow、原子claim、10円以内の有料AI1回は**すべて未実証**。単体検査に合格しても`authorizesExecution`/`authorizesMutation`/`authorizesPaidCall`は全てfalse。正式Gate A〜Eは**0/5**。
- **残件と承認順**：①既存Watchdogに外部資格情報・独立死活監視・停止/清掃/zero censusを結線し費用/最小権限を確証、②Productionと共有しない専用Staging資格・最新SHA整合とPreview保護を確証、③承認済みのone-shot実Runner経路へ実JWT/claim/Provider/停止を結線して単発実証。この3点は環境・SHA・費用・回数・停止条件が確定するまで**外部操作承認を要求しない**。main統合・Preview作成・環境変数変更・DB書込・有料AIは現在禁止。



## 2026-11-10 最新main・Draft PR #2825 事前確認（Feature First）

- **監査基準（読み取り専用）**：main `b826679b35862580d8097d7ddf95be3243500237`、MASTER blob `e2501f9ed0722964e76fd0a49bf200717850b81d`、Draft PR #2825 HEAD `bbd639ba55a1862e49d4f536fccb0876f795062b`。PRはDraft・未統合（main/Productionへのコード反映ではない）。ボードの新fingerprintはmainの**観測値**であり、PRをmergeしてよい承認ではない。
- **工程②のコード側**：PR #2825では作品カルテの本文・候補・出典・作者レビュー・創作ノートへの**作者が選択して転記／既存保存RPCで再読込**までオフライン結線済み。2026-11-10 HEADの既存CI・CodeQLはPASS。作者が保存前に候補を再読込する経路も実装済み。**実JWT・外部モデル・実DB保存は未検証**であり、正式Gate A～Eは0/5を維持。
- **main進行の確認**：監査開始時は `a6a921fffe276252c5b93f4d2ef097a61efe12d0`。作業中に `b826679b35862580d8097d7ddf95be3243500237` へ1 commit前進し、差分はAnalytics UI/DB migration関連8ファイルのみ。AI工程②の監査対象アダプター・MASTER・AGENTSには変更なし。PR #2825のbaseは旧main `a6a921fffe276252c5b93f4d2ef097a61efe12d0` のままで、無断でPR branchへのmain syncやmain統合は行わない。
- **Gate A（外部独立実行の不足）**：read-only `detached-supervisor-offline-drill.mjs`と既存署名・終端・cleanup契約は実外部コントローラの実行/停止権限を持たない。現時点で実独立host/heartbeat、最小権限トークンと期限・費用上限、Runner死亡の独立確認、Staging限定stop/revoke/cleanup、他権限によるzero censusが不足。2026-11-05のA2-P2三件／SQL6件PASS・A2-P3 Cron停止PASSは**再実行禁止**。過去のDO残存3件は承認がないため**そのまま維持**。A2専用権限・課金条件未確認のままWorker/DOを配備・削除しない。
- **Gate B（現時点の阻害要因）**：`staging/ai-02-07-05-gatebc-20261105` HEAD `0e4f3f594193d137d582fb693703ffdfe1d1cfd3`、最新mainより**42コミット古い**。このブランチの最新SHAと一致する新Previewは未存在（当日対象ブランチ一覧0件）。Vercel設定名は当該ブランチ専用6種＋共通Preview3種＝計9種だが、共通 `SUPABASE_SECRET_KEY`／`SUPABASE_PUBLISHABLE_KEY`／`NOVELIGHT_STAGING_SUPABASE_PUBLISHABLE_KEY` の**Staging専用接続を非機密メタデータだけで証明できない**。9名揃うことと分離済みは別。値の復号・転記・変更は未実施。新たな`inspect020705PreviewPrecreation`オフライン判定は、旧ブランチSHA不一致・共通資格キー未証明を個別に返すが、**Preview作成は許可しない**。
- **Gate C（現時点の阻害要因）**：既存 `.github/workflows/ai-020705-owner-staging-paid-trial.yml`は**OFFLINE PREFLIGHT ONLY**。既存`protected-stage-executor.mjs`はライブのJWT/Provider/Claim/Stopアダプター注入を必要とし、Workflowからは接続されていない。保護runnerの真正性、Staging限定実JWT・合成同意、実原子one-shot claim/消費墓標、OpenAIの実利用資格・円換算最新価格・**10円以内**・一回限り・停止・独立censusは本番同等の実証なし。2026-11-10のStagingの固定read-only SELECTではAI OFF、4予算0、対象AI関連行0、claimテーブルRLS ON・service_role限定EXECUTEを観測。**あくまで当時のスナップショット**であり実試行直前に再確認要。
- **重要なSHA依存**：現行の保護Runner／Gate Bの検証は、対象Preview SHAと**承認対象main SHAの厳密一致**を要求する。未統合PR #2825のHEADを、mainと同一と扱うことはできない。新Staging branchの更新、main統合、Preview、Secret操作のどれも今の依頼では許可されていない。実行環境の承認前に、**PR統合後のSHAを基準にした本番影響の範囲**を別途特定するか、別PRで正式に検証された一回限りのSHA設計を承認してもらう必要がある。勝手に緩和しない。
- **次の一括承認前準備**：1）Aの外部停止資格とWorkers/DO費用・稼働選択、2）Bの専用ブランチ/commit・Preview保護・共通SecretsがProductionに到達しないことの非機密証跡、3）Cのprotected Workflow・実JWT・claim・provider資格/価格上限・独立停止/清掃の接続先を**一枚のpreflight台帳**にまとめる。すべて確定するまで個別の外部変更ボタンを出さない。既存PASS再試験、新Watchdog/Runner増設、全体の制約緩和はしない。
- **このPRでの修正範囲**：既存preview/read-only、detached supervisor、protected runnerの計3アダプターに、**未接続依存と環境メタデータ不足が判定できるread-onlyフィールドのみ**追加。対象テストの拡張と本ボード更新までで、Workflow・DB・Secrets・Vercel・Cloudflare・既存の停止/実行ロジックに変更は加えない。PRのHEAD更新後は、ここに記載した以前のHEADを**監査基点**として残し、最新HEADとPR本文の結果を優先する。



## 0. 最初に結論を確認する

- **10項目のうち工程②「作品カルテ／Novel Bible」の作業中**。①の共通AI基盤は既に実装が進んでいる。
- 「工程②が20～30％」は根拠となる工数計測がない以前の推測。**確定した進捗率として使わない。**
- 正式完了ゲート **A～Eのうち、現時点の完了判定は0/5**。これは工数進捗0%を意味しない。実装済みコード・単体試験は別軸で進んでいる。
- **Aの合成試験部分がPASSでもGate A全体はNO-GO**。B/Cの安全な準備を並行して進めてよいが、Gate A未完を隠してB/C/Dのクラウド操作を実行しない。

## 1. 一覧：工程②の実際の完了条件

| 区分 | 実証の現在地 | 次に必要なこと |
|---|---|---|
| A：独立Watchdog | A2-P2合成3シナリオ＋SQL6件PASS、A2-P3 Cron停止PASS。A2 DO3件が残存。独立Watchdogによる本当のRunner死亡・stop/revoke/cleanup/zero census未実証 | A2残存DOの観測・後片付けは保留。最小権限/費用の解決後に別承認。実Watchdog本体の設計と実証を進める |
| B：Staging新Preview | 旧02-07-04のStaging検証済み証拠がある。02-07-05の**新しい**Previewは未実施 | 新main SHA・branch・Vercel保護・ENV対象・Production分離を一括読み取り。Preview作成は別「ステージング承認」 |
| C：保護Runner | offlineの安全部品・workflow候補は存在。実資格・実Runner・新Previewとの接続未実証 | 合成同意/価格/原子的one-shot、資格スコープ、実装差分と検証を一括棚卸し。コードPR/実JWT/書込は各承認ゲートに従う |
| D：合成1回有料AI試験 | 未実施 | A/B/Cの実証後に、モデル/費用/対象/停止/cleanupを固定して別承認。既定は0試行、再試行なし |
| E：品質・工程②判定 | 未実施 | 誤読/根拠/同意/原価/プライバシーを評価し、管理人試用・一般公開はさらに別承認 |

正式な判定基準：`docs/NOVELIGHT-AI-PHASE2-CLOSEOUT-GATES.md`、`docs/NOVELIGHT-MASTER.md`、`AGENTS.md`。

## 2. Gate Aで「済んだ」こと／やり直してはいけないこと

- A2-P2 Run `a2p2r3-20261105-0100` はhealthy/missing/cancel全3シナリオの終端と**SQL 6件の実測**が既存証拠でPASS。入力・SHAが同じなら**SQL SELECT・Cron発火・合成DO作成・観測試験を最初からやり直さない**。
- A2-P3の旧Cron停止は `PUT []` 1回で完了、Cloudflare NLO GETで0件確認済み。**Cronを再登録しない。**
- A2 Namespace `64e7cafa1b70474a9a82836cd803a572` に3件のDO、全3件hasStoredData=true（完全ページング済み）。Namespace保存総量は過去実測72KiB。DOごとの容量と現在のpending Alarmは未検証。
- A1 Watchdog Worker `novelight-ai-gatea-watchdog` とA2 Worker `novelight-ai-gatea-a2-synthetic-p0-20261103` は別Namespace。実Watchdogの自律kill/zero census能力は未実証。
- ローカル限定のA2 read-only観測コードは11ファイル、offline test 13/13 PASS、Wrangler offline dry-run 2/2 PASS。**実Cloudflare deploy 0回・DO RPC 0回**。
- 最新の観測実行承認は、**A2限定の最小権限資格が確証できず、確定費用条件も不足したのでクラウド変更前にSAFE STOP**。既存のWrangler OAuthはA2以外にも書込み可能。過去の承認を再使用しない。
- A2 DO cleanup/deleted tombstoneは未実行・未承認。データ消去は不可逆、別承認。
- 既存Workers Free/支払い方法未登録は表示確認できたが、請求額0の証拠ではない（Billing APIは403）。
- **Gate A全体 NO-GO**。合成P2 PASSやローカル候補コンパイルPASSを独立Watchdog完成と称しない。

主要な既存証拠（接続PCの未コミット・ローカルファイル名。GitHub正式文書として扱わない。他環境で読めなければUNVERIFIEDと明記し、元の試験を勝手に再実行しない）：
`LOCAL_ONLY:gatea-a2-p2-v8-r3-final-readonly-audit-20261105.md`、
`LOCAL_ONLY:gatea-a2-p3-v8-r3-cron-stop-executed-20261105.md`、
`LOCAL_ONLY:gatea-a2-p4-formal-audit-20261105.md`、
`LOCAL_ONLY:gatea-a2-p3-v8r3-readonly-observer-preapproval-20261105.md`、
`LOCAL_ONLY:gatea-a2-p3-v8r3-observation-live-preflight-safe-stop-20261105.md`。

## 3. 次の作業優先順位（単発の後片付けに没頭しない）

1. **BとCのread-only設計・実装・offlineテストをまとめて前進させる。** 最初に依存関係を洗い出し、いま安全に実施できる内容を一括実行。前のPASSを繰り返さず、必要なファイルだけ対象にする。ProductionやStagingを無断変更しない。
2. **Aの本体＝独立Watchdog実稼働の未実証事項を一括で潰す計画**をB/C準備と並行させる。A2の過去合成DO3件の「後片付け」は安全に凍結・台帳管理し、工程②全体をそれだけで永久に止めない。
3. **権限・料金・安全境界は作業の最後ではなく最初に一括確認**する。実作業時にしか分からない項目と必要な別承認を先に列挙して、不要な「承認→別の権限不足→承認」の反復を防ぐ。
4. D/Eの外部操作はA/B/Cの成立前に実行しない。ただしD/Eで必要な品質基準・安全なモックの準備は並列化できる。

「次へ」「続けて」しか意味しない承認要求を増やさない。安全な現在の依頼範囲の作業はまとめて進める。**新しい外部state変更・費用・Secrets・削除・本番反映ではMASTERの対象限定承認を必ず適用**する。

## 4. 進捗報告の形式を固定

新しいチャットでも次の5点だけ先に報告する。

1. **現在の目標**：10項目中②のどのゲート／完成条件か。
2. **完了済みで再実行しない証拠**：対象Run・環境・SHA・証拠の場所を簡潔に。
3. **阻害要因**：本当に安全ゲートで止まる理由と、別の安全な並行作業。
4. **今回進めた成果**：コード、証拠、テスト、実環境の4層を区別。
5. **次の作業**：ユーザーの新意思決定が必要なら1件にまとめ、不要なら自動続行。

パーセントは実工数/Story points等の分母と完了基準がある場合のみ使う。合成テストや「ファイルを書いた」を工程全体の完成率へ換算しない。

## 5. 別チャットの再開手順

NLO優先で **`npm run nlo:ai:resume`** を実行し、その結果を読む。コマンドはread-onlyで、最新のGit状態・MASTER blobと本ボードの基準値が一致しない場合は`STALE`を表示する。STALEなら最新main/Master/証拠を読み直してこのボードを直すまで古い状態から操作しない。Secretはコマンドに渡さない。

新チャットでは「**NOVELIGHT工程②を再開。最初に `npm run nlo:ai:resume` と最新mainを確認して、既存のPASSを再実行せずB/Cを並行して進めて**」の一文で再開できる。ChatGPT自体が新チャットで自動的にローカルリポジトリを読むことは保証されないため、起動指示を使う。

このファイルは**情報と次の計画**であり、MASTERやAGENTSの権限・費用・一回限りの実行ゲートを変更しない。外部共有には適切なPRとOWNER承認が必要。
