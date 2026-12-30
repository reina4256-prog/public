# Native：地域の天気・四季タイル・歩行表示

## 現在の実装仕様

2026-12-29本人依頼。Steamの対戦実機・権限・キー・公開は保留したまま、表示専用の実装を追加する。本人の後続指示により歩行方向は上下左右＋斜め4方向の**8方向**を対象とする。以下はNative島版と同じHTMLを使うHTTP版の現在範囲。旧版のゲーム進行や未実装施設を移植しない。

**同日の比較画像確認後の変更**：地面／道の加工は本人OK。ヤシの木の色替えは森の四季として不足との指示を受け、既存Geminiの画像生成で温帯広葉樹の春夏秋冬を新規制作した。`forest_spring.png`／`forest_summer.png`／`forest_autumn.png`／`forest_winter.png` を森の表示に使う。

### 現在地の自動天気とプライバシー（2026-12-31）

- 島右上の「空と季節の表示」detailsは撤去。地域選択・毎回取得ボタンは使わない。ヘッダーの歯車から既存のゲーム設定を開き、自動反映の有効化／停止と演出の通常／少なめ／停止を選ぶ。初回のゲームplay表示でだけ同じ設定画面を一度開いて目的・送信先・更新・保存内容を説明し、肯定操作までは位置／天気を取得しない。説明済みversion（consent:1）と有効化（enabled:true）は別に扱い、初回表示は説明済み・無効として保存する。閉じる／Escapeは有効化への同意とせず、次回も自動説明を繰り返さない。明示した有効／無効を端末へ保存する。旧手動／GPS設定を新しい自動同意とみなさず、旧演出設定だけ継承する。
- Native起動環境は `WORD_WEATHER_EVALUATION=1`、HTTP hostは `BROWSER_WEATHER_EVALUATION=1`。これはOpen-Meteoの評価／試作接続であり商用配信の許諾ではない。キーは不要で、同梱秘密や別API契約はない。現在稼働中の本人game／hostへ設定を適用・再起動しない。本人が後で起動する際に設定する。
- 有効設定を復元した後は、ログイン／タイトル／作成画面だけでは取得せず、ゲームplay表示中に `getCurrentPosition` を単発使用する。`watchPosition`は使わない。低精度、位置取得8秒／外側10秒timeout、位置serviceのmaximumAge10分。Native geolocation権限は当該main frameの検査付きIPCから10秒だけ許可し、他窓／subframeを拒否。OSの対応／許可は別条件。
- 座標はAPIの前に緯度経度とも0.1度へ丸める（緯度方向は約11km、経度方向は緯度で異なる）。正確な座標をlocalStorage／世界保存／私用試遊記録／通常LLM／対戦相手へ渡さない。丸めた点だけを固定Open-Meteo endpointへ渡す。HTTP方式では自分のhostも丸めた点を中継する。独立localStorageのv2同意／演出設定と、座標なしの気象種別・温度・時刻・試行期限／失敗回数／許可試行済みflagだけを保存する。気象cacheは2時間以内だけ有効。閉じている間の物理削除は保証せず、次の復元で期限検査する。OS／位置プロバイダー自身のデータ処理まで禁止する保証ではない。
- APIは `current=temperature_2m,weather_code`、UTC Unix時刻で検査。key／任意URL／redirect／認証cookieを付けず、provider側8秒timeout、応答32KiB上限。client側も天気transport12秒・位置armと権限照会各2秒・設定照会8秒に制限する。WMO codeを晴／曇／霧／雨／雪／雷雨へ有限変換する。気温・時刻・未知codeを検査し、未来5分超／2時間超の値を採用しない。正確な観測所の実況ではなく地域の気象モデル値。
- 正常更新／再試行は30分間隔（描画のminute tickまたは復帰時に期限確認）。有効化の連打でも最短15分。時刻と連続失敗budgetも復元する。30分超cacheは「前回の天気」、2時間超は描画不使用。document非表示／タイトルへ戻る／無効化で更新を止め、進行中の結果を破棄する。既に外へ出た短時間のHTTP要求の取消までは保証しない。復帰時は期限を再検査し、一度に追いつき要求を連発しない。
- 拒否は再有効化まで自動要求停止。再取得時はPermissions APIがgrantedを示す場合だけ進め、再許可promptを繰り返さない。API未対応／再許可が必要な場合も停止し、設定から本人が明示再有効化する。位置不明／offline／timeout／429・不正応答等は連続3回まで（初回失敗＋再試行2回）、成功でbudgetを戻す。無効な外部設定は再有効化まで止める。有効cacheか元の通信なし表示へ戻し、失敗のため設定を自動で開いたり、通知／LLM／TTSを反復しない。理由と継続／再有効化方法は設定内の七言語文字だけに表示する。
- HTTP版は既存認証／CSRF付き専用天気口、Nativeは検査付きIPCとmain取得を再利用。Native側でも全試行15分制限、HTTP側は認証UID別15分制限（最大32UID）。残枠を消費するLLM／TTSを新設しない。ゲーム設定のNative接続は旧rendererへの無引数renderを避け、CSP対応の外部CSS・背景inert／focus循環と復元を使用する。設定表示中は既存の移動／pulse停止境界へ接続し、元からの停止を解除しない。

### 天気の反映範囲

2026-12-31検証：全回帰165files／4331pass・35実行check通過、最終差分は関連40件／JS9構文／七言語16331と専用renderer environment-OaHv57の22checksで補足。rendererは初回説明のdismiss／復元・許可／拒否／位置不明／timeout・通信失敗／offline・非表示復帰／無効化、全14姿448コマ・七言語231map経路・屋内降水なしを確認し、実GPS／API／モデル／TTS0。間隔／失敗budget／古いcache／API制限は模擬clockと依存関数でも検査する。全回帰開始後の14file差分があるため単一snapshotとはしない。自動分類外8件／reading未記録の原incompleteは変えず、補足手動レビューで静的未知0を別記。本人profile・実OSの許可／拒否・実位置／天気／公開HTTPS・Safariは未確認。詳細証拠と発行結果はCURRENT参照。

- 既存設定画面内にモデル値・気温・元時刻・古さと出所を表示する。新しい常設パネルは作らない。雨は細い雨筋、雪は小さい雪片、曇／霧は薄い色膜。雷雨は文字で区別し、閃光は使わない。通常44粒、少なめ12粒、停止0。OSの動きを減らす設定では移動しない少数粒にする。
- 屋外の島だけへ重ね、家／カジノ室内へ雨雪を降らせない。森山の探索窓の背景／室内窓へ独自の天気は追加していない。元の島を表す下地と取得元の現地天気は区別する。
- **裁定・体力・採集・釣り・資源補充・災害・対戦・日記経験・LLM供給・オンライン同期・世界保存は変更しない。** 旧版 `ai_core.updateWeather` の季節別ランダム天気／悪天候体力等へ接続しない。現行Nativeには従前の屋外実天気取得がなく、通信なしでは元の表示へ戻る。旧 `ui_controller` の雨雪overlayを参考にcanvas内へ限定した。

