# Windows Steam private test — App 6013530

製品名は「AIテラリウム -観測者の島-」、接続用App IDは **6013530**。store item **1577027** は接続設定へ使わない。これはNative用の追加・明示選択経路であり、旧版 `electron_main.js` の480、Firebase／WebRTC、HTTPブラウザー版は変更しない。実Steam初期化・別アカウントの実通信・別PC／別ネットワークでの対戦は未検証。

## 実装と保証の境界

- `sdk.js` は製品App ID・現在アカウントの利用権をSDKで確認し、Steam Networking Socketsの認証とrelayを初期化する。既存 `steamworks.js 0.4.0` にはSocketsと相手session ticketの検証APIがないため、Native専用の `@hagicode/steamworks.js 0.4.0` をこのdirectoryのlockで固定した。旧packageは置換していない。SDK wrapperは30Hzでcallbacksを処理する。
- 今回の通信本人性は **Steam Networking Socketsの認証済P2P接続** に依存する。`getAuthenticationStatus=Current`、接続state=Connected、SDKが返す相手Steam ID、private lobbyの実member、固定App／protocolを照合する。プレイヤー本文のSteam ID、ローカル仮ログイン、未配備のSteam→Firebase認証サービス、Publisher keyは使わない。IP接続や認証無効化設定を提供しない。`BeginAuthSession` による別個のsession ticket／所有権再照会を実装したとは扱わず、同API用ticketも要求しない。利用権失効・異Appの実拒否、SDRの実到達は実機受入で別途確認する。
- private 2席ロビーとSteam招待画面を利用する。招待承諾／起動だけで自動接続や生成はしない。相手には下記のゲーム内招待コードも渡し、本人が受取操作をする。起動中／次回起動のSteam招待から自動でゲーム内の部屋へ入る処理は未実装。
- 受取だけでは、作者のカード／デッキ・プロフィール・秘密checkpointを送らない。固定ruleだけを有限検査し、認証済転送元Steam ID・App・全文SHA256を受取側専用領域へ記録する。ハッシュは一致確認であり、転送後の第三者に対する作者署名／改変クライアントの不正耐性証明ではない。
- 自世界への取込は全文／作者／版の確認ボタン→別の保存ボタン。元人物／原カード・全deck・私的記憶をコピーしない。生成は既存の料金・今回の生成承認→候補→別保存承認。プロフィールの再確認後の共有／入室、双方の明示開始承認へ進む。閲覧・ログイン・受取・再接続だけでは生成しない。
- 既存host裁定／有限効果・伏せ・選択待ち・一手保存→声／演出→次手・結果返却とowner/public投影を共用する。両PCの専用対戦領域へ両者の秘密を保存する既存同意を適用する。相手PCの所有者による保存の閲覧／改変までは防げない。通常画面・各人の生成入力には相手の秘密を投影しない。
- `native_shared_steam` は固定hostの連番・hash付きstage→相手fsync→host確定→相手確定で成功を返す。保存失敗・未確定返事は成功へ昇格せず、再接続時に同じstageを照合し、進行中／不明生成は停止する。操作を自動再送／生成し直さない。新規ロビーには元host／元guestのSDK本人だけが戻れる。旧roomを別accountで再開できない。
- **現制限：片方の通信断で対戦操作は待機する。Steam版のhost不在時の自動裁定引継ぎ／単独代行は未実装**。Firebase版のserver時刻lease／代行は維持するが、Steamロビーを同じ排他leaseと見なして代用していない。両者の再接続→記録確認→双方の明示再開を要求する。今回のコードを、従来の切断代行まで同等の完成版とは扱わない。

