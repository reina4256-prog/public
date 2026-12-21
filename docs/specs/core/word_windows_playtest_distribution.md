# Windows友人・兄弟向け試遊版の接続と配布

調査日：2026-12-21（日本時間）。現物基準HEAD：9cd57974e918d7d3d9edcb28718c0f6d281a0004。

## 現在の実装仕様

### 無料構成の成立検証への同意と実アカウント確認（2026-12-21）

本人が「この条件を満たす試遊運用を前提に、無料API＋Cloudflare無料枠の成立検証へ進めてよい」と回答。全員18歳以上・日本国内、個人情報等を送らない無料APIのデータ条件を満たす運用での検証を承認。以下の「データ条件／新ホスト未合意」はこの検証範囲で解消し、課金・購入・本番公開や試遊者本人の説明／了承を省略する許可にはしない。

提供者のChrome個人profileからAI Studioの実画面を読取。既存のDefault Gemini Projectは「無料枠」、既存の音声用ai-pet-gameはTier 1。無料projectで「すべてのモデル」を表示し、次を確認した。認証情報・鍵本文は取得していない。

| 無料projectのモデル | RPM | TPM | RPD | 確認の限界 |
| --- | --- | --- | --- | --- |
| Gemini 3.8 Flash | 5 | 250,000 | 20 | 会話候補。実API呼出・裁定品質は未確認 |
| Gemini 3.8 Flash TTS | 3 | 10,000 | 10 | 実生成／作成声アクセスは未確認 |
| Gemini 3.8 Flash Lite TTS | 3 | 10,000 | 10 | fallback成立・声の連続性は未確認 |

これは提供者projectの画面上限で、試遊者ごとの割当や現在残数・将来の供給保証ではない。画面は過去28日間の最大使用量と比較する表示であり、Tier 1側の106/100等を今日の使用量や現在超過と断定しない。無料projectでもAPIによる認証・利用成功はまだ検証していない。

現行native_voice_routingの6100ms間隔はTier 1の10RPM向けで、無料3RPMへそのまま接続できない。無料向け中継には全試遊者をまとめた送信間隔（単一モデルなら少なくとも約20秒、TPMによってさらに制限）と回数予約が必要。1回の通常会話＋その声で各1要求、対面三発話は会話3・TTS3。例えば一人5会話＋対面1回は各8要求、二人なら各16要求で主TTS10RPDを超える。二人各10会話＋対面1回は各26要求で会話20RPDと、二TTS合計の理論上限20を超える。Flash/Liteの合算はfallbackと実アクセスが成立した場合だけの上限で、20回利用を保証しない。声作成・試聴・再開等はさらに消費する。ゲームの枠・人物別声を削って解決しない。