### 四季のタイル

- 既存 `NativeCalendar.snapshot` の端末日時／保存済みzone・hemisphere／language判定をそのまま利用する。暦の編集を復活させず、位置情報で半球・季節や時刻を変更しない。既存の季節判定が現実月基準であることと、新たな現実暦への強制変更は別。
- `data.js` の `defaultCatalog`／`island_shared`生成資産を保持。元terrain cropは585×585、表示scale .1が基本であり、島の実chipは可変寸法・可変scale。固定32px等の別タイル規格を導入しない。`view_renderer.drawAsset` の同じ矩形・反転・描画順へ、表示用offscreen画像だけを渡す。衝突・経路・assetキー／所有は変更しない。
- 草地と森／植物、道の周囲の草を加工する。春は明るい草色と小花色、夏は濃い緑、秋は黄橙と落葉色、冬は低彩度と雪色。道は冬も茶色の視認性を残す。同一source cropには同一加工を適用し、透明形状をsource-atopで保持。512px上限の表示cache、最大192件・超過時は最古を除去。元PNGは上書きしない。
- 森の `palms`／`palms_*` は上記の色加工より先に新しい四季PNGを描く。既存 `nature` 識別子・資源・進行・矩形・反転・衝突・経路を保持し、同じ足元と中央へ縦横比を保って収める。読込前／失敗時だけ従来画像へfallback。四季PNGを起動時に先読みし、演出停止でも季節の静止画像は表示する。
- 本人が添付した `field_2.png` を画風参考として既存ログイン済みGeminiへ送信し、広葉樹3本×四季2×2を1回生成。元2048×2048 RGBAは透明背景（角A=0）。生成元SHA256は `822fa0d8c927058e95d590f8959855dd9baaae4c7682077b33b71add52cfe000`。`scripts/experimental/prepare_forest_seasons.ps1` が全セル共通の(60,180,907,755)を切り出して512×427へ縮小する。最下端の季節差は元1024セルで7px以内。原本はローカル証拠へ保持し、完成済み原画を上書きしない。Adobeはログイン画面までで画像送信／処理なし、透過済みと分かり利用不要と訂正した。

| 現行の描画経路 | 季節・天気・歩行の適用 |
| --- | --- |
| Native島／家・カジノの屋外建物と周囲 | 共通drawAssetで全grass／road／森に季節。建物の壁・屋根／海・水・橋・岩山／現物アイコンは素材の意味・視認性を保持するため季節加工しない。屋外天気を上乗せ。同じ子の8方向表示 |
| 森／山の探索小窓 | 実経路で歩く同じ子の向き／歩行を共用。背景は専用の風景絵でありmap chipではなく、季節画像の描き下ろしは残件。屋外島の季節差分を窓背景の完成扱いにしない |
| マイホーム室内 | `myhome_map_core`所有。床・家具は室内のため季節／降水なし。実room座標で歩行・停止。sleepは既存処理 |
| カジノ室内 | `casino_map_core`所有。床・設備は室内のため季節／降水なし。本人／dealer／実visitorに同じ人物描画。定位置の人物は静止 |
| 師匠／通信窓・カード盤面／立ち絵 | 移動していないため歩かせない。人格・声・絵・登場資格／所在条件を保持 |
| HTTP版 | Nativeと同じscene／各室内renderer。HTTPS／OS許可・配備先が別途必要。実Safariは未検証 |
| 旧版の店舗／城／ダンジョン等 | 旧描画／進行を保持。Nativeから未接続の領域を現行の対象mapと偽らない。旧版全人物の歩行置換・全進化姿への適用は今回未実装 |

### 屋内の8方向・4コマ歩行（2026-12-30）

本人の追加指定を優先し、生成14姿はNativeの家／カジノ室内専用。島と探索小窓は従来の表示を保持する。冒険家・建築士の30分巡回とコンパス招待の島内移動は引き続き描画しない。実所在・経路・到着・在室資格は変更しない。将来のダンジョン／城での使用は今回接続していない。

- `*_indoor_walk.png` は原本を残した128pxセル、4列×8行（下・左下・左・左上・上・右上・右・右下）。robot／seed／spirit／ghost／stone／magician／beetle／balloon／bird／machine／dragon／adventurer／builder／dealerの全14姿。元・整列SHA256と表示アンカーは[素材台帳](../../word/assets/indoor-walk-provenance.json)。Gemini生成原本と旧 `*_dungeon_walk.png` は上書きしない。
- 家／カジノ所有rendererだけが共通characterのinterior=trueを指定する。通常起動でも当該屋内人物の画像を遅延読込し、未読込／読込失敗は旧画像へ戻す。検証用pack注入は別の非永続APIであり、通常起動の条件ではない。島からは新画像をロード／選択しない。
- 全方向・全コマで倍率を一定にし、縦横比を保ち、画像下端111pxを足元表示基準へ合わせる。尾／杖を物理的な支持脚とは断定しない。実座標差から歩行周期を進め、停止はframe0。演出停止／OS動作軽減もframe0。dealerと実visitorは移動しない限り静止。
- 家は既存の屋外実歩行後にROOM_DOORへ入室し、家具配置を避ける既存roomPathでROOM_STARTへ進む。入室途中もworld.homeTravel／stopを用い、既存のベッド・家具・退出経路と2tiles/secを共有する。室内rendererの所有はmyhome_map_coreのまま。停止／再読込は経路を取り消し、現在位置を保持する。旧roomなし保存の互換は保持する。
- カジノは14×10の室内座標とBFSを持ち、壁・卓・椅子・実visitorのセルを避ける。`casino.room`のx／y／dir／routeは言語非依存で、原命令turn／kindと照合。入場は入口(7,9.5)→(7,7)、話しかける場合は実相手の一歩手前、カード作業／対戦は卓の手前、退出は入口まで2tiles/secで歩いてから屋外へ戻る。停止はpaused=trueと空経路を保持し、出口／相手と同じ座標で止めても次pulseで勝手に退出／会話しない。次の明示命令でのみ停止を解除する。屋外game.x/yを室内移動で書換えない。既存の対戦裁定・原カード・履歴・音声主体は保持する。
- 対面会話は`indoor.approach`中に生成供給／dueを作らず、相手の実在と到着を確認してから既存offerを開始する。不在・途中停止・再読込は会話を止め、自動再試行しない。通常返答後の屋内歩行待ちだけUIのpulseを許可し、到着後に既存の一回の表示／音声へ進む。新しい音声生成枠は設けない。

