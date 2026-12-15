(function(){
    'use strict';
    const t=(key,...args)=>window.GameI18n.translate(key).replace(/\{\{(\d+)\}\}/g,(_,n)=>String(args[Number(n)]??'')),pictures=new Map();let panel,key='';
    function node(tag,parent,value,generated=false){const n=document.createElement(tag);if(value!==undefined)n.textContent=generated?value:t(value);if(generated)n.dataset.i18nSkip='';parent.append(n);return n;}
    function picture(parent,skin){const c=node('canvas',parent);c.width=240;c.height=190;c.setAttribute('aria-hidden','true');let p=pictures.get(skin);
        const paint=()=>{if(!p.complete||!p.naturalWidth)return;const a=window.NativeCasinoArt?.[skin],x=a?.sx||0,y=a?.sy||0,w=a?.sw||p.naturalWidth,h=a?.sh||p.naturalHeight;c.getContext('2d').drawImage(p,x,y,w,h,0,0,240,190);};
        if(!p){p=new Image();pictures.set(skin,p);p.src=skin+'_card.png';}if(p.complete)paint();else p.addEventListener('load',paint,{once:true});}
    function render(g){if(!panel){panel=document.createElement('details');panel.id='casino-panel';document.getElementById('terrarium').append(panel);}const c=g.casino;
        panel.hidden=!c;if(!c)return;const next=JSON.stringify([c.inside,!!c.travel,c.travel?.paused,c.kit?.id,c.site?.id,c.build?Math.max(0,Math.ceil((c.build.readyAt-c.now)/1000)):null,c.album,c.commands.length,document.documentElement.lang]);if(next===key)return;key=next;const l=NativeCasino.library(c),opened=panel.open,albumOpened=!!panel.querySelector('.casino-album')?.open;panel.replaceChildren();node('summary',panel,'思い出とカード遊び');panel.open=c.inside||opened;
        if(c.travel)node('p',panel,c.travel.paused?'一時停止':'歩いている');
        if(c.kit&&!c.build)node('p',panel,'カジノ建築資材一式');
        if(c.site&&!c.build)node('p',panel,'場所を確認しました。建築は別の明示依頼で頼んでください。');
        if(c.build)node('p',panel,c.now>=c.build.readyAt?'完成しました。':'建築中です。');
        if(c.build&&c.now<c.build.readyAt)node('p',panel,t('完成まで：約 {{0}} 秒',Math.ceil((c.build.readyAt-c.now)/1000)),true);
        node('p',panel,'操作はこの子への会話で頼んでください。');
        const album=node('details',panel);album.className='casino-album';album.open=albumOpened;node('summary',album,'思い出アルバム');
        if(!c.album.length)node('p',album,'まだ思い出はありません。');
        for(const m of c.album){const item=node('article',album);picture(item,m.skin);node('p',item,m.id+' · '+m.name,true);
            node('p',item,({material:'カジノ建築資材一式',construction:'カジノ',encounter:'出会い',eat:'食事',rest:'休息'})[m.kind]);
            if(m.snapshot.lines)for(const line of m.snapshot.lines)node('p',item,line.text,true);}
        if(!c.inside)return;
        node('h3',panel,'TCGテーブル');node('p',panel,t('デッキ：{{0}} 枚',l.deck.length),true);
        const parts=node('details',panel);node('summary',parts,'組み合わせられるルール部品');for(const label of ['ターン開始のドロー','資源と支払い','場に残るユニット','ダメージと退場','条件付きの誘発','応答を積む処理','重ねて強化する','勝利点と勝利条件'])node('p',parts,label);
        if(l.rules){node('h4',panel,'対戦ルール');node('p',panel,l.rules,true);}
        if(l.match){node('h4',panel,l.match.finished?'対戦終了':'対戦中');node('pre',panel,l.match.board,true);}
        const list=node('div',panel);list.className='casino-cards';
        for(const a of l.cards){const item=node('article',list),m=c.album.find(m=>m.id===a[1]);picture(item,m.skin);node('h4',item,a[0]+' · '+a[2],true);node('p',item,t('コスト：{{0}}',a[3]),true);node('p',item,a[4],true);node('p',item,t('元の思い出：{{0}}',a[1]),true);}
    }
    function draw(ctx,w,h,g,time){ctx.save();ctx.fillStyle='#1d3834';ctx.fillRect(0,0,w,h);ctx.fillStyle='#866444';ctx.fillRect(w*.08,h*.08,w*.84,h*.84);ctx.fillStyle='#204b47';ctx.beginPath();ctx.ellipse(w/2,h*.43,w*.27,h*.24,0,0,Math.PI*2);ctx.fill();
        ctx.strokeStyle='#dfc28c';ctx.lineWidth=4;ctx.stroke();ctx.fillStyle='#f4e4c7';ctx.font='bold 24px sans-serif';ctx.textAlign='center';ctx.fillText(t('TCGテーブル'),w/2,h*.43);ctx.restore();
        const skin=g.origin.appearance,source=images[skin],frame=aiConfigs[skin].actions.idle[Math.floor(time/.25)%aiConfigs[skin].actions.idle.length];
        if(source?.complete&&source.naturalWidth){const ratio=Math.min(100/frame.sw,100/frame.sh);ctx.drawImage(source,frame.sx,frame.sy,frame.sw,frame.sh,w/2-frame.sw*ratio/2,h*.92-frame.sh*ratio,frame.sw*ratio,frame.sh*ratio);}
    }
    window.NativeCasinoUI={render,draw};
})();
