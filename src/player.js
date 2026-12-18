'use strict'
const TAU=Math.PI*2, controls={speed:1.25,pulse:1}
const pad=n=>String(n).padStart(2,'0'),clock=s=>Math.floor(s/60)+':'+pad(Math.floor(s%60))
const durationClock=t=>Number.isInteger(t)?clock(t):clock(t)+'.'+Math.round(t*10)%10
const clamp=(n,a,b)=>Math.max(a,Math.min(n,b)),chars=t=>Array.from(t)
const rgb=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16))
const hex=a=>"#"+a.map(v=>clamp(Math.round(v),0,255).toString(16).padStart(2,"0")).join("")
const mix=(a,b,t)=>a.map((x,i)=>x*(1-t)+b[i]*t)
const brightness=c=>.2126*c[0]+.7152*c[1]+.0722*c[2]
const saturation=c=>Math.max(...c)-Math.min(...c)
function palette(main,accent){
 const white=[255,252,245],base=[6,10,17]
 function lift(c,target){
  const y=brightness(c)
  return mix(c,white,clamp((target-y)/Math.max(1,brightness(white)-y),0,1))
 }
 const dark=mix(main,base,.81)
 const mid=main.map(v=>v*148/Math.max(1,...main))
 const gloss=lift(mix(accent,white,.1),158)
 const vivid=brightness(gloss)>215?mix(gloss,base,.15):gloss
 return [hex(dark),hex(mid),hex(mix(accent,main,.38)),hex(lift(mix(vivid,white,.42),224)),hex(vivid)]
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
 const count=bins.reduce((n,v)=>n+v.n,0)
 const vivid=bins.filter(v=>v.n>=count*.014&&saturation(v.col)>=26)
 const chroma=vivid.reduce((n,v)=>n+v.n,0)
 if(chroma<count*.09){
  const total=bins.reduce((sum,v)=>sum+brightness(v.col)*v.n,0)/count
  return palette([total*.44+12,total*.46+16,total*.49+21],[208,210,207])
 }
 const dominant=v=>v.n**.84*(.32+saturation(v.col)/160)
 const main=vivid.sort((a,b)=>dominant(b)-dominant(a))[0].col
 const score=v=>Math.sqrt(v.n)*saturation(v.col)**.55*(brightness(v.col)/155)**1.7
 let accent=vivid.sort((a,b)=>score(b)-score(a))[0].col
 if(main[0]>main[1]*1.7&&main[0]>main[2]*1.7)accent=mix(main,[255,167,185],.54)
 return palette(main,accent)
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
function line(g,x,y,x1,y1,color,width=2){
 g.strokeStyle=color;g.lineWidth=width;g.lineCap='round';g.beginPath();g.moveTo(x,y);g.lineTo(x1,y1);g.stroke()
}
const font=Layout.type
function text(g,txt,x,y,size,color='#fffdf6',weight=400){
 font(g,size,weight);g.textBaseline='middle';g.fillStyle=color;g.fillText(txt,x,y)
}
function digits(g,str,x,y,size,color,weight=500,right=false){
 font(g,size,weight)
 const slot=g.measureText('0').width
 const parts=chars(str).map(ch=>[ch,/\d/.test(ch)?slot:g.measureText(ch).width])
 const width=parts.reduce((w,p)=>w+p[1],0)
 if(right)x-=width
 g.save();g.textAlign='center'
 for(const [ch,w] of parts){text(g,ch,x+w/2,y,size,color,weight);x+=w}
 g.restore()
 return width
}
function lines(g,str,width){
 const result=[]
 for(const paragraph of Layout.spacing(str).split('\n')){
  const a=Layout.clusters(paragraph)
  if(!a.length)result.push('')
  for(let i=0;i<a.length;){
   let j=i+1,cut=0
   while(j<=a.length&&g.measureText(a.slice(i,j).join('')).width<=width){
    if(Layout.canBreak(a[j-1],a[j]))cut=j
    j++
   }
   const end=j>a.length?a.length:cut||Math.max(i+1,j-1)
   result.push(a.slice(i,end).join('').trim());i=end
  }
 }
 return result
}
function circle(g,x,y,r,color){g.fillStyle=color;g.beginPath();g.arc(x,y,r,0,TAU);g.fill()}
function pagesFor(g,note,seconds){
 font(g,40)
 const src=Layout.clusters(note.trim().replace(/\r/g,'').replace(/\n{2,}/g,'\n'))
 const result=[]
 while(src.length){
  const rest=src.join('')
  if(lines(g,rest,992).length<=5){result.push(rest);break}
  const target=Math.round(src.length/Math.max(2,Math.ceil(src.length/95)))
  let best=-1,cost=Infinity
  for(let i=1;i<=Math.min(110,src.length-1);i++){
   const c=Math.abs(target-i)+(/[。！？.!?…\n]/.test(src[i-1])?0:/[，；,、]/.test(src[i-1])?6:15)+(/[。，！？、”’）]/.test(src[i])?28:0)
   if(c<cost&&Layout.canBreak(src[i-1],src[i])&&lines(g,src.slice(0,i).join('').trim(),992).length<=5){cost=c;best=i}
  }
  if(best<0){
   best=Math.min(95,src.length)
   while(best>1&&lines(g,src.slice(0,best).join(''),992).length>5)best--
  }
  result.push(src.splice(0,best).join(''))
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
 const name=Layout.fit(g,s.title,744,650,Layout.sizes(72,44),Layout.sizes(40,18))
 const by=Layout.fit(g,s.artist,744,500,Layout.sizes(38,26),Layout.sizes(26,18))
 paintRun(g,name,48,57,'#ffffff')
 paintRun(g,by,50,88+(name?.height||0),'#ffffffcd')
 return c
}
async function artwork(s,size=860){
 if(!s.art)return fallback(s)
 const img=new Image();img.src=s.art
 try{await img.decode()}catch{return fallback(s)}
 const c=canvas(size,size),g=c.getContext('2d'),d=Math.min(img.naturalWidth,img.naturalHeight)
 g.fillStyle='#162231';g.fillRect(0,0,size,size)
 g.drawImage(img,(img.naturalWidth-d)/2,(img.naturalHeight-d)/2,d,d,0,0,size,size)
 return c
}
function pcmView(pcm){
 const data=[new Float32Array(pcm.length/2),new Float32Array(pcm.length/2)]
 for(let i=0;i<pcm.length;i++)data[i%2][i>>1]=pcm[i]/32768
 return {data,rate:48000,loop:false}
}
const deck={x:412,y:960,skip:137,left:930,right:1702}
function controlsLayer(g){
 for(const d of [-1,1]){
  g.save();g.translate(deck.x+d*deck.skip,deck.y);g.scale(d,1)
  g.lineWidth=4;g.lineJoin='round';g.strokeStyle='#fffaf3';g.beginPath();g.moveTo(-17,-20);g.lineTo(13,0);g.lineTo(-17,20);g.closePath();g.stroke();line(g,21,-20,21,20,'#fffaf3',4);g.restore()
 }
 g.save();g.translate(deck.x,deck.y)
 g.save();g.shadowBlur=20;g.shadowOffsetY=5;g.shadowColor='#050e18a8';circle(g,0,0,62,'#101316');g.restore()
 for(let i=61;i>33;i-=3){
  g.beginPath();g.arc(0,0,i,0,TAU);g.strokeStyle=i===61?'#ffffff72':'#ffffff27';g.lineWidth=i===61?1.7:1;g.stroke()
 }
 circle(g,0,0,35,'#050a12')
 g.restore()
}
let shine
function turntable(g,t,playing,accent){
 if(!shine){
  shine=canvas(128,128)
  const k=shine.getContext('2d'),grad=k.createConicGradient(0,64,64)
  for(const center of [.25,.75]){
   grad.addColorStop(center-.105,'#ffffff00');grad.addColorStop(center-.035,'#ffffff12')
   grad.addColorStop(center,'#ffffff55');grad.addColorStop(center+.045,'#ffffff0e')
   grad.addColorStop(center+.105,'#ffffff00')
  }
  k.fillStyle=grad;k.beginPath();k.arc(64,64,60,0,TAU);k.arc(64,64,35,0,TAU,true);k.fill('evenodd')
 }
 g.save();g.translate(deck.x,deck.y)
 circle(g,0,0,34,accent)
 g.save();g.rotate(t*.35-.7);g.drawImage(shine,-64,-64);g.restore()
 if(playing){for(const x of [-9,9])line(g,x,-13,x,13,'#13212c',8)}
 else{g.fillStyle='#13212c';g.beginPath();g.moveTo(-10,-16);g.lineTo(16,0);g.lineTo(-10,16);g.fill()}
 g.restore()
}
function badgeInk(color){
 const lum=rgb(color).reduce((v,c,i)=>v+[.2126,.7152,.0722][i]*(c<=10?c/3294.6:((c/255+.055)/1.055)**2.4),0)
 return lum>.18?'#091016':'#ffffff'
}
function paintRun(g,run,x,top,color,numeric=false){
 if(!run)return
 const {rows,size,weight,badge}=run
 const step=size*1.16,area=run.height-(run.below?badge.h+6:0)
 const first=top+(area-(run.extra||0))/2-(rows.length-1)*step/2
 const baseline=n=>first+n*step+(n===rows.length-1?(run.extra||0)/2:0)
 rows.forEach((r,n)=>(numeric?digits:text)(g,r,x,baseline(n),size,color,weight))
 if(badge){
  const {tag,w,h,px}=badge
  const left=run.below?x:x+run.widths.at(-1)+run.gap
  const y=run.below?top+run.height-h/2:baseline(rows.length-1)
  g.save();g.beginPath();g.roundRect(left,y-h/2,w,h,8)
  g.shadowBlur=5;g.shadowOffsetY=2;g.shadowColor='#07182936';g.fillStyle=tag.color;g.fill()
  g.shadowColor='transparent'
  const edge=g.createLinearGradient(0,y-h/2,0,y+h/2)
  edge.addColorStop(0,'#ffffff7a');edge.addColorStop(1,'#ffffff0a')
  g.strokeStyle=edge;g.lineWidth=1.3;g.stroke()
  text(g,badge.run.rows[0],left+px,y+.6,badge.run.size,badgeInk(tag.color),600)
  g.restore()
 }
}
// A single moving sleeve keeps the rim and both shadows in register.
const sleeveTime=.72
function sleevePose(lyrics){
 return lyrics?{side:520,y:172}:{side:616,y:198}
}
function coverLayer(art,{side,y},old=null,blend=1,layer=canvas(1920,1080)){
 const x=deck.x-side/2,g=layer.getContext('2d')
 g.clearRect(0,0,layer.width,layer.height)
 g.save();g.beginPath();g.roundRect(x,y,side,side,18);g.fillStyle='#081419'
 for(const [blur,dy,color] of [[65,22,'#020b1660'],[12,5,'#030b194f']]){
  g.shadowBlur=blur;g.shadowOffsetY=dy;g.shadowColor=color;g.fill()
 }
 g.shadowColor='transparent';g.clip()
 if(old&&blend<1){
  g.drawImage(old,x,y,side,side)
  g.globalAlpha=blend
 }
 g.drawImage(art,x,y,side,side)
 g.globalAlpha=1
 const edge=g.createLinearGradient(0,y,0,y+side)
 edge.addColorStop(0,'#ffffff55');edge.addColorStop(1,'#ffffff0a')
 g.strokeStyle=edge;g.lineWidth=2.4;g.stroke();g.restore()
 return layer
}
let backdropVeil
function shadeBackground(target){
 if(!backdropVeil){
  backdropVeil=canvas(1920,1080)
  const g=backdropVeil.getContext('2d')
  const shade=g.createLinearGradient(0,0,0,1080)
  shade.addColorStop(0,'#050d1844');shade.addColorStop(.35,'#050d180f');shade.addColorStop(1,'#07132491')
  g.fillStyle=shade;g.fillRect(0,0,1920,1080)
  const veil=g.createLinearGradient(300,0,1480,0);veil.addColorStop(0,'#09142300');veil.addColorStop(1,'#06121d5a')
  g.fillStyle=veil;g.fillRect(0,0,1920,1080)
 }
 target.drawImage(backdropVeil,0,0)
}

// The opening title docks in the player header.
function makeWordmark(g,layout,project){
 const {header}=layout,ink='#fffaf3'
 const width=89+Math.max(...(header?.widths||[0]))
 const zoom=Math.min(3.5,1480/width,206/Math.max(56,header?.height||0))
 const owner=project.introName?.trim()||project.author.trim()
 const name=Layout.fit(g,owner?owner+' 的':'我的',1490,500,Layout.sizes(68,20))
 function mark(g,amount=0,center=540,opacity=1){
  const {x,y,scale}=Motion.logo(amount,width,zoom,center)
  g.save();g.globalAlpha=opacity;g.translate(x,y);g.scale(scale,scale)
  ;[18,36,48,29,14].forEach((h,i)=>line(g,4+i*14,-h/2,4+i*14,h/2,ink,8))
  if(header)paintRun(g,header,89,-header.height/2,ink)
  g.restore()
 }
 function opening(g,t){
  const holdEnd=1.6+Timeline.introHold
  const appear=ease((t-.23)/.68),leave=ease((t-holdEnd)/.37)
  if(name&&leave<1){
   g.save();g.globalAlpha=appear*(1-leave)*.94
   paintRun(g,name,960-name.widths[0]/2,437-name.height/2+16*(1-appear)-9*leave,ink)
   g.restore()
  }
  const title=ease((t-.89)/.71),move=Motion.travel((t-holdEnd-.37)/(Timeline.intro-holdEnd-.37))
  mark(g,1-move,604+22*(1-title),title)
 }
 return {mark,opening}
}
function endCard(g,credit,{black,credit:opacity}){
 g.save()
 g.globalAlpha=black;g.fillStyle='#000';g.fillRect(0,0,1920,1080)
 if(opacity>0){
  g.globalAlpha=opacity;g.fillStyle='#eeeae3'
  g.font='36px Georgia, "Songti SC", serif'
  g.letterSpacing='1px';g.textAlign='right';g.textBaseline='alphabetic'
  g.fillText(credit,1816,992,1712)
 }
 g.restore()
}
function frameLayer(layout,total){
 const layer=canvas(1920,1080),g=layer.getContext('2d')
 const {by}=layout
 const totalWidth=digits(g,pad(total),1816,88,32,'#ffffffd9',500,true)
 const slash=1816-totalWidth-32
 text(g,'/',slash-5,88,28,'#ffffff80')
 font(g,38,600)
 const currentWidth=g.measureText('0').width*pad(total).length
 if(by)paintRun(g,by,slash-96-currentWidth-Math.max(...by.widths),88-by.height/2,'#ffffffbd')
 controlsLayer(g)
 line(g,deck.left,960,deck.right,960,'#ffffff48',5)
 return {layer,ordinalRight:slash-32}
}

// Roll only changed slots. Keep colons, leading zeros and unchanged digits fixed.
function rollDigits(g,old,value,x,y,size,ink,weight,right,u,direction=1){
 if(u===1||old===value)return digits(g,value,x,y,size,ink,weight,right)
 if(u===0)return digits(g,old,x,y,size,ink,weight,right)
 font(g,size,weight)
 if(old.length!==value.length){
  g.save()
  const alpha=g.globalAlpha
  g.globalAlpha=alpha*(1-u);digits(g,old,x,y-size*.26*u,size,ink,weight,right)
  g.globalAlpha=alpha*u;digits(g,value,x,y+size*.26*(1-u),size,ink,weight,right)
  g.restore();return
 }
 const slot=g.measureText('0').width,n=Math.max(old.length,value.length)
 old=old.padStart(n);value=value.padStart(n)
 const widths=Array.from(value,ch=>/\d/.test(ch)?slot:g.measureText(ch).width)
 const width=widths.reduce((a,b)=>a+b,0)
 if(right)x-=width
 g.save();g.textAlign='center'
 g.beginPath();g.rect(x-3,y-size*.57,width+6,size*1.14);g.clip()
 for(let i=0;i<n;i++){
  const cx=x+widths[i]/2
  if(old[i]===value[i])text(g,value[i],cx,y,size,ink,weight)
  else{
   g.globalAlpha=1-u
   text(g,old[i],cx,y-size*direction*u,size,ink,weight)
   g.globalAlpha=u
   text(g,value[i],cx,y+size*direction*(1-u),size,ink,weight)
   g.globalAlpha=1
  }
  x+=widths[i]
 }
 g.restore()
}
const transportTime=.56
function progressFill(g,frame,reveal,erase=0){
 const {fraction,accent}=frame
 const head=deck.left+(deck.right-deck.left)*fraction
 g.save()
 const opacity=g.globalAlpha
 if(fraction>0){
  // Let the old fill dissolve towards its right edge, never rewind the head.
  const progress=g.createLinearGradient(deck.left,0,head,0)
  if(erase===0){
   progress.addColorStop(0,accent);progress.addColorStop(.78,accent);progress.addColorStop(1,'#fffdf4')
  }else for(const stop of [0,.2,.4,.6,.78,.9,1]){
   const opacity=1-ease((erase-.34*stop)/.66)
   const color=hex(mix(rgb(accent),[255,253,244],Math.max(0,(stop-.78)/.22)))
   progress.addColorStop(stop,color+Math.round(opacity*255).toString(16).padStart(2,'0'))
  }
  g.globalAlpha=opacity*reveal
  line(g,deck.left,960,head,960,progress,5)
 }
 const strength=reveal*(1-ease(erase/.48))
 if(strength>0){
  g.globalAlpha=opacity*strength
  const scale=.54+.46*strength
  circle(g,head,960,13*scale,accent+'40');circle(g,head,960,6*scale,'#fffdf4')
 }
 g.restore()
}
function drawTransport(g,now,prior,t,right){
 const old=prior||now,u=prior?ease((t-.035)/.46):1
 if(prior?.strips){
  g.save();g.globalAlpha=1-u
  for(const {image,x,y} of prior.strips)g.drawImage(image,x,y)
  g.globalAlpha=u
  drawTransport(g,now,null,t,right)
  g.restore();return
 }
 const color=u===1?now.ink:hex(mix(rgb(old.ink),rgb(now.ink),u))
 const direction=Number(old.number)>Number(now.number)?-1:1
 rollDigits(g,old.number,now.number,right,88,38,color,600,true,u,direction)
 rollDigits(g,old.elapsed,now.elapsed,816,960,32,'#fffdf8',500,false,u)
 rollDigits(g,old.length,now.length,1816,960,32,'#ffffffd4',500,true,u)
 if(prior)progressFill(g,old,1,t/transportTime)
 progressFill(g,now,prior?ease((t-.22)/.3):1)
}
function infoLayers(layout,pages,accent){
 const {title,artist,top,yArtist,yMeta,meta}=layout
 // Give each run its own transparent margin for long titles and badge shadows.
 function band(top,height){
  const y=Math.floor(top)-24,image=canvas(1104,Math.ceil(height)+48)
  const g=image.getContext('2d')
  g.translate(-768,-y)
  return {image,g,y}
 }
 const heading=band(top,title?.height||0),byline=band(yArtist,artist?.height||0)
 paintRun(heading.g,title,816,top,'#fffaf3')
 paintRun(byline.g,artist,816,yArtist,accent)
 const details=band(yMeta,525-yMeta),g=details.g
 let y=yMeta
 meta.rows.forEach((row,j)=>{
  let x=816
  const h=meta.heights?.[j]??meta.height
  row.forEach(({label,run,w,caption},i)=>{
   const gap=caption?32:44
   if(i)line(g,x-gap/2,y+4,x-gap/2,y+h-4,'#ffffff40',1.4)
   text(g,label,x,y+(caption?h/2:13),caption?22:25,'#e4ecf1c7',500)
   paintRun(g,run,x+(caption||0),y+(h-run.height+(caption?0:38))/2,'#fffaf3',label==='发行日期')
   x+=w+gap
  })
  y+=h+12
 })
 line(g,816,525,1816-(pages.length>1?Math.min(540,pages.length*47)+16:0),525,'#ffffff50',1.6)
 return {heading,byline,details}
}
function ease(n){n=clamp(n,0,1);return n*n*(3-2*n)}
function prepareLyrics(g,track,issues){
 const data=Lyrics.clip(track)
 if(!data)return null
 const {cues,bilingual}=data
 // Keep wrapping and font measurement outside the frame loop.
 function fit(value,primary){
  const run=Layout.fit(g,value,674,primary?600:450,primary?[37,35,33,31]:[30,28,26],primary?[30,28,26,24]:[26,24,22,20])
  if(!run&&!issues.includes('歌词'))issues.push('歌词')
  return run||{rows:[],size:24,weight:500}
 }
 const blocks=cues.map((c,i)=>{
  if(!c.main)return null
  const main=fit(c.main,true)
  const second=bilingual?c.sub:cues[i+1]?.main
  const sub=second?fit(second,false):null
  return {main,sub}
 })
 function draw(g,t,playing,out,enter=.2){
  const now=Math.round(t*1000)
  // Start lifting the outgoing line slightly before the timestamp.
  let i=Lyrics.at(cues,now)
  if(playing&&i>=0&&cues[i+1]&&now>=cues[i+1].ms-Math.min(130,(cues[i+1].ms-cues[i].ms)*.35))i++
  if(i<0)return
  const prior=blocks[i-1],current=blocks[i]
  const lead=i>0?Math.min(130,(cues[i].ms-cues[i-1].ms)*.35):0
  const tail=Math.min(150,((cues[i+1]?.ms??Infinity)-cues[i].ms)*.42)
  const progress=playing&&cues[i].ms>0?ease((now-cues[i].ms+lead)/(lead+tail)):1
  const opacity=playing?out*ease((t-enter)/.44):1
  g.save()
  g.globalAlpha=opacity*(prior&&current?1:current?progress:prior?1-progress:0)
  if(g.globalAlpha>0){
   g.save();g.translate(412,784);g.scale(435,137)
   const shade=g.createRadialGradient(0,0,0,0,0,1)
   shade.addColorStop(0,'#050b1260');shade.addColorStop(.6,'#050b1240');shade.addColorStop(1,'#050b1200')
   g.fillStyle=shade;g.fillRect(-1,-1,2,2);g.restore()
  }
  g.textAlign='center';g.shadowColor='#040c14a8';g.shadowBlur=9;g.shadowOffsetY=2
  function print(row,y,alpha,color){
   if(!row||alpha<=0)return
   g.globalAlpha=opacity*alpha
   row.rows.forEach((value,n)=>text(g,value,412,y+(n-(row.rows.length-1)/2)*(row.size+6),row.size,color,row.weight))
  }
  function drawBlock(block,alpha,dy){
   if(!block||alpha<=0)return
   const gap=block.sub?54+(block.main.rows.length-1)*18+(block.sub.rows.length-1)*16:0
   const middle=block.sub?779:772
   const center=middle+dy+(block.main.rows.length-1)*9-((block.sub?.rows.length||1)-1)*8
   print(block.main,center-gap/2,alpha,'#fffdf8')
   print(block.sub,center+gap/2,alpha*(bilingual?.86:.62),'#f2f6fa')
  }
  const roll=!bilingual&&prior?.sub&&current&&prior.main.rows.length===1&&prior.sub.rows.length===1&&current.main.rows.length===1&&(!current.sub||current.sub.rows.length===1)
  if(roll&&progress<1){
   print(prior.main,752-30*progress,1-progress,'#fffdf8')
   print({...current.main,size:prior.sub.size+(current.main.size-prior.sub.size)*progress,weight:progress<.5?450:600},806-(current.sub?54:34)*progress,.62+.38*progress,'#fffdf8')
   print(current.sub,828-22*progress,.62*progress,'#f2f6fa')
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
  const state=a===b?null:Motion.reviewLine(phase,n,count)
  const row=pages[state?.incoming?b:a].rows[n]
  if(!row)continue
  g.globalAlpha=out*(state?.opacity??1)*(playing&&a===0?ease((t-.55)/.65):1)
  text(g,row,816,590+n*64+(state?.dy??0),40,'#fffdf7',400)
 }
}

function preflight(s,project,total){
 const g=canvas(1,1).getContext('2d')
 const layout=Layout.compute(g,s,project,total)
 const lyrics=prepareLyrics(g,s,layout.issues)
 return {layout,lyrics}
}
let grainStrength=0,grainTile
function grain(g,strength){
 if(!strength)return
 if(!grainTile){
  grainTile=canvas(256,256)
  const ctx=grainTile.getContext('2d'),data=ctx.createImageData(256,256)
  let seed=26
  for(let i=0;i<data.data.length;i+=4){
   seed=(Math.imul(seed,1664525)+1013904223)>>>0
   const n=seed>>>24
   data.data.set([n,n,n,255],i)
  }
  ctx.putImageData(data,0,0)
 }
 g.save();g.globalAlpha=strength;g.fillStyle=g.createPattern(grainTile,'repeat');g.fillRect(0,0,1920,1080);g.restore()
}
function scene(s,project,art,audio,idx,total,part={head:0,tail:0}){
 const small=canvas(192,108),bg=small.getContext('2d'),temp=canvas(1,1).getContext('2d')
 const pages=pagesFor(temp,s.note,s.duration),palette=sampleCover(art),accent=palette[4]
 const skin={palette,seed:chars(s.id).reduce((a,x)=>a+x.charCodeAt(0),0)%100}
 const {layout,lyrics}=preflight(s,project,total)
 const wordmark=makeWordmark(temp,layout,project)
 const credit=Layout.copyright(project)
 const pose=sleevePose(lyrics)
 const cover=coverLayer(art,pose),{layer,ordinalRight}=frameLayer(layout,total),info=infoLayers(layout,pages,palette[3])
 function transport(t,playing){
  // The last encoded frame reads e.g. 0:19. Don't flash 0:20 for a single frame.
  const display=playing?Math.min(t,s.duration-1/30):t
  return {number:pad(idx+1),ink:palette[3],elapsed:clock(display),length:durationClock(s.duration),
   fraction:clamp(t/s.duration,0,1),accent}
 }
 const spectrum=audio?makeSpectrum(audio):null
 let movingCover,fadeLayer
 function transition(t,previous){
  if(!previous||t>=sleeveTime)return {pose,accent,blend:1}
  const tint=ease(t/.6)
  return {
   pose:Motion.sleeve(previous.pose,pose,t/sleeveTime),
   accent:hex(mix(rgb(previous.accent),rgb(accent),tint)),
   blend:ease((t-.09)/.38)
  }
 }
 function backdrop(t,previous){
  background({bg},t,skin)
  if(previous&&t<.6){
   bg.save();bg.globalAlpha=1-ease(t/.6);bg.drawImage(previous.bg,0,0);bg.restore()
  }
 }
 // Own only a small backdrop, one unframed image and scalar motion state.
 // A manual skip can interrupt an earlier dissolve at any point.
 function endpoint(previous=null,t=s.duration){
  const state=transition(t,previous)
  backdrop(t,previous)
  const snapshot=canvas(192,108)
  snapshot.getContext('2d').drawImage(small,0,0)
  let image=art
  if(state.blend<1){
   image=canvas(art.width,art.height)
   const ctx=image.getContext('2d')
   ctx.drawImage(previous.art,0,0,image.width,image.height)
   ctx.globalAlpha=state.blend;ctx.drawImage(art,0,0)
  }
  const panel=transport(t,true)
  // If another skip interrupts the roll, keep just its two visible strips.
  if(previous&&t<transportTime){
   panel.strips=[[1400,56,420,64],[800,928,1032,64]].map(([x,y,w,h])=>{
    const image=canvas(w,h),ctx=image.getContext('2d')
    ctx.translate(-x,-y)
    drawTransport(ctx,panel,previous.transport,t,ordinalRight)
    return {image,x,y}
   })
  }
  return {bg:snapshot,art:image,pose:state.pose,accent:state.accent,elapsed:(previous?.elapsed||0)+t,transport:panel}
 }
 function draw(c,time,playing,previous=null,film=false,wall=null){
  const target=c.getContext('2d',{alpha:false})
  target.setTransform(c.width/1920,0,0,c.height/1080,0,0)
  const intro=film&&part.head&&!previous,ending=film&&part.tail
  const from=playing?previous:null,t=clamp(time,0,s.duration)
  const tail=time-s.duration
  const closing=ending&&tail>=0?Timeline.outroFrame(tail):null
  if(closing?.black===1){
   endCard(target,credit,closing)
   return pages.length-1
  }
  backdrop(time,from)
  target.drawImage(small,0,0,1920,1080);grain(target,grainStrength);shadeBackground(target)
  if(intro&&time<0){
   const at=time+part.head
   wall?.draw(target,at)
   wordmark.opening(target,at)
   target.save();target.fillStyle='#000';target.globalAlpha=1-ease(at/1.25)
   target.fillRect(0,0,1920,1080);target.restore()
   return 0
  }
  const opacity=closing?closing.player:intro?ease(t/.56):1
  let page=tail>=0?pages.length-1:0
  if(opacity>0&&opacity<1){
   fadeLayer??=canvas(1920,1080)
   const ctx=fadeLayer.getContext('2d')
   ctx.clearRect(0,0,1920,1080)
   page=body(ctx,t,playing,previous,from,intro,ending,time)
   if(closing)wordmark.mark(ctx)
   target.save();target.globalAlpha=opacity;target.drawImage(fadeLayer,0,0);target.restore()
  }else if(opacity===1)page=body(target,t,playing,previous,from,intro,ending)
  if(!closing||opacity===1)wordmark.mark(target)
  if(closing)endCard(target,credit,closing)
  return page
 }
 function body(g,t,playing,previous,from,intro,ending,mediaTime=t){
  const state=transition(t,from)
  if(from&&t<sleeveTime){
   movingCover??=canvas(1920,1080)
   g.drawImage(coverLayer(art,state.pose,from.art,state.blend,movingCover),0,0)
  }else g.drawImage(cover,0,0)
  if(playing&&!from&&!intro&&t<.4){
   g.save();g.globalAlpha=1-ease(t/.4)
   g.fillStyle=palette[0];g.fillRect(0,0,1920,1080);g.restore()
  }
  g.drawImage(layer,0,0)
  let i=pages.findIndex(p=>p.end>t);if(i<0)i=pages.length-1
  const out=playing&&!ending?ease((s.duration-t)/.4):1
  const enter=Motion.info(playing?t:Infinity)
  g.save()
  function drawBand(band,u){
   const alpha=u*out
   if(!alpha)return
   g.globalAlpha=alpha
   g.drawImage(band.image,768,band.y+12*(1-alpha))
  }
  drawBand(info.heading,enter.title)
  drawBand(info.byline,enter.artist)
  drawBand(info.details,enter.meta)
  const alpha=enter.artist*out
  if(spectrum&&alpha){
   g.save();g.translate(0,12*(1-alpha))
   const levels=spectrum(mediaTime+part.head)
   const bottom=Math.min(layout.yMeta-16,layout.yArtist+(layout.artist?.height||50)/2+28)
   const fill=g.createLinearGradient(0,bottom-80,0,bottom)
   fill.addColorStop(0,'#ffffff');fill.addColorStop(.5,accent);fill.addColorStop(1,accent+'66')
   levels.forEach((v,j)=>{
    const x=1499+12*j
    g.globalAlpha=alpha*(v<.015?.22:1)
    line(g,x,bottom,x,bottom-.1-80*v,fill,7)
   })
   g.restore()
  }
  g.globalAlpha=enter.meta*out
  g.translate(0,12*(1-g.globalAlpha))
  reviewFrame(g,pages,i,t,playing,accent,g.globalAlpha)
  g.restore()
  // When the large sleeve rises, reveal lyrics only once the first row clears it.
  lyrics?.draw(g,t,playing,out,from?.pose.side>pose.side ? .54 : .2)
  turntable(g,(previous?.elapsed||0)+mediaTime,playing,state.accent)
  drawTransport(g,transport(t,playing&&!(ending&&t===s.duration)),t<transportTime?from?.transport:null,t,ordinalRight)
  return i
 }
 return {draw,pages,endpoint,lyrics,layout,palette}
}