伏せ札・host実行方式も、採用された実matchを`room.tableMatch`で参照して相手／卓へ近づく。`sealed`の原カード・裁定・履歴は変更せず、架空の旧casino命令を追加しない。途中停止位置を保持し、次の明示対戦操作が受理された場合だけ再び近づく。自由裁定方式とともに、到着前は盤面／既存読上げを開始しない。

**画像品質の残件**：全14姿を技術的に接続したが、自然な周期・物理的接地・人物間縮尺は最終承認済みではない。robot／ghostの横向き、magicianの歩幅、beetle／dragonの方向識別、machine／冒険家／建築士／dealerの横2・4コマの支持脚交代等が弱い。生成し直したことや画素差の機械的警告0を、自然な歩行の完成証拠にはしない。[全14比較](../../word/assets/walk-prepared-all14-overview.png)、[dealer全32コマ](../../word/assets/walk-dealer-draft.png)。

### 屋内接続の検証（2026-12-30）

- 全14の元／整列画像hash、512×1024／RGBA、8方向×4コマのcropと可視領域、停止／再移動／軽減を確認。通常同梱画像を使う七言語×11姿×島・家・カジノ＝231描画経路を`environment-UpDEKY`で確認し、各言語の比較画像、四季・継ぎ目、全14の448コマを目視した。[実画面の比較](../../word/assets/indoor-map-comparison.png)。画像品質の残件は直上のとおり。
- `experimental_word_environment.test.js`23件＋`experimental_word_llm_native_indoor.test.js`6件＝29件。入退室、相手前への到着前供給禁止、三相手の伏せ札対戦経路と原command／match非変更、停止／再読込、旧roomなし保存、不正な出所拒否、出口／相手と完全一致での停止を検査する。全登録Node回帰の原結果と自動分類外10ファイルの手動依存照合はCURRENTのローカル証拠を参照する。
- 最終全回帰`word-verification-zVcsx2`は165ファイル・4,320件成功、46実行checkすべてpassed・未実行0、七言語16323成功。raw statusは自動分類外10件とreading:not_recordedのためincompleteのまま残し、別の手動依存照合で未知0を記録した。HTTP用のローカルbundleでも新14PNGすべてがpublic manifestに含まれることを確認し、配備・公開はしていない。
- `native-visitors-HV3WWu`は二人物の実入力→接近→各3発言・声主体・連絡先／水・七言語2幅と再開、`native-casino-reKRMa`は実建築／実入場・448コマと七言語2幅、`native-furniture-2C10wl`は家の家具回避／原石の出入れ・配置と保存再開を確認。`native-battle-presentation-9qAl4X`と`native-sealed-chat-TbGjR8`は二対戦方式の到着後表示・既存の声順序と七言語／再開を確認した。
- すべて専用の非表示検証profile・模擬モデル／音声／天気／位置。本人保存・実モデル／TTS・実GPS／天気は使っていない。通常sandboxでのGPU起動失敗と先行工具の失敗も原ログを保持し、成功した別runに置き換えて消さない。実GPUのFPS、実サービス／公開HTTP・Safari、本人受入は未確認。Steam実機・権限・キー・公開は保留。

### 素材制作記録（屋内導入前の経過）

以下の「未生成dealer／本編採用0／仮表現」は各制作時点の記録。現行の採用範囲と残件は直上を優先する。

2026-12-30・builder初稿受領（最新）：本人指定 `Gemini_Generated_Image_b56ca3596846ca8a.png` をDownloads非変更で `builder-walk-gemini-source.png` へcopy、SHA256 `44a028fb693501afeb43a5582b10593b8a0e3a9e3bed0ad638fbc3ae4997bdda` 一致。1408×2816／各352角、`walk-art-builder-d0208d7c` 静的／motion警告0、可視最下端324～337px。元参照／全32コマで白いhelmet・顔／作業服・toolbelt／bootsと8方向を比較。横向き2／4コマの反対足踏替えが読み取りにくく、自然な周期・helmet印／手元の細部・物理的接地／原参照縮尺は最終確認を残す。静的警告0だけで完成としない。

整列候補 `walk-prepared-builder-b4e4fc73`／audit `walk-art-builder-c55a0a81` は5,095,113→231,469bytes、128セル／画像下端111px・physicalFootAnchorVerified:false／approvedForGame:false。整列32コマと実captureを目視。独立preview `walk-preview-renderer-evgJxG` は32コマ位置／停止再開・動き軽減通過、errors0／外部通信・model・TTS・GPS0、既存Electron非推奨警告保持・exit0。七言語16323／文書リンク・diff check／原本とcandidate hashを検査。比較PNGと文書だけを変更し、ゲーム／工具ソース・本人起動状態／保存・声／資格・Steam全保留を保持。本編renderer／全回帰／工具テストは今回再実行せず、試遊discovery77pending／errors0・新実読／ackなし。候補13姿・未生成dealerのみ／本編採用0。次のdealer元参照を実見し、低い位置の髪のまとめ・burgundy vest／白shirt／黒trousersと原体格を保持する生成文 `dealer-walk-generation-prompt.txt` を準備。全14姿の最終採否・自然な周期／接地／縮尺・全map renderer接続は未完。

2026-12-30・adventurer初稿受領（当時の記録）：本人指定 `Gemini_Generated_Image_244dc0934b01d1f3.png` をDownloads非変更で `adventurer-walk-gemini-source.png` へcopy、SHA256 `74ee59c293aae1527d6160ce6c172cd745f6ac6976c6b6b7d92139c65de7b3fb` 一致。1408×2816／各352角、`walk-art-adventurer-7594ab21` 静的／motion警告0、可視最下端337～346px。元512角参照／全32コマを実見し、顔／茶髪・羽付き帽子／革jacket・緑shirt／boots・大型backpackとrollを維持、8方向の描き分けを確認。横向き4コマ目の反対足の踏替えは読み取りにくく、自然な周期の最終確認を残す。静的／motion警告0だけで歩行完成としない。

整列候補 `walk-prepared-adventurer-89303d31`／audit `walk-art-adventurer-f2c1bdea` は5,941,838→332,186bytes、128セル／画像下端111px・physicalFootAnchorVerified:false／approvedForGame:false。整列32コマと実captureも目視。独立preview `walk-preview-renderer-PTANjD` は32コマ位置／停止再開・動き軽減通過、errors0／外部通信・model・TTS・GPS0。既存Electron非推奨警告を保持、exit0。七言語16323・文書リンク／diff check・原本／candidate hashを照合。ゲーム／工具ソース変更なし、本編renderer／全回帰／工具テストは今回再実行せず。試遊discovery77pending／errors0・新実読／ackなし。比較PNGをガイドへ掲載、候補12姿・未生成builder／dealerの2姿、本編採用0。次のbuilder参照を実見し、元の白いヘルメット／作業服・頭身を保持する生成文 `builder-walk-generation-prompt.txt` を準備。全14姿の自然な周期／接地／縮尺・採否・全map renderer接続は残件で、保存／声／資格／Steam全保留と起動状態を保持する。