Cloudflareへ本人がサインイン後、実DashboardのWorkers plansでFree／$0／Current planを確認。10万要求/日・CPU 10ms/要求、D1計5GB／10DB・読500万行/日／書10万行/日の表示を確認した。D1 Usageは作成前0DB／0行／0B、各上限がHard limitと表示。新たな課金設定／有料プラン変更は行っていない。[D1料金の公式説明](https://developers.cloudflare.com/d1/platform/pricing/)でもFree超過時はエラーで停止すると確認。既存connectorはなく、無関係なpluginも追加していない。

### 実Cloudflare D1の限定検証（2026-12-21）

無料枠に検証専用の`word-playtest-feasibility`を1DB作成。配置は日本からの自動近接配置で、日本国内保存を保証する指定ではない。公開Worker・route・API token・外部向け接続先は作成していない。AI recommendationsはOFFのまま。個人資料・save・鍵を入れず、Dashboard Consoleから次の小さな合成台帳だけを操作した。

```sql
CREATE TABLE feasibility_requests (
  tenant TEXT NOT NULL, request_id TEXT NOT NULL,
  state TEXT NOT NULL, result TEXT,
  PRIMARY KEY (tenant, request_id)
);
INSERT INTO feasibility_requests VALUES
  ('synthetic-a','same-id','reserved','result-a'),
  ('synthetic-b','same-id','reserved','result-b');
INSERT INTO feasibility_requests VALUES
  ('synthetic-a','same-id','reserved','wrong')
  ON CONFLICT(tenant,request_id) DO NOTHING;
UPDATE feasibility_requests SET state='dispatched'
  WHERE tenant='synthetic-a' AND request_id='same-id' AND state='reserved'
  RETURNING tenant,state;
```

作成と2行INSERTは成功。重複INSERT＋SELECTを1送信にした際は結果行が表示されなかったため、SELECTを単独で実行し、a=result-a／b=result-bの2行を確認した。条件付きUPDATE初回はa／dispatchedの1行を返し、同一UPDATEを再送すると成功表示だけで結果表なし。ページを再読込した後の単独SELECTでも次の状態を実読した。遅延表示を成功と先取りせず、完了後の応答を確認した。

| tenant | request_id | state | result |
| --- | --- | --- | --- |
| synthetic-a | same-id | dispatched | result-a |
| synthetic-b | same-id | reserved | result-b |

これは実D1の逐次SQL・分離キー・永続保存の確認。DashboardのSQL時間は0.08〜0.33ms、往復は395〜572msだったが、Workers CPU実測ではない。HTTP同時利用・本番認証・batch rollback・最大音声chunk・実API／TTS・ゲーム保存を実Cloudflareで検証したものではない。検証DBはこの2行を保持し、本番DBとして流用しない。

AI Studioの「すべてのプロジェクト」キー一覧では当初Tier 1のai-pet-gameキー1件だけを確認。無料project用の既存キーは一覧に見つからず、未インポートprojectのキーまで不存在と断定しない。「APIキーを作成」入口は永続資格新設への明示承認が必要として自動承認レビューが一度拒否。その後、本人が今回のaction-time依頼へ「検証専用キーの作成を許可する」と回答したため、無料Default Gemini Projectを明示選択し、`word-playtest-feasibility`キー1個を作成。完了後の一覧で同project・無料枠表示を確認した。鍵本文をtool出力・ログへ出さず、コピー操作も未実施。既存Tier 1キー・課金設定は変更していない。

提供者用の非表示入力端末は通常権限／権限付きStart-Processでも操作可能なwindowを公開せず、Computer UseのGit CMD起動もtargetable windowなし。作成した未入力のPowerShell子3個は終了し、残数0を確認（初回Stop-ProcessはNullReference、Force後に指定IDの件数で確認）。その後本人が自分の端末で鍵を非表示入力し、**実会話APIは1試行・HTTP 400で拒否**。conversation.jsonのsourceSha256は初版工具a0a4dee64573e048a72697e5b473fc328aa2ceb707ab200087385562824040e5と一致、attempts:1／http_rejected／応答本文・音声非保存。受信した返答／生成成功は0件、実TTSは未試行。初版はエラー本文を読まず破棄するため、400の理由は失われており、鍵不正・課金条件・要求形式のどれとも断定しない。鍵本文を再取得せず、原reportを維持する。これは配布相手へ求める設定ではない。ブラウザー認証の抽出や鍵のチャット・一時ファイル転記で迂回しない。

### 検証工具の範囲

最新の本人`conversation-authenticated.json`は2026-12-21T02:07:27.835Z〜02:08:27.865Z、60030ms。新しいモデルGETはHTTP200、その後会話POSTのattempts:1／state:unknownで終了、POSTのHTTP結果・生成本文・interaction IDは取得記録なし。sourceSha256 b680a850e06ea53917969edd449a5b78605a2224462cbbdc64d03fd72896a264は前回24test保存と一致、report SHA256は5640476b179408e9a4cbaeb525d2d45f3d835ad5ad2ea25739469952a738f2f6。コードは60秒のAbortControllerを設定し、送信後の例外をunknownへまとめる。時間はその上限と整合するが、例外理由を保存しておらず通信障害との切分け・Google側生成完了／quota消費は未確定。会話成功にも確定失敗にも数えず、未完了として再送しない。提供者実キーAPI累計はPOST3回（旧400×2・今回unknown×1）／返答取得成功0、モデルGET3回（旧400・認証200・今回200）、TTS0。原5reportを保持。鍵の新設・失効・課金・追加の生成／TTS要求は行っていない。

認証成功記録key-check-ecaf1e5a-8a38-4a9c-ad50-e443daefd04c.jsonは02:01:04.387Z〜05.215Z／HTTP200／生成0、hash 4eca79d04154f323b6d4947740f2a7ce98bae683760d7e42ec1ca58500a8c49c。今回predecessorSha256と一致。鍵本文・形式は未取得。無料所属は既確認UIと本人指定による（APIで課金状態を検証したのではない）。旧入力の破損経路まで確定せず、既存認証成功を無効扱いにしない。

入力工具は従来、許可文字以外を黙って除去しており、端末のbracketed paste制御が届いた場合に200／201という数字が混入する不足があった。今回、分割された開始／終了markerを正しく処理し、引用符・空白等は黙って変換せずローカル検査で拒否、不明なescape制御も拒否するよう修正。これは合成端末入力で再現・修正した問題で、本人の過去入力で発生した証拠ではない。コピー対象の違い・失効等との切分けは残る。

本人は無料projectのAPIキーをコピーしてWindows入口でも同じローカル拒否と報告していた。工具に`[A-Za-z0-9_-]{20,512}`という根拠のない形式制約が残り、点や長い認可キーを送信前拒否する不備を確認した。旧commitを使う合成再現opaque-input-regression-H0zLPSは点入りの値を拒否／network0。前回の「Windows経由を確認」は短い不正値の拒否だけで、正常な不透明キーが通る検証が不足していた。旧拒否時はkey-check report0件、その後の修正工具で上記実GET200を確認した。本人のキー本文・実形式は取得しない。

[Google公式キー資料](https://aistudio.google.com/docs/api-key#api-keys)は標準キーと認可キーを認め、2026-05-28以降のAI Studio新設キーは認可キーと明記する。旧文字種・長さを提供者の仕様と見なさない。キーを不透明値として、全入口で同じローカル輸送検査だけ適用する：空・8192bytes超・空白／制御／非ASCII・引用符を拒否、可視ASCIIの点・プラス・スラッシュ・等号等と512超は非変換で許可。8192は工具のメモリ／header上限でありGoogle公式のキー最大長ではない。trim／prefix判定・復号・形式変換をせず、認証はGoogle応答で判定する。新reportから誤解を招くstandardKeyShapeを廃止、既存reportは非変更。

認証だけの入口は`powershell -NoProfile -File scripts/verification/check_free_api_key.ps1 -FreeProjectConfirmed`。独自の端末raw入力を避け、[Windows標準Read-Host -AsSecureString](https://learn.microsoft.com/en-us/powershell/module/microsoft.powershell.utility/read-host?view=powershell-5.1)で受け、専用子Nodeの非公開stdinへ改行なしで渡す。鍵は引数・環境変数・clipboard取得・file・ゲームrendererを通さない。BSTRを解放時にゼロ化し参照を破棄するが、管理メモリ全コピーの消去保証とはしない。認証だけなら子を20秒、明示した会話試行は65秒で停止し自動再送しない。実行policyは変更しない。本人が無料Default Gemini Project／word-playtest-feasibility行の**APIキーのコピー**から同じキーを入力する。新設は不要。専用checkKeyは固定モデル情報GETだけで、成功時も会話／音声生成はしない。明示実行ごとにkey-check-UUID.jsonへ限定結果を保存し、原生成台帳には触らない。認証成功はGoogle応答で判定し、旧形式booleanは新reportに記録しない。鍵本文・hashは保存しない。私有pipeでも空白・引用符等を変換せず、形式不正なら送信前に拒否する。本人のWindows標準入力から実GET200を確認済み。

実行済み・現在再実行不可の入口は`powershell -NoProfile -File scripts/verification/check_free_api_key.ps1 -FreeProjectConfirmed -Probe conversation-authenticated`。既定は引き続き認証GETだけで、明示した場合だけ固定会話へ進む。成功したkey-check report（HTTP200／生成0／無料project本人確認）を必須とし、そのhashを新conversation-authenticated.jsonへ記録。新しい入力値でもモデルGETを再確認し、拒否ならPOST0で停止、成功後に固定英語文／store:falseを最大1POST実行する。原3report・認証reportは変更しない。排他作成／dispatch前flushを継承し、二重起動・再実行・unknownからの再送は拒否。鍵は私有stdinだけで受け、生成本文／音声は非保存、返答形式・文字数・限定エラーだけ確認する。今回はunknownのまま固定し、実会話成功・実TTS・声継続は未確認。この新modeは試遊者向け手順ではない。

同じ要求を別mode名・別reportへ付け替えて再送しない。unknown-no-resend-LUhvcLでは原reportをコピーした隔離環境へ合成キー／mock fetchを与え、EEXIST拒否／mock呼出0／実network0／コピー不変を確認。原5reportを変更していない。要求はstore:falseでinteraction IDもなく、現reportから既存要求の結果照会は成立していない。[公式の保存仕様](https://aistudio.google.com/docs/interactions-overview#data-storage-retention)ではstore:falseとbackground実行は両立しない。保存を有効にしたbackground＋ID照会へ変更する場合は、プライバシー・保存範囲と再接続の設計を先に整理し、旧unknownの復元・生成取消を保証しない。無料構成成立・本番統合へ進んだとはしない。次の調査は送信せず、既存の限定情報とタイムアウト／回収設計の見直し。

先行診断：本人の`conversation-diagnostic`も1試行HTTP400、errorBodyState:parsed／messageHints:[]、既知status／reasonなし。初回と合わせて提供者キーの実会話POSTは2試行・返答成功0、TTS未試行。原診断report hashは8b7d2f96caf5db5d3932b65a3a5a010f6b50a434f2283f8a152fb19a31448f4c。両原reportを保持し再送・改変していない。

原因調査で、**実キーを使わない固定の無効文字列**をGoogle公式Interactionsへ2回送信した（生成成功目的ではない）。返却JSONは単一要素配列内のGoogle RPC errorで、旧分類器が配列を読めない不足を実確認。修正後はsingle_array／INVALID_ARGUMENT／API_KEY_INVALIDを抽出できた。これは合成無効キーの結果であり、本人の失われたエラー理由が同じだったとは断定しない。[公式API errors](https://aistudio.google.com/docs/api-errors)は別途error.codeのsnake_case形式も規定するため、両形式の既知列挙値だけを保持する。message／metadata／鍵は引き続き非保存。

先行実行済みの単独工具`--live conversation-envelope --free-project-confirmed`は、原conversation-diagnosticが1試行HTTP400の場合だけ別reportへ進む。同じ無料キーを非表示入力し、まず[モデル情報GET](https://aistudio.google.com/api-reference/models/get-model)で認証／モデルアクセスを確認する。GET拒否ならpreflight_rejected／生成attempts:0で停止。GET成功後だけ従来の固定会話POSTを最大1回行う。GET成功は課金状態やInteractions利用成功を保証しない。前reportを削除せず、timeout／unknownや成功からの再実行・自動再送／キー新設は行わない。プローブ自体の拒否後に課金有効化しない。 原reportが存在する現在はこのmodeを再実行せず、認証成功後専用modeも今回unknownのため再実行しない。

先行ネットワーク／入力工具の証拠は原位置を保持。最新はfree-api-authenticated-unit-10703b44ebb74129aee86404bbae076eで24pass／exit0、PowerShell構文error0。実Windows PowerShellの模擬Read-Host→同一wrapperコピー→実子Nodeへ、点・記号・512超の合成値と既定GET／明示modeを渡し、mock GET一回／生成0・秘密非出力を確認。別のmockで認証記録必須／新GET拒否後POST0／成功時一回POST・原report保持／再実行拒否を確認。実会話・TTS成功とはしない。依存検証の最終runはCURRENT。ゲーム／renderer／七言語／配布exeの検証へ昇格しない。本人の認証実GET200と、会話／声の未確認を区別する。

`scripts/verification/distribution_feasibility.js`はゲームから呼ばないローカル専用工具。Cloudflare公式Miniflare固定5.20261216.0／workerd1.20261216.1とローカルD1を使う。外部fetchは固定の合成providerへ差し替え、実キー・本人save・実会話・実声を読まない。fixtureのtenant headerは合成識別用であり、本番認証を実装したものではない。外部公開するentry／Wrangler設定／deployコマンドは作らない。

初回は旧形式constructorオプション拒否。現物の公式convertV4MiniflareOptionsへ合わせた後もWindows workerdがwrite EOF／version起動3221225781で失敗。直接importするVCRUNTIME140_1.dllの実ファイル不足を確認（api-ms-*はファイル不在だけで不足判定しない）。Microsoft公式vc_redist.x64.exe 14.52.37025.0の署名Validを確認し、実行／OS導入せずCAB展開したx64ランタイム3DLLを検証用workerdのbin内だけへ配置、workerd --versionはexit0へ改善した。元packageとDLL／取得物はGit・配布対象外のdocs/.local-history/distribution-runtime-20261221だけ。ゲームexeの依存検証へ転用しない。[Microsoftのローカル配置説明](https://learn.microsoft.com/en-us/cpp/windows/deployment-in-visual-cpp?view=msvc-170)、[公式取得先](https://learn.microsoft.com/en-us/cpp/windows/latest-supported-vc-redist?view=msvc-170)。

最終ローカルrun distribution-feasibility-mWDcUiは11check成功・実exit0、合成provider3要求／実モデル0／実TTS0。16同時重複→一dispatch、合成tenant分離と他人結果／異本文拒否、応答喪失とdispatch前停止のunknown保持、全体予算の原子的拒否、最大音声相当5760044bytesの6chunk保存／途中失敗rollback、runtime再起動後の非再生成とbytes完全一致を確認。波形／音声そのものは生成していない。工具source hashはsummaryへ記録して現物一致を確認。VALIDATIONの工具検証word-verification-aAIPpuは5check成功、監査test99＋工具test16＝115pass、fail／cancel／skip／todo0。ゲーム全回帰は今回対象外、reading:not_recordedは保持。Miniflare成功でも、公開Free枠の10ms CPU実測・無料API成功・本番認証／障害表示・クリーンWindows配布成功を意味しない。

再実行はプロジェクト本体のpackage.jsonを変更せず、検証専用prefixへMiniflare固定版を導入し、`node scripts/verification/distribution_feasibility.js`を実行する。既定の参照先は`docs/.local-history/distribution-runtime-20261221/node_modules/miniflare`。Windowsの不足DLLは上記の検証フォルダー内だけで扱い、OS／試遊者へ開発環境導入を要求しない。結果は毎回一意の`docs/.local-history/verification-runs/distribution-feasibility-*`に保存し、失敗runを上書きしない。実無料API試験はこの工具に組み込んでいない。

`scripts/verification/free_api_probe.js`は提供者だけが使う別工具。無料project確認後に`--live conversation --free-project-confirmed`で固定の英語接続文1回、adventurer／builder／dealerはそれぞれ既存のLeda／Charon／Koreによる固定日本語TTS1回を試す。既定では何も送信しない。鍵は対話端末の非表示入力だけで受け、引数／環境変数／ファイルから読まない。送信先はGoogleの固定Interactionsだけ、redirect拒否、store:false／previous interactionなし、会話max_output_tokens256。現行REST一次資料のApi-Revision 2026-05-20を明示する。ゲームへこの短い接続文の上限を適用しない。[公式REST例](https://aistudio.google.com/docs/text-generation)、[Interactions](https://aistudio.google.com/docs/interactions-overview)。

要求は種類ごとの排他ファイルを作成・flush後にdispatchedを永続化し、自動再試行／fallbackをしない。既存記録があれば再実行を拒否、timeout／通信・出力読取不明はunknownで保持。エラーは最大16KiBをメモリ内で解析し、既知status／reason列挙値と固定messageHints分類だけを記録するよう改修した。メッセージ本文・metadata・鍵・返答本文・音声は保存せず、分類は原因確定を意味しない。HTTP拒否後のエラー本文読取失敗も、既に得たhttp_rejectedをunknownへ変更しない。音声は既存validWavだけで形式確認し、再生しない。キーの属するproject／請求状態をAPI応答から検証できたとは報告しない。作成声の取得・作成や既存声の聴感／裁定品質は別に残る。

初回400に限る明示的な次の単独検証として`--live conversation-diagnostic --free-project-confirmed`を用意した。同じ公式要求形式で、旧conversation.jsonがattempts:1／http_rejected／HTTP400の場合だけ実行できる。新reportはconversation-diagnostic.jsonへ別保存し、原reportのhashを関連付ける。成功／dispatched／unknownからの再送や、診断の二重起動・再実行は拒否する。既存400記録を消さず、キーの新設も不要。本人の手元非表示入力が必要で、自動再送は実施していない。今回公式create-interactionでmax_output_tokens等を再照合したが、400だけから原因を推測して要求を変更しない。旧9件に固定診断情報保存／Unicode化した鍵echo・過大／壊れたエラー／診断条件と原report保持の模擬テストを追加し、12件pass。VALIDATIONのword-verification-86uvGBは6check／監査test99＋工具test16＝115pass、reviewRequiredなし。実TTS／七言語renderer・クリーンWindows配布の検証には昇格しない。

**無料構成の成立検証中。設定不要の中継、Native配布exe、公開先は未実装・未発行。** 旧版のbuild:demoを今回の配布物と呼ばない。

### 実コードで確認した個人PC構成

| 対象 | 現物と観測 | 配布への不足 |
| --- | --- | --- |
| 起動 | package.jsonのstart:word:native → scripts/experimental/native.js → native_electron.js。fast-trial時、環境指定がなければgemini-4-hydrogen-lowを子へ設定 | Node/npmと開発Electronによる起動。専用製品entryなし |
| 会話 | native_electronが通常／mentor／practice／resumeの4 responderを作成。gemini_reply.configurationが別のGemini開発profile内antigravity-homeを使用。OAuth本文はゲームで読まず、tokenファイルの存在を確認 | 提供者個人の認証を各PCへ複製したり、多人数へ中継する権利にはならない |
| CLI | antigravity_installがWindows x64 1.5.12の固定URLとSHA512を検査。gemini_replyがshellなしNDJSON、一terminal result、tool拒否、60秒、取消、useG1Credits:false | CLI binary／認証の導入は試遊者に求めない。headless対応は第三者への個人枠共有許可ではない |
| 音声 | native_electronがWORD_GEMINI_TTS_KEYを取得後削除、またはnative_voice_keyの専用pipeで復号。native_voice_credentialsはsafeStorage。native_voiceがx-goog-api-keyでInteractions／Voicesへ送信 | 鍵はmain専用でも、配布PCに提供者鍵を置けば今回要件を満たさない。復号profile／鍵は同梱不可 |
| 配役 | 本人11姿の選択／作成声、冒険家Leda、建築士Charon、dealer Kore。Flash TTS→既知日次429時のみLite。声registryとvoice preferencesは本人saveとは別 | 新プロジェクトから既存作成声IDへアクセスできるとは未確認。声を作り直して解決扱いにしない |
| 保存 | native_store.createCurrentProfilesのnative-storage-v1以下に複数save。beginを保存後に生成、検査後finishをbackup＋temp／flush／renameで保存。sessionのbusy／ticketで古い結果と操作を制御 | 同一開発profile内の本人切替と、ネットワーク越しの試遊者分離／永続的重複防止は別。現行busyを中継の排他として流用しない |
| 記録 | native_electronは私用playtestとsource archiveを常時作成。native_voiceは私用エラー本文をキー一致除去後に保存 | 配布版は独立entryで私用記録を無効化。既存資料を削除せず、配布先へ送らない |
| Windows build | package.mainはelectron_main.js。scripts/release/build_config.jsはscripts/experimentalを除外。release_profiles.demoはonline:false。win.targetはdir、署名処理なし | 現buildは旧版用。Native＋接続＋資産の許可一覧・専用profile・依存同梱・クリーンWindows検証が必要 |

この調査では認証ファイル本文・本人save／設定・個人ログ本文の追加収集をしていない。実画面tier／上限・Cloudflare Free以外の契約／残高は未照会。既存文書にあるTTS月1000円／前払い800円／自動補充OFFは過去の本人設定記録であり、今回アカウントで再検証していない。

### 公式一次資料による成立条件

- [Antigravity利用規約 第6項](https://antigravity.google/terms/)は個人entitlementの複数ユーザー間共有／pool／再販売を禁止する。一方で非改変runtimeのheadless等の対応interface利用を許す。この二つを混同せず、**個人CLI認証を友人・兄弟用バックエンドとして共有する案は不採用**。OAuthを直接APIに転用する案も不採用。個人PC向け既存経路の包括的な規約適合判定までは本調査で行っていない。
- [Antigravity plans](https://antigravity.google/docs/plans/)と[CLI credits](https://antigravity.google/docs/cli/credits/)の個人枠はプラン・容量・時間窓に依存し、useG1Credits OFFは超過クレジット利用の抑制。API枠や第三者提供の許可ではない。多人数の同時利用数を保証する根拠はない。
- [Gemini API追加規約](https://aistudio.google.com/docs/terms)はAPI Clientsのユーザー提供を条件付きで想定する。開発用途、18歳以上、利用可能地域等の条件があり、EEA／英国／スイス向け提供はPaid Services限定。**今回本人回答は全試遊者18歳以上・日本国内**。この回答で無料サービスのデータ条件への同意まで取得したとは扱わない。
- 同規約のUnpaid Servicesでは入出力が製品改善に使われ、人による確認もあり、機密・個人情報等を送らない条件がある。自由会話・呼び名・記憶抜粋を送る現ゲームとの適合、試遊前説明と本人／試遊者の了承が必要。無料なら無条件に現会話を送れるとはしない。Paidでは取扱いが異なるが、今回課金有効化はしない。
- [API料金表](https://aistudio.google.com/docs/pricing)では会話候補gemini-3.8-flash、および現行gemini-3.8-flash-tts／gemini-3.8-flash-lite-ttsにFree tierの入出力が掲載。CLI契約から独立する。無料掲載は、既存課金projectにある鍵の全要求が無料になる意味ではない。課金未有効projectで使える枠・Voices作成／既存声アクセス・Interactions機能を実確認するまで採用しない。会話モデル変更による人格・口調・カード裁定品質も未検証。
- [API rate limits](https://aistudio.google.com/docs/rate-limits)はRPM／TPM／RPDをprojectで共有し、キー別ではない。RPDはPacific日付更新、実上限はAI Studioで確認、容量の保証なし。人数分のキー作成で増枠せず、全4会話経路・TTS・声作成・提供者の既存利用を集計する。今回具体的な同時利用人数・回数の保証は不可。
- [APIキー保護](https://aistudio.google.com/docs/api-key#critical-security-rules)はクライアント埋込を避け、backend proxyを使うよう案内する。exe／asarの難読化は鍵保護にならない。
- [Voice design](https://aistudio.google.com/docs/voice-design)はprojectに保存するvoice IDとprojectあたり200声・TTLを説明。現物の作成声を新projectへ移せると仮定しない。無料枠の声作成可否・配役を含む実聴感は未確認。

## 確定している将来仕様

今回のユーザー指示による要件。以下は実装済みではない。

- Windowsで起動すれば遊べる配布物。試遊者にGoogleログイン、APIキー、CLI、開発環境を要求しない。インターネットは利用する。追加課金・契約・課金有効化・クレジット購入は行わない。
- 提供者のAPI鍵／OAuth tokenは提供者側だけ。exe／配布フォルダー／renderer／ログへ入れない。本人save／設定、元画像／現物ID／証拠／水筒の中身、全当時カード定義・枠・回数／容量予約・全保留・原子的保存とbackupを保持する。
- 試遊者別に会話・記憶・saveを分離し、同時利用・保存再開・古い結果で取り違えない。接続断、上限、timeout、再試行、二重送信を扱い、追加生成／追加音声／行動再演を防ぐ。通信状態を七言語でゲーム内表示する。
- 不特定多数に無制限利用させない。新サービス・費用・公開構成はレビュー後に本人判断。%SystemDrive%/は非操作。開発ログと認証を配布に混入させない。

## 構想段階の案

### レビュー用構成候補（サービス採用・公開は未合意）

`Windows Native専用exe/main → HTTPS中継（試遊者別認可・永続要求台帳・全体上限） → Gemini API（会話／TTS／声作成）`

ゲームの理解・世界・行動・保存検査は従来のmain／runtimeが所有し、中継の生成文だけで状態を確定しない。中継は任意URL／任意モデル／汎用promptを受け付けず、版付きの限定protocolだけを受け付ける。会話・mentor・practice・resumeの既存prompt／人格／口調・全文字枠・生成回数を維持してAPI adapterへ渡す。送信先変更の同意前に実データを送らない。

| 候補 | 費用・公開範囲 | 残る条件と判断 |
| --- | --- | --- |
| Gemini無料API＋Cloudflare Workers Free／D1 Free | 新外部サービス。公開HTTPS入口、生成API鍵はserver secret、試遊者別に認可。Workers Freeは10万要求/日・10ms CPU、D1 Freeは読500万行/日・書10万行/日・計5GB | 本人のサービス利用同意、規約／データ条件、無料project、実quota、CPU／応答音声保存・再起動耐性を検証。10msは外部待機時間ではなくCPU。無料枠だけで全機能を満たす保証はない |
| 提供者所有の常時PC＋限定HTTPS中継＋無料API | 新ホスト契約を避けられる可能性。ただし電力・既存回線・稼働停止の負担。外部公開する入口が必要 | 到達可能IP／TLS／ルーター・OS運用・アクセス制御が未調査。開発PC／個人profileをそのまま公開しない。トンネルを使えば別サービスの同意が必要 |
| 有料API／有料ホスト | データ条件・容量の選択肢が増える | 今回の費用条件外。購入／課金有効化は実施しない |

料金根拠：[Workers](https://developers.cloudflare.com/workers/platform/pricing/)、[D1](https://developers.cloudflare.com/d1/platform/pricing/)、[D1制限](https://developers.cloudflare.com/d1/platform/limits/)。D1の1行2MBに対し現行WAV上限は約5.76MB、JSON応答は8MiB。音声を一行へ格納する案は成立しない。分割保存／別の結果保存先を含む無料枠内設計と削除・保持期間は未決定。メモリだけの重複防止や、eventual consistencyのcacheだけで生成権を管理する案は採用しない。

### 実装時の通常設計方針（今回の調査提案、コード未実装）

1. **認可と利用制御**：提供者が試遊者別の期限・失効・総回数上限付き招待を配布物へ設定し、mainが自動で端末資格へ交換する案。提供者API鍵とは別の失効可能な限定資格であり、コピーされ得る前提で同時利用・全体上限をserver側で強制する。exe共通の万能鍵、IP／CORSだけの認証、試遊者によるtoken入力は使わない。招待ファイルも秘密としてログへ出さない。共有PCでは配布先ごとの独立userDataと資格を関連付ける。端末紛失・移行・再インストール時は提供者が再発行し、無制限な自動新規登録をしない。
2. **分離**：認証主体をserverが確定し、クライアント申告のtester IDだけでアクセスさせない。tenant／installation／save UUID／generation／turn／stage／speaker／action indexを区別する。saveと会話記憶は端末ごとに既存形式で保持、作成声registry／cache／台帳も試遊者を跨がせない。個人開発profileは参照しない。serverは別人の結果・声IDの読出と取消を拒否する。モデルのconversation ID共有やプロセスglobalの「最新返答」を使わない。
3. **永続要求台帳**：送信前にmainでrequest ID・payload照合値・当時revisionを原子的保存、serverもunique制約と取引で受付と利用枠を予約する。同一ID同一本文は状態／保存済み結果の取得だけ、同一ID異本文は拒否。全体のRPM／TPM／RPDと試遊者別予算、同一save同時一件を永続的に管理。長い台詞列／三発話も既存の段階数を増やさない。
4. **不確定な完了**：`reserved → dispatched → completed / failed / unknown / cancelled`を永続化してから外部へ送る。dispatch後のtimeout／断線／server停止で実生成済みか分からない要求はunknownとし、再POST・新IDで同じ生成を繰り返さない。結果照会だけ再試行し、得られなければ文字の未完了表示で止める。lease期限だけで再生成しない。providerが汎用の冪等キーを保証するとは未確認なので、成功保証と重複ゼロの両立を約束しない。確定した日次429による既存Flash→Lite一回だけは独立したattemptとして残し、dispatch不明では切り替えない。
5. **適用と音声**：検査後の結果・適用receiptを同じ原子的saveで確定し、その後ACK。再取得は同じreceiptなら再適用しない。load／描画／再接続を行動開始の根拠にしない。TTSは保存済み台詞と既存話者だけ、音声生成権・消費済み印を永続化し、再開で生成／再生しない。音声が失われた場合も勝手に作り直さず文字を残す。取消後は遅延結果を生成・適用・発声へ連鎖させない。
6. **障害と表示**：待機／接続断／制限と再開見込み／timeout不確定／保存失敗／復旧を区別し、自然なゲーム内の静的案内へ七訳を用意する。試遊者へログインやAPI設定を要求しない。GET照会の再試行は上限・間隔・取消付き、生成の自動再送とは分離。quotaは有料へ切り替えず、文字も生成できない場合は入力・saveを保全して停止する。原エラー本文、鍵、招待、個人promptを運用ログへ出さない。

### Windows配布と公開前検証の入口

- [Electron配布資料](https://www.electronjs.org/docs/latest/tutorial/application-distribution)に従いElectron runtimeを同梱すれば試遊者のNode導入は不要。単体exeだけでなく必要なresources／DLL／資産全体を配る。専用package.mainと明示許可一覧でNative entry／preload／renderer／必要資産を収録し、旧Steam依存の必要性も実entryから検査する。既存build設定の包括globを流用しない。
- 出力は作業ツリー・userData外の新規配布stageへ。鍵・OAuth home・.env・voice-setup／credential、本人save／backup、playtests／archive／verification／docs／Git／node_modules cacheを拒否。archive展開後も含め許可一覧・hashと秘密の非混入を検査する。asarを安全境界と見なさない。元画像は必要分をコピーし、原本や本人の現物参照を変更しない。
- [コード署名](https://www.electronjs.org/docs/latest/tutorial/code-signing)はWindowsの配布UXへ影響する。現設定では署名なし。署名・証明書・SmartScreenの実挙動は未検証で、警告ゼロ／クリックだけの起動を保証しない。署名サービスの購入やOS保護機能の無効化は行わない。
- VALIDATIONによりrelease／接続／保存変更時は全Node回帰・監査・工具・七言語チェック、配布候補は--full。関連renderer（本編／対面／カード／声・七言語二幅）、別一時profile、原子的backupと実window再開を確認する。
- 開発環境・個人認証・環境変数がないクリーンWindowsで新規起動→限定招待の自動認可→会話／全人物の声→save／終了／再開。二端末で同じturn IDを故意に用い、他人の記憶・結果・声・saveを取得できないことを検査する。
- server再起動／応答喪失／重複POST／異本文同ID／取消／期限切れ／失効／quota／429／5xx／DNS断／timeout／save失敗を注入し、provider呼出数・音声数・行動receiptの不増と画面案内を確認する。生成・音声はmock回数と実API試行を別集計。模擬WAVを実TTSと呼ばない。

## 未決定事項

1. 本人は無料APIデータ条件を満たす試遊運用での成立検証に同意。試遊者本人への説明・了承と実運用は未確認。条件を満たせない情報を送る許可ではない。
2. Cloudflare無料枠での成立検証に同意。提供者サインイン／実Freeプラン・D1作成と逐次SQL保存は確認済み。限定公開する構成・Workers CPU等の実測結果のレビューが残る。本番公開は未承認。
3. 課金未有効のAPI projectで必要モデル／TTS／声作成と既存声の継続が成立するか。既存有料枠・残高の再利用は無料扱いにしない。提供者の費用負担は追加の了承なしに増やさない。
4. 人数・一日の遊ぶ時間に対して共有無料枠が足りるか。全枠／回数を削って収めず、足りなければ回復待ちと配布時期調整、または別方式を相談する。

現時点では「追加課金なし＋試遊者設定不要」は**検証への同意あり・成立未確認**。個人CLI中継は成立しない。実無料枠は特にTTSが小さく、試遊人数・会話量との調整が必要。無音化・人物声の置換・モデル品質低下・固定台詞版を勝手な代替解としない。
