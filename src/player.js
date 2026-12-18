'use strict'
const TAU=Math.PI*2, controls={speed:1.25,pulse:1}
const pad=n=>String(n).padStart(2,'0'),clock=s=>Math.floor(s/60)+':'+pad(Math.floor(s%60))
const clamp=(n,a,b)=>Math.max(a,Math.min(n,b)),chars=t=>Array.from(t)
const rgb=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16))
const hex=a=>"#"+a.map(v=>clamp(Math.round(v),0,255).toString(16).padStart(2,"0")).join("")
const mix=(a,b,t)=>a.map((x,i)=>x*(1-t)+b[i]*t)
function palette(main,accent){
 const dark=mix(main,[6,10,14],.76)
 const peak=Math.max(...main,1),lit=main.map(v=>v*155/peak)
 const tint=mix(accent,[255,251,242],.51)
 const lum=.2126*tint[0]+.7152*tint[1]+.0722*tint[2]
 return [hex(dark),hex(lit),hex(mix(accent,main,.19)),hex(mix(tint,[255,251,242],clamp((218-lum)/Math.max(1,251-lum),0,1)))]
}
function sampleCover(pic){
 const tile=document.createElement("canvas");tile.width=tile.height=48
 const c=tile.getContext("2d");c.drawImage(pic,0,0,48,48)
 const p=c.getImageData(0,0,48,48).data,map=new Map()
 for(let j=0;j<p.length;j+=4){
  if(p[j+3]<100)continue
  const key=(p[j]>>5)*64+(p[j+1]>>5)*8+(p[j+2]>>5),v=map.get(key)||[0,0,0,0]
  for(let i=0;i<3;i++)v[i]+=p[j+i]
  v[3]++;map.set(key,v)
 }
 const bins=Array.from(map.values(),v=>({n:v[3],col:v.slice(0,3).map(x=>x/v[3])}))
 if(!bins.length)throw Error("封面为空，请换一张图片。")
 const saturation=c=>Math.max(...c)-Math.min(...c)
 const weight=v=>v.n**.72*(.25+saturation(v.col)/130)*(.35+Math.max(...v.col)/255)
 const main=bins.sort((a,b)=>weight(b)-weight(a))[0].col
 const diff=v=>Math.hypot(...v.col.map((x,i)=>x-main[i]))*Math.sqrt(weight(v))
 return palette(main,bins.sort((a,b)=>diff(b)-diff(a))[0].col)
}
function background(v,t,s){
 const g=v.bg,p=s.palette,a=t*.29*controls.speed+s.seed*.06283,b=t*.19*controls.speed+s.seed*.06283
 const breath=Math.sin(t*TAU/5.6+s.seed)*controls.pulse
 function blob(x,y,w,h,color,alpha){
  g.save();g.translate(x,y);g.scale(w,h)
  const grad=g.createRadialGradient(0,0,0,0,0,1)
  grad.addColorStop(0,color);grad.addColorStop(.48,color+"a0");grad.addColorStop(1,color+"00")
  g.fillStyle=grad;g.globalAlpha=clamp(alpha,0,1);g.fillRect(-1,-1,2,2);g.restore()
 }
 g.fillStyle=p[0];g.fillRect(0,0,192,108)
 blob(39+28*Math.cos(a),10+20*Math.sin(b),110+8*breath,87+7*breath,p[1],.88+.08*breath)
 blob(23+25*Math.sin(a),93+16*Math.cos(b),109,75,p[1],.84)
 blob(7+24*Math.sin(b),55+26*Math.cos(a+1.9),63+6*breath,70+6*breath,p[2],.72+.08*breath)
 blob(163+22*Math.cos(b),4+22*Math.sin(a+.3),98,76,p[1],.7-.09*breath)
 blob(102+38*Math.sin(a*.91),118+12*Math.cos(b),102,56+6*breath,p[2],.54+.04*breath)
 blob(149+15*Math.sin(b),62,105,67,p[0],.88)
}