正本は[カードゲームの共有節](../../docs/specs/core/word_memory_card_game.md#native-shared-card-game)、操作は[PLAYER_GUIDE](../../docs/word/PLAYER_GUIDE.md)。

## 開発用起動と配布folder

2027-01-01：`--steam-p2p` はゲーム画面を作る前に会話用CLIの実体／固定SHA512と本人専用ログインファイルの存在を裏側で確認する。確認文・同意ボタンはゲーム内へ追加しない。CLI不足／不一致時は既存の公式固定URLから1回だけ取得し、最大300秒・400MiB・SHA512検証を通して `%APPDATA%/AIPetGame-WordLearning-Gemini/runtime/1.5.12/agy.exe` に置く。通常会話・師匠・実技・不在復帰・共有生成／判断の5経路はこの同じ実体を使う。起動の検査から会話／音声の試験生成・課金変更・自動ログインは行わない。

未ログインなら起動前に止め、配布folderの **`Setup-AI.cmd`** を本人がゲーム外で実行して公式CLIへ接続する。これは各PC本人の認証で、作者のtokenを同梱／copyしない。既に専用ログインがあれば再設定不要。`Start-Steam.cmd` は失敗時だけconsoleを残す。検査結果は上記本人専用directoryの `startup-check.json`（固定状態・bool・時刻のみ）に残し、token本文は読取／記録しない。ファイル存在の確認は有効期限・利用枠・実サービス成功の確認ではない。`runtime_setup_failed` は通信／書込／検証等の失敗をまとめた分類で、再起動時に再確認する。無制限の自動再試行はしない。

CLI本体はZIPへ再配布せず、端末で公式配布元から取得する。初回取得にはネット接続が必要。配布フォルダーを使い回さず、ビルドで新規作成したものを渡す。旧folder `native-browser-bundle-6d7IBZ` はこの修正前で、起動してもCLIを見つけられず `missing` になった。新しいfolderをビルドして差し替える。本人の既存保存・声・専用認証はOS側に保持する。

Electron runtimeは実行ファイル・必要DLL／pak／dat／snapshot・license・既存default_app.asar／locale pakだけを許可してcopyし、開発環境の `debug.log` や任意file／symlinkを除外する。元の診断ログは削除しない。新規配布folderを起動すると私用試遊記録が生成され得るため、友人へ渡すZIPは自分が試遊したfolderから作らず、新しいbuildから作る。

2027-01-01の本人PC構成確認は公式CLI取得・SHA512成功、既存専用認証file存在・readyまで。認証内容の読取／変更、CLI実行・新login、実会話／TTS、本人gameの起動停止は行っていない。修正後のカジノ入場と友人PCは未確認。

公式資料：[CLI導入](https://antigravity.google/docs/getting-started/?tab=cli)、[公式runtimeと第三者UI／headlessの範囲](https://antigravity.google/docs/faq/)、[利用条件](https://antigravity.google/terms/)。公式interfaceの利用許可は商用ゲームでの利用枠保証や再配布許諾と同一視しない。友人の契約・対象地域／アカウント資格・現在の利用枠は本人が別途確認する。モデル／providerの自動変更はしない。

Node／npmがある開発PCでは、repositoryの通常依存を導入済みの状態で次を使う。**現在の本人試遊を閉じる／起動し直す操作は本人が行う。** 同じNative userDataの多重起動は既存lockで拒否する。

```powershell
npm ci --prefix services/native-steam --ignore-scripts
npm run start:word:native -- --steam-p2p
```

`--steam` は従来のSteam→Firebase認証経路のまま。新通信には **`--steam-p2p`** を使う。`WORD_STEAM_AUTH_URL`、Publisher key、VPS、TURN、Gemini HTTP hostは新通信に不要。AI生成の接続設定は既存の各PC本人の設定を使い、Steam接続のために既定provider／モデルを変更しない。

配布folderの作成（ゲームは起動しない）：

```powershell
node services/native-steam/build.js
```

表示された新しいfolderを丸ごと渡す。`Start-Steam.cmd`、Electron runtime、Native source／既存media、固定SDKとhash manifestを含み、Node／npmなしで起動できる。`Start-Steam.cmd` をダブルクリックする。Steamは各PC本人の別アカウントで起動し、ゲームと同じOSユーザー／権限レベルで動かす。このfolderを別PCで実起動した確認は未実施。開発用 `steam_appid.txt=6013530` はside-loadのSDK解決用で、利用権を付与するファイルではない。SteamPipe正式配布物ではこのファイルを除外し、起動実行fileを `runtime/electron.exe`、引数を `scripts/experimental/native_electron.js --steam-p2p`、作業directoryをinstall rootとする設定を管理者が確認する。実build upload／launch option設定は未実施。

保存は各OSユーザーの既存Native領域 `AIPetGame-WordLearning-LLMNative/native-storage-v1/`、人物ごとのshared sidecar／`native-shared-steam-v1/steam-room-v1.json`。相手PCは相手のローカル世界を使う。配布物は本人保存・声登録／音声key・CLI資格・試遊証拠を同梱せず、自動移行しない。既存保存がある同じPCではそれをそのまま使うため、他人へ自分のuserDataを渡さない。

AI生成は通信と独立している。現在のWindows Native既定は既存の本人用公式CLI接続であり、Steamの利用権がAIの契約・利用枠を与えることはない。相手にPro資格があるとは推定しない。相手は自分の接続資格と枠を用意し、利用可能か確認する。利用できない場合は生成を開始せず、別providerへの自動代替や本人資格の配布はしない。今回NativeのAI接続先を無料HTTP adapterへ切り替えていない。保存声は既存経路を保ち、追加の有料音声生成を参加条件にしない。

## 双方の操作

1. 双方がSteamで6013530の利用権を持つ別accountへloginし、同じ配布folder版で起動する。それぞれ自分の世界／人物を選ぶ。初期準備の生成には各本人の資格・枠・個別承認が必要。
2. カジノで「カードゲームを交換したい」を入力する。Steam専用画面の自分の保存ルール一覧から、使う全文の「このルールを受け取る」を押す。JSON編集は不要。「Steamで接続・ルールを受け渡す」を開き、料金説明後の明示生成→候補内容→別の候補保存、または既存自カードの相談を行い、「共有内容をもう一度確認する」でプロフィールと全枠を確認する。従来のJSON欄も互換用に残る。
3. hostが「確認した内容で遠隔ルームを作り招待コードを発行する」。`S6013530-…` 形式のコードをcopyして相手へ私的に渡す。「Steamの招待画面を開く」も利用可能。招待コードをGitや公開ログへ貼らない。Steam招待承諾だけで自動入室したとは表示しない。
4. guestはコード欄へ貼り「招待コードで接続してルールを受け取る」。ここでは生成／profile共有なし。「受取ルールの作者・固定版・全文を確認する」を押し、全文・作者Steam ID・hashを確認。自世界でも遊ぶなら、**別の**「確認したルールを自分の世界へ独立保存する」を押す。保存失敗なら成功表示にせず同じ版を確認し直す。
5. guestも自分の世界のカード／独立生成で準備し、料金→今回の生成→候補確認→別保存を終え、共有内容／全枠を確認して「確認した内容を共有して招待先へ参加する」。作者のデッキを自世界へcopyしない。
6. 双方が記録確認の明示再開ボタンを押す。片方だけなら保存待機。本人指示／おまかせは従来操作で、各人の画面／判断にはその人の見える情報だけを渡す。各一手の保存と声／演出の終了を待つ。停止は既存停止ボタン、結果は双方が確認する。
7. 切断・アプリ再起動後は、hostが先に再接続し、新しいコードをcopyしてguestへ渡す。guestはコード欄を新しい値へ差し替え、受取／新規参加のやり直しではなく **再接続** を押す。同期後の記録を確認し、双方が明示再開する。旧stage／不明生成／保存失敗なら自動生成し直さない。両者の世界・専用保存を保持する。

## 本人が管理画面で確認すること（未操作）

| 区分 | 具体作業／確認 |
| --- | --- |
| こちらで実装・模擬検証 | 固定App設定、認証済P2P／relay API、private lobby／招待画面、rule-only転送、内容確認後の独立保存、既存host裁定・承認・秘密投影、再接続／保存失敗検査、配布folder作成。実Steamの成功とは別 |
| 本人の管理画面 | [App 6013530](https://partner.steamgames.com/apps/landing/6013530) のDeveloper Compに当該Appが入り本人のlibraryへ利用権が付いているか、Beta Testing packageが6013530と必要depotを含み未発売でも起動可能かを確認。相手は開発者へ追加せず、少人数外部試遊用のRelease State Override（beta）キー等の正規利用権経路を本人が選ぶ。キー発行・付与・build upload／branch設定・Steam設定公開は今回実行していない |
| キー申請条件 | [Steam Keys公式](https://partner.steamgames.com/doc/features/keys) は初回ゲームのキー申請をApp ID作成後3週間待つと説明。今回アカウントへの適用・解除日は未確認。devcompキーを一般テスターへ配る代替はしない。標準releaseキーは発売前の起動用と異なる |
| 両PC実機 | 同一配布hash、Steam／OS権限一致、別accountの利用権、SDK実初期化と本人ID、private invite／2席、relay到達、別回線の固定版一致、双方の独立生成資格と承認、秘密投影、一手保存・声／演出、片方／両方切断→新コード再接続→双方再開、結果返却を確認 |

[Testing On Steam](https://partner.steamgames.com/doc/store/testing) は一般発売前の小規模非公開テストを案内している。Coming Soon／ストア素材は推奨事項で、今回のソース実装／模擬検証の先行条件にしていない。[SDK初期化条件](https://partner.steamgames.com/doc/sdk/api) の利用権・package／Release State・Steamとの権限一致は別途必要。購入・課金有効化・常設VPS・一般公開／発売・管理画面変更は行わない。

## Workshop（今回未実装）

作者不在の検索・取得に使う候補。今回の直接転送・独立保存には不要。[公式実装ガイド](https://partner.steamgames.com/doc/features/workshop/implementation) に従うUGC有効化、preview向けSteam Cloud quota、WorkshopのDevelopers & Testers等の公開範囲・設定反映、利用規約同意とitem作成／更新が必要。これらの変更は今回未実施。実装する場合もrule-only固定版・作者／item ID／内容hash・未信頼データ検査・内容確認後の別保存を所有契約にし、Workshop自動更新で対戦中の固定版を置換しない。人物・カード／デッキ・元save・資格・音声vaultは配布しない。

## 検証の区別

`node --test tests/experimental_word_native_steam.test.js` は模擬SDK／認証済wireと一時保存で、App／相手拒否、rule-only、全人物、両開始承認、owner投影、一手両保存、切断・再読込・保存失敗を確認する。`node scripts/experimental/smoke_native_steam.js` は専用非表示Electron rendererと模擬Steamで全人物・七言語を確認する。どちらも実Steam初期化・実ネットワークではない。同一PCの旧2窓WebRTC成功も今回のSteam成功へ流用しない。実機の残件は上表、最新結果はCURRENT／NEXT先頭。

公式通信資料：[Networking Sockets](https://partner.steamgames.com/doc/api/ISteamNetworkingSockets)、[SDR](https://partner.steamgames.com/doc/features/multiplayer/steamdatagramrelay)。
