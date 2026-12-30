# Nativeゲームのブラウザー接続

2026-12-29追加：`BROWSER_PROVIDER=gemini-free-api` を明示した場合だけ無料Gemini APIへ接続する。省略時Pro、既存PC Nativeの起動・保存・設定は維持。WindowsのブラウザーもこのHTTPゲームを使える。外部配備先／HTTPS URLは未用意で、PC停止中のiPhone利用は配備後。実APIのゲーム文脈・実Safariは未検証。

## 無料APIを明示して使う設定

配備先のsecret managerからhost processだけへ下記を注入する。キー本文をコマンド・設定file・Git・会話・生成入力・ログ・ブラウザー画面／storageへ書かない。既存word-playtest-feasibilityの無料Default Gemini Project所属を運用者が確認する。有料Tier 1のai-pet-gameや音声資格を流用しない。APIから無料所属／残数を証明する機能ではなく、確認flagで有料projectを無料化できない。

| 設定 | 無料API方式の値・意味 |
| --- | --- |
| BROWSER_PROVIDER | `gemini-free-api`。省略または `pro` は従来のPro |
| BROWSER_GEMINI_KEY | 無料projectの既存キーをsecret managerから注入。file保存しない |
| BROWSER_GEMINI_FREE_PROJECT_CONFIRMED | `true`。運用者が無料project所属を確認したことを明示 |
| BROWSER_DIRECTORY／BROWSER_STORAGE_KEY | 下記共通設定。本人PCの保存とは別の永続volumeと保護した暗号鍵 |
| BROWSER_ORIGIN／BROWSER_OWNER_EMAILS／PORT | 下記共通設定。HTTPS originと本人ゲームaccount最大2件 |

API方式ではPro binary／SHA512／loginは不要。WORD_GEMINI_MODELでは変更せず `gemini-3.8-flash` 固定。WORD_GEMINI_TTS_KEYは任意の別音声資格で、会話キーの代用にしない。未設定なら文字で進行し、保存声の置換／再作成なし。server secretはmainに取り込み、renderer／RTC／Pro子を作る前に環境から除く。

repositoryで `node services/native-browser/build.js`。出力directory内で `npm install --omit=dev --no-audit --no-fund`。共通設定と上記secretを配備環境に設定後、そのbundle内で `node services/native-browser/launch.js`。Linux非Dockerは `xvfb-run -a node services/native-browser/launch.js`。下記TLS／永続volume／Electron sandboxを満たす単一process・replicaに限る。この作業では本人環境を起動・配備していない。本人がWindowsでloopback試験をする場合だけBROWSER_ORIGINを `http://127.0.0.1:4189` にし、同URLをPCブラウザーで開く。iPhoneからloopbackへは接続できない。

### 制限と明示回収

- 既存の全人物prompt／会話／カード／裁定protocolをそのまま使う。各要求は独立したbackground:true／store:true／stream:falseで、tools／任意URL／過去Interactionへの連結なし。料金／枠案内→今回承認→候補全内容→別保存→共有／開始承認を保持。閲覧・取込・login・入室・再接続では生成しない。
- host全体のPOSTは最短60秒間隔・Pacific日20回、入力UTF-8最大200,000bytes。残数表示ではなく保守的なローカル上限。他用途の消費・project実上限は別。短い間隔でも保存停止となる。429／providerのquota失敗でその日の新規生成を停止し、課金・model／provider fallback・自動create再送なし。
- BROWSER_DIRECTORY/free-apiの暗号化台帳へworld／protocol／packetのfingerprintと送信印を原子的に保存してから一度だけPOST。キー／prompt本文は台帳に保存しない。応答IDの保存後だけGETする。ID前の喪失はunknownでhost全体の新規生成を止め、別ID／account／翌日でも迂回しない。台帳削除／改名で再試行しない。1000件／4MiBで自動削除せず停止。
- GET20秒以上、要求全体で120回／1日、一回の回収は最大9分。429は60秒以上待機してその回収を停止。404／期限切れ・failed／未完成は完成扱いにしない。停止／切断も同じIDを保持し、追加生成／発声しない。
- 通常カード／deck／人物開始の生成待ちでは「はい」で同じ結果だけ照会する。原packet・現在の人物／世界／ルールを再検査し、候補の別保存、人物戦の別開始承認を待つ。ルームも同じ人物・世界の生成手順を明示再確認すると保存済み要求を照会し、追加生成回数を消費しない。候補保存失敗は保持する。
- 運用者のGETのみ回収入口は、host停止中、同じsecret設定を注入したbundleで `node services/native-browser/recover.js`。OS listener排他で同時実行を拒否。表示は件数／状態だけ、ID／本文／資格なし。世界へ自動適用しない。一般会話／進行中一手の遅延結果を古いrevisionへ適用・再演する救済ではない。保存済みの進行／結果を確認して明示再開する。
- 回収用結果payloadは別の暗号化fileに保存。候補の永続保存、または要求ごとの世界保存・HTTP receipt成功で受取確認し、中間payloadとbackup／tmpを削除する。他の同時要求・別accountの成功では受取確認しない。未確認は受付から24時間を期限に、稼働中30秒周期／次アクセス／次回起動で削除する。停止中の物理削除時刻は保証しない。本人が採用した世界保存／候補、重複抑止metadataは別に保持する。停止中も厳密な期限削除が必要なら配備先jobが必要で、未配備。Google側1日保持と無料データ利用は別条件。