function canvas(w,h){const c=document.createElement('canvas');c.width=w;c.height=h;return c}
function font(g,size,w=400){g.font=w+' '+size+'px -apple-system, "PingFang SC","Microsoft YaHei",sans-serif'}
function line(g,x,y,x1,y1,color,width=2){
 g.strokeStyle=color;g.lineWidth=width;g.lineCap='round';g.beginPath();g.moveTo(x,y);g.lineTo(x1,y1);g.stroke()
}
function text(g,txt,x,y,size,color='#fffdf6',weight=400,width=Infinity){
 font(g,size,weight);g.textBaseline='middle';g.fillStyle=color
 if(Number.isFinite(width))g.fillText(txt,x,y,width);else g.fillText(txt,x,y)
}
function circle(g,x,y,r,color){g.fillStyle=color;g.beginPath();g.arc(x,y,r,0,TAU);g.fill()}
function lines(g,str,width){
 const result=[];let row=''
 for(const ch of chars(str)){
  if(ch==='\n'){result.push(row);row='';continue}
  if(g.measureText(row+ch).width>width&&row){
   let carry=''
   if(/[，。、！？：；”’》）,.!?]/u.test(ch)||/[《（“‘]$/u.test(row)){
    const a=chars(row);carry=a.pop();row=a.join('')
   }
   result.push(row);row=carry
  }
  row+=ch
 }
 if(row||!result.length)result.push(row)
 return result
}
function pagesFor(g,note,seconds){
 font(g,40)
 const src=chars(note.trim().replace(/\r/g,'').replace(/\n{2,}/g,'\n'))
 const result=[]
 while(src.length){
  const rest=src.join('')
  if(lines(g,rest,992).length<=5){result.push(rest);break}
  const target=Math.round(src.length/Math.max(2,Math.ceil(src.length/95)))
  let best=-1,cost=Infinity
  for(let i=1;i<=Math.min(110,src.length-1);i++){
   const c=Math.abs(target-i)+(/[。！？.!?…\n]/.test(src[i-1])?0:/[，；,、]/.test(src[i-1])?6:15)+(/[。，！？、”’）]/.test(src[i])?28:0)
   if(c<cost&&lines(g,src.slice(0,i).join('').trim(),992).length<=5){cost=c;best=i}
  }
  result.push(src.splice(0,Math.max(1,best)).join(''))
 }
 if(!result.length)result.push('')
 let pos=0
 const total=result.reduce((n,row)=>n+chars(row).length,0)||1
 return result.map((row,i)=>{
  const start=seconds*pos/total;pos+=chars(row).length
  return {start,end:i===result.length-1?seconds:seconds*pos/total,rows:lines(g,row.trim(),992)}
 })
}
function fallback(s){
 const c=canvas(840,840),g=c.getContext('2d'),hue=[...s.title].reduce((n,c)=>n+c.codePointAt(0),175)%360
 const gradient=g.createLinearGradient(0,0,840,840);gradient.addColorStop(0,'hsl('+hue+' 50% 57%)');gradient.addColorStop(1,'hsl('+(hue+60)+' 54% 17%)')
 g.fillStyle=gradient;g.fillRect(0,0,840,840)
 for(let i=0;i<36;i++){g.strokeStyle='#ffffff47';g.lineWidth=2;g.beginPath();g.arc(580,670,i*12+85,0,TAU);g.stroke()}
 circle(g,580,670,76,'#ffe2b4');circle(g,580,670,12,'#182a33')
 text(g,s.title,48,105,72,'#ffffff',650,750);text(g,s.artist,50,193,38,'#ffffffcd',500,750)
 return c
}
async function artwork(s){
 if(!s.art)return fallback(s)
 const img=new Image();img.src=s.art
 try{await img.decode()}catch{return fallback(s)}
 const c=canvas(860,860),g=c.getContext('2d'),d=Math.min(img.naturalWidth,img.naturalHeight)
 g.fillStyle='#162231';g.fillRect(0,0,860,860)
 g.drawImage(img,(img.naturalWidth-d)/2,(img.naturalHeight-d)/2,d,d,0,0,860,860)
 return c
}
function pcmView(pcm){
 const data=[new Float32Array(pcm.length/2),new Float32Array(pcm.length/2)]
 for(let i=0;i<pcm.length;i++)data[i%2][i>>1]=pcm[i]/32768
 return {data,rate:48000,loop:false}
}
function controlsLayer(g,accent){
 for(const d of [-1,1]){
  g.save();g.translate(284+d*137,960);g.scale(d,1)
  g.lineWidth=4.4;g.lineJoin='round';g.strokeStyle='#fffaf3';g.beginPath();g.moveTo(-17,-20);g.lineTo(13,0);g.lineTo(-17,20);g.closePath();g.stroke();line(g,21,-20,21,20,'#fffaf3',4.4);g.restore()
 }
 g.save();g.shadowBlur=15;g.shadowColor='#050e18a8';circle(g,284,960,61,'#121416');g.restore()
 for(let i=60;i>32;i-=4){g.beginPath();g.arc(284,960,i,0,TAU);g.strokeStyle=i===60?'#ffffff75':'#ffffff23';g.lineWidth=1.6;g.stroke()}
 circle(g,284,960,34,accent)
}
function badgeInk(color){
 const lum=rgb(color).reduce((v,c,i)=>v+[.2126,.7152,.0722][i]*(c<=10?c/3294.6:((c/255+.055)/1.055)**2.4),0)
 return lum>.18?'#091016':'#ffffff'
}
function badge(g,tag,x,y,large){
 const size=large?25:22,h=large?46:39,px=large?19:14
 font(g,size,600)
 const w=Math.min(large?376:278,Math.ceil(g.measureText(tag.text).width)+2*px)
 if(x!=null){
  g.fillStyle=tag.color;g.beginPath();g.roundRect(x,y-h/2,w,h,11);g.fill()
  text(g,tag.text,x+px,y+1,size,badgeInk(tag.color),600,w-2*px)
 }
 return w
}
function coverLayer(art,hasLyrics){
 const side=hasLyrics?512:616,x=412-side/2,y=hasLyrics?180:205
 const layer=canvas(1920,1080),g=layer.getContext('2d')
 const shade=g.createLinearGradient(0,0,0,1080)
 shade.addColorStop(0,'#050d182c');shade.addColorStop(.35,'#050d1809');shade.addColorStop(1,'#07132486')
 g.fillStyle=shade;g.fillRect(0,0,1920,1080)
 const veil=g.createLinearGradient(300,0,1480,0);veil.addColorStop(0,'#09142300');veil.addColorStop(1,'#06121d48')
 g.fillStyle=veil;g.fillRect(0,0,1920,1080)
 g.save();g.shadowBlur=60;g.shadowOffsetY=24;g.shadowColor='#020b165e';g.fillStyle='#081419'
 g.beginPath();g.roundRect(x,y,side,side,19);g.fill();g.clip();g.drawImage(art,x,y,side,side);g.restore()
 g.beginPath();g.roundRect(x,y,side,side,19);g.strokeStyle='#ffffff24';g.lineWidth=2;g.stroke()
 return layer
}
function frameLayer(s,project,accent,idx,total){
 const layer=canvas(1920,1080),g=layer.getContext('2d')
 ;[18,36,48,29,14].forEach((h,i)=>line(g,107+i*14,88-h/2,107+i*14,88+h/2,accent,8))
 text(g,project.title||'年度歌单',193,88,34,'#fffaf3',600,840)
 if(project.author)text(g,project.author,1070,88,26,'#ffffffbd',500,480)
 text(g,pad(idx+1),1662,88,38,accent,600,64);text(g,'/',1738,88,28,'#ffffff80')
 text(g,pad(total),1770,88,32,'#ffffffd9',500,65)
 controlsLayer(g,accent)
 text(g,clock(s.duration),1734,960,32,'#ffffffd4',500)
 return layer
}
function infoLayer(s,pages,accent){
 const layer=canvas(1920,1080),g=layer.getContext('2d'),x=818
 const title=s.title||'未命名曲目',tag=s.titleTag,albumTag=s.albumTag
 const maxTitle=996-(tag?badge(g,tag,null,0,true)+26:0)
 font(g,84,650)
 const titleWidth=Math.min(maxTitle,g.measureText(title).width)
 text(g,title,x,229,84,'#fffaf3',650,maxTitle)
 if(tag)badge(g,tag,x+titleWidth+26,230,true)
 text(g,s.artist||'未知音乐家',x,328,44,accent,500,622)
 const fields=[['专辑',s.album||(albumTag?'未填写专辑':'')],['发行日期',s.date],['音乐风格',s.genre]].filter(v=>v[1])
 const tagW=albumTag?badge(g,albumTag,null,0,false)+16:0
 const others=fields.length-1
 font(g,36,500)
 const albumWidth=albumTag?Math.min(996-others*244,Math.max(996/fields.length,Math.min(360,g.measureText(fields[0][1]).width)+tagW+44)):0
 const fieldWidth=albumTag?(996-albumWidth)/Math.max(1,others):996/Math.max(fields.length,1)
 let col=x
 fields.forEach(([label,value],i)=>{
  const tagged=i===0&&albumTag
  const span=tagged?albumWidth:fieldWidth
  const available=span-(i===others?0:44)-(tagged?tagW:0)
  if(i)line(g,col-22,394,col-22,478,'#ffffff40',1.4)
  text(g,label,col,408,26,'#e4ecf1c7',500)
  font(g,36,500)
  const width=g.measureText(value).width
  if(width<=available)text(g,value,col,461,36,'#fffaf3',500,available)
  else{
   const mid=Math.ceil(chars(value).length/2)
   text(g,chars(value).slice(0,mid).join(''),col,446,26,'#fffaf3',500,available)
   text(g,chars(value).slice(mid).join(''),col,477,26,'#fffaf3',500,available)
  }
  if(tagged)badge(g,albumTag,col+Math.min(width,available)+16,461,false)
  col+=span
 })
 line(g,x,525,1814-(pages.length>1?Math.min(540,pages.length*47)+16:0),525,'#ffffff50',1.6)
 return layer
}
function ease(n){n=clamp(n,0,1);return n*n*(3-2*n)}
function prepareLyrics(g,track){
 const data=Lyrics.clip(track)
 if(!data)return null
 const {cues,bilingual}=data
 // Keep wrapping and font measurement outside the frame loop.
 function fit(value,primary){
  const weight=primary?600:450,normal=primary?37:30
  font(g,normal,weight)
  const width=g.measureText(value).width
  if(width<=670)return {size:normal,rows:[value],weight}
  if(width<815)return {size:Math.floor(normal*670/width),rows:[value],weight}
  const parts=chars(value)
  let split=Math.round(parts.length/2)
  for(let i=0;i<Math.min(14,split);i++){
   const br=[split-i,split+i].find(n=>/[ ，、。！？,.!?]/u.test(parts[n-1]))
   if(br&&br>=parts.length*.32&&br<=parts.length*.68){split=br;break}
  }
  return {size:primary?30:26,rows:[parts.slice(0,split).join('').trim(),parts.slice(split).join('').trim()],weight}
 }
 const blocks=cues.map((c,i)=>{
  if(!c.main)return null
  const main=fit(c.main,true)
  const second=bilingual?c.sub:cues[i+1]?.main
  const sub=second?fit(second,false):null
  return {main,sub}
 })
 function draw(g,t,playing,out){
  const now=Math.round(t*1000)
  // Start lifting the outgoing line slightly before the timestamp.
  let i=Lyrics.at(cues,now)
  if(playing&&i>=0&&cues[i+1]&&now>=cues[i+1].ms-Math.min(130,(cues[i+1].ms-cues[i].ms)*.35))i++
  if(i<0)return
  const prior=blocks[i-1],current=blocks[i]
  const lead=i>0?Math.min(130,(cues[i].ms-cues[i-1].ms)*.35):0
  const tail=Math.min(150,((cues[i+1]?.ms??Infinity)-cues[i].ms)*.42)
  const progress=playing&&cues[i].ms>0?ease((now-cues[i].ms+lead)/(lead+tail)):1
  const opacity=playing?out*ease((t-.2)/.44):1
  g.save();g.textAlign='center';g.shadowColor='#040c14a8';g.shadowBlur=9;g.shadowOffsetY=2
  function print(row,y,alpha,color){
   if(!row||alpha<=0)return
   g.globalAlpha=opacity*alpha
   row.rows.forEach((value,n)=>text(g,value,412,y+(n-(row.rows.length-1)/2)*(row.size+6),row.size,color,row.weight,678))
  }
  function drawBlock(block,alpha,dy){
   if(!block||alpha<=0)return
   const gap=block.sub?54+(block.main.rows.length-1)*18+(block.sub.rows.length-1)*16:0
   const middle=block.sub?779:772
   const center=middle+dy+(block.main.rows.length-1)*9-((block.sub?.rows.length||1)-1)*8
   print(block.main,center-gap/2,alpha,'#fffdf8')
   print(block.sub,center+gap/2,alpha*(bilingual?.84:.55),'#f2f6fa')
  }
  const roll=!bilingual&&prior?.sub&&current&&prior.main.rows.length===1&&prior.sub.rows.length===1&&current.main.rows.length===1&&(!current.sub||current.sub.rows.length===1)
  if(roll&&progress<1){
   print(prior.main,752-30*progress,1-progress,'#fffdf8')
   print({...current.main,size:30+7*progress},806-(current.sub?54:34)*progress,.55+.45*progress,'#fffdf8')
   print(current.sub,828-22*progress,.55*progress,'#f2f6fa')
  }else{
   drawBlock(prior,Math.max(0,1-1.8*progress),-8*progress)
   drawBlock(current,Math.max(0,1.8*progress-.8),8*(1-progress))
  }
  g.restore()
 }
 return {draw,bilingual,cues}
}

