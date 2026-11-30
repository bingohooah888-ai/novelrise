# prepublish-check限定試験

既定OFF。一般Gate AはNO-GO。基準 `d1f21f4d67f40b4cb96b82aaa9bea34d68760c6f` の証拠は保持する。

- 新経路は運営所有作品5991・話8151の実JWT／署名済みsession／RLS所有者メタデータを再確認する。既存本文は取得しない。Provider入力はソース固定の架空本文のみで、既存prompt・validator・Router・描画・破棄を利用する。これを実作品本文の品質実証と数えない。
- `NOVELIGHT_AI_PREPUBLISH_TRIAL_APPROVED=true` とserver-only `NOVELIGHT_AI_PREPUBLISH_TRIAL_SCOPE`、専用Secret `NOVELIGHT_AI_PREPUBLISH_TRIAL_KEY` は承認後に対象Previewブランチだけへ設定する。共通AI停止4設定はfalseのまま。
- scopeは actorId、UUIDv4 operationId、候補sha、workId=5991、episodeId=8151、model=gpt-5.6-luna、capMicros=7000000、maxOutputTokens=4096、input/outputMicrosPerMillion、providerProjectId、providerPrerequisitesVerified=true、expiresAt（最大60分）。runtimeのSHA・branch・Previewホストを検証する。
- 料金係数の最低値110000000／528000000 microJPY/M tokensは、入力$0.25（cache-write込み）・出力$1.20、200円/USD、税10%、追加係数2から算出。36,000入力上限と4,096出力の最大予約は6,122,688 microJPY。入力のUTF-8 bytes+1,024は既存Routerの保守的上限であり、実モデルの計数適合は実行前に別途確定する。実契約・手数料を確認できなければ設定しない。
- READY・正しいSHA・Staging・保護・ブラウザ起動の後、SQLの衝突・既存権限・baselineを確認する。private-session proposalと本proposalだけが必要。通常prelimited runtime proposalを別途有効化する必要はない。
- 本SQLはscope=NULLで不活性。所有者が確認したscopeのみ、service-only `novelight_ai_trial_scope()` の固定JSONへ安全に設定する。DBキーは actor_id、work_id=5991、固定request_hash（actor+operationのSHA256）、cap_micros<=7000000、issued_at、expires_at。SQL/RPCに未検証の要求値からscopeを発行させない。
- 通常runtimeはSTOP／全予算0を保つ。専用reserve/claimだけが完全一致の1操作を原子的に認める。同じadvisory lockと既存台帳・永続unique indexを再利用し、別利用者・別機能・再実行・結果不明の並走を拒否する。正の予算／claimのStaging実証はまだ行っていない。
- 画面GETは読取のみ。選択が一致した利用者の明示ボタン操作1回でPOSTする。秘密・prompt・raw回答をブラウザに返さない。返すのは固定架空本文、validated候補、許可リストのusage/receiptだけ。
- Providerは固定project header、store:false、default tier、tools無し、非stream/background。store:falseは標準監視保持をなくさない。標準最大30日等の契約条件を確認する。fallback/retryはない。
- レシートは既存台帳のtrial_receiptへ許可フィールドのみ保存。HTTP request IDを本文読取より先に保存し、応答／worker不明時の照合に使う。JPY台帳額は保守的予約／精算額であり、請求書・実FX原価確定とは区別する。
- 終了時はまずSTOP.sqlで専用scope=NULLと通常STOP／予算0を確定し、専用資格失効、session失効、branch設定復元、Preview削除/API404を確認する。
- 台帳・receipt・冪等性記録が残ったらrollbackで消さない。停止したスキーマを保持し、照合対象を報告する。完全に空の場合だけROLLBACK_PROPOSALを適用できる。dispatch_claimed/indexは適用前のbaselineに従い、依存関係を確認して復元する。

CIは既存の使い捨てPostgreSQLで専用scopeの正常予約／claim・通常STOP・別作品・上限・重複・精算後再実行拒否を検証する。StagingやProviderへは接続しない。
