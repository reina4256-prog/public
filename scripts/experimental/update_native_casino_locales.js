'use strict';
const fs=require('node:fs'),path=require('node:path');
const rows=[
['First person 私 in Japanese; gentle feminine endings such as かしら and わね, used sparingly.','In Japanese, use 私 for yourself and occasional gentle feminine endings such as かしら and わね.','日语第一人称使用「私」，偶尔使用「かしら」「わね」等柔和女性语尾。','В японской речи: местоимение «私» и редкие мягкие женские окончания «かしら» и «わね».','En japonés, usa 私 en primera persona y ocasionalmente terminaciones femeninas suaves como かしら y わね.','Em japonês, use 私 na primeira pessoa e, ocasionalmente, terminações femininas suaves como かしら e わね.','Auf Japanisch: 私 als Ich-Form und gelegentlich sanfte weibliche Endungen wie かしら und わね.'],
['対戦相手：{{0}}','Opponent: {{0}}','对手：{{0}}','Соперник: {{0}}','Rival: {{0}}','Oponente: {{0}}','Gegner: {{0}}'],
['滞在中：{{0}}','Here now: {{0}}','当前在场：{{0}}','Сейчас здесь: {{0}}','Presentes: {{0}}','Presentes: {{0}}','Gerade hier: {{0}}'],
['対戦記録','Match history','对战记录','История матчей','Historial de partidas','Histórico de partidas','Spielverlauf'],
['対戦は終了しました。結果を確認したら「室内に戻る」で戻れます。','The match is over. When you have checked the result, choose “Return to the room”.','对战已结束。查看结果后，请选择“返回室内”。','Матч завершён. Посмотрев результат, нажмите «Вернуться в помещение».','La partida ha terminado. Revisa el resultado y elige «Volver a la sala».','A partida terminou. Confira o resultado e escolha “Voltar para a sala”.','Das Spiel ist beendet. Sieh dir das Ergebnis an und wähle „Zurück in den Raum“.'],
...['BATTLE START !!','VS DEALER','YOUR TURN','ENEMY TURN','YOU WIN!!','YOU LOSE...','DRAW','MATCH ENDED','TURN {{0}}'].map(text=>Array(7).fill(text)),
['選択中のルール：{{0}}','Current rules: {{0}}','当前规则：{{0}}','Текущие правила: {{0}}','Reglas actuales: {{0}}','Regras atuais: {{0}}','Aktuelle Regeln: {{0}}'],
['所属ルール不明','Rule ownership unknown','所属规则不明','Принадлежность к правилам неизвестна','Reglas de origen desconocidas','Regras de origem desconhecidas','Regelzuordnung unbekannt'],
['ルール別のカードとデッキ','Cards and decks by rules','按规则查看卡牌和牌组','Карты и колоды по правилам','Cartas y mazos por reglas','Cartas e baralhos por regras','Karten und Decks nach Regeln'],
['ルール：{{0}}','Rules: {{0}}','规则：{{0}}','Правила: {{0}}','Reglas: {{0}}','Regras: {{0}}','Regeln: {{0}}'],
['カードの拡大表示','Enlarged card','放大卡牌','Увеличенная карта','Carta ampliada','Carta ampliada','Vergrößerte Karte'],
['カードを拡大：{{0}}','Enlarge card: {{0}}','放大卡牌：{{0}}','Увеличить карту: {{0}}','Ampliar carta: {{0}}','Ampliar carta: {{0}}','Karte vergrößern: {{0}}'],
['{{0}}〜{{1}} / {{2}} 枚','{{0}}–{{1}} / {{2}} cards','{{0}}～{{1}} / {{2}} 张','{{0}}–{{1}} / {{2}} карт','{{0}}–{{1}} / {{2}} cartas','{{0}}–{{1}} / {{2}} cartas','{{0}}–{{1}} / {{2}} Karten'],
['小屋とカジノは並行して進められます。会話を終えてから、進めたい建築を頼んでください。','The hut and casino can progress in parallel. Finish the conversation, then ask which building to work on.','小屋与赌场可以同时推进。结束对话后，请说出要推进哪项建造。','Хижину и казино можно строить параллельно. Завершите разговор, затем попросите продолжить нужную стройку.','La cabaña y el casino pueden avanzar en paralelo. Termina la conversación y pide continuar la construcción que quieras.','A cabana e o cassino podem avançar em paralelo. Termine a conversa e peça para continuar a construção desejada.','Hütte und Casino können parallel vorankommen. Beende das Gespräch und bitte dann darum, den gewünschten Bau fortzusetzen.'],
['組み合わせられるルール部品','Rule building blocks','可组合的规则部件','Составные элементы правил','Componentes de reglas','Componentes de regras','Kombinierbare Regelbausteine'],
['ターン開始のドロー','Draw at turn start','回合开始时抽牌','Добор в начале хода','Robar al inicio del turno','Comprar no início do turno','Ziehen zu Zugbeginn'],
['資源と支払い','Resources and payment','资源与支付','Ресурсы и оплата','Recursos y pago','Recursos e pagamento','Ressourcen und Kosten'],
['場に残るユニット','Units that stay in play','留在场上的单位','Юниты на поле','Unidades que permanecen en juego','Unidades que permanecem em jogo','Einheiten auf dem Spielfeld'],
['ダメージと退場','Damage and removal','伤害与退场','Урон и удаление','Daño y retirada','Dano e remoção','Schaden und Entfernen'],
['条件付きの誘発','Conditional triggers','条件触发','Условные срабатывания','Activación condicional','Ativação condicional','Bedingte Auslöser'],
['応答を積む処理','Stacked responses','叠放响应','Стек ответов','Respuestas en pila','Respostas em pilha','Gestapelte Antworten'],
['重ねて強化する','Overlay upgrades','叠加强化','Усиление наложением','Mejoras por superposición','Melhorias por sobreposição','Verstärkung durch Überlagern'],
['勝利点と勝利条件','Victory points and conditions','胜利点与胜利条件','Победные очки и условия','Puntos y condiciones de victoria','Pontos e condições de vitória','Siegpunkte und Siegbedingungen'],
['出会い','Encounter','相遇','Встреча','Encuentro','Encontro','Begegnung'],
['思い出とカード遊び','Memories and card games','回忆与卡牌游戏','Воспоминания и карточная игра','Recuerdos y juego de cartas','Memórias e jogo de cartas','Erinnerungen und Kartenspiel'],
['カジノ建築資材一式','Casino construction kit','赌场建筑材料包','Комплект материалов для казино','Materiales de construcción del casino','Kit de construção do cassino','Baumaterial für das Casino'],
['操作はこの子への会話で頼んでください。','Ask your companion what to do through chat.','请通过聊天向伙伴发出行动请求。','Просите спутника действовать через чат.','Pide acciones a tu compañero por el chat.','Peça ações ao seu companheiro pelo chat.','Bitte deinen Begleiter im Chat um Aktionen.'],
['思い出アルバム','Memory album','回忆相册','Альбом воспоминаний','Álbum de recuerdos','Álbum de memórias','Erinnerungsalbum'],
['まだ思い出はありません。','No memories yet.','还没有回忆。','Воспоминаний пока нет.','Todavía no hay recuerdos.','Ainda não há memórias.','Noch keine Erinnerungen.'],
['TCGテーブル','TCG table','TCG牌桌','Стол для TCG','Mesa de TCG','Mesa de TCG','TCG-Tisch'],
['デッキ：{{0}} 枚','Deck: {{0}} cards','牌组：{{0}}张','Колода: {{0}} карт','Mazo: {{0}} cartas','Baralho: {{0}} cartas','Deck: {{0}} Karten'],
['対戦ルール','Match rules','对战规则','Правила матча','Reglas de la partida','Regras da partida','Spielregeln'],
['対戦終了','Match finished','对战结束','Матч завершён','Partida terminada','Partida encerrada','Spiel beendet'],
['対戦中','Match in progress','对战进行中','Идёт матч','Partida en curso','Partida em andamento','Spiel läuft'],
['コスト：{{0}}','Cost: {{0}}','费用：{{0}}','Стоимость: {{0}}','Coste: {{0}}','Custo: {{0}}','Kosten: {{0}}'],
['元の思い出：{{0}}','Source memory: {{0}}','原始回忆：{{0}}','Исходное воспоминание: {{0}}','Recuerdo de origen: {{0}}','Memória de origem: {{0}}','Ursprüngliche Erinnerung: {{0}}']
];
for(const [i,locale]of ['ja','en','zh-CN','ru','es-ES','pt-BR','de'].entries()){
    const file=path.resolve(__dirname,'../../locales',locale+'.json'),catalog=JSON.parse(fs.readFileSync(file,'utf8'));
    for(const row of rows)if(!Object.hasOwn(catalog,row[0])||row[0]==='TCGテーブル')catalog[row[0]]=row[i];
    fs.writeFileSync(file,JSON.stringify(catalog,null,2)+'\n','utf8');
}