// Stagger the line handoffs around the original page boundary. Each row
// has only one text layer at a time, even during scrubbing and export.
function reviewFrame(g,pages,i,t,playing,accent,out){
 const p=pages[i]
 let a=i,b=i,phase=0
 if(playing&&pages.length>1){
  const next=t-p.start<p.end-t?i:i+1
  if(next>0&&next<pages.length){
   const edge=pages[next].start
   const half=Math.min(.37,(edge-pages[next-1].start)*.42,(pages[next].end-edge)*.42)
   if(half>0&&Math.abs(t-edge)<half){
    a=next-1;b=next;phase=(t-edge)/half
   }
  }
 }
 const slide=a===b?0:ease((phase+1)/2)
 if(pages.length>1){
  const pitch=Math.min(47,540/pages.length)
  const pos=k=>1812-(pages.length-1-k)*pitch
  pages.forEach((_,k)=>line(g,pos(k)-pitch*.46,525,pos(k),525,'#ffffff55',5))
  const cursor=pos(a)+(pos(b)-pos(a))*slide
  line(g,cursor-pitch*.67,525,cursor,525,accent,6)
 }
 const count=Math.max(pages[a].rows.length,pages[b].rows.length)
 for(let n=0;n<count;n++){
  const stagger=count<2?0:(n/(count-1)-.5)*1.12
  const u=a===b?1:clamp((phase-stagger)/.44,-1,1)
  const row=pages[u<0?a:b].rows[n]
  if(!row)continue
  const fade=ease(Math.abs(u))
  g.globalAlpha=out*fade*(playing&&a===0&&a===b?ease((t-.55)/.65):1)
  text(g,row,818,590+n*64+Math.sign(u)*6*(1-fade),40,'#fffdf7',400,994)
 }
}