2026-12-30・dragon修正候補受領（当時の記録）：本人指定 `Gemini_Generated_Image_9ace9de1258d25d5.png` を初稿／Downloads非変更で `dragon-walk-gemini-revision-source.png` へcopy、SHA256 `ae5a944351ecb1b02efcb33237aece94b7c86fdb34af4510450d7e857f0681fb` 一致。1408×2816／各352角、`walk-art-dragon-0df4abf9` 静的／motion警告0、最下端322～341px。初稿・元参照／修正32コマを比較、白い体・青い目・金色の角／腹／翼は維持。腹／足の描き分けに変更はあるがleft/down_left、right/down_rightの顔／体の向きは依然近く、識別不足は解消扱いにしない。修正候補を保持し、方向・自然な周期／物理的接地・原参照縮尺の最終調整を残す。本編採用0。

整列候補 `walk-prepared-dragon-22614281`／audit `walk-art-dragon-fb24e834` は6,405,271→459,000bytes、128セル／画像下端111px、原本hash保持・physicalFootAnchorVerified:false／approvedForGame:false。全32コマの整列contactと実captureを目視。独立preview `walk-preview-renderer-8U75aJ` は32コマ位置・停止再開／動き軽減、errors0／外部通信・model・TTS・GPS0。既存Electron非推奨警告を保持、exit0。七言語16323／文書リンク／diff check成功。変更は比較PNGと文書のみ、ゲーム／工具ソース・本人起動状態／保存／声・全保留を保持、本編renderer／全回帰／工具テストは今回再実行せず。試遊discovery77pending／errors0・新実読／ackなし。初稿と修正版をガイドで比較できるようにし、未生成adventurer／builder／dealerの制作を先に進め、方向識別は全体調整の残件として追う。一人だけの接続で完成にせず、全14姿の採否／全map renderer接続は未完。

2026-12-30・dragon初稿受領（当時の記録）：本人指定 `Gemini_Generated_Image_8ec2ffb941b786e1.png` を元非変更で `dragon-walk-gemini-source.png` へcopy、SHA256 `2c6c1094757373634c84e19f458399cc8be303013285a422cc1764a28eea6a31` 一致。1408×2816／各352角、`walk-art-dragon-2f806c49` は静的／motion警告0。元参照／全32コマを比較し白い体・青い目・金色の角／腹／翼と足の踏出しを確認。ただしleftとdown_left、rightとdown_rightの体／顔の向きが近く、8方向の識別が不十分。真横と手前斜めの描き分け修正が必要で、本編採用しない。原本の可視最下端は327～341pxで異なり、尾と物理的足の接地も手動確認を残す。

dragon整列候補は `walk-prepared-dragon-4f66a1c3`、audit `walk-art-dragon-1d1a7822`、6,380,229→434,584bytes。既定128セル／画像最下端111px・原本hash保持・physicalFootAnchorVerified:false／approvedForGame:false。原本／整列後の全32コマと実preview captureを目視。独立preview `walk-preview-renderer-NpfXjJ` は32コマ位置・停止再開／動き軽減、errors0／外部通信・model・TTS・GPS0。既存Electron console-messageの非推奨警告を保持、検証exit0。PowerShell5にないConvertTo-Json -AsArrayでindex作成だけ一度失敗し、results配列へ修正して既存工具を再実行、ゲーム／工具ソースは非変更。七言語16323・文書リンク／diff checkとhash照合を実施し、本編renderer／全回帰／工具テストの再実行はしない。候補は計11姿、未生成adventurer／builder／dealerの3姿。本編採用0。修正文はローカル `dragon-walk-direction-revision-prompt.txt`、初稿を上書きせず全4列×8行の修正版を受領する。

2026-12-30・machine修正版と離席中の独立検証：本人指定 `Gemini_Generated_Image_85ff799fa460eae7.png` を元非変更で `machine-walk-gemini-revision-source.png` へ保存、SHA256 `f323a37f13b32f5cd453fb9eab2ed5cc212d2d1c1d5b357000bcc65c41d0604e` 一致。`walk-art-machine-7f5ca170` は静的／motion警告0。元参照・全32コマ・原寸足元を比較し左右の踏出し／持上げ改善を確認。ただし2／4コマの反対足の識別・自然な周期の最終承認は未完。初稿を保持し、修正版と10姿の整列候補比較をPLAYER_GUIDEへ掲載。本編採用0、残4姿（dragon／adventurer／builder／dealer）は未生成。以下の日付付き受領経緯は当時の記録であり、現在の候補数は最新受領段落と一覧を優先する。

素材整列工具 `powershell -NoProfile -File scripts/experimental/prepare_walk_sheet.ps1 -Source <png> -Character <skin> [-Frames 4] [-CellSize 128]` を追加。全14ID・3～5コマ対応。原本を上書きせず、シート全体に共通の倍率／NearestNeighborを使い、元セル中央のXを維持する。αが非0の最下端を既定128セルの111pxへ合わせ、余白とhashを検査。色／αを塗り直さず、縮小後の下端欠落は整数平行移動で補正。尾・杖等の最下端は物理的な足ではないため `physicalFootAnchorVerified:false`、`approvedForGame:false` を固定し、自動で本編へ登録しない。人物間の原参照縮尺・自然な周期・物理的接地の手動調整は残件。

出力はローカル `verification-runs/walk-prepared-<skin>-<id>/candidate.png` とmanifest（出所hash／共通倍率／各セル境界／平行移動／監査先）。`test_prepare_walk_sheet.ps1` は14ID・3～5コマ・薄いα16縁・原本hash・8方向と非承認保持、破損4種拒否の計18ケースを検証。`node scripts/experimental/smoke_walk_art.js --index <prepared-index.json>` は独立した非表示Electronで監査previewのみを表示し、本編を読み込まない。引数は `{character,directory}` 配列、または同要素を含むresults。専用一時profile／権限拒否／外部通信拒否／180秒watchdog、各方向のCSSコマ位置・静止枠・Pause再開・prefers-reduced-motionを検査し、画像とreportを保存する。コマseekとページ操作検査は再読込で分離し、手動WAAPI状態を混ぜない。

