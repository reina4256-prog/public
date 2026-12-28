'use strict';
const fs=require('node:fs'),path=require('node:path');
const rows=[
['うん','Yes','嗯','Да','Sí','Sim','Ja'],
['通信コンパス','Communication compass','通讯指南针','Компас связи','Brújula de comunicación','Bússola de comunicação','Kommunikationskompass'],
['カードブック','Card book','卡牌册','Книга карт','Libro de cartas','Livro de cartas','Kartenbuch'],
['カードブックと現在地の案内','Card book and local help','卡牌册与当前位置指南','Книга карт и местная справка','Libro de cartas y ayuda local','Livro de cartas e ajuda local','Kartenbuch und Ortshilfe'],
['現在地で頼めること','What you can ask here','现在可以提出的请求','О чём можно попросить здесь','Qué puedes pedir aquí','O que você pode pedir aqui','Was du hier erbitten kannst'],
['現在地：{{0}}','Location: {{0}}','当前位置：{{0}}','Место: {{0}}','Lugar: {{0}}','Local: {{0}}','Ort: {{0}}'],
['現在の進行・選択を優先してください。','Please attend to the current activity or choice first.','请先处理当前进度或选择。','Сначала завершите текущее действие или выбор.','Atiende primero la actividad o elección actual.','Cuide primeiro da atividade ou escolha atual.','Bitte beachte zuerst den laufenden Vorgang oder die Auswahl.'],
['保存された内容はまだありません。','Nothing has been saved yet.','尚无已保存的内容。','Пока ничего не сохранено.','Todavía no hay contenido guardado.','Ainda não há conteúdo salvo.','Es wurde noch nichts gespeichert.'],
['保存済みの内容です。編集や対戦操作は行いません。','Saved content. Viewing does not edit it or play a move.','这是已保存的内容。查看不会编辑或进行对战操作。','Сохранённые данные. Просмотр не редактирует их и не делает ход.','Contenido guardado. Verlo no lo modifica ni realiza jugadas.','Conteúdo salvo. A visualização não edita nem faz jogadas.','Gespeicherter Inhalt. Das Ansehen bearbeitet ihn nicht und führt keinen Zug aus.'],
['全デッキ枠を順に見る','View every deck slot in order','依次查看全部牌组位置','Все позиции колоды по порядку','Ver todas las posiciones del mazo en orden','Ver todas as posições do baralho em ordem','Alle Deckplätze der Reihe nach ansehen'],
['カード一覧','Card list','卡牌列表','Список карт','Lista de cartas','Lista de cartas','Kartenliste'],
['入力欄に入れる','Put in input field','填入输入框','Вставить в поле ввода','Poner en el campo de texto','Colocar no campo de texto','In das Eingabefeld setzen'],
['今、{{0}}ができることをみせよっか？','Shall {{0}} show you what they can do here?','要不要让{{0}}展示现在可以做的事？','Показать, что {{0}} может сейчас сделать?','¿Quieres que {{0}} te muestre lo que puede hacer aquí?','Quer que {{0}} mostre o que pode fazer aqui?','Soll {{0}} dir zeigen, was gerade möglich ist?'],
['見せて','Show me','给我看看','Покажи','Muéstrame','Mostre','Zeig es mir'],
['今はいい','Not now','暂时不用','Не сейчас','Ahora no','Agora não','Jetzt nicht'],
['今あなたに頼める指示を教えて','Tell me what I can ask you to do here','告诉我现在可以请你做什么','Расскажи, о чём я могу тебя сейчас попросить','Dime qué puedo pedirte aquí','Diga o que posso pedir a você aqui','Sag mir, worum ich dich hier bitten kann'],
['今できることを教えて','Tell me what you can do now','告诉我现在能做什么','Расскажи, что ты можешь сейчас сделать','Dime qué puedes hacer ahora','Diga o que você pode fazer agora','Sag mir, was du gerade tun kannst'],
['今のルールを見せて','Show me the current rules','给我看看当前规则','Покажи текущие правила','Muéstrame las reglas actuales','Mostre as regras atuais','Zeig mir die aktuellen Regeln'],
['ルールを見せて','Show me the rules','给我看看规则','Покажи правила','Muéstrame las reglas','Mostre as regras','Zeig mir die Regeln'],
['デッキを見せて','Show me the deck','给我看看牌组','Покажи колоду','Muéstrame el mazo','Mostre o baralho','Zeig mir das Deck'],
['カード一覧を見せて','Show me the card list','给我看看卡牌列表','Покажи список карт','Muéstrame la lista de cartas','Mostre a lista de cartas','Zeig mir die Kartenliste'],
['カードブックを閉じて','Close the card book','关闭卡牌册','Закрой книгу карт','Cierra el libro de cartas','Feche o livro de cartas','Schließe das Kartenbuch'],
['持ち物を見せて','Show me your inventory','给我看看物品栏','Покажи вещи','Muéstrame el inventario','Mostre o inventário','Zeig mir dein Inventar'],
['課題を見せて','Show me the tasks','给我看看任务','Покажи задания','Muéstrame las tareas','Mostre as tarefas','Zeig mir die Aufgaben'],
['対戦画面の現在の選択を確認してください。','Check the current choice on the duel screen.','请查看对战画面上的当前选择。','Проверьте текущий выбор на экране боя.','Revisa la elección actual en la pantalla de combate.','Confira a escolha atual na tela de duelo.','Prüfe die aktuelle Auswahl auf dem Duellbildschirm.'],
['今の提案について相談したい','I want to discuss the current proposal','我想商量当前的提议','Хочу обсудить текущее предложение','Quiero hablar de la propuesta actual','Quero conversar sobre a proposta atual','Ich möchte den aktuellen Vorschlag besprechen'],
['今の進行を止めて','Stop the current activity','停止当前行动','Останови текущее действие','Detén la actividad actual','Pare a atividade atual','Stoppe den laufenden Vorgang'],
['カジノを出て','Leave the casino','从赌场出去','Выйди из казино','Salir del casino','Saia do cassino','Verlasse das Kasino'],
['新しいルールを作って','Create new rules','制定新规则','Создай новые правила','Crea reglas nuevas','Crie novas regras','Erstelle neue Regeln'],
['思い出からカードを作って','Make cards from memories','用回忆创建卡牌','Создай карты из воспоминаний','Crea cartas con los recuerdos','Crie cartas a partir das memórias','Erstelle Karten aus Erinnerungen'],
['デッキを組んで','Build a deck','组建牌组','Собери колоду','Construye un mazo','Monte um baralho','Stelle ein Deck zusammen'],
['{{0}}さんと新しく対戦をはじめて','Start a new match with {{0}}','与{{0}}开始新的对战','Начни новый бой с {{0}}','Empieza una nueva partida con {{0}}','Comece uma nova partida com {{0}}','Beginne eine neue Partie gegen {{0}}'],
['家を出て','Leave the house','从家里出去','Выйди из дома','Salir de casa','Saia de casa','Verlasse das Haus'],
['木材を集めて','Gather wood','收集木材','Собери древесину','Recoge madera','Colete madeira','Sammle Holz'],
['石を集めて','Gather stone','收集石头','Собери камень','Recoge piedra','Colete pedra','Sammle Stein'],
['花を集めて','Gather flowers','收集花朵','Собери цветы','Recoge flores','Colete flores','Sammle Blumen'],
['水をくんで','Fetch water','打水','Набери воды','Recoge agua','Busque água','Hole Wasser'],
['{{0}}さんに連絡して','Contact {{0}}','联系{{0}}','Свяжись с {{0}}','Contacta con {{0}}','Entre em contato com {{0}}','Kontaktiere {{0}}'],
['家に入って','Enter the house','进家里','Войди в дом','Entra en casa','Entra em casa','Betritt das Haus']
];
for(const [i,locale]of ['ja','en','zh-CN','ru','es-ES','pt-BR','de'].entries()){
    const file=path.resolve(__dirname,'../../locales',locale+'.json'),catalog=JSON.parse(fs.readFileSync(file,'utf8'));
    for(const row of rows){if(row.length!==7)throw Error(row[0]);catalog[row[0]]=row[i];}
    fs.writeFileSync(file,JSON.stringify(catalog,null,2)+'\n','utf8');
}
