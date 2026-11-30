'use strict';
const fs=require('node:fs'),path=require('node:path');
const values=['会話を続けています…','Continuing the conversation…','正在继续交谈…','Продолжаем разговор…','Continuando la conversación…','Continuando a conversa…','Das Gespräch geht weiter…'];
for(const [i,locale]of ['ja','en','zh-CN','ru','es-ES','pt-BR','de'].entries()){
    const file=path.resolve(__dirname,'../../locales',locale+'.json'),catalog=JSON.parse(fs.readFileSync(file,'utf8'));
    catalog[values[0]]=values[i];fs.writeFileSync(file,JSON.stringify(catalog,null,2)+'\n','utf8');
}