今回の成功証拠：`walk-prepare-tests-a17433e8` 18通過、`walk-preview-renderer-wiLUaK` 模擬14シート440コマ位置、`walk-preview-renderer-nA4Vwd` 実10シート320コマ位置、双方errors0／外部通信・model・TTS・GPS0。実10姿の全32コマ整列contactと一覧、machineの実captureを目視確認。`walk-prepared-batch-ddfa7472/index.json` は52,813,172→3,876,270 bytes、各512×1024／decoded2,097,152bytes。これは素材容量であり本編FPSの測定ではない。`walk-preparation-validation-20261230/checks.json` はPS2構文・JS構文・日記監査・七言語16323成功。初回GPU helper起動失敗、空ページCDP timeout、seek残留でPause／reduced失敗した各runも保持し、修正後成功と区別。ゲームコード変更なし、本編renderer・実サービス／GPSは再検証していない。追加依存planが新工具3本を未分類としたため全Node回帰を実行し、`word-verification-9gNdir` は163files／4291pass・27checks通過、未実行0。raw summaryは工具3本reviewRequiredのためincomplete、reading:not_recordedを保持。工具全ソースの手動依存照合は `walk-preparation-validation-20261230/dependency-review.json` へ別記し、不明な工具依存0。ブラウザー操作はnative pipe不在／host unavailableで新生成不可、別モデル・課金へ切替なし。

2026-12-30・machine初稿受領：本人手動Geminiの `Gemini_Generated_Image_4f496c84455976a4.png` を元非変更で `machine-walk-gemini-source.png` へcopy・hash一致。SHA256 `87e8866e6f10c43cb4aa4e6ef5a5ae44ab69998c5942f6b93d1f165b31850cbb`、1408×2816／各352角、`walk-art-machine-6dbf4ab5` は静的指摘0・motion警告0。元参照／全32コマと原寸左右足元 `side-feet.png` を実見し、真鍮色・丸い頭／レンズ・胸パネル／黒い関節・後ろの巻き鍵を確認。ただしleftの1／2／4コマは足がほぼ同位置、rightも4コマ目が中立姿勢に戻り交互の反対足踏出しが不足。左右の足位置を明確な4段階へ修正依頼し、本編へ採用しない。最下端330～339pxの88%接地整列・自然な周期／最終採否・全renderer接続も未完。初稿と比較を保持しPLAYER_GUIDEへ掲載。実Gemini画面／会話ID・モデル／残枠は本人PNG受領のため今回未確認。

2026-12-30・bird修正版受領：本人手動Geminiの `Gemini_Generated_Image_311b5052be28756c.png` を初稿／Downloads非変更で `bird-walk-gemini-revision-source.png` へcopy・hash一致。SHA256 `8ea2744a5c754123555ac598bbdc0310d23683e87ca2800822b72ed8219da726`、1408×2816／各352角。`walk-art-bird-00d6dea7` は静的指摘0・motion警告0。修正／初稿の32コマ・元参照と双方の原寸 `side-feet.png` を実見し、左右の足の踏出し・前後差・持上げが加わったこと、冠羽／羽模様・水色の体・橙のくちばし／足を確認。他6方向も比較。自然な周期再生・最下端333～343pxの88%接地整列／最終採否・全renderer接続は未完、本編採用0。初稿を保持しガイドへ修正版比較を追加、次はmachineを制作。今回ゲーム／工具JS変更なし、全回帰／本編renderer・実ブラウザー周期は未実行。本人提供PNGの受領であり実Gemini画面／会話ID・モデル／残枠は未確認。

2026-12-30・bird初稿受領：本人手動Geminiの `Gemini_Generated_Image_a6154dd6a5055adf.png` を元非変更で `bird-walk-gemini-source.png` へcopy・hash一致。SHA256 `b3ea5b3bde3808f38bd83b6e12102b2507181ff95521ca9fec1405ec70092ca3`、1408×2816／各352角。`walk-art-bird-b6afaf72` は静的指摘0・motion警告0、各方向可視4種類。元参照と32コマを実見し水色の体・巻いた冠羽／羽模様・橙のくちばし／足を確認。ただし左右行の足元を原寸の `side-feet.png` へ並べて拡大確認すると、4コマとも足がほぼ同位置で、機械的な画素差は歩行の証明にならなかった。左右の交互踏出し・持上げを先に修正依頼し、本編へ採用しない。最下端334～343pxも88%接地線に未整列。初稿と比較を保持しPLAYER_GUIDEへ掲載。実周期／最終採否・全renderer接続は未完。本人PNG受領で、実Gemini画面・会話ID／モデル・残枠は今回未確認。

2026-12-30・balloon受領：本人手動Geminiの `Gemini_Generated_Image_5d3ea387939e365e.png` を受領。Downloadsを変更せず `balloon-walk-gemini-source.png` へcopy・hash一致、SHA256 `a49e2ccb2a3b17b888f44a3d080aff2c3d5cd3366a21df62daf3abd594af84b5`。1408×2816／各352角、`walk-art-balloon-640aa10e` は静的指摘0／motion警告0、全8方向可視4種類。元512角参照と全32コマを実見し、球形の体・黄／橙／緑の配色、黒い目／頬／笑顔・小さな腕と橙の足、8方向と交互の足のコマ差を確認。最下端325～332pxで指定88%接地線は未整列、自然な周期再生／最終採否・本編接続は未完。比較をPLAYER_GUIDEへ追加し、本編採用0を保持。次はbird。本人提供PNGの受領で、実Gemini画面・会話ID／モデル・残枠は今回未確認、別サービス・課金への切替なし。

2026-12-30・beetle修正版受領：本人が同じGemini会話で左右の直立体格への修正を送り、`Gemini_Generated_Image_2258279c8ff975ed.png` を指定した。初稿・Downloadsを保持し、ローカル `beetle-walk-gemini-revision-source.png` へcopy・hash一致。SHA256 `a359aa736db09593dc224b236cbe19b766f89c492f05c694da0b03ab0df6b3d3`、1408×2816／各352角、`walk-art-beetle-9371677a` は静的指摘0・motion警告0、全8方向可視4種類。修正／初稿の32コマと元参照を並べ、左右の横長・前傾が解消し、頭が腹の上にある直立姿・角／甲殻／橙の腹を確認。他6方向も比較したが、左右と斜めの見分け、周期再生／自然さの最終確認は残る。最下端318～335pxで88%接地線への整列も未完。今回本編採用せず、修正比較をPLAYER_GUIDEへ掲載して次はballoonを制作する。実ブラウザー周期／全回帰・本編rendererは今回未実行、ゲームJS非変更。

2026-12-30・beetle初稿受領：本人がGeminiを手動操作し `Gemini_Generated_Image_08eff6d44f204218.png` を指定。Downloads原本を変更せず、ローカル `beetle-walk-gemini-source.png` へcopy・hash一致。SHA256 `2f5149c7ab070db98a959542d0b70dfcb671b471ea716f8f1d5fb4b3e9eb9c0b`、1408×2816／各352角。`walk-art-beetle-70e12e4c` は静的指摘0・motion警告0、全8方向可視4種類、最下端328～337pxで指定88%接地線は未整列。元参照と全32コマを実見し、茶色い角／甲殻・橙の腹・顔は維持されるが、left／rightは胴が横長で前傾し、元参照の直立した体格と不一致。**左右の体格修正を先に依頼し、採用しない。** 初稿・検査証拠とガイド比較を保持。実周期再生・最終整列／本編接続は未完。本人提供PNGの受領であり、Gemini画面・会話ID／実モデル・残枠は今回未確認。

