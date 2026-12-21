'use strict';
const fs=require('node:fs'),path=require('node:path');
const rows=[
['iPhoneをマイクにする','Use iPhone as a microphone','将iPhone用作麦克风','Использовать iPhone как микрофон','Usar iPhone como micrófono','Usar iPhone como microfone','iPhone als Mikrofon verwenden'],
['同じネットワークのPCへ音声を直接送ります。接続の合図だけを中継し、Googleへは送りません。画面を開いたまま使ってください。','Audio goes directly to the PC on the same network. Only connection signals use the relay; nothing goes to Google. Keep this screen open.','音频直接传到同一网络的PC。中继只处理连接信令，不发送至Google。请保持此页面打开。','Звук передаётся напрямую ПК в той же сети. Сервер передаёт только сигналы подключения, без отправки Google. Держите экран открытым.','El audio va directamente al PC de la misma red. Solo se retransmiten señales de conexión; no se envía nada a Google. Mantén esta pantalla abierta.','O áudio vai direto ao PC na mesma rede. Só os sinais de conexão passam pelo serviço; nada vai ao Google. Mantenha esta tela aberta.','Audio geht direkt zum PC im selben Netzwerk. Nur Verbindungssignale laufen über den Vermittler; nichts geht an Google. Lass diesen Bildschirm geöffnet.'],
['接続用QRコードを表示する','Show connection QR code','显示连接二维码','Показать QR-код подключения','Mostrar QR de conexión','Mostrar QR de conexão','QR-Code zum Verbinden anzeigen'],
['iPhone接続用QRコード','QR code to connect iPhone','iPhone连接二维码','QR-код для iPhone','QR para conectar iPhone','QR para conectar iPhone','QR-Code zum Verbinden des iPhones'],
['iPhoneの声を録音する','Record audio from iPhone','录制iPhone音频','Записать звук с iPhone','Grabar audio del iPhone','Gravar áudio do iPhone','Audio vom iPhone aufnehmen'],
['接続を終了する','End connection','结束连接','Завершить подключение','Finalizar conexión','Encerrar conexão','Verbindung beenden'],
['iPhoneの録音を聞く','Listen to the iPhone recording','回放iPhone录音','Прослушать запись с iPhone','Escuchar grabación del iPhone','Ouvir gravação do iPhone','iPhone-Aufnahme anhören'],
['マイクの音量','Microphone level','麦克风音量','Уровень микрофона','Nivel del micrófono','Nível do microfone','Mikrofonpegel'],
['接続を待っています…','Waiting for connection…','等待连接…','Ожидание подключения…','Esperando conexión…','Aguardando conexão…','Verbindung wird hergestellt…'],
['接続が終了しました。PCで新しいQRコードを表示して、つなぎ直してください。','Connection ended. Show a new QR code on the PC to reconnect.','连接已结束。请在PC上显示新的二维码后重新连接。','Подключение завершено. Покажите новый QR-код на ПК и подключитесь снова.','Conexión finalizada. Muestra un nuevo QR en el PC para reconectar.','Conexão encerrada. Mostre um novo QR no PC para reconectar.','Verbindung beendet. Zeige am PC einen neuen QR-Code zum erneuten Verbinden an.'],
['接続先は未設定です。公開前の接続準備が必要です。','The connection service is not configured. Setup and publication review are still required.','尚未配置连接服务。需要完成发布前的连接准备。','Сервис подключения не настроен. Требуется подготовка и проверка перед публикацией.','El servicio de conexión no está configurado. Falta preparar y revisar la publicación.','O serviço de conexão não foi configurado. Falta preparar e revisar a publicação.','Der Verbindungsdienst ist noch nicht eingerichtet. Einrichtung und Freigabeprüfung stehen aus.'],
['接続できました。PCのゲームで録音してください。','Connected. Record using the game on the PC.','已连接。请在PC游戏中录音。','Подключено. Запускайте запись в игре на ПК.','Conectado. Graba desde el juego del PC.','Conectado. Grave pelo jogo no PC.','Verbunden. Starte die Aufnahme im Spiel am PC.'],
['録音できました。このPCで聞き返せます。Googleへは送っていません。','Recorded. You can listen on this PC. Nothing was sent to Google.','录音完成。可在本机回放，未发送至Google。','Записано. Можно прослушать на этом ПК. Ничего не отправлено Google.','Grabado. Puedes escucharlo en este PC. No se envió nada a Google.','Gravado. Você pode ouvir neste PC. Nada foi enviado ao Google.','Aufgenommen. Du kannst die Aufnahme auf diesem PC anhören. Nichts wurde an Google gesendet.'],
['マイクを接続する','Connect microphone','连接麦克风','Подключить микрофон','Conectar micrófono','Conectar microfone','Mikrofon verbinden'],
['PCで接続用のQRコードを表示し、iPhoneのカメラで読み取ってください。','Show a connection QR code on the PC and scan it with the iPhone camera.','请在PC上显示连接二维码，并用iPhone相机扫描。','Покажите QR-код подключения на ПК и отсканируйте камерой iPhone.','Muestra el QR de conexión en el PC y escanéalo con la cámara del iPhone.','Mostre o QR de conexão no PC e leia com a câmera do iPhone.','Zeige am PC den Verbindungs-QR-Code an und scanne ihn mit der iPhone-Kamera.'],
['PCのQRコードを読み取りました。マイクを接続してください。','PC QR code scanned. Connect the microphone.','已读取PC二维码。请连接麦克风。','QR-код ПК прочитан. Подключите микрофон.','QR del PC leído. Conecta el micrófono.','QR do PC lido. Conecte o microfone.','PC-QR-Code gelesen. Verbinde das Mikrofon.']
];
const catalog={};
for(const [i,locale]of ['ja','en','zh-CN','ru','es-ES','pt-BR','de'].entries()){
    const file=path.resolve(__dirname,'../../locales',locale+'.json'),all=JSON.parse(fs.readFileSync(file,'utf8'));catalog[locale]={};
    for(const row of rows){all[row[0]]=row[i];catalog[locale][row[0]]=row[i];}fs.writeFileSync(file,JSON.stringify(all,null,2)+'\n');
}
fs.writeFileSync(path.resolve(__dirname,'../phone-mic/site/catalog.json'),JSON.stringify(catalog,null,2)+'\n');
fs.copyFileSync(path.resolve(__dirname,'../../experimental_word_phone_mic_peer.js'),path.resolve(__dirname,'../phone-mic/site/peer.js'));
