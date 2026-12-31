# Windows友人・兄弟向け試遊版の接続と配布

調査日：2026-12-21（日本時間）。現物基準HEAD：9cd57974e918d7d3d9edcb28718c0f6d281a0004。

## 現在の実装仕様

### Steam配布版の会話構成の裏側確認（2027-01-01）

本人依頼によりゲーム中の確認文言を追加せず、Steam Native起動時・window作成前に `native_ai_setup.prepare` で会話用CLIの固定SHA512／専用認証ファイル存在を確認する。CLIは再配布せず不足時だけ既存公式installerで各PCの専用runtimeへ取得する。既存本人認証の本文は読まず、ログイン不在はゲーム外の明示 `Setup-AI.cmd` で準備する。起動検査からAI／音声生成・自動ログイン・別provider／課金変更をしない。状態限定reportと失敗consoleはゲーム外に置く。固定取得先／版／ハッシュ・timeout／上限、5つの共通会話経路、配布と本人操作は[Steam README](../../../services/native-steam/README.md#開発用起動と配布folder)が操作説明を担う。

実機の本人報告はSteam起動成功まで。旧配布6d7IBZの原入力6／結果7は `missing`・返答なし、配布先のCLI実体欠落を確認した。修正後の実ログイン・実会話／カジノ入場・友人PC対戦は別途確認が必要。認証ファイルの存在は有効性／残数の証明ではない。Steam設定・鍵／利用権・配布公開と天気は今回保留。

本人PCで公式CLI取得／固定SHA512・専用認証file存在のreadyを確認した。資格本文の読取・login／モデル／声／game起動停止は行わない。Electron同梱も固定runtimeとlocale pakだけのallowlistにし、開発環境のdebug.log／任意fileを配布へcopyしない。本人の原ログは保持する。試遊済みfolderは私用ログを含み得るため、新規buildをZIPにして渡す。

### 無料APIのゲーム会話接続（2026-12-29、非公開実装）

本人の今回実装依頼でservices/native-browser/gemini.jsを追加。BROWSER_PROVIDER=gemini-free-apiの明示選択だけで固定Gemini 3.8 FlashのInteractions背景実行へ接続する。既定Pro／PC Native・検証工具は維持。旧unknownと成功済みprobeの再送なし。設定・正確なbuild／起動・GETのみ回収は[host README](../../../services/native-browser/README.md#無料apiを明示して使う設定)を参照。人物別会話／候補／裁定と通常世界・ルーム別保存は[カード正本](word_memory_card_game.md#native-shared-card-game)を参照する。

資格は無料Default Gemini Project所属を確認した運用者のserver secretだけ。音声用vault／WORD_GEMINI_TTS_KEY、有料ai-pet-gameは流用しない。確認flagはAPIによる課金状態／残数証明ではない。送信前の暗号化台帳、world／protocol／packet hash、ID永続化後GET、unknownの新規生成全停止、暗号化結果／原子的backupを実装。POST60秒間隔／Pacific日20回、GET20秒以上／最大120回／1日、1000件／4MiBで停止。課金有効化・model／provider fallback・自動POST再送なし。無料枠でゲーム全体が完走する保証ではない。

通常候補の明示「はい」とルームの同じ生成依頼の明示再確認で、同packetの結果だけを回収して検査し、別保存承認を待つ。host停止中のrecover.jsもGETのみで自動適用なし。一般会話／一手の遅延結果を古いrevisionへ適用しない。私用中間payloadは候補の永続保存または当該要求の世界保存・HTTP receipt成功で受取確認し、backup／tmp含め削除する。非同期の要求別ACK集合で別account／同時閲覧の成功を流用しない。未確認は受付から24時間を期限に稼働中30秒周期／アクセス／次起動で削除、重複抑止metadataは残す。停止中の物理削除時刻は保証しないため、外部の厳密な期限削除jobは別の未配備条件。D1／公開汎用中継・複数replicaへ昇格した実装ではない。

2026-12-29に[公式価格](https://aistudio.google.com/docs/pricing#gemini-3.8-flash)の無料対象、[API形式／無料1日保持](https://aistudio.google.com/docs/interactions-overview#data-storage-retention)、[背景実行](https://aistudio.google.com/docs/background-execution)のmodel対応とApi-Revision 2026-05-20、[project別制限](https://aistudio.google.com/docs/rate-limits)、[無料データ利用条件](https://aistudio.google.com/docs/terms#unpaid-services)を確認。下記に記録済みの実ゲーム文脈・保持への同意範囲で非公開実装し、再同意・実キー取得／実API送信・配備・課金変更は行わない。模擬・実サービス・実Safariは区別し、最新検証はCURRENT／NEXT先頭。下の監査節は実装前時点の記録。

<a id="free-api-credential-audit"></a>

### 無料API経路と資格保存の再確認（2026-12-29、読取監査）

本人は問い合わせを前提にしない無料APIのテストを希望し、AI Studioの無料Default Gemini Project／既存`word-playtest-feasibility`キーの画面を提示した。今回の依頼は既存検証経路と安全な保存先の確認。課金設定・キー新設／変更・実API送信・ゲーム起動は行っていない。

- `check_free_api_key.ps1 -FreeProjectConfirmed`は非表示入力→専用Node子processのstdin→固定モデルGETだけ。キーを保存せず、引数・環境変数・ゲーム画面・レポートに渡さない。成功しても生成しない。固定会話・背景生成・音声は別の明示modeであり、今回実行していない。
- 原レポートを限定fieldだけで再読取し、2026-12-21の認証GET200／生成0と、背景固定文create1回・GET4回／completed／期待13文字一致を確認。旧`conversation-authenticated`のunknownは維持し、原ファイルを消して再試行しない。成功済み背景テストも再実行不要。現在のキー有効性や無料残数を再確認したことにはしない。
- PCには既存の音声用`%APPDATA%/AIPetGame-WordLearning-LLMNative/native-voice-key.bin`がある（存在・サイズのみ確認、読取／復号なし）。`native_voice_credentials`のElectron safeStorageと`voice-setup` profile用であり、無料プロジェクトのキーかは不明。上書き・無料会話用への流用・外部サーバーへのコピーはしない。この保存／読込経路には独自文字種・512文字制限も残り、検証工具の不透明キー検査とは異なる。
- 検証工具はゲーム用adapterではない。ブラウザーhostの`cloud_main`は現在`createProFactory`を必須とし、会話用APIキーの設定／保護保存は未実装。`WORD_GEMINI_TTS_KEY`は任意の音声用で、会話APIへの切替設定ではない。外部配備では会話用資格を配備先のsecret管理へ別設定する設計が必要で、まだ配備先も保存先も確保していない。PCの資格は移さない。

検証は模擬工具テストと文書整合のみ。実サービスの過去成功、今回の模擬試験、未完の実ゲーム接続／外部配備／iPhone実機を分ける。今の確認にキーの再入力は不要。次は既存ゲームの人物別prompt／保存・承認／未知要求非再送を保つAPI adapterと要求台帳の接続範囲を調べる。

2026-12-21追加依頼：本人の声を作るゲーム内マイク収録を[音声正本](word_llm_native_system.md#own-voice-microphone)へ実装。iPhoneをWindowsマイク化する外部アプリと、ゲーム側の選択／録音を分ける。接続アプリの導入は本人の制作工程であり、通常の試遊開始に要求する設定ではない。実有料作成・本人音声送信・iPhone実機・方言音声・exeは未検証。マイク収録UIの実装は、有料APIの実行／課金設定変更や配布中継への録音送信の承認を意味しない。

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

同じ要求を別mode名・別reportへ付け替えて再送しない。unknown-no-resend-LUhvcLでは原reportをコピーした隔離環境へ合成キー／mock fetchを与え、EEXIST拒否／mock呼出0／実network0／コピー不変を確認。原5reportを変更していない。要求はstore:falseでinteraction IDもなく、現reportから既存要求の結果照会は成立していない。[公式の保存仕様](https://aistudio.google.com/docs/interactions-overview#data-storage-retention)ではstore:falseとbackground実行は両立しない。保存を有効にしたbackground＋ID照会へ変更する場合は、プライバシー・保存範囲と再接続の設計を先に整理し、旧unknownの復元・生成取消を保証しない。無料構成成立・本番統合へ進んだとはしない。今回、追加生成なしの診断改善と[回収方式レビュー](#結果回収方式のレビュー2026-12-21)をまとめた。背景APIの実行は保存変更への本人判断後の工程。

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

### 固定合成文の保存付き背景API検証（2026-12-21）

実無料APIの結果：初回02:42:10.896Z〜02:42:54.211Z、一回のcreateがHTTP200で受付IDを返し、私用台帳への保存後に同じIDへ3回GETして最後in_progress。本人がbackground-statusを別起動し、02:50:28.382Zの記録では累計createAttempts1／readAttempts4、HTTP200／completed、formatValid:true／13文字となった。追加createなしで同じ生成結果を回収し、固定期待返答CONNECTION_OKと一致した。最初の3GET後から完了までの実所要時間は不明で、後の照会時刻を生成所要時間としない。実TTS0。本番ゲーム接続・人数分の共有quota／動的文脈・人物声の成立を確認したものではない。検証は完了し、background-create／statusの再実行は不要。

私用reportの完了確認時SHA256は5882e551e6b7d4f01b7d9ef4633e7604fbfc0186cf3ef88a04ef448bd2b59fb1。先のin_progress確認時hash179056c284ce7ca5049b1faed2ff1b6a9a175ef2a2f6fc9fdf310a4bb4f224f4から同台帳がGET結果で更新された。source SHA256は73122d8fcc7a0c52588f751735090d14d439ba6a39815c06305b8e343a578475で現物と一致。IDそのものは本文・consoleへ転記しない。旧5reportは保持。旧POST3／モデルGET3と別に新背景POST1／結果GET4、実固定返答取得成功1／実TTS0を記録する。旧unknownの救済ではない。

本人は「固定テスト文だけで、この保存を伴う方式の無料枠検証へ進めてよい」と明示同意した。今回の固定文は接続・回収確認専用で、将来の友人向け試遊ではプレイヤー入力・当時のゲーム状況に応じた動的会話を目指すという確認もあった。この固定文の同意自体を実ゲーム文脈や公開への同意へ拡張しない。後の非公開実装・検証への個別同意は次節を参照する。同じ同意を求め直さない。

提供者専用free_api_background_probe.jsとWindows入口を実装。元のunknownを再送する工具ではなく、新しい固定合成文による独立実験。Gemini3.8Flashへbackground:true／store:true／stream:false、固定英語文・max_output_tokens256だけを送る。モデル／本文／URL／人物／前履歴／toolsを外から変更できず、本人save・設定・環境鍵を読まない。旧free_api_probe.jsの全OPTIONS／要求本文は維持し、背景工具が共通の診断・入力・返答形式検査だけを利用する。以下は実行済みの初回入口。今回の固定実験は完了し、追加実行しない。

```powershell
powershell -NoProfile -File scripts/verification/check_free_api_key.ps1 -FreeProjectConfirmed -Probe background-create -StoredSyntheticConsent
```

- 入力するのは既存の無料Default Gemini Project／word-playtest-feasibilityのキー。同意済みの保存付き固定文だけを選ぶ明示switchであり、追加のキー新設／課金は不要。既定の認証GET入口は変えない。試遊者へ求める操作ではない。
- 成功した旧認証GET記録を前提に、新しいdocs/.local-history/free-api-background/background-synthetic.jsonを排他作成してflushし、create試行印を永続化してからPOSTを一度だけ行う。原5reportは触らない。二度目のbackground-createは拒否し、応答喪失／ID不正／IDなしはunknownで止める。
- IDを受け取れたら、GETを始める前に私用台帳へIDをflushする。IDは回収用データで、端末console・診断ログ・renderer・配布物へ出さない。鍵・鍵hash・入力全文・返答本文・音声は私用台帳にも保存しない。consoleは状態・HTTP・試行回数・固定診断・文字数だけ。鍵をIDとして反射した応答は保存前拒否する。
- ID取得後は同じIDへのGETだけ。1起動最大3回／60秒、各GET最大15秒、20秒間隔、台帳全体で最大120回。間隔と回数は起動を跨いで維持する。GETの枠が生成RPMへ算入されるかは実未確認なので、観測済み5RPMより低い頻度に抑える通常設計。429等はその起動で停止し60秒以上待機、404／410と1日超は期限切れとして再生成しない。HTTP200でもresource.status／errorsを検査し、completed＋固定返答形式に合う場合だけ成功。
- ID後のGET障害・プロセス停止ではIDと試行数を残し、次はbackground-statusでGETだけを行える。createは20秒、wrapper全体の子は90秒を上限とする。まだ進行中なら生成をやり直さず、本人の実reportを確認して次の照会を案内する。生成／voice fallback・取消／DELETEを自動実行しない。
- 私用台帳の同時操作は作業先から決まる127.0.0.1の一時TCP listenerで排他化。秘密を受送信するprotocolはなく、接続は即終了。OSがプロセス終了時に解放するためstale lock削除は不要。port競合時は停止し、別portへ逃げて排他を破らない。本番serverの認証やCloudflareの永続claimを実装したものではない。

IDを得た進行中要求だけに使う別入口は`-Probe background-status -StoredSyntheticConsent`。台帳がない／壊れている場合も新規createへ進まない。元のunknownにはIDがないため、この入口でも元要求の回収はできない。

検証はfree-api-background-unit-4ea60d302ca344978b46725ed9fde183で既存28＋新12＝40pass／exit0、PowerShell構文error0。固定本文・同意guard・一回POST／ID flush前の喪失・ID後GET障害・OS排他・GET途中の実子process強制終了→次の起動で同ID GETのみ・200／failed／quota・回数／間隔／期限・ID／鍵非出力を確認。Windows標準入力は模擬Read-Host→実PS wrapper／子Nodeの非表示pipe検証で、本人実キーの新API成功ではない。word-verification-Bfvj5iは3JS構文・日記監査・監査99＋工具16＝115pass／7check passed、reviewRequiredなし。初回72ef8eece5ac4ca582dcbea9913c65adは39／40で、PS -Commandが内部scriptのexit2をhost exit1へ変換するharnessの期待不一致。harnessがLASTEXITCODEを明示返却するよう修正し原runを保持。API試行の失敗ではない。途中7001831356b8457d82215aa3863fb525／qvQQr3も保存し、最終sourceでの証拠は上記4ea60d／Bfvj5i。今回は固定合成文の実モデル生成・保存IDからの別起動GET回収を確認。実TTS・実ゲーム／七言語renderer／clean Windows配布は未確認。工具／ゲームコードは非変更で、旧単体／回帰は今回再実行していない。

### 人物別TTSの無料検証入口とゲーム接続の次段階（2026-12-21）

実無料キーでの実行結果（03:14:25.253Z〜03:15:52.052Z）：TTS POST3回／custom GET2回。冒険家Leda・建築士Charon・ディーラーKoreは全てHTTP200／completed、正しいWAVを取得。beetle／balloonで選択中の既存作成声はともにGET404／NOT_FOUNDのため全体stateはpartial。追加生成・再照会・声の作り直しは行わず、既存設定・registryは保持。今回実験は終了、キー再入力／cast-tts再実行は不要。

私用cast-synthetic.jsonのSHA256は05b27c768902040bb913ddce3a40fbdc00f59332c265da71d24c736091dbdd3b、source e177ce61ec42729ab484a75ac7998e74ebccc08f658b169c1b2e1df9da9d705aは現物一致。3WAVを再検査し形式／サイズ／report hash一致を確認：adventurer.wav 101840 bytes／SHA256 26ca1f297d51caa88a836f2c733158b3c0371bbe6c32c0cae629361a0a0bcb17、builder.wav 73040／999673cf279e810dae1330650854dbe38e1029f2f8225e8a812a05849df99411、dealer.wav 80240／5003c14e9ea72df2c0b00aaff991c7b8a73651a93065eff724ecd47272d56a9a。いずれも固定合成文の実TTSで、模擬WAVではない。聴感／話者識別・台詞一致、ゲーム内再生は未確認。3WAVと台帳は私用folderだけに保持しGit／配布へ含めない。

404の意味は「今回の無料キーでは指定IDを参照できなかった」まで。旧projectでの現存・削除／期限・権限・project境界の原因確定や、無料projectでのvoice新作成成功とはしない。公式voice-designのproject保存と管理API（create／list／get／delete）・公式索引を再確認した範囲では、同じ作成声を別projectへ共有／移行する公式手順は確認できなかった。不可能とは断定しない。追加課金なし＋既存作成声そのものの維持は未解決で、①同じ声を維持する共有／移行可否の調査を継続、②本人が声変更を別途許可するなら試遊専用の新作成声の無料可否を検証、の分岐を残す。②は同一声の保証ではなく未承認。Tier1のキー／課金・声の置換を勝手な解決にしない。標準NPC3声の成功と既存作成声の持込み問題を分け、ゲーム接続・新exeの完成判定は未了とする。

本人は人物別TTS・ゲーム接続・配布exeへ進むことを依頼し、無料APIの条件を満たす試遊データに限り、実会話に必要な入力・人物設定・ゲーム状況・返答のGoogle側1日保持と、中継D1の結果／音声を受取確認まで（未確認は最大24時間）保持する構成の非公開実装・検証を明示承認した。公開／デプロイ、料金変更は承認に含まれない。保存設計の同意を再度求めず、未実装の接続・期限削除を完成扱いにしない。

今回の実コード確認：標準配役は冒険家Leda／建築士Charon／ディーラーKoreで一致。本人のvoice-preferencesにはbeetle／balloonの作成声が選択され、registryは5件（うち選択中2件）。指定したpreferences／designsだけを読んで種類・件数を確認し、声ID・設定本文・資格情報・saveは転記／変更しない。[Google音声設計資料](https://aistudio.google.com/docs/voice-design)では作成声はproject保存であり、別無料projectのキーで使えると推定しない。GETによる参照確認は生成・音質・再利用権限の全確認とは区別する。

提供者専用free_api_voice_probe.jsを追加し、check_free_api_key.ps1のcast-ttsから同じ無料projectのキーを非表示入力する。既定の認証GET・旧会話／背景入口は維持。工具はゲームから呼ばず配布しない。以下は実行済みの入口で、今回の結果を確認した後の再実行は不要。

```powershell
powershell -NoProfile -File scripts/verification/check_free_api_key.ps1 -FreeProjectConfirmed -Probe cast-tts
```

- 選択中の作成声最大2件へ固定Google Voices GETを各1回。voice IDと応答のIDを照合するが、ID・説明・sample_audioは保存／出力しない。標準3配役には[公式TTS形式](https://aistudio.google.com/docs/speech-generation)で既存の固定文「接続を確認しました。」だけを送る。モデルは既存Flash TTS、store:false、各1POST、任意文／履歴・実ゲーム情報・voice新作成／置換なし。
- 一つのbatchを私用台帳docs/.local-history/free-api-voices/cast-synthetic.jsonへ排他作成してflushし、各dispatch意図・回数を送信前に永続化。最大GET2／TTS POST3、全要求を21秒以上離す。これは工具内の間隔で、他アプリ／本番の全員共有quotaを制御した証拠ではない。
- POST各60秒・GET各15秒、Windows子は最大330秒。HTTP拒否／quota／timeout／不正応答は停止、自動再送・別声／Liteへのfallbackなし。custom GETの404だけは取得不可を記録し、独立した標準3声の確認を続け、全体をpartialにする。作成声を黙って標準へ置換しない。
- 既存WAV検査でPCM24kHz mono16bit／最大120秒・サイズ上限を確認。completedかつ正しいWAVだけをadventurer.wav／builder.wav／dealer.wavとして同じ私用folderへ一度保存。認証情報の反射を検査し、raw応答は保存しない。音声は固定合成文の試聴用で、ゲームの個人返答音声や試遊ログではない。自動再生はしない。形式成功と実際の聴感／話者識別・台詞一致は別の確認。
- 同時実行・再実行は台帳の存在で拒否。プロセス終了でdispatch_intentだけ残っても再生成しない。未完了batchの削除／名前付替えによるやり直しは禁止。providerのTTS冪等性／背景音声の実対応は未検証。
- 選択registryの不整合や3件以上の作成声は送信前停止し、対象を黙って省略しない。キーはWindows非表示入力→私有子stdinのみ、台帳・WAV／引数／env／rendererには保存しない。既存の本人キー／OAuthは読まない。

模擬検証はfree-api-voice-unit-sJgJNiで旧40＋新11＝51pass／fail・cancel・skip・todo0／exit0。固定配役／本文・21秒間隔、custom GET／404、拒否・timeout・WAV不正・秘密反射・同時実行／原本保持、実子Nodeのdispatch後exit17→再起動でも送信0、模擬Read-Host→実Windows PS／子stdinを確認。原run XYXBhyは新11件目追加前の50passとして保持。この模擬runの実API・実TTSは0。その後の本人実行は上記の実TTS3成功／custom404、聴感未確認。既存会話の成功report／unknownは非変更。

依存確認word-verification-mPsfRNは2JS構文・日記監査・99＋工具16＝115pass／6checks passed、reviewRequiredなし／未選択160／reading:not_recorded。PowerShell parser error0。ゲームJS／renderer・七catalog／release非変更のため、ゲーム全回帰・七言語再構築／i18n・clean Windowsは今回未実施。先行N9tMQ4も115passで、工具11件目のtest追加前として保存。

ゲーム・exeの採用順序：まず無料projectのTTS可否と既存作成声を確認する。保持できない声や共有quota不足を隠したまま配布adapterを完成させない。非公開の接続設計は承認済みだが、実中継の公開先・認可／quota・適用receipt／ACK・期限削除／音声消費済み印と七言語状態UI、専用release entry／許可一覧は未実装。

Windows依存の今回の限定調査：native_electron.jsから静的require到達34module、会話CLI・個人voice credential loader・私用recorderを含み、Steam moduleはこの静的graphでは非到達。renderer／動的素材の閉包は未完了なのでSteam不要の配布完成を証明しない。実導入はElectron37.10.3／electron-builder26.8.1。[v26の同梱規則](https://www.electron.build/v26/docs/contents/)ではproduction node_modulesが自動収録されるため、旧packageのsteamworks.js依存や包括globをそのまま使わず、専用の小さいapp stageとpackage.main・必要asset許可一覧を使う方針。詳細は私用native-distribution-dependencies-20261221.json。まだ新exeを作成／公開せず、Node／CLIを必要としない実配布とclean Windows確認は残る。

### タイムアウト調査と診断の改善（2026-12-21）

今回の依頼は、追加生成なしの原因調査と再接続方式の設計。原unknownの再送・新modeへの付替え・キー入力・GoogleへのAPI要求は行っていない。

- 原工具はPOSTの`fetch`が返った直後にhttpStatusを設定し、その後でJSONを解析する。原reportはhttpStatusがなく、送信後catchのunknownと60030msだけが残る。標準fetchの流れからはPOST応答待ち中の例外と考えられ、本文形式／返答検査に到達した証拠はない。60秒のローカルAbortControllerと整合するが、当時の例外理由・DNS／TLS／接続／サーバー待機・Google側の完了は復元不能。GET200だけではInteractions生成成功を証明しない。
- free_api_probe.jsは今後の診断に、認証header待ち／認証body待ち／生成header待ち／生成body待ち／返答検査の固定phaseと経過ms、設定timeout、deadlineExpiredを保存する。例外はdeadline／transport／aborted／invalid_json／response_size／otherと、許可リスト内のnetwork codeだけ。message・stack・URL・headers・cause本文・鍵・promptを保存しない。これは新しいreportだけで、原5reportへの補記や原因の後付けをしない。
- 認証後にdeadlineが既に切れていればPOSTへ進めない。既知HTTP拒否後のbody障害は拒否状態を維持する。timeout値、store:false、要求本文・モデル／声、二重起動拒否・unknown非再送は維持した。
- free-api-diagnostics-unit-382c8fe2587944ce98e1747f6e301285は28pass／exit0。実Node fetchをloopbackの停止HTTP serverへ接続し、header前／body途中のdeadlineを各1回再現、再実行拒否・本文／秘密非保存を確認。ほかにDNS等の列挙値だけの模擬分類、認証中期限切れ後POST0、壊れたJSON／過大body／既知HTTP拒否保持を確認した。loopback外のモデル／TTS要求0。七言語renderer・ゲームsave・配布exeの検証ではない。

再接続の推奨候補と保存変更の判断は、下の[結果回収方式のレビュー](#結果回収方式のレビュー2026-12-21)を参照する。診断工具の改善だけで実ゲーム接続・回収が実装済みとはしない。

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
- 今回の固定文は接続実験だけ。試遊版の会話はプレイヤー入力・当時状況に応じた生成とし、人物別人格／口調・声と全既存制約を維持する。固定返答しかできない配布版へ置き換えない。配布向けの動的API接続は未実装。
- 不特定多数に無制限利用させない。新サービス・費用・公開構成はレビュー後に本人判断。%SystemDrive%/は非操作。開発ログと認証を配布に混入させない。

## 構想段階の案

### 有料構成・プラン変更の調査（2026-12-21、採用／支出は未承認）

本人は「追加課金ありなら可能か、必要額とプラン変更も調査」を依頼。これは費用候補の調査許可であり、従来の課金変更・購入禁止を解除したものではない。有料API要求、既存Tier1キーの取得／利用、追加入金、特典の受領／適用、Workers Paid加入、公開／デプロイは未実施。試遊者の設定不要・提供者側接続という構成は有料APIでも実現候補だが、課金だけで認可／分離・保存再開・exeが完成するわけではない。

| 対象 | 調査結果／候補 | 採用前に残ること |
| --- | --- | --- |
| Gemini API Tier 1 | 月額定額の使い放題ではなく従量課金。既存ai-pet-gameは今回の画面でもTier 1。少人数試遊の第一候補 | 元projectで既存作成声を参照できるか・会話モデルと無料とは別の実接続を、支出承認後に検証 |
| 無料Default Gemini Projectの有料化 | 同じbilling accountに接続すればそのtierを継承する候補 | 課金有効化だけで別projectの声IDが移る保証はない。project境界の404を料金不足と断定しない |
| Gemini API Tier 2 | Prepayは累計100米ドルの購入が公式条件（確定後、待機期間なし）。月額100ドルの意味ではなく前払い残高 | 必要な追加入金差額は購入履歴次第。少人数でTier 1の実上限に収まるなら先に選ばない |
| Cloudflare Workers Free＋D1 | 中継は無料枠のまま継続候補 | Freeは10ms CPU／要求。実音声chunk・JSON処理／D1と同時利用でCPUを実測する必要 |
| Cloudflare Workers Paid＋D1 | 最低5米ドル／月。月1000万要求・3000万CPU ms、D1の含有枠も利用 | 無制限固定料金ではなく超過従量あり。API利用料とは別。新契約は未承認 |

料金・tier条件は[Google請求資料](https://aistudio.google.com/docs/billing)、中継は[Workers料金](https://developers.cloudflare.com/workers/platform/pricing/)と[D1料金](https://developers.cloudflare.com/d1/platform/pricing/)を2026-12-21に確認。個人Antigravityサブスクを多人数API中継へ転用する案は引き続き不採用。

**実アカウントの利用枠を読み取り確認**：ai-pet-gameのTier 1ではFlash TTS／Lite TTSは各10RPM・10000TPM・100RPD、会話3.8Flashは1000RPM・200万TPM・10000RPD。Tier 2の比較表示はTTS各1000RPM・10万TPM・10000RPD。比較を選んだだけで実tierは1のまま。表示は28日間のピークと上限の比較であり、106／100等を今日の残量としない。全員＋本人開発分で同じprojectの枠を共有。単に残高を追加してもTier 1のRPDが無制限になるわけではない。Flash／Lite合算は既存fallback条件と配役継続が実成立した範囲だけで、勝手な音質／声変更や全ゲーム枠の削減はしない。現在残高・支払情報は私用paid-account-readonly-20261221.json／CURRENTにだけ記録し、Gitへ転記しない。

**モデル別の公表単価**（Standard、100万token当たりUSD。入出力はキャッシュ割引を見込まない）：

| モデル／用途 | 2026-12-31まで | 2027-01-01からの公表価格 |
| --- | --- | --- |
| 3.8 Flash 会話 | 入力0.75／出力3.75 | 入力1.50／出力7.50 |
| 4 Hydrogen 会話候補 | 入力1.50／出力7.50 | 現行公表値で試算、将来不変の保証ではない |
| 3.8 Flash TTS | 入力text0.50／出力audio9、音声10秒0.00225 | 入力1／出力18、音声10秒0.0045 |
| 3.8 Flash-Lite TTS（既存fallback） | 入力text0.50／出力audio6、音声10秒0.0015 | 入力1／出力12、音声10秒0.003 |

[Google公式単価](https://aistudio.google.com/docs/pricing)には出力の思考tokenも含まれる。3.8Flashは固定接続試験済みだがゲーム裁定の品質保証ではない。fast-trialの既存CLI指定はgemini-4-hydrogen-lowなので、[APIのgemini-4-hydrogen＋low](https://aistudio.google.com/docs/models/gemini-4-hydrogen)も比較候補とする。CLI名との同値・人格／カード裁定・遅延は未検証。安価な別モデルへ無断置換しない。Batch／Flexの割引を対話の通常見積りへ流用しない。

**計算例であり実測予算ではない**：1生成を入力6000token＋出力1500token（思考込み）、TTS入力100token＋10秒音声1件と仮定。1回のプレイヤー入力ではなくAPI生成回数で数え、対面三発話なら最大3単位、再開挨拶・試聴・声作成は別に見積る。為替は便宜上1USD＝160円、税・為替手数料・中継費は除外。

| 生成＋音声の合計件数（全員分） | 年末3.8Flash＋Flash TTS | 年末4Hydrogen候補＋Flash TTS | 年明け3.8Flash／現行4Hydrogen候補＋Flash TTS |
| --- | --- | --- | --- |
| 100 | $1.2425（約199円） | $2.255（約361円） | $2.485（約398円） |
| 500 | $6.2125（約994円） | $11.275（約1804円） | $12.425（約1988円） |
| 1000 | $12.425（約1988円） | $22.55（約3608円） | $24.85（約3976円） |

Workers Paidならこれに月$5（仮換算約800円）以上、Freeで収まれば固定中継費0。D1有料枠は読み月250億行・書き5000万行・保存5GBを含み、超過は別料金。prompt／思考tokenや音声秒数の増加、既存の本人使用も含めて余裕を持たせる。計算式／各USD原値は私用paid-feasibility-estimate-20261221.jsonに保存。実API usage token／実際のゲーム音声秒数はまだ計測していない。

**既存Google AIプランの特典**：[開発者特典FAQ](https://developers.google.com/profile/help/benefits)ではAI Proは月$10、Ultra 5xは$40、Ultra 20xは$100の開発者向けCloudクレジット。Gemini APIも適用対象で、会員／開発者profile連携・特典受領・billing accountへの適用条件がある。現在の本人の特典受領状況は未確認で、利用可能GCPクレジット表示は0。勝手に相殺済みとせず、まず既存加入特典の可否を確認する候補。Prepayでは有効な購入済み残高が必要で、[購入済み残高が正の間に対象Cloudクレジットを先に消費する](https://aistudio.google.com/docs/billing#cloud-credits-prepay)。API費を下げる目的だけで新しいPro／Ultra契約・アップグレードを勧める段階ではない。

**保存条件の差分**：[Interactionsの保持仕様](https://aistudio.google.com/docs/interactions-overview#data-storage-retention)はFree1日／Paid既定55日。Paidの設定候補は7／14／28／55日で、合意済みGoogle1日保持をそのまま満たさない。受領後DELETEと最大24時間での削除を実装検証するか、保持期間を本人に再確認する必要がある。今回は保持設定やDELETEを実行しない。診断ログ／Googleの不正利用対策保持は別であり、アプリから削除すればGoogle側の全データが即時消えると保証しない。[Paid利用条件](https://aistudio.google.com/docs/terms#data-use-paid)では入出力を製品改善に使わないが、安全確認等の保持はある。成人／地域・試遊者説明等の条件も継続する。

**費用を制限する方針案**：Tier 1＋小さな検証予算、auto-reload無効、project cap、サーバーの全体／招待別予約を重ねる。Google capは試験運用で約10分の遅延／超過があり、前払いも停止遅延で負残高になり得る。円単位の絶対上限を保証しない。[Workers spending limit](https://developers.cloudflare.com/workers/platform/spend-management/)も反映遅延があり、月額基本料やD1等の別製品は対象外。残高追加・月額契約・無制限公開に先に進まず、①既存特典の可否、②元projectの声を限定実証する有料テストの予算、③保存期間／削除方式、④試遊人数と一日の想定量、⑤Workers FreeのCPU実測で決める。現在の追加課金禁止は具体的な本人承認まで維持する。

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

### 結果回収方式のレビュー（2026-12-21）

以下は本番向けの設計提案。上記の同意済み固定文検証工具と分け、本番adapter／server／実ゲーム文脈のGoogle側保存は未実装・未実行。今回の旧unknownは対象外で、その結果を復元・取消できるとはしない。

| 方式 | 切断後に回収できる範囲 | 判断 |
| --- | --- | --- |
| 現行store:falseの同期要求＋D1への完了結果保存 | 中継が最後まで受信・保存できた結果は同じrequest IDで再取得できる。中継→Google間の切断／プロセス停止前に保存できなければunknown | 保存条件を維持できるが、今回のようなprovider側の完了不明を回収する手段は増えない |
| store:falseのstreaming | 早期の進捗を受け取れる可能性はある。streamが切れる前の未確定断片はゲームへ適用しない | SSE化だけで結果保存や切断後継続を保証しない。再接続保証の代用として採用しない |
| Google background:true／store:true＋ID永続化＋GET照会 | provider IDを中継へ永続化できた後は、接続を張り続けず同じ生成結果を照会できる。ID永続化前の応答喪失はunknown | **会話の推奨候補**。Google側の要求／結果保存が増えるため本人判断後に固定合成文だけで無料project実検証。既存会話量・出力枠は削らない |

根拠：[Background execution](https://aistudio.google.com/docs/background-execution)はGemini 3.8 Flashを含む通常モデルの非同期実行とIDによるGET取得を記載し、backgroundにはstore:trueが必須とする。[保存仕様](https://aistudio.google.com/docs/interactions-overview#data-storage-retention)は無料枠のInteractionを1日保持すると記載する。これはAPIで再取得できる要求・結果の保存であり、無料APIの別のデータ利用条件を取り消すものではない。TTS両モデル・既存作成声でのbackground対応と無料実行は未確認で、会話候補をそのまま音声へ適用しない。

#### 採用候補の要求と保存の流れ

```mermaid
sequenceDiagram
    participant M as Windows main
    participant S as 中継と永続台帳
    participant G as Gemini
    M->>M: request ID・当時revision・内容照合値を原子的保存
    M->>S: 認可付き受付・同じrequest ID
    S->>S: tenant照合・利用枠予約・排他claim
    S->>G: 一度だけcreate（background・store）
    G-->>S: provider ID
    S->>S: provider IDを永続化
    M->>S: 同じrequest IDの状態照会
    S->>G: 保存済みprovider IDのGETのみ
    G-->>S: 状態・確定結果
    S->>S: 結果を原子的保存
    S-->>M: 保存済み結果・同じreceipt
    M->>M: 既存検査・receiptと適用を同じsaveで確定
    M->>S: 適用済みACK
```

1. 認証主体からtenantを決め、client申告のtenant／provider IDを信用しない。mainのrequest IDとprovider IDの対応は中継だけが所有し、試遊者にproviderの鍵・ID入力を求めない。同一tenant／save／generation／turn／stage／speaker／action index／attempt kindの受付をuniqueにし、同じ本文は同じ台帳、異本文は409。同じ生成を別IDで再登録しない。既存の確定条件付きTTS fallbackは親intentに結び付く別attemptとし、unknownとの二重発行を許さない。
2. `reserved → dispatch_intent → provider_linked → completed`を永続化する。`dispatch_intent`のclaimと全体／試遊者別予算予約は同じ取引。claim後はleaseやプロセス再起動だけでcreateを再実行しない。未送信で止まった可能性も含め、IDのないdispatch_intentはunknownに固定し予約を解放しない。provider ID受信からDB保存までの停止窓も同様。[create仕様](https://aistudio.google.com/api-reference/interactions-api/create-interaction)に汎用のrequest_id／idempotency_keyによる再送保証は確認できず、非対応と断定せず未確認として扱う。**追加生成を防ぐことと、すべての障害で必ず返答が得られることは両立を保証できない。**
3. `provider_linked`以降はGETだけを再試行する。切断／timeoutはlinked状態とIDを残し、次の起動で同じIDを照会する。照会回数・期限・next_poll_atは永続管理し、複数窓／同時接続でも一つの照会権だけをclaimする。指数間隔・jitter・回数上限、429の待機を実無料GET制限に合わせて決め、無制限pollしない。GETの404／期限切れは回収不能として保持し、createへ戻さない。
4. 作成や照会のHTTP200だけでは完了にしない。背景実行は200／in_progressの後、quota等でfailedになり得るため、resourceのstatus／errorsを検査する。completedかつ既存schema／人物・当時contextに合う確定結果だけを保存する。requires_action／incompleteは完成扱いせず停止する。新規createの自動再試行は行わない。音声fallbackは既存の確定条件を別途満たした場合だけで、unknownや単なるHTTP200を根拠にしない。
5. mainは結果と適用receiptを原子的save／backupで確定してからACKし、同じreceiptの再取得は再適用しない。取消・古いrevision・別人物への遅延結果を適用しない。TTSの生成権と消費済み印・再生済み印は別々に永続化し、照会／load／再接続から発声・行動を再演しない。今回そのゲーム実装は変更していない。
6. provider IDを保存した後の短いGET照会を中心とし、長い生成をWorker接続の寿命に依存させない。[Workers制限](https://developers.cloudflare.com/workers/platform/limits/)ではHTTP接続中は長時間待てるが、切断後waitUntilは最大30秒であり生成完了保証ではない。create応答喪失の窓をwaitUntilで消せるとはしない。Queues／Workflows等の追加実行基盤や自動再配信を採用済みにはせず、無料CPU／GET／D1の実測を残す。

#### 保存範囲と本人の判断点

| 保存先 | 保存候補 | 保持・削除案と未確認 |
| --- | --- | --- |
| 提供者PC／Windows main | 既存save、未完了request、当時revisionと適用receipt | 本人・試遊者別profileを維持。鍵は配布せず、ゲームの既存原子的save／backupを使う。未完了要求を消して再生成しない |
| Google | その要求へ送った入力・文脈と生成結果、provider ID | **store:falseからの変更**。無料枠のInteraction保持は1日。結果保存後の早期DELETE候補は公式にあるが、このAPI保存の削除と無料データ利用全体の撤回を混同しない。保存期間を超える再開は保証しない |
| 中継D1 | tenant、ID対応、状態、利用枠、内容照合値、確定結果／音声chunk、receipt | 入力全文は常設保存しない案。結果はACK後削除、未ACKは24時間の論理期限を候補とする。期限後は取得拒否／再生成なし。D1には今回TTLを実装しておらず、物理削除の実行・失敗時再開は本番前検証が必要。本文削除後も重複防止の最小tombstoneは招待／save世代の寿命に対応させる |
| 運用ログ | 固定phase・経過時間・状態・列挙エラーのみ | prompt／返答／音声／鍵／招待・生のprovider IDは出さない。D1の結果保存は診断ログとは別の認可対象データ |

固定合成文の背景API検証は同意済みかつ完了。さらに本人は、無料APIの条件を満たす試遊データに限り、会話に必要な入力・人物設定・ゲーム状況・返答をGoogle側に1日保持し、中継D1の結果・音声を受取確認まで（未確認は最大24時間）保持する構成での非公開の実装・検証を明示承認した。課金条件は不変、公開／デプロイは別途レビュー。D1の期限処理・削除／再開は未実装。既存個人用TTS／固定音声工具のstore:falseは維持する。

#### 障害ごとの回収可否と実装前の検証

| 切断・停止位置 | 再開時の扱い | 増やさないもの |
| --- | --- | --- |
| claim前のreserved | 同じrequest／同じ本文でclaim可 | 利用枠の二重予約 |
| claim後〜provider ID永続化前 | unknown、create再送不可 | 生成・音声の新規呼出 |
| ID永続化後〜結果保存前 | 同じIDへのGETだけ | create回数、他tenantへの照会 |
| 結果保存後〜main受信前 | 台帳の同じ結果を返す | モデル呼出・TTS呼出 |
| main保存後〜ACK応答前 | receipt一致なら適用済み | 行動・記憶・現物処理・音声再生 |
| 取消／保持期限／上限 | 停止状態を保持し、遅延結果を適用しない | 勝手な再生成・有料切替 |

これは障害注入の検証計画であり実装成功ではない。ローカルの既存Miniflare実験はtenant分離・排他claim・unknown保持・原子的結果保存までで、provider ID回収／背景API／実HTTP並行とWorker Free CPUの成功証拠へ転用しない。まず同意後の固定合成文でcreate一回→ID保存→切断→同ID GET→既存返答形式を確認し、ID前喪失はmockで注入する。TTS／実ゲーム・七言語／save再開／配布exeは別工程で確認する。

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
5. 背景会話の固定合成文は無料projectで実生成・別起動GET回収まで成功。実ゲーム文脈のGoogle1日保持・D1の結果／音声をACKまで（未ACK最大24時間）保持する非公開実装・検証は本人承認済み。TTS／既存作成声の無料project継続、本番adapter／期限削除／ゲーム保存適用・公開は未実装／未確認。公開承認は別に必要。

現時点では「追加課金なし＋試遊者設定不要」は**検証への同意あり・成立未確認**。個人CLI中継は成立しない。実無料枠は特にTTSが小さく、試遊人数・会話量との調整が必要。無音化・人物声の置換・モデル品質低下・固定台詞版を勝手な代替解としない。