2026-12-30・magician受領：本人が同じGemini参照へ生成文を手動送信し、ダウンロードした `Gemini_Generated_Image_c89c32612efea249.png` の保存先を指定した。元Downloadsを変更せず、ローカル `magician-walk-gemini-source.png` へcopyしてhash一致を確認。SHA256 `08b97af3ceedad145b2c244567dd1e13a34b03ac34aa56ba2035c13a66d5fc0e`、1408×2816／4列×8行・各352角。`walk-art-magician-1716366e` は透過／空コマ／境界／同方向足元差の指摘0、全8方向に可視4種類・motion警告0。元512角参照と32コマをチェッカー上で実見し、紫の顔・帽子／服・杖と8方向の描き分けを確認した。横／斜め方向の歩幅は小さく、最下端327～338pxは指定88%接地線に未整列。周期再生・接地整列・自然さ／最終採否は未完。本編採用0を保持し、候補比較をPLAYER_GUIDEへ掲載。実Gemini画面／会話ID・使用モデル・残枠は今回こちらでは未確認、別モデル・API・課金への切替なし。

2026-12-30の現在地：本人添付を実見後、spiritはGemini会話 `05315f190aa9d5e6`、ghostは `5aca514966167d20` で各8方向×4コマを1回生成し通常download。spirit原本SHA256 `ed81e15672e9d98760ee99486ebab616700d4e7a776023c6307b6df24773bca1`、ghost原本SHA256 `1cd283c07497d421bb80ec02f42fb73fc412363311f796ad0d9996687a0770c8`。双方1408×2816／各352角、audit静的指摘0。元512角参照と全32コマをチェッカー上で実見し、人物の顔・配色・8方向／コマ差を確認。spiritは葉フードと小さな足、ghostは脚を追加せず腕／裾／尾の浮遊周期を維持。ghostの横向きコマ差が小さいため改善対象。再生／最終採否・接地整列／本編接続は未完。原本・contact/report/previewはローカル `walk-art-spirit-3b52ff4a`／`walk-art-ghost-f35e6d02`、候補比較をPLAYER_GUIDEへ掲載。本編JS・七言語catalog／保存・声は非変更、ゲーム全回帰／本編rendererは今回再実行していない。

| 全14姿 | 専用画像の制作状態（2026-12-30） |
| --- | --- |
| robot | 候補32コマ、静的検査・再生表示済み。横向きの動きを改善、採用保留 |
| seed | 修正候補32コマ、静的検査・再生表示済み。最終接地整列・採否は未完 |
| spirit | 候補32コマ、静的検査／元参照との目視済み。再生・採否未完 |
| ghost | 候補32コマ、静的検査／元参照との目視済み。横向きの動き・再生・採否未完 |
| stone | 候補32コマ、静的検査／元参照との目視済み。再生・採否未完 |
| magician | 本人が手動生成した候補32コマを受領、静的検査／元参照との目視済み。歩幅・再生・採否未完 |
| beetle | 修正候補32コマで左右の横長・前傾を改善、初稿／元参照と全コマ比較済み。左右と斜めの識別・整列／周期・採否未完 |
| balloon | 手動生成の候補32コマを受領・元参照と全コマ比較／静的検査済み。整列／周期・採否未完 |
| bird | 修正候補で左右の踏出し・持上げを追加、初稿／元参照／全コマ・足元拡大比較済み。整列／自然な周期・採否未完 |
| machine | 初稿と修正版32コマ・元参照／足元拡大を比較済み。左右の踏出し改善、反対足の識別・自然な周期／最終承認は残件。未採用 |
| dragon | 初稿／修正候補32コマと元参照を比較、両候補の整列・独立preview検査済み。左右と手前斜めの識別不足は残件。自然な周期／物理的接地・採否未完 |
| adventurer | 初稿32コマ・元参照比較、整列／独立preview検査済み。顔／服・リュック／8方向を確認、横向きの反対足踏替え・自然な周期／接地・採否未完 |
| builder | 初稿32コマ・元参照比較、整列／独立preview検査済み。横向き2／4の反対足踏替え・helmet印／手元の細部・自然な周期／接地・採否未完 |
| dealer | 参照準備済み、未生成 |

stoneは会話 `01cb182bed3cb329` の送信本文と完成を後から確認できた。実際の送信は同じ条件の英語版1件で、二重生成なし。通常download原本SHA256 `a9429877cf834797f01865b764f4a4299e8ebcc023bbd3cff2e44744c03a9997`、1408×2816／各352角、`walk-art-stone-90351ed6` の静的指摘0。元参照と全32コマを比較し、岩の顔・体形／配色と交互の足運びを実見。再生・最終採否／本編接続は未完。本人のChrome左・VS Code右の配置を保持し、旧ウィンドウ座標で操作しない。本文／画面遅延時は重複送信せず確認する。当時のmagician添付待ちは上記手動生成PNGの受領で解消。以下の12-29の素材数は当時の記録で、現在は6姿の候補・残る8姿未生成。

2026-12-29最新の素材作業（以下の「他13姿」はこの作業前）：本人のseed添付を実見し、Gemini会話 `80e60e776b7dbd03` で初稿と修正稿を各1回生成、通常downloadした。初稿SHA256 `69844aa6f0522c5ce1091d7bfa573a742e41f7889a55e30d30c85d3d065e1e2a` はdown/upの足元差2項目・横向きの動き不足を観測。修正稿SHA256 `afba0e68daa9cec8008f708bc9caa8cf8963c8c6ccdcbd6b6f77faed8a482546` は1408×2816／各352角、透過・空コマ・境界・同方向足元差の工具指摘0。全32コマを初稿・元参照と比較し、8方向の顔／葉／つぼみと配色、根足のコマ差を目視した。接地最下端は全体314～326pxで完全同一線ではなく、本編の足元整列・最終採否は未完。本編採用0、他12姿は未生成。原本と初稿を保持し、[ガイド](../../word/PLAYER_GUIDE.md)に候補比較を掲載する。

再生工具の実ブラウザー確認で大きいPNGが空表示になる不具合を発見。`audit_walk_sheet.ps1` はbase64画像をCSS変数へ入れる方式から直接background-imageのstyleへ変更した。旧preview／失敗記録は保持。新しいrobot／seedの単体previewをChromeで実見し、静止対照と周期表示・コマ変化を確認した。人物の採用・全人物完成を意味しない。最終ローカル証拠は `walk-art-robot-ec174833`／`walk-art-seed-cba9df73`。模擬6画像＋全14参照の工具7項目、PowerShell構文、日記監査、七言語16323は成功。ゲームJS変更・全回帰／本編rendererの再実行なし。

