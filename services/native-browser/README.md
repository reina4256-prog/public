# Nativeゲームのブラウザー接続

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

```powershell
node --test tests/experimental_word_native_browser.test.js tests/experimental_word_native_card_approval.test.js
node scripts/experimental/smoke_native_browser.js <bundle-directory>/services/native-browser/public-manifest.json
```

Node／loopback HTTP／一時保存／非表示desktop Electronの模擬サービス検証と、実Firebase／Pro／外部TLS／実iPhoneを区別する。最終結果・途中失敗原本・未完はCURRENT／NEXT。
外部RTCの到達性（配備先のUDP／NAT制限を含む）は未検証。同一PC RTC成功を外部端末間の接続成功とは扱わず、配備環境の実通しで確認する。
正本：[カードゲーム仕様](../../docs/specs/core/word_memory_card_game.md#native-shared-card-game)。操作：[PLAYER_GUIDE](../../docs/word/PLAYER_GUIDE.md)。
