# iPhoneブラウザーからゲームへのマイク入力

## 合意済みの今回範囲（2026-12-21）

本人が、外部の仮想マイクソフトや追加ドライバーを使わない、自作のiPhoneブラウザーマイクを依頼した。今回の到達点は「iPhoneの音声をPCのゲームで受け取り、録音・再生」。ボイスメモの手動転送、Windows全体の仮想入力機器、Googleへの録音送信／声の複製は今回の対象外。人物別人格・口調・声、カード・当時履歴・全枠／回数・容量予約・全保留、本人保存・原子的保存／backupを維持する。

## 現在の実装仕様

- 既存「この子の声」に独立した「iPhoneをマイクにする」を追加。QR表示→iPhoneのSafariでページを開く→明示したマイク許可／接続→PCの音量メーター→PCで録音開始／終了→明示したローカル再生／取消。今回の録音を既存の有料声作成へ自動転送する経路は持たない。
- ゲーム専用のWebRTC `recvonly` 音声入力。iPhoneは`getUserMedia({audio:…,video:false})`で送信。両側とも`iceServers:[]`、STUN／TURNなし。同一ネットワークで到達可能なhost候補だけを使い、別ネットワークや端末隔離を中継音声へ自動切替しない。会社の通信規則・端末隔離・ESETによる制限を迂回しない。Safari実機での成立と音質・遅延は未確認。
- 接続制御だけを専用HTTPS Workerへ送る。PCはmain専用`native_phone_mic`→固定originの`/rooms`等、rendererは専用IPCだけ。既存CSP `connect-src 'none'`を緩めない。ゲーム本文／保存／設定・Googleキー／CLIトークン／録音は中継へ送らない。WebRTCのSDPにはネットワーク候補・DTLS fingerprintが含まれ、中継運営者は接続元IP等も扱う。このmetadataを「何も外部へ出ない」と表現しない。
- QRはローカルのMIT `qrcode-generator`で生成。外部QR生成サービスなし。room／host／phoneは各256bit乱数。QRのURL fragmentに一時room・phone権限・別のペア鍵とlocaleだけを含め、phoneは読み取り直後にfragmentを履歴の現在項目から除く。共有・スクリーンショット禁止が必要な一時権限であり、Google等の提供者認証情報ではない。SDPは別のペア鍵によるHMAC-SHA256を両方向・type付きで照合。中継へペア鍵を送らず、改変／別QR／反対方向のSDPを採用しない。WebRTC既定のDTLS-SRTPでメディアを暗号化する。
- Workerの作成口はmain専用PROVIDER_TOKEN必須。試作では単一Durable Object内のメモリMapのみ、DB／D1／KV／R2／音声保存なし。最大4room同時、5作成／hour（当該稼働インスタンス内）、各room300要求、SDP20000文字・受信24000bytes上限、同一SDP再送だけ冪等、別SDP上書き409。host／phoneの読書き方向を固定し、別roomの権限を拒否。roomは2分で無効化・削除timer、起動し直し／退避で失われた場合は新しいQRが必要。耐久保存のquota台帳ではなく、ランタイム再生成で作成数カウンターも消える。公開版の強固なabuse対策やLLM配布認可の完成へ昇格しない。
- 接続待ち最大2分、各HTTP12秒、ICE収集12秒、接続後最大10分。HTTP redirect拒否・録音／再接続の自動再実行なし。GETによる待機は上限付き。中継の障害は接続時に表示、接続後は直接peerの状態を監視する。画面非表示・画面／対象変更・接続終了／切断でpeer／mic／録音・遅延結果を止め、録音を破棄して明示再接続を要求。既存の世界pulse／通過演出停止条件に電話録音中も含め、TTS停止・BGMの一時mute／復帰は本人声録音と同様。保存音量／システム音量は変えない。
- PCの受信音声はMediaRecorder／Opus、各29秒自動停止・20MiB上限、起動中メモリとblob再生URLだけ。録音ファイル／音声認識／試遊ログ／saveへの格納はない。再生は明示操作のみ。取消・画面非表示・対象変更・終了／切断でblobを解放する。生音声の品質、無音・クリッピング判定、本人声用PCM検査へ接続する処理は未実装。既存Windowsマイクによる見本／同意文の収録と有料送信は[元の所有仕様](word_llm_native_system.md#own-voice-microphone)が維持する。
- 七言語catalogとruntime、スマホ専用の最小七言語catalogを同期生成する。`update_phone_mic_locales.js`は共通peerの配信用コピーも更新し、byte一致をテストする。本人データ・APIキーをcatalogや静的assetへ含めない。

## 未公開の構成レビュー

2026-12-21、本人が「Cloudflare無料枠へ試験用ページと接続中継を公開し、iPhone実機の確認へ進めてよい」と明示承認。下表の専用構成で公開準備を進める。公開・metadata取扱いの同意を再び未合意へ戻さない。Paidへの変更・Googleへの音声送信は承認範囲に含めない。

公式npmのWrangler 4.176.0をゲーム依存とは別のキャッシュで実行し、専用configの`deploy --dry-run`が成功。静的4ファイルとWorker、PHONE_ROOMS／ASSETS bindingだけが対象。実アカウントへのdeploy・Freeプランと名前の非衝突確認・提供者token登録／main設定・iPhone実機は未完。ブラウザーのCloudflareログインとCLI認証は別で、CLIは未認証だった。account:read／user:read／workers_scripts:write＋offline_accessだけのOAuth画面を開き、本人の許可操作待ち。課金・DNS・D1・KVの変更権限は追加しない。認証はWindows資格情報ストアを使用する。`--use-keyring`の補助module探索先を公式実装で確認し、専用のWrangler設定配下へ@napi-rs/keyring 1.3.0をignore-scriptsで導入。ゲームpackage／lockの変更なし。

| 項目 | 今回用意したもの／公開前条件 |
| --- | --- |
| ホスト | Cloudflare Workers Free＋SQLite対応Durable Objects候補。`scripts/phone-mic/wrangler.jsonc`は未deploy。既存の会話／TTS中継を変更しない専用Worker |
| 公開範囲 | スマホHTML／JS／最小翻訳は公開。room作成は提供者token必須、接続情報は一時権限必須。エンドポイントの存在自体は秘密にしない |
| 外部で扱う情報 | 接続元IPなど通常の通信metadata、2分以内のroom権限と署名済みSDP。録音・生音声・ゲーム内容・人物設定・Google鍵は送らない。Cloudflare自身の運営上のログ等の非保持は保証しない |
| 保持／削除 | アプリのroomはメモリのみ・2分のアクセス期限／削除timer。終了時DELETEも試行。永続storage APIなし。Cloudflareのランタイム再生成でも消失、再開には使わない。observability無効、アプリ独自ログなし |
| 費用 | Freeを選んだ場合、DOは100000 requests/day・13000GB-s/dayを含み、超過は処理失敗。Workers自体の上限もある。Paidへ変更・クレジット購入はしない。現在アカウントがFreeか公開直前に再確認する。無料枠は可用性保証ではない |
| 残る管理作業 | 公開先・Cloudflareでのmetadata取扱いへの本人同意、Free確認、提供者tokenの秘密登録、PCのmain専用origin/token設定。tokenはexe／配布folder／renderer／Git／ログへ入れない。現試作は提供者PC向け、試遊者向けexeに設定を埋め込む認可方式は未実装 |
| 外部公開 | 本人へ上記と検証結果を提示し、公開承認後にだけdeploy。通常のソースcommit／pushは実施するが、Workerを起動・公開する操作は含めない |

## 検証と未検証

Nodeで作成認可・host／phone役割・別room分離・期限・上書き／容量・回数制限・秘密非返却・取消後room削除とSDP照合、共通source同期を検査。実rendererはWindows Electronと別Chromiumの合成マイク、localhostの標準secure contextとメモリ内Worker adapterを使用する。これをiPhone／SafariやCloudflare実環境での成功と呼ばない。最終run・件数・失敗／未完記録はCURRENT。

最終検証：全Node4199件通過・失敗／未完／未実行0、監査・工具・七言語を含む39check成功。静的分類16件は実renderer／IPC・中継検査とsource確認で手動補完し、工具の元のincomplete判定は残す。電話rendererは七言語のPC二幅＋スマホ幅、実WebRTCの受信音量・非無音録音／明示再生、save不変、title再開・録音中進行停止・切断破棄を確認。既存Windows本人声録音・模擬複製／模擬TTS・採用保存のrenderer再回帰も通過。実Google API呼出し0、実機の本人音声は使用していない。

実iPhone／Safari・複数実機の同時音声受信・実録音の聴感・会社Wi-Fi／ESET・信頼された公開HTTPS・実Cloudflare CPU／quota／eviction・clean Windows／exe・カメラによるQR読取・第三者による安全性監査は未確認。TLS警告の無視・証明書追加・セキュリティ設定変更を検証の前提にしない。Google実モデル／実TTS呼出しと有料処理は行わない。

## 調査採用の根拠

- [WebKit WebRTC](https://webkit.org/blog/7763/a-closer-look-into-webrtc/)／[MediaRecorder](https://webkit.org/blog/11353/mediarecorder-api/)：Safariのマイク／WebRTC対応とHTTPS要件。iPhoneからPCの`http://192.168…`を開く方法ではマイク利用の条件を満たさないため、自己署名警告回避でなく信頼されたHTTPSの候補を用意した。
- [Cloudflare DOの料金](https://developers.cloudflare.com/durable-objects/platform/pricing/)／[制限](https://developers.cloudflare.com/durable-objects/platform/limits/)：FreeにはSQLite対応DOがあり、上限超過は失敗する。DB書込をせず、少人数・短時間の接続情報だけを扱う。
- [Workersのasset binding／run_worker_first](https://developers.cloudflare.com/workers/static-assets/binding/)と[SQLite class migration](https://developers.cloudflare.com/changelog/post/2026-07-09-restrict-new-kv-backed-namespaces/)に沿って未公開configを用意した。サイト全体へWorkerを先に適用し、列挙した静的assetにだけCSP等を付けて返す。Wrangler実runtimeでのdry-run／deployは未実施。
- STUN／TURNなし、音声直接通信を初期範囲に選び、通信不能を有料relayや第三者音声転送で補わない。デスクトップ全体の仮想マイク化を避けることで、追加ドライバーと他ソフトの配布サイト依存をなくす。会社の利用承認が不要になる保証ではない。
- [Chromium issue 40094084](https://issues.chromium.org/issues/40094084)：受信RTC trackをWebAudio／MediaRecorderだけへ渡すと無音になる既知の問題。今回の実Electronでも送信側energyと受信packetがあるのに受信samples=0を観測したため、受信専用のmuted audio要素へもsrcObjectを接続し、無音の解析経路を開始する。自動で生音声をスピーカーへ流さず、録音後の試聴だけを明示再生する。修正後に受信メーター・録音PCMの非無音・再生を検査する。

## 未実装の拡張

声の複製への接続、見本／同意文への割当て、Google送信、方言、遠隔ネットワーク・TURN、バックグラウンド収音、Windows全体の仮想入力、配布試遊者の認可・完成exeは別の未実装範囲。