次のspiritは本人が手動添付し、新鮮なChrome画面で葉フードの四方向参照を実見できた。その後の条件入力 `set_value` と確認 `get_window_state` がtimeout。入力反映は不明で、spiritの送信／生成は未確認。次は同じ未送信欄を新鮮な画面で確認してから続け、重複送信しない。ゲーム起動停止・Chrome再起動・課金／資格操作なし。

2026-12-29素材制作の続き：本人添付のロボット原画をGeminiで実見し、会話 `a6de2725923443dd` へ8方向×4コマを1回依頼。原本 `Gemini_Generated_Image_deedd4845e603353.png` は1408×2816 RGBA、4列×8行の各セル352角、SHA256 `b11491fe84a1abf79f48bd75b7360b4906495d354e5d73f14b64f8ed6e174c68`。ローカル証拠へ保存し、全32コマをチェッカー背景へ並べて目視した。方向・顔／青と黄の配色は維持、透過・空コマ／境界・足元の静的検査は問題0、最下端は343～345px。コマ間の動きが小さい方向があるため、自然な周期の再生確認・採否は未完。**本編には未採用で、ロボットだけの完成でも全人物完成でもない。** 他13姿の新規画像は未生成。次のGemini画面取得／再接続が連続timeoutし、本人へ軽量seed参照の手動添付を依頼している。

素材工具は `scripts/experimental/prepare_walk_references.ps1 -PoseFile <poses.json>` と `audit_walk_sheet.ps1 -Source <png> -Character <skin> [-Frames 4]`。前者は既存 `DUNGEON_SPRITES` の対象14姿×4方向の `{skin,poses:{down,left,up,right}}` 配列を受け取り、原PNGを変更せず各512角の参照・全人物比較・出所／crop／hash manifestをローカル証拠へ出す。今回のposes.jsonは当該辞書の対象定義だけから抽出した。builder／dealerは既存定義が元PNG下端より29px大きいため、canvas同様に可視sourceだけを切り、元の縮尺・余白を保ってmanifestへ記録する。ゲームの既存定義は修正しない。

後者は3～5コマ×8方向の寸法／透過・空コマ／境界／同方向内の足元差を調べ、`contact.png`／`report.json`／外部通信のない単体 `preview.html`（左は静止、右は周期、停止／再生とOS動き軽減対応）を作る。画素検査だけでは方向・同一性・動きの自然さを認定せず、`approvedForGame:false` と手動確認必須を常に保持する。入力原本を上書きしない。再生プレビューのコマをゲームへ自動登録する機能はない。

2026-12-30：同工具に方向別の可視コマ重複／隣接差分と下半身差分の参考値を追加。双方alphaが32未満の画素を除いた可視領域の和集合で比較し、完全同一の可視コマが3種類未満、またはRGBA差の合計32以上の画素が隣接全組で最大1%未満なら `motionWarnings` へ警告する。これは静的な `issues` と別の補助情報で、細かな描き直し・体の揺れと正しい足運びを識別できず、警告0でも自然な歩行や採用可を意味しない。robot／seed修正版／spirit／ghost／stoneは各32コマの再検査で静的指摘・機械警告とも0だったが、既知の横向き改善・手動周期確認・接地整列・本編採否の残件を保持する。

`powershell -NoProfile -File scripts/experimental/test_walk_sheet.ps1` は3／4／5コマの模擬歩行、同一コマ、微小描き替え、空コマ、不透明背景、境界接触、足元差、不整寸法の10ケースを検証する。今回 `walk-sheet-tests-60249e08` は10通過。実素材の再検査は `walk-art-robot-3c06ca43`／`walk-art-seed-91c6e127`／`walk-art-spirit-a3d22106`／`walk-art-ghost-bdce9f17`／`walk-art-stone-166f5f4d`。この工具変更でゲームJS・画像原本を変更せず、本編renderer／全回帰を再実行済みとはしない。

magicianの操作経緯：参照は本人が添付し、再起動前にChromeで実見。本文入力／画面取得がタイムアウトし、本人が空欄と確認した。再起動後はnative pipe不在／browser access host unavailableで画面一覧も取得不能だったため、本人が手動でGeminiへ生成文を送り、上記のPNGを受領する流れへ切り替えた。今回こちらからブラウザーを操作せず、送信を重複しない。候補は計6姿、残るbeetle／balloon／bird／machine／dragon／adventurer／builder／dealerの8姿は未生成。ゲームJS変更なし、全回帰／本編rendererは今回再実行していない。

- 現行Nativeの本人11種族（robot, seed, spirit, ghost, stone, magician, beetle, balloon, bird, machine, dragon）と登場人物3人（adventurer, builder, dealer）の既存4方向 `DUNGEON_SPRITES`／`*_dungeon_walk.png` を再利用。現在のNative人物は[共有人物owner](word_memory_card_game.md)とwalk／casino.PEOPLEに従う。未解放職・王／隊長・旧版の進化系を追加解放しない。
- 現在の画像は各方向1ポーズで、3～5枚の独立した歩行絵ではない。上体を保持し下部の左右を小さく交互に動かす手続き的strideを4phase（中立→左→中立→右）で描く。斜めは上下の既存cropを傾ける**仮表現**で、斜め専用画像ではない。人物の顔・服・配色を生成で取り替えず、画像追加なしで8方向の接続を検証する段階。専用画像完成とは扱わない。
- 実際に更新された座標差分の角度から8方向を決め、移動距離5表示単位ごとにphaseを進める。描画フレーム数だけで歩かせない。180ms静止で中立、map変更／1秒以上間隔・大きなteleportでreset。render-onlyのMapへ保持し、world／saveの位置・経路・向き／collisionや停止条件を書き換えない。sleep／eatは既存アニメーションを保持。
- 停止／待機するNPCはframe0。登場人物3人のmap上の所在変更は従来から期限・入室で離散的であり、その間を新しい経路で歩かせたり、森に未表示のNPCを出現させない。動き軽減・演出停止では静止pose。人物別の人格・声・資格・画像・保存を共用人物へ置換しない。

### 外部サービス調査（2026-12-31再確認）

