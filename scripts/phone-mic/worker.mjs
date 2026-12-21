// Non-deployed prototype. Only authenticated providers may allocate a room.
// Audio never passes this service; signed SDP is the only relayed payload.
const json=(value,status=200)=>Response.json(value,{status,headers:{'Cache-Control':'no-store'}});
const token=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('');
const bearer=request=>(request.headers.get('Authorization')||'').replace(/^Bearer /,'');
export default {async fetch(request,env){
    const url=new URL(request.url);
    if(url.protocol!=='https:')return new Response('HTTPS required',{status:400});
    if(url.pathname==='/rooms'||url.pathname.startsWith('/rooms/')){
        if(url.pathname==='/rooms'&&(!env.PROVIDER_TOKEN||bearer(request)!==env.PROVIDER_TOKEN))return json({},403);
        return env.PHONE_ROOMS.get(env.PHONE_ROOMS.idFromName('prototype-v1')).fetch(request);
    }
    if(request.method!=='GET'||!['/','/client.js','/peer.js','/catalog.json'].includes(url.pathname))return new Response('',{status:404});
    const response=await env.ASSETS.fetch(request),headers=new Headers(response.headers);
    headers.set('Content-Security-Policy',"default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src 'self'; media-src 'self' blob:; img-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
    headers.set('Permissions-Policy','camera=(), geolocation=(), microphone=(self)');headers.set('Referrer-Policy','no-referrer');headers.set('Cache-Control','no-store');
    return new Response(response.body,{status:response.status,headers});
}};
export class PhoneRooms {
    constructor(){this.rooms=new Map();this.creations=[];}
    async fetch(request){
        const now=Date.now();for(const [id,r]of this.rooms)if(r.expiresAt<=now)this.rooms.delete(id);
        const path=new URL(request.url).pathname,auth=bearer(request);
        if(path==='/rooms'&&request.method==='POST'){
            this.creations=this.creations.filter(t=>now-t<3600000);
            if(this.rooms.size>=4||this.creations.length>=5)return json({},429);
            const id=token(),room={host:token(),phone:token(),expiresAt:now+120000,offer:null,answer:null,requests:0};
            this.creations.push(now);this.rooms.set(id,room);
            const timer=setTimeout(()=>this.rooms.delete(id),120000);timer.unref?.();
            return json({id,host:room.host,phone:room.phone,expiresAt:room.expiresAt});
        }
        const match=/^\/rooms\/([a-f0-9]{64})(?:\/(offer|answer))?$/.exec(path),room=match&&this.rooms.get(match[1]);
        if(!room||!auth||![room.host,room.phone].includes(auth))return json({},404);
        if(++room.requests>300){this.rooms.delete(match[1]);return json({},429);}
        if(request.method==='DELETE'&&!match[2]&&auth===room.host){this.rooms.delete(match[1]);return json({});}
        const kind=match[2];if(!kind)return json({},405);
        if(request.method==='GET'){
            if(auth!==(kind==='offer'?room.phone:room.host))return json({},403);
            return room[kind]?json(room[kind]):json({},202);
        }
        if(request.method!=='POST'||auth!==(kind==='offer'?room.host:room.phone))return json({},403);
        if(Number(request.headers.get('Content-Length'))>24000)return json({},413);
        let input;try{const reader=request.body?.getReader();if(!reader)return json({},400);let size=0,parts=[];
            for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>24000){await reader.cancel();return json({},413);}parts.push(value);}
            const bytes=new Uint8Array(size);let at=0;for(const p of parts){bytes.set(p,at);at+=p.length;}input=JSON.parse(new TextDecoder().decode(bytes));
        }catch(_){return json({},400);}
        if(!input||Object.keys(input).sort().join(',')!=='mac,sdp,type'||input.type!==kind||typeof input.sdp!=='string'||input.sdp.length>20000||!/^[a-f0-9]{64}$/.test(input.mac))return json({},400);
        if(room[kind]&&JSON.stringify(room[kind])!==JSON.stringify(input))return json({},409);
        room[kind]=input;return json({});
    }
}
