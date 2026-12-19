'use strict'
// Each cell keeps its cover even as it moves beyond the crop.
const CoverWall=(()=>{
 const angle=-14*Math.PI/180,cos=Math.cos(angle),sin=Math.sin(angle)
 const mod=(i,n)=>(i%n+n)%n
 // The four-album layout has twelve clear positions at the 3.1 s hold.
 // Compute those positions once, independently of the playlist length.
 const pitch=366,rows=[],reach=Math.ceil(1600/pitch)+1
 let capacity=0,longest=0
 for(let j=-reach;j<=reach;j++){
  const y=(j+.06)*pitch,shift=[-.18,.29,-.34,.1,.42,-.07][mod(j,6)]*pitch
  let first=0,slots=0
  for(let k=-reach;k<=reach;k++){
   const x=k*pitch+shift
   if(Math.abs(cos*x-sin*y)<960-pitch*.22&&Math.abs(sin*x+cos*y)<540-pitch*.22){if(!slots)first=k;slots++}
  }
  rows.push({y,shift,offset:capacity-first,relative:[-58,74,-48,61,-65,81][mod(j,6)]})
  capacity+=slots
  longest=Math.max(longest,slots)
 }
 function grid(count){
  if(!Number.isSafeInteger(count)||count<1)throw Error('片头需要至少一首入选曲目')
  if(count>longest)return {pitch,rows}
  // Stagger short cycles across rows.
  let phase=0,lastShift=0
  return {pitch,rows:rows.map(row=>{
   phase+=Math.floor(count/2)+Math.round((row.shift-lastShift)/pitch)
   lastShift=row.shift
   return {...row,offset:phase}
  })}
 }
 function plan(tracks){
  // Keep the first album position, preferring a real cover to a placeholder.
  const albums=new Map()
  for(const s of tracks){
   const album=s.album?.normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase()
   const key=album||s
   if(!albums.has(key)||(!albums.get(key).art&&s.art))albums.set(key,s)
  }
  // Album tags may differ or be missing. Sample only after image deduplication
  // so adding songs from an existing album cannot change its weight.
  const unique=new Map()
  for(const s of albums.values()){
   const key=s.art||JSON.stringify([s.title,s.artist])
   if(!unique.has(key))unique.set(key,s)
  }
  const entries=[...unique]
  const selected=entries.length<=capacity?entries:Array.from({length:capacity},(_,i)=>
   entries[Math.round(i*(entries.length-1)/(capacity-1))])
  return {keys:selected.map(([key])=>key),covers:selected.map(([,s])=>s)}
 }
 // Integrate v = 1 + 3(1 - t/3)² until 3 s. Braking is strongest
 // at the start, then reaches zero exactly where normal speed takes over.
 function distance(t){
  const remaining=Math.max(0,1-t/3)
  return t-3.1-3*remaining**3
 }
 function visit(layout,count,t,draw){
  const {pitch,rows}=layout,dt=distance(t)
  const right=960*cos-540*sin,bottom=540*cos-960*sin
  for(const row of rows){
   const y=row.y-32*dt
   if(Math.abs(y)>bottom+pitch/2)continue
   const offset=row.shift+(-34+row.relative)*dt
   const start=Math.ceil((-right-pitch/2-offset)/pitch),end=Math.floor((right+pitch/2-offset)/pitch)
   for(let k=start;k<=end;k++){
    const x=k*pitch+offset
    draw(mod(row.offset+k,count),x,y)
   }
  }
 }
 // Cache only small square prints. Each tile is decoded once, not once per frame.
 async function prepare({covers},check=()=>{}){
  const layout=grid(covers.length),side=layout.pitch*.962
  const px=Math.ceil(side*1.14),prints=[]
  for(const s of covers){
   check()
   const art=await artwork(s,px)
   const tile=canvas(px,px),g=tile.getContext('2d')
   g.beginPath();g.roundRect(0,0,px,px,px*.026);g.clip()
   g.drawImage(art,0,0,px,px)
   g.strokeStyle='#ffffff31';g.lineWidth=2;g.stroke()
   prints.push(tile)
  }
  const wall=canvas(1920,1080),g=wall.getContext('2d',{alpha:false})
  const down=canvas(640,360),soft=canvas(640,360)
  const sample=down.getContext('2d'),blur=soft.getContext('2d')
  const mask=canvas(640,360),m=mask.getContext('2d')
  function ellipse(ctx,w,h,stops){
   ctx.save();ctx.translate(ctx.canvas.width/2,ctx.canvas.height/2)
   ctx.scale(w,h)
   const fade=ctx.createRadialGradient(0,0,0,0,0,1)
   for(const [at,color] of stops)fade.addColorStop(at,color)
   ctx.fillStyle=fade;ctx.fillRect(-2,-2,4,4);ctx.restore()
  }
  ellipse(m,305,123,[[0,'#000'],[.48,'#000'],[.73,'#0009'],[1,'#0000']])
  const tone=canvas(1920,1080),v=tone.getContext('2d')
  v.fillStyle='#060c183f';v.fillRect(0,0,1920,1080)
  ellipse(v,1070,482,[[0,'#030812c4'],[.42,'#030812ab'],[.67,'#03081269'],[1,'#03081200']])
  ellipse(v,1110,780,[[0,'#02071100'],[.62,'#02071100'],[1,'#02071159']])
  function draw(target,t){
   const alpha=1-ease((t-4.69)/1.23)
   if(!alpha||t<=0)return
   g.fillStyle='#090f17';g.fillRect(0,0,1920,1080)
   g.save();g.translate(960,540);g.rotate(angle)
   visit(layout,prints.length,t,(id,x,y)=>g.drawImage(prints[id],x-side/2,y-side/2,side,side))
   g.restore()
   // Feather the blur before compositing. Typography is drawn afterward at full resolution.
   sample.drawImage(wall,0,0,640,360)
   blur.clearRect(0,0,640,360);blur.save();blur.filter='blur(3px)'
   blur.drawImage(down,0,0);blur.filter='none'
   blur.globalCompositeOperation='destination-in';blur.drawImage(mask,0,0);blur.restore()
   g.drawImage(soft,0,0,1920,1080);g.drawImage(tone,0,0)
   target.save();target.globalAlpha=alpha;target.drawImage(wall,0,0);target.restore()
  }
  return {draw}
 }
 return {grid,visit,plan,prepare,distance}
})()
if(typeof module!=='undefined')module.exports=CoverWall