function scene(s,project,art,audio,idx,total){
 const small=canvas(192,108),bg=small.getContext('2d'),temp=canvas(1,1).getContext('2d')
 const pages=pagesFor(temp,s.note,s.duration),palette=sampleCover(art),accent=palette[3]
 const skin={palette,seed:chars(s.id).reduce((a,x)=>a+x.charCodeAt(0),0)%100}
 const lyrics=prepareLyrics(temp,s)
 const cover=coverLayer(art,!!lyrics),layer=frameLayer(s,project,accent,idx,total),info=infoLayer(s,pages,accent)
 const spectrum=audio?makeSpectrum(audio):null
 function base(g,t){
  background({bg},t,skin);g.drawImage(small,0,0,1920,1080);g.drawImage(cover,0,0)
 }
 // Keep only the outgoing artwork and gradient, never the old track's PCM.
 function endpoint(){
  const end=canvas(1920,1080)
  base(end.getContext('2d'),s.duration)
  return end
 }
 function draw(c,t,playing,previous=null){
  const g=c.getContext('2d',{alpha:false}),f=clamp(t/s.duration,0,1)
  g.setTransform(c.width/1920,0,0,c.height/1080,0,0)
  base(g,t)
  if(playing&&t<.4){
   g.globalAlpha=1-ease(t/.4)
   if(previous)g.drawImage(previous,0,0)
   else{g.fillStyle=palette[0];g.fillRect(0,0,1920,1080)}
   g.globalAlpha=1
  }
  g.drawImage(layer,0,0)
  let i=pages.findIndex(p=>p.end>t);if(i<0)i=pages.length-1
  const out=playing?ease((s.duration-t)/.4):1
  const alpha=playing?ease((t-.4)/.65)*out:1
  g.save()
  g.globalAlpha=alpha;g.translate(0,12*(1-alpha));g.drawImage(info,0,0)
  if(spectrum){
   const levels=spectrum(t)
   const fill=g.createLinearGradient(0,276,0,352)
   fill.addColorStop(0,'#ffffff');fill.addColorStop(.5,accent);fill.addColorStop(1,accent+'99')
   levels.forEach((v,j)=>{
    const x=1496+12*j
    line(g,x,351,x,351-0.1-84*v,fill,7)
   })
  }
  reviewFrame(g,pages,i,t,playing,accent,out)
  g.restore()
  lyrics?.draw(g,t,playing,out)
  if(playing){for(const x of [275,293])line(g,x,947,x,973,'#162026',9)}
  else{g.fillStyle='#162026';g.beginPath();g.moveTo(274,944);g.lineTo(300,960);g.lineTo(274,976);g.fill()}
  text(g,clock(t),510,960,32,'#fffdf8',500)
  const head=640+1050*f
  line(g,640,960,1690,960,'#ffffff48',8)
  line(g,640,960,head,960,accent,8)
  circle(g,head,960,17,accent+'38');circle(g,head,960,10,'#fffdf4')
  return i
 }
 return {draw,pages,endpoint,lyrics}
}
