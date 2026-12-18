'use strict'
const TAU=Math.PI*2, controls={speed:1.25,pulse:1}
const pad=n=>String(n).padStart(2,'0'),clock=s=>Math.floor(s/60)+':'+pad(Math.floor(s%60))
const clamp=(n,a,b)=>Math.max(a,Math.min(n,b)),chars=t=>Array.from(t)
const N=4096,B=88,re=new Float64Array(N),im=new Float64Array(N),rev=new Uint16Array(N),hann=new Float32Array(N),cs=new Float64Array(N/2),sn=new Float64Array(N/2),bands=new Float32Array(B)
for(let j=0;j<N;j++){
 rev[j]=(rev[j>>1]>>1)|((j&1)*(N>>1))
 hann[j]=.5-.5*Math.cos(TAU*j/(N-1))
 if(j<N/2){cs[j]=Math.cos(TAU*j/N);sn[j]=-Math.sin(TAU*j/N)}
}
function spectrum(a,t,duration){
 const len=a.data[0].length,max=Math.floor(duration*a.rate),center=clamp(Math.floor(t*a.rate),N/2,max-N/2)
 bands.fill(0)
 for(const channel of a.data){
  im.fill(0)
  for(let j=0;j<N;j++){
   const p=center+j-N/2
   re[rev[j]]=p<0||p>=max?0:(channel[a.loop?p%len:p]||0)*hann[j]
  }
  for(let block=2;block<=N;block*=2){
   const half=block/2,step=N/block
   for(let p=0;p<N;p+=block)for(let j=0;j<half;j++){
    const l=p+j,r=l+half,k=j*step,ar=re[r]*cs[k]-im[r]*sn[k],ai=re[r]*sn[k]+im[r]*cs[k]
    re[r]=re[l]-ar;im[r]=im[l]-ai;re[l]+=ar;im[l]+=ai
   }
  }
  const bound=Math.min(a.rate*.47,15500)
  for(let j=0;j<B;j++){
   const lo=Math.max(1,Math.floor(35*(bound/35)**(j/B)*N/a.rate)),hi=Math.max(lo+1,Math.ceil(35*(bound/35)**((j+1)/B)*N/a.rate))
   let power=0
   for(let n=lo;n<hi;n++)power=Math.max(power,re[n]*re[n]+im[n]*im[n])
   bands[j]+=power/a.data.length
  }
 }
 for(let j=0;j<B;j++){
  const db=10*Math.log10(1e-12+bands[j]*16/(N*N))
  bands[j]=clamp((db+78+10*j/B)/72,0,1)
 }
}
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
function frameLayer(s,project,art,pages,accent,idx,total){
 const layer=canvas(1920,1080),g=layer.getContext('2d')
 const shade=g.createLinearGradient(0,0,0,1080)
 shade.addColorStop(0,'#050d182c');shade.addColorStop(.35,'#050d1809');shade.addColorStop(1,'#07132486')
 g.fillStyle=shade;g.fillRect(0,0,1920,1080)
 const veil=g.createLinearGradient(300,0,1480,0);veil.addColorStop(0,'#09142300');veil.addColorStop(1,'#06121d48')
 g.fillStyle=veil;g.fillRect(0,0,1920,1080)
 // Static five-stroke mark, deliberately independent of the audio analyser.
 ;[18,36,48,29,14].forEach((h,i)=>line(g,107+i*14,88-h/2,107+i*14,88+h/2,accent,8))
 text(g,project.title||'年度歌单',193,88,34,'#fffaf3',600,840)
 if(project.author)text(g,project.author,1070,88,26,'#ffffffbd',500,480)
 text(g,pad(idx+1),1662,88,38,accent,600,64);text(g,'/',1738,88,28,'#ffffff80')
 text(g,pad(total),1770,88,32,'#ffffffd9',500,65)
 g.save();g.shadowBlur=60;g.shadowOffsetY=24;g.shadowColor='#020b165e';g.fillStyle='#081419'
 g.beginPath();g.roundRect(104,205,616,616,19);g.fill();g.clip();g.drawImage(art,104,205,616,616);g.restore()
 g.beginPath();g.roundRect(104,205,616,616,19);g.strokeStyle='#ffffff24';g.lineWidth=2;g.stroke()
 const x=818
 text(g,s.title||'未命名曲目',x,229,84,'#fffaf3',650,995)
 text(g,s.artist||'未知音乐家',x,328,44,accent,500,995)
 const fields=[['专辑',s.album],['发行日期',s.date],['音乐风格',s.genre]].filter(v=>v[1])
 const fieldWidth=996/Math.max(fields.length,1)
 fields.forEach(([label,value],i)=>{
  const col=x+fieldWidth*i
  if(i)line(g,col-28,394,col-28,478,'#ffffff40',1.4)
  text(g,label,col,408,26,'#e4ecf1c7',500)
  font(g,36,500)
  const rows=lines(g,value,fieldWidth-52)
  if(rows.length===1)text(g,value,col,461,36,'#fffaf3',500,fieldWidth-50)
  else{
   const mid=Math.ceil(chars(value).length/2)
   text(g,chars(value).slice(0,mid).join(''),col,446,26,'#fffaf3',500,fieldWidth-45)
   text(g,chars(value).slice(mid).join(''),col,477,26,'#fffaf3',500,fieldWidth-45)
  }
 })
 line(g,x,525,1814-(pages.length>1?pages.length*47+16:0),525,'#ffffff50',1.6)
 controlsLayer(g,accent)
 text(g,clock(s.duration),1734,960,32,'#ffffffd4',500)
 return layer
}
function scene(s,project,art,audio,idx,total){
 const small=canvas(192,108),bg=small.getContext('2d'),temp=canvas(1,1).getContext('2d')
 const pages=pagesFor(temp,s.note,s.duration),palette=sampleCover(art),accent=palette[3]
 const skin={palette,seed:chars(s.id).reduce((a,x)=>a+x.charCodeAt(0),0)%100}
 const layer=frameLayer(s,project,art,pages,accent,idx,total)
 function draw(c,t,playing){
  const g=c.getContext('2d',{alpha:false}),f=t/s.duration
  g.setTransform(c.width/1920,0,0,c.height/1080,0,0)
  background({bg},t,skin);g.drawImage(small,0,0,1920,1080);g.drawImage(layer,0,0)
  let i=pages.findIndex(p=>p.end>t);if(i<0)i=pages.length-1
  const p=pages[i]
  if(pages.length>1)pages.forEach((_,k)=>{
   const x=1812-(pages.length-1-k)*47
   line(g,x-(k===i?33:22),525,x,525,k===i?accent:'#ffffff66',6)
  })
  g.globalAlpha=i===0?1:clamp((t-p.start)/.16,.12,1)
  p.rows.forEach((row,n)=>text(g,row,818,590+n*64,40,'#fffdf7',400,994))
  g.globalAlpha=1
  if(playing){for(const x of [275,293])line(g,x,947,x,973,'#162026',9)}
  else{g.fillStyle='#162026';g.beginPath();g.moveTo(274,944);g.lineTo(300,960);g.lineTo(274,976);g.fill()}
  text(g,clock(t),510,960,32,'#fffdf8',500)
  if(audio)spectrum(audio,t,s.duration);else bands.fill(0)
  for(let k=0;k<B;k++){
   const x=640+(k+.5)*1050/B,h=1+bands[k]*43
   line(g,x,948-h,x,948+h,k/B<f?accent:'rgba(244,249,255,'+(.33+.39*bands[k])+')',6.4)
  }
  line(g,640,996,1690,996,'#ffffff4a',3)
  line(g,640,996,640+1050*f,996,accent,3.3);circle(g,640+1050*f,996,7,'#fffdf4')
  return i
 }
 return {draw,pages}
}