2026-12-29に[公式価格](https://aistudio.google.com/docs/pricing#gemini-3.8-flash)の無料入力／出力、[背景実行](https://aistudio.google.com/docs/background-execution)、[無料1日保持](https://aistudio.google.com/docs/interactions-overview#data-storage-retention)、[project単位の制限](https://aistudio.google.com/docs/rate-limits)を確認。[無料データ条件](https://aistudio.google.com/docs/terms#unpaid-services)では入力／出力が改善・人手レビュー対象になり得る。既存同意済みの18歳以上・日本国内・個人情報等を含めない非公開試遊に限る。実APIの残数・裁定品質・ゲーム完走／声継続は保証しない。

2026-12-29：外部サービスへ独立配備するHTTPゲーム接続。既存の全人物session・会話UI・catalog・サーバー内Electron RTC／裁定を接続した。**外部配備・Linux Docker・Pro本人login・実アカウント間の通し・実iPhone Safariは未検証。公開URLは未発行で、依頼全体は未完了。**

PCと同じ通常ゲームaccountを利用できるが、サーバーはUID別の新しい世界。PCのsave・声・OS vault・生成loginを参照／コピー／統合しない。単一process／単一replicaに限定する。

## 構成

- accounts／private_store：既存Firebase登録・接続復元、32byte server鍵で暗号化、temp→fsync→backup→rename、破損時停止。HttpOnly／Secure／SameSite=Strict cookie・同一Host／Origin／CSRF。passwordは保存しない。鍵とvolumeを別々に保護する。
- runtime／http／browser-client：固定nativeMemory methodと共通会話。page世代変更で旧処理を停止し、自動再開しない。実行前receiptで重複・不明要求の再実行を止める。session32件、receipt1000件／16MiBで停止、自動削除なし。複数replica／無停止移行は未対応。
- projection：通常人物戦の進行中の相手手札・山札順・instance対応・裁定checkpointを除去し、本人／公開盤面を返す。オンラインも既存shared投影を使い、秘密checkpointはサーバー内。完了試合の既存記録開示契約は維持。
- pro：公式非改変CLIの明示絶対path／SHA512を照合。既存protocol／tool拒否・超過credits無効を維持し、server秘密を子processへ継承しない。共通実行枠は一度に一要求、busyの自動再送／別API fallbackなし。本人専用のゲームaccountメールを最大2件に限定。
- assets／build：明示したソース依存と既存public素材だけの新bundle。一般filesystem／任意外部URL取得を公開しない。媒体はRange／HEAD対応。PC私用保存・資格・画像保存・ログ・docs・Gitは配布しない。

一覧／取込／login／ロビー／再接続で生成しない。通常カード／デッキ／人物戦も料金案内→今回の返事→有限検査済み原文・全枠候補→別の保存承認を共通sessionで行う。人物戦はさらに開始承認を待つ。候補保持・不明生成停止・再読込時の非再生成と、オンラインの個別共有／双方ready・start／停止・明示再開・結果を維持する。

## build・起動・設定

repositoryのpublic directoryで：

```powershell
node services/native-browser/build.js
```

出力JSONのdirectoryが配布context（約1.1GB）。**repository全体をDocker contextにしない。** bundleへ移動し `npm install --omit=dev --no-audit --no-fund`、またはbundle内で `docker build -t word-browser .`。Dockerfileは未検証のLinux雛形。TLS終端付き単一instance・書込可能な永続volume・Electron sandboxが動く環境が必要。private HTTP portを直接公開しない。

| 秘密設定 | 内容 |
| --- | --- |
| BROWSER_DIRECTORY | 制限した書込権限の既存永続directory絶対path。PC Native directoryとは別 |
| BROWSER_STORAGE_KEY | 新規の暗号学的乱数32bytesのbase64。secret managerへ保存 |
| BROWSER_ORIGIN | 実際のHTTPS origin、末尾 / なし。loopback検証だけ http://127.0.0.1:4189 可 |
| BROWSER_OWNER_EMAILS | 本人の既存ゲームaccountメール、最大2件カンマ区切り。Google loginとは別 |
| BROWSER_PRO_BINARY／BROWSER_PRO_SHA512 | 対応OSの公式非改変CLI絶対pathと検証したSHA512 |
| WORD_GEMINI_MODEL | 明示model。省略時 gemini-4-hydrogen-low。本人環境で利用可否を確認 |
| PORT | private HTTP待受、既定4189 |
| WORD_GEMINI_TTS_KEY | 任意の声用資格。未設定でも文字で進行。PC資格・声を複製しない |

設定後、bundle内で：

```sh
node services/native-browser/launch.js
```

Linuxの画面を持たないhostでDockerを使わず起動する場合は、必要なElectron依存を導入したうえで `xvfb-run -a node services/native-browser/launch.js` を使う。Dockerfileの既定起動も同じ仮想画面を使う。永続volumeは実行user（Docker雛形ではnode）だけが読み書きできるよう、管理者が所有者・権限を設定する。

不足設定では起動を拒否する。HTTPS設定後の入口はBROWSER_ORIGIN、接続画面は /account、監視は /healthz。**現在その実URLを提供する配備先はない。** 既存 `npm run start:word:native` はPC版のままで、iPhoneサーバーではない。

## 同じPro・本人が行う設定

[公式login](https://antigravity.google/docs/install/)には個人Google accountの外部loginと `agy login --no-browser` がある。[Pro枠](https://antigravity.google/docs/plans/)は端末ごとに増えず共用する。同じProの本人利用として成立すれば別API契約は不要だが、server／保存／任意の声の費用は別。[条件第6項](https://antigravity.google/terms/)の公式interface利用許可と、raw inference backend化／複数利用者への枠共有の制限を区別する。**このゲーム常駐運用への適合とLinux動作を、headless対応だけで確認済みとはしない。**

本人が用意するものは配備先・HTTPS hostname・永続volume・上記秘密設定・公式CLI artifact。本人がその環境で新たに公式loginする。PC資格はコピーしない。生成用HOMEはBROWSER_DIRECTORY/owner-pro/antigravity-home、XDG_CONFIG_HOMEはその.config。private terminalでserver暗号鍵等を継承しない環境から公式CLIの `login --no-browser` を行い、本人操作を完了する。login用リンク／コードをGit・会話・配備ログへ貼らない。対象OSとこの用途の成立を確認するまでは実生成を実行しない。API採用・支払設定は自動追加しない。

iPhoneではHTTPS入口→本人のゲームaccount→新しい世界として開始。音は本人タップで既存AudioContextを解放し、拒否時は次の操作まで待つ。自動再生成功は未確認。iPhoneマイクは未接続で文字入力を使う。PC別accountとの実公開→実取得／取込→独立生成・保存→人物戦→双方room準備／対戦→切断・明示再開／結果の実機受入は未実施。

## 検証

天気表示の評価接続は既定無効。`BROWSER_WEATHER_EVALUATION=1` のhostでだけ、既存認証／CSRF付きの固定Open-Meteo中継口を使う。端末の初回同意とゲーム表示中の自動更新は[天気の所有仕様](../../docs/specs/core/native_environment_and_animation.md#現在地の自動天気とプライバシー2026-12-31)、操作・失敗時は[PLAYER_GUIDE](../../docs/word/PLAYER_GUIDE.md)。Browserは位置取得用のsecure context／OS許可が別条件で、評価flagを商用許諾や公開HTTPS／実Safariの検証済み表示にしない。新たな契約・課金有効化・キー同梱は行っていない。

```powershell
node --test tests/experimental_word_native_browser.test.js tests/experimental_word_native_card_approval.test.js
node --test tests/experimental_word_native_gemini.test.js
node scripts/experimental/smoke_native_browser.js <bundle-directory>/services/native-browser/public-manifest.json
node scripts/experimental/smoke_native_browser.js --gemini-mock <bundle-directory>/services/native-browser/public-manifest.json
```

Node／loopback HTTP／一時保存／非表示desktop Electronの模擬サービス検証と、実Firebase／Pro／外部TLS／実iPhoneを区別する。最終結果・途中失敗原本・未完はCURRENT／NEXT。
外部RTCの到達性（配備先のUDP／NAT制限を含む）は未検証。同一PC RTC成功を外部端末間の接続成功とは扱わず、配備環境の実通しで確認する。
正本：[カードゲーム仕様](../../docs/specs/core/word_memory_card_game.md#native-shared-card-game)。操作：[PLAYER_GUIDE](../../docs/word/PLAYER_GUIDE.md)。
