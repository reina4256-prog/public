# iPhoneブラウザーからゲームへのマイク入力

## 合意済みの今回範囲（2026-12-21）

本人が、外部の仮想マイクソフトや追加ドライバーを使わない、自作のiPhoneブラウザーマイクを依頼した。当初の到達点は「iPhoneの音声をPCのゲームで受け取り、録音・再生」。その後、本人が電話録音を送って声を作れるようにすることも依頼し、既存の[本人声作成](word_llm_native_system.md#own-voice-microphone)へ明示割当てで接続した。実有料送信・課金変更は今回未実施。ボイスメモ手動転送やWindows全体の仮想入力機器は追加しない。人物別人格・口調・既存声、カード・当時履歴・全枠／回数・容量予約・全保留、本人保存・原子的保存／backupを維持する。

## 現在の実装仕様

2026-12-22本人依頼：原録音を「iPhoneの録音を聞く」またはaudio controlsで聞き返す間も、録音時と同じBGMの一時muteを適用する。見本／同意文へ割り当てた後の再生も[本人声owner](word_llm_native_system.md#own-voice-microphone)と共有利用権で管理し、重複再生の最後が止まるまでBGMを戻さない。pause・自然終了・再生error・録音取消／切断・非表示／欄を閉じる時に解放し、元からmuteならmuteを保持。保存音量・system音量・入力gainは変えない。完全muteは既存録音時の挙動に合わせ、小さな声へBGMが重ならないために採用した。

電話録音からの本人声作成：PCの録音を「声の見本に使う」「同意文に使う」で既存収録欄へ渡す。見本10〜30秒／同意1〜30秒、別録音を要求し、同じclipの二役利用を防ぐ。割当て時に共通のPCM24kHz mono16bit変換・長さ／無信号検査を行い、checkboxを解除する。新規録音は既に割り当てた別slotを保持。Googleへ送るのは二本が揃い、成人本人・有料利用・Google送信／保持へ同意して既存の送信ボタンを押した時だけ。API・料金・再送抑止・候補の採用は上記本人声ownerへ委譲。電話側取消／切断／非表示／対象変更では割当ても破棄し、遅延変換を拒否。録音や割当てだけでは外部送信しない。

通常起動の設定修正（2026-12-21）：本人が「はじめから」でQRを表示しようとすると未設定案内になった。専用fixtureだけに設定し、`native_electron.js`が環境変数しか読まなかったことが原因。現在はmain専用`native_phone_mic_config.js`がゲームのuserData内`native-phone-mic-key.bin`をElectron safeStorageで復号し、承認済みの固定HTTPS originにだけ結び付ける。本人PCには既存のWindows資格情報ストアの専用キーをメモリ内で読み、暗号化保存・読戻しを完了。本人が通常起動を再起動し「はじめから」でQR表示を確認済み。キー本文の出力／平文ファイル化・本人save／声設定の読書きなし。新規開始と再開は同じmain接続を使い、セーブ内に接続情報を持たない。

既存の明示環境変数はmain起動直後、CLIや音声キー読取の子process作成前に取り除く。明示設定は固定originと有効なキーの両方が必要で、片方だけ／別originの場合に保存キーを補完して送らない。ファイルなし・破損・4096bytes超過・復号不能・暗号化不可では接続を止め、鍵を表示しない。保存は暗号文のみのtmp→flush→rename。Windowsの[Electron safeStorage](https://www.electronjs.org/docs/latest/api/safe-storage)はOSのDPAPIを使うが、同じWindows利用者として動く他アプリからの保護までは保証しない。ゲーム依存の追加はなく、現在のElectron37.10.3に合わせて既存の同期APIパターンを使用する。

これは提供者PCの設定であり、暗号化ファイルを含めて配布しない。exeへ提供者キーを埋め込む実装や、試遊者用の接続認可の完成ではない。提供者PCの設定手順・生の資格情報を試遊者に求める方針へ変更しない。

実機確認：本人はローカル確認音が聞こえ、続けてiPhoneの実録音も「かすかに聞こえた。PCの音量設定がかなり低いことが原因かもしれない」と回答。公開中継への接続・受信・録音・明示再生の最小経路は実機で成立した。独立fixtureの数値診断も13.32秒／peak約0.071／RMS約0.0086、playerのmuteなし・volume 1・errorなし、再生時間進行を記録。無音ではないが、PC音量だけが原因と断定せず、十分な聴取音量・音質・遅延は未評価。システム音量や録音gainは変更しない。診断窓の「声をきく」はローカル電子音であり、実TTSや製品の人物声変更ではない。録音内容は外部送信／音声ファイル保存しない。

本人が実録音成功を報告した後、「再生ボタンがない」と指摘。現画面では再接続だけ有効・取消／再生不可なのに成功案内が残っていた。stopがblobを破棄しても案内を更新しない不整合を確認。明示した「iPhoneの録音を聞く」ボタンを常設し、clipがある時だけ有効化。停止で録音を破棄したときは残っていない旨と再録音手順へ案内を変更する。切断／非表示時の破棄条件は維持し、既に破棄した録音は復元しない。取消と再生失敗も状態に合う案内を出す。再生クリック／破棄後の案内・七言語二幅は修正後のrendererで検証済み。

最初の実機確認は、本人のiPhoneを使った独立確認窓への接続・録音と小音量での聞き返し。その後、通常ゲームの再起動からQR表示と、実iPhoneの別録音二本を見本／同意文へ割り当てられたことを本人が確認した。OS／機種名の自動検証、十分な音量での品質評価、複数端末、exeの受入完了とは区別する。録音内容をログ／ファイルへ書き出していない。

2026-12-21試験公開：専用[スマホページ](https://aipet-phone-mic-prototype.reina4256.workers.dev)とSDP中継を本人承認の範囲でdeploy済み。最初の実機録音確認は提供者PCの独立fixture／profileで既存ゲームUI・main bridgeを使用。今回の通常起動修正は別の新規processで暗号化設定を保存→再起動し、実entrypointと新規開始／再開の画面・IPCから合成中継へのQR作成を検証。本人save・Google認証は読まず、実モデル／実TTSは0。通常起動での本人の再確認結果はCURRENTへ。

- 既存「この子の声」に独立した「iPhoneをマイクにする」を追加。QR表示→iPhoneのSafariでページを開く→明示したマイク許可／接続→PCの音量メーター→PCで録音開始／終了→明示したローカル再生／取消。声を作る場合だけ、見本・同意文へ明示割当てし、既存の有料送信確認へ進む。自動転送はしない。
- ゲーム専用のWebRTC `recvonly` 音声入力。iPhoneは`getUserMedia({audio:…,video:false})`で送信。両側とも`iceServers:[]`、STUN／TURNなし。同一ネットワークで到達可能なhost候補だけを使い、別ネットワークや端末隔離を中継音声へ自動切替しない。会社の通信規則・端末隔離・ESETによる制限を迂回しない。本人の実機で最小経路は成立、Safariのバージョン別互換性と音質・遅延は未評価。
- 接続制御だけを専用HTTPS Workerへ送る。PCはmain専用`native_phone_mic`→固定originの`/rooms`等、rendererは専用IPCだけ。既存CSP `connect-src 'none'`を緩めない。ゲーム本文／保存／設定・Googleキー／CLIトークン／録音は中継へ送らない。WebRTCのSDPにはネットワーク候補・DTLS fingerprintが含まれ、中継運営者は接続元IP等も扱う。このmetadataを「何も外部へ出ない」と表現しない。
- QRはローカルのMIT `qrcode-generator`で生成。外部QR生成サービスなし。room／host／phoneは各256bit乱数。QRのURL fragmentに一時room・phone権限・別のペア鍵とlocaleだけを含め、phoneは読み取り直後にfragmentを履歴の現在項目から除く。共有・スクリーンショット禁止が必要な一時権限であり、Google等の提供者認証情報ではない。SDPは別のペア鍵によるHMAC-SHA256を両方向・type付きで照合。中継へペア鍵を送らず、改変／別QR／反対方向のSDPを採用しない。WebRTC既定のDTLS-SRTPでメディアを暗号化する。
- Workerの作成口はmain専用PROVIDER_TOKEN必須。試作では単一Durable Object内のメモリMapのみ、DB／D1／KV／R2／音声保存なし。最大4room同時、5作成／hour（当該稼働インスタンス内）、各room300要求、SDP20000文字・受信24000bytes上限、同一SDP再送だけ冪等、別SDP上書き409。host／phoneの読書き方向を固定し、別roomの権限を拒否。roomは2分で無効化・削除timer、起動し直し／退避で失われた場合は新しいQRが必要。耐久保存のquota台帳ではなく、ランタイム再生成で作成数カウンターも消える。公開版の強固なabuse対策やLLM配布認可の完成へ昇格しない。
- 接続待ち最大2分、各HTTP12秒、ICE収集12秒、接続後最大10分。HTTP redirect拒否・録音／再接続の自動再実行なし。GETによる待機は上限付き。中継の障害は接続時に表示、接続後は直接peerの状態を監視する。画面非表示・画面／対象変更・接続終了／切断でpeer／mic／録音・遅延結果を止め、録音を破棄して明示再接続を要求。既存の世界pulse／通過演出停止条件に電話録音中も含め、TTS停止・BGMの一時mute／復帰は本人声録音と同様。保存音量／システム音量は変えない。
- PCの受信音声はMediaRecorder／Opus、各29秒自動停止・20MiB上限、起動中メモリとblob再生URLだけ。録音ファイル／音声認識／試遊ログ／saveへの格納はない。再生は明示操作のみ。取消・画面非表示・対象変更・終了／切断でblobと電話由来の割当てPCMを解放する。PCM割当て時の無信号検査を実装したが、クリッピング・本人性・詳細音質の自動判定は未実装。Windowsマイク収録と共通の有料送信は[元の所有仕様](word_llm_native_system.md#own-voice-microphone)が所有する。
- 七言語catalogとruntime、スマホ専用の最小七言語catalogを同期生成する。`update_phone_mic_locales.js`は共通peerの配信用コピーも更新し、byte一致をテストする。本人データ・APIキーをcatalogや静的assetへ含めない。

<a id="未公開の構成レビュー"></a>

## 試験公開の構成と確認結果

認証障害の確認：通常OAuthは待機timeoutで終了し、本人画面はlocalhostのERR_CONNECTION_REFUSED。Cloudflareが権限を拒否した証拠とは区別する。公式の[device認証](https://developers.cloudflare.com/changelog/post/2026-08-04-wrangler-login-device-flow/)へ同じ限定scopes／keyringで切替え、localhost callbackを使わず本人確認を待つ方式で認証成功。ESET・ファイアウォール・TLS等の防御設定は変更しない。短期認証コードはGit／引継ぎへ保存しない。認証完了・公開検査・本人の実録音は別の証拠として記録する。

2026-12-21、本人が「Cloudflare無料枠へ試験用ページと接続中継を公開し、iPhone実機の確認へ進めてよい」と明示承認。下表の専用構成で試験公開済み。公開・metadata取扱いの同意を再び未合意へ戻さない。Paidへの変更・Googleへの音声送信は承認範囲に含めない。

公式npmのWrangler 4.176.0をゲーム依存とは別のキャッシュで実行し、専用configのdry-run／deployを完了。静的4ファイルとWorker、PHONE_ROOMS／ASSETS bindingが対象で、秘密は後から専用secretへ登録した。account:read／user:read／workers_scripts:write＋offline_accessだけのdevice OAuthを本人が許可し、Windows資格情報ストアを使用。課金・DNS・D1・KVの変更権限は追加していない。`--use-keyring`の補助module探索先を公式実装で確認し、専用Wrangler設定配下へ@napi-rs/keyring 1.3.0をignore-scriptsで導入。ゲームpackage／lockの変更なし。通常ゲームへの設定／実機受入と公開完了は区別する。

| 項目 | 今回の試験公開構成／残る条件 |
| --- | --- |
| ホスト | Cloudflare Workersの管理画面で1日100000要求・Upgrade表示を実見、公式Free枠と照合。専用`aipet-phone-mic-prototype`を初回deploy済み、SQLite対応DO／ASSETSだけ。既存会話／TTS中継・D1非変更 |
| 公開範囲 | スマホHTML／JS／最小翻訳は公開。room作成は提供者token必須、接続情報は一時権限必須。エンドポイントの存在自体は秘密にしない |
| 外部で扱う情報 | 接続元IPなど通常の通信metadata、2分以内のroom権限と署名済みSDP。録音・生音声・ゲーム内容・人物設定・Google鍵は送らない。Cloudflare自身の運営上のログ等の非保持は保証しない |
| 保持／削除 | アプリのroomはメモリのみ・2分のアクセス期限／削除timer。終了時DELETEも試行。永続storage APIなし。Cloudflareのランタイム再生成でも消失、再開には使わない。observabilityはconfigで無効、remote settings応答ではfield省略のため独立確認未了。アプリ独自ログなし |
| 費用 | DOのFree枠は100000 requests/day・13000GB-s/dayを含み、超過は処理失敗。Workers自体の上限もある。公開直前の管理画面でFree日次上限を確認。Paidへ変更・クレジット購入はしない。無料枠は可用性保証ではない |
| 管理作業 | 本人同意／専用名の非衝突と公開を完了。専用乱数tokenはWindows Credential Manager／Cloudflare secretと、今回提供者PCへ保存したsafeStorage暗号文だけ。通常起動のmainが固定originに使う。exe／配布folder／renderer／Git／ログへ入れない。試遊者向け認可方式は未実装 |
| 外部公開 | 専用公開先だけをdeploy済み。課金変更なし。既存アカウント設定APIのstandardは料金planの証拠には使わず、画面のFree日次上限と照合。subscriptions読取は権限不足403で権限を拡張しない。Upgradeボタンによる詳細表示は自動承認レビューに拒否され未操作、有料導線に入らない |

## 検証と未検証

公開後の実Cloudflare検査は固定合成SDPのみ：静的4assetのHTTPS200・CSP／Permissions-Policy／no-store・七catalogと提供者token非混入、未認証作成403、2roomの別権限404／役割403／待機202、同一再送200／異内容409／超過413、answerと8並行読取200、host削除200→404、2分期限後404を確認した。接続権限／SDP原文・音声はログへ保存しない。実Google要求0。CPU／quota境界・大量負荷・runtime eviction・複数実iPhoneの同時音声の証拠にはしない。詳細receiptはCURRENT。

Nodeで作成認可・host／phone役割・別room分離・期限・上書き／容量・回数制限・秘密非返却・取消後room削除とSDP照合、共通source同期を検査。実rendererはWindows Electronと別Chromiumの合成マイク、localhostの標準secure contextとメモリ内Worker adapterを使用する。これをiPhone／SafariやCloudflare実環境での成功と呼ばない。最終run・件数・失敗／未完記録はCURRENT。

公開前の基準検証：全Node4199件通過・失敗／未完／未実行0、監査・工具・七言語を含む39check成功。静的分類16件は実renderer／IPC・中継検査とsource確認で手動補完し、工具の元のincomplete判定は残す。電話rendererは七言語のPC二幅＋スマホ幅、実WebRTCの受信音量・非無音録音／明示再生、save不変、title再開・録音中進行停止・切断破棄を確認。既存Windows本人声録音・模擬複製／模擬TTS・採用保存のrenderer再回帰も通過。この基準検証は合成音声のみ・実Google API呼出し0。公開後の再生ボタン修正と全回帰・本人の実音声結果はCURRENTに分けて記録する。

再生ボタン修正時の全回帰は162files／4199pass・29check全passed、失敗／未完／未実行0。静的分類外4件を実renderer・七catalog生成／チェック・公開asset同期で手動補完し、原incomplete／実exit1を保持。修正後rendererは5群成功、明示ボタンからの非無音再生・録音破棄時の案内・七言語二幅・保存不変を確認。合成rendererの結果と、本人が実録音を小さく聞き返せた結果を混同しない。

通常起動設定・声作成割当て追加後は162files／4202pass・36check全passed、失敗／未完／未実行0。自動分類外9件を手動補完し、原incomplete／実exit1を保持。本体hash差0、全回帰開始後のconfig検証工具の記録先分離だけを最終起動検査・構文で補完。電話通常5群・割当て7群・Windows本人声5群・別process通常起動4群が成功、七言語二幅と模擬作成／模擬TTS・明示採用・保存再読込を確認。実有料作成の証拠にはしない。最終run・hash対応はCURRENT。

本人のiPhoneで接続・録音・小音量の聞き返しと、通常ゲームから二本の割当てを確認。Safariの版別互換性・カメラ読取操作の独立観測・複数実機の同時音声受信・十分な聴取音量での音質／遅延・会社Wi-Fi／ESET一般への適合・実Cloudflare CPU／quota／eviction・clean Windows／exe・第三者による安全性監査は未確認。TLS警告の無視・証明書追加・セキュリティ設定変更を検証の前提にしない。Google実モデル／実TTS呼出しと有料処理は行わない。

## 調査採用の根拠

- [WebKit WebRTC](https://webkit.org/blog/7763/a-closer-look-into-webrtc/)／[MediaRecorder](https://webkit.org/blog/11353/mediarecorder-api/)：Safariのマイク／WebRTC対応とHTTPS要件。iPhoneからPCの`http://192.168…`を開く方法ではマイク利用の条件を満たさないため、自己署名警告回避でなく信頼されたHTTPSの候補を用意した。
- [Cloudflare DOの料金](https://developers.cloudflare.com/durable-objects/platform/pricing/)／[制限](https://developers.cloudflare.com/durable-objects/platform/limits/)：FreeにはSQLite対応DOがあり、上限超過は失敗する。DB書込をせず、少人数・短時間の接続情報だけを扱う。
- [Workersのasset binding／run_worker_first](https://developers.cloudflare.com/workers/static-assets/binding/)と[SQLite class migration](https://developers.cloudflare.com/changelog/post/2026-07-09-restrict-new-kv-backed-namespaces/)に沿う専用configでdry-run／deployを完了。サイト全体へWorkerを先に適用し、列挙した静的assetにだけCSP等を付けて返す。
- STUN／TURNなし、音声直接通信を初期範囲に選び、通信不能を有料relayや第三者音声転送で補わない。デスクトップ全体の仮想マイク化を避けることで、追加ドライバーと他ソフトの配布サイト依存をなくす。会社の利用承認が不要になる保証ではない。
- [Chromium issue 40094084](https://issues.chromium.org/issues/40094084)：受信RTC trackをWebAudio／MediaRecorderだけへ渡すと無音になる既知の問題。今回の実Electronでも送信側energyと受信packetがあるのに受信samples=0を観測したため、受信専用のmuted audio要素へもsrcObjectを接続し、無音の解析経路を開始する。自動で生音声をスピーカーへ流さず、録音後の試聴だけを明示再生する。修正後に受信メーター・録音PCMの非無音・再生を検査する。

## 未実装の拡張

声の複製への接続、見本／同意文への割当て、Google送信、方言、遠隔ネットワーク・TURN、バックグラウンド収音、Windows全体の仮想入力、配布試遊者の認可・完成exeは別の未実装範囲。