- 今回再読した[Open-Meteo規約](https://open-meteo.com/en/terms)・[料金](https://open-meteo.com/en/pricing)・[API資料](https://open-meteo.com/en/docs)は、HTTP APIによる定期取得を禁止しておらず、回数制限を守る自動取得として接続する（資料からの実装判断）。無料は非商用、評価・試作と商用subscriptionを区別する。上限は毎分600／毎時5000／1日10000未満、価格表の月30万回、CC BY 4.0帰属表示。商用は専用customer endpointとsecret keyが別途必要で、今回購入／新key・商用接続を実装した扱いにしない。Standard月100万／Professional月500万回は確認済み。現行公式の金額はStripe埋込みのためテキスト取得できず、browser access hostも利用不能。チャットで述べた29ユーロ（第三者の契約実例）／99ユーロ（運営者の2026年記事）は参考額、当日の確定見積ではない。
- [W3C Geolocation](https://www.w3.org/TR/geolocation/)は位置の取得源をGPSに限定せず、secure context／利用者の許可とmaximumAge・timeoutを規定する。Browser版は既存HTTP hostがOpen-Meteoを中継するためAPIのBrowser CORSに依存せず、端末側のHTTPS・OS／browser対応と許可が必要。実Safari／公開HTTPS環境は未確認。
- [Electron公式環境変数](https://www.electronjs.org/docs/latest/api/environment-variables/#google_api_key)はgeolocationにGoogle Cloudのキー・位置API有効化・billing accountが必要と明記する。今回その発行・課金有効化・secret同梱はしない。したがってNativeの実位置到達は未準備／未確認であり、評価flagだけで正常取得できると案内しない。OS位置service等へ置換する実装はしていない。[Google公式価格](https://developers.google.com/maps/billing-and-pricing/pricing)はGeolocation月1万回free／最初の有料帯は1000回5USD、次の帯は4USD。天気の料金とは別。通常起動は天気APIも既定無効のまま、通信なしの表示で継続できる。

ここから下のWxTech／画像生成等は2026-12-29の保持資料で、今回再調査した扱いにしない。採用中のOpen-Meteo／位置serviceの今回確認は上の3項を優先する。

- [WxTech公式API](https://wxtech.weathernews.com/products/data/api/operations/)はAPIキー必須。[実況天気](https://wxtech.weathernews.com/products/data/services/past-live/)は指定地点1km mesh／10分値、[世界予報](https://wxtech.weathernews.com/products/data/api/operations/get5kmMeshGlobalWeatherForecast/)は別5km商品。料金は回数別段階・見積もりで、今回公開の確定金額は取得できていない。[契約の流れ](https://wxtech.weathernews.com/products/data/flow/)は法人向け相談／見積もり／契約。ブラウザーのCORS／Native製品での再配信・cache許容・全対応地域の契約条件は未確認で、無料の一般向けAPIと扱わない。trial申請／キー発行・契約／scrapingなし。
- [Open-Meteo価格](https://open-meteo.com/en/pricing)は評価・試作のfree tierと商用subscriptionを区別。[規約](https://open-meteo.com/en/terms)は無料を非商用、1日10000／毎時5000／毎分600未満とする。データCC BY 4.0の利用許諾と無料APIへの商用アクセス許諾を混同しない。[API](https://open-meteo.com/en/docs)は世界の緯度経度を受け、地域モデルを選ぶ。ブラウザーもNativeも今回は固定server/main経由、ブラウザーへkeyを配らない。商用料金は契約前の未決定であり購入しない。
- [Nano Banana Pro公式発表](https://blog.google/innovation-and-ai/products/nano-banana-pro/)の正式な説明はGemini 3 Pro Image。現時点の[Gemini画像ヘルプ](https://support.google.com/gemini/answer/14286560)／[利用枠](https://support.google.com/gemini/answer/16275805?hl=en)はNano Banana 3と変動するcompute枠を案内しており、Proを指定しただけで旧Proモデルを固定利用できるとは限らない。Gemini AppsのUIで「画像を作成」＋参照画像を使い、現物表示のモデル／残枠を確認する。APIの別従量課金へ切り替えず、追加credits購入・課金有効化なし。
- 既存ChromeのGeminiへWindows操作スキルで接続し、本人添付を画面確認後に森林画像を生成・通常downloadした。画像入口の表示はNano Banana 3、送信欄のモデル表示はNeonであり内部の固定モデルID／残枠は確認できていない。追加credits／契約／キー発行なし。秘密情報／保存・声・証拠を参照画像として渡していない。本人がEscで操作を一時停止した理由は重さであり、生成依頼の撤回ではない。

### 検証範囲（2026-12-29）

- 全登録163ファイル／4291件・41checkを通過。失敗／中断／skip／todo・pending／未実行0。原工具のincomplete（未分類16・reading未登録）は保持し、変更owner／依存・実読範囲の手動照合をローカル `environment-dependency-review.json` へ別記した。全回帰開始後の差分を専用17件・最終構文／七言語／rendererで補うため、単一snapshotとは扱わない。
- 最終専用rendererは18項目、14姿×8方向×4phase、七言語、位置許可／拒否／位置不明／timeout・通信失敗の模擬、屋内外・設定復元／保存非改変。実島／home／casino・四季比較を実見。100frame×14姿の描画251ms（この環境の模擬測定）。実API／GPS／モデル／TTSの呼出0。PNG原本と切出画像の透過・寸法／共通足元を検査した。
- 七言語16323・変更JS19ファイルの構文、素材準備PowerShellの構文／実処理を確認。HTTP bundleの400ファイル／public344と四季PNG／environment4moduleの同梱を確認。外部配備・本人gameの再起動・Steam実機は実施していない。
- 本人手動添付後にロボット候補1枚を生成・検査した。今回の工具検証は、正常・欠け／不透明背景／境界／足元差／不割切寸法の6模擬画像と全14参照の7項目通過。2本のPowerShell構文、日記監査、七言語16323を再確認。元14PNG＋描画定義のGit hash一致15ファイルを確認した。**今回ゲームJS・保存・声・設定は変更しておらず、全Node／ゲームrendererは再実行していない。** 直前の4291件・18項目成功は前節のrunの記録であり、今回の新規歩行絵の実機成功ではない。仮strideの448姿が見える検証も専用画像の完成とは扱わない。

## 確定している将来仕様

- 8方向それぞれの専用歩行絵を3～5コマ、既存人物の同一性・足元／サイズ・透明縁を保って制作・並列比較・実装へ接続する依頼は継続中。既存四方向の加工だけでこの完了を宣言しない。全人物と各描画経路の接続・実画面検証を維持する。

## 構想段階の案

- 外部天気を体力・災害・採集・対戦裁定へ適用する拡張は採用していない。

## 未決定事項・未検証

- 商用天気provider／料金・契約・地域／再配信／cache条件、実GPS・OS拒否とNativeの実到達、実API・offline実機・HTTP公開環境／実Safari。模擬試験を実サービス成功にしない。
- 専用歩行画像の自然な周期／方向識別・接地／人物間縮尺の最終品質、探索窓背景の季節差分、旧版全map／全進化姿、将来ダンジョン／城への接続。実画像は14姿そろいNative屋内へ接続したが、旧領域の完成や本人受入済みとはしない。
- 最新の実行結果は[CURRENT](../../CURRENT_IMPLEMENTATION.md)、操作は[PLAYER_GUIDE](../../word/PLAYER_GUIDE.md)。
