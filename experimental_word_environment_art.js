(function(){
    'use strict';
    const env=window.GameEnvironment,pictures=new Map(),tiles=new Map(),movement=env.motion();
    let season='summer',effects='full',reduced=false;
    const forestFiles={spring:'forest_spring.png',summer:'forest_summer.png',autumn:'forest_autumn.png',winter:'forest_winter.png'};
    function picture(name){let img=pictures.get(name);if(!img){img=new Image();img.src=name;pictures.set(name,img);}return img;}
    function stride(context,img,pose,x,bottom,width,height,frame=0){
        if(frame===0||frame===2){context.drawImage(img,pose.sx,pose.sy,pose.sw,pose.sh,x,bottom-height,width,height);return;}
        const phase=[0,1,0,-1][frame],split=.7,upper=height*split;
        context.drawImage(img,pose.sx,pose.sy,pose.sw,pose.sh*split,x,bottom-height-Math.abs(phase)*height*.012,width,upper);
        // Preserve the original face/body. Alternate the two lower halves about
        // a fixed foot anchor; provisional stride until authored sheets exist.
        for(let side=0;side<2;side++){const step=phase*(side?1:-1),h=height-upper;
            context.drawImage(img,pose.sx+pose.sw*side/2,pose.sy+pose.sh*split,pose.sw/2,pose.sh*(1-split),x+width*side/2+step*width*.018,bottom-h-Math.max(0,step)*height*.035,width/2,h);}
    }
    function character(context,skin,dir,x,bottom,width,height,frame=0){const diagonal=dir.includes('_'),base=diagonal?dir.split('_')[0]:dir,pose=window.DUNGEON_SPRITES?.[skin+'_'+base];if(!pose)return false;const img=picture(pose.img);if(!img.complete||!img.naturalWidth)return false;
        context.save();if(diagonal){context.translate(x+width/2,bottom);context.transform(1,0,dir.endsWith('left')?.1:-.1,1,0,0);x=-width/2;bottom=0;}stride(context,img,pose,x,bottom,width,height,reduced||effects==='off'?0:frame);context.restore();return true;}
    function tile(context,img,a,key,x,y,w,h){
        if(a.type==='nature'&&/^palms(?:_|$)/.test(key)){
            const forest=picture(forestFiles[season]||forestFiles.summer);
            if(forest.complete&&forest.naturalWidth){const ratio=forest.naturalWidth/forest.naturalHeight,height=Math.min(h,w/ratio),width=height*ratio;context.drawImage(forest,x+(w-width)/2,y+h-height,width,height);return;}
        }
        if(!env.seasonal(a.type,key)||!env.palettes[season]){context.drawImage(img,a.sx,a.sy,a.sw,a.sh,x,y,w,h);return;}
        const cacheKey=[img.src,a.sx,a.sy,a.sw,a.sh,a.type,season].join(':');let surface=tiles.get(cacheKey);
        if(!surface){surface=document.createElement('canvas');const scale=Math.min(1,512/Math.max(a.sw,a.sh));surface.width=Math.ceil(a.sw*scale);surface.height=Math.ceil(a.sh*scale);const c=surface.getContext('2d');
            c.filter=season==='winter'&&a.type==='road'?'saturate(.5) brightness(1.05)':env.palettes[season];c.drawImage(img,a.sx,a.sy,a.sw,a.sh,0,0,surface.width,surface.height);c.filter='none';c.globalCompositeOperation='source-atop';
            if(season==='winter'){c.fillStyle=a.type==='road'?'rgba(236,247,251,.12)':'rgba(236,247,251,.38)';c.fillRect(0,0,surface.width,surface.height);}
            if(season==='spring'||season==='autumn'){c.fillStyle=season==='spring'?'#f9cddd':'#be622b';for(let i=0;i<13;i++){const px=(i*71+19)%surface.width,py=(i*43+17)%surface.height;c.fillRect(px,py,Math.max(2,surface.width*.012),Math.max(2,surface.height*.012));}}
            if(tiles.size>=192)tiles.delete(tiles.keys().next().value);tiles.set(cacheKey,surface);}
        context.drawImage(surface,x,y,w,h);
    }
    function weather(context,width,height,value,time,inside){if(inside||!value||effects==='off')return;context.save();
        if(['cloud','fog','rain','thunder','snow'].includes(value.kind)){context.fillStyle=value.kind==='fog'?'rgba(218,229,230,.16)':'rgba(35,53,74,.12)';context.fillRect(0,0,width,height);}
        const count=reduced||effects==='light'?12:44,still=reduced?0:time;
        if(['rain','snow','thunder'].includes(value.kind)){context.strokeStyle='rgba(178,218,245,.7)';context.fillStyle='rgba(248,252,255,.8)';context.lineWidth=1.4;
            for(let i=0;i<count;i++){const x=(i*97+still*19)%width,y=(i*67+still*(value.kind==='snow'?24:210))%height;context.beginPath();if(value.kind==='snow'){context.arc(x,y,2,0,Math.PI*2);context.fill();}else{context.moveTo(x,y);context.lineTo(x-3,y+10);context.stroke();}}}
        // Thunder has no flashes; labels carry the distinction.
        context.restore();}
    window.EnvironmentArt={configure(s,e,r){season=s;effects=e;reduced=!!r;},tile,character,movement,weather,picture,forestFiles};
})();
