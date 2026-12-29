'use strict';
const http=require('node:http');
const {initializeApp,applicationDefault}=require('firebase-admin/app'),{getAuth}=require('firebase-admin/auth');
const {createExchange}=require('./exchange');
initializeApp({credential:applicationDefault(),projectId:process.env.GOOGLE_CLOUD_PROJECT});
const exchange=createExchange({appId:Number(process.env.STEAM_APP_ID),publisherKey:process.env.STEAM_PUBLISHER_KEY,auth:getAuth()});
const pending=new Set();
// Deploy behind an HTTPS ingress with request/body limits and shared rate limits.
http.createServer(async(req,res)=>{
    res.setHeader('Cache-Control','no-store');res.setHeader('Content-Type','application/json');
    if(req.method!=='POST'||req.url!=='/steam/exchange'||req.headers.origin){res.writeHead(403).end('{"error":"account"}');return;}
    let size=0,body='';try{for await(const chunk of req){size+=chunk.length;if(size>9000)throw Error();body+=chunk.toString('utf8');}
        const v=JSON.parse(body);if(Object.keys(v).join(',')!=='ticket'||pending.has(v.ticket)||pending.size>=50)throw Error();pending.add(v.ticket);
        try{const result=await exchange(v.ticket);res.writeHead(200).end(JSON.stringify(result));}finally{pending.delete(v.ticket);}
    }catch(_){res.writeHead(401).end('{"error":"account"}');}
}).listen(Number(process.env.PORT)||8080,'0.0.0.0');
