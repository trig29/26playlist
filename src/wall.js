'use strict'
// Each cell keeps its cover even as it moves beyond the crop.
const CoverWall=(()=>{
 const angle=-14*Math.PI/180,cos=Math.cos(angle),sin=Math.sin(angle)
 const mod=(i,n)=>(i%n+n)%n
 const pitch=366,side=pitch*.962,reach=Math.ceil(1600/pitch)+1
 const right=960*cos-540*sin,bottom=540*cos-960*sin
 const holdAt=3.1,fadeAt=4.69,fadeLength=1.23
 const intro=(typeof module!=='undefined'?require('./timeline.js'):Timeline).intro
 const rows=[]
 for(let j=-reach;j<=reach;j++){
  const y=(j+.06)*pitch,shift=[-.18,.29,-.34,.1,.42,-.07][mod(j,6)]*pitch
  rows.push({y,shift,relative:[-58,74,-48,61,-65,81][mod(j,6)]})
 }
 // A cell is identified by its row and column throughout the whole pan.
 function cellsAt(t,draw){
  const dt=distance(t)
  for(const [j,row] of rows.entries()){
   const y=row.y-32*dt
   if(Math.abs(y)>bottom+pitch/2)continue
   const offset=row.shift+(-34+row.relative)*dt
   const start=Math.ceil((-right-pitch/2-offset)/pitch),end=Math.floor((right+pitch/2-offset)/pitch)
   for(let k=start;k<=end;k++)draw(j,k,k*pitch+offset,y)
  }
 }
 // Rank physical cells once, over the entire visible animation. Test both
 // screen axes and both rotated tile axes to exclude the cropped corners.
 function rankedCells(){
  const cells=rows.map(()=>new Map()),radius=side/2*(cos-sin)
  for(let frame=0;frame<=intro*30;frame++){
   const t=frame/30
   cellsAt(t,(j,k,x,y)=>{
    const cell=cells[j].get(k)||{j,k,hold:false,centred:0,exposure:0}
    cells[j].set(k,cell)
    if(t<=0||t>=fadeAt+fadeLength)return
    const inset=Math.min(960-Math.abs(cos*x-sin*y),540-Math.abs(sin*x+cos*y))
    const overlap=Math.min(inset+radius,right+side/2-Math.abs(x),bottom+side/2-Math.abs(y))
    if(overlap<=0)return
    if(t===holdAt&&inset>pitch*.22)cell.hold=true
    if(inset>0)cell.centred++
    cell.exposure+=Math.min(side,overlap)
   })
  }
  return cells.flatMap(row=>[...row.values()]).sort((a,b)=>
   b.hold-a.hold||(a.hold?a.j-b.j||a.k-b.k:b.centred-a.centred||b.exposure-a.exposure))
 }
 const slots=rankedCells(),capacity=slots.filter(cell=>cell.exposure>0).length
 const centred=slots.filter(cell=>cell.centred>0).length
 const held=slots.filter(cell=>cell.hold).length
 function spread(items,n){
  if(items.length<=n)return items
  return Array.from({length:n},(_,i)=>items[Math.round(i*(items.length-1)/(n-1))])
 }
 function grid(count){
  if(!Number.isSafeInteger(count)||count<1)throw Error('片头需要至少一首入选曲目')
  // Stagger short cycles across rows, preserving the four-album layout.
  if(count<=5){
   let phase=0,lastShift=0
   const offsets=rows.map(row=>{
    phase+=Math.floor(count/2)+Math.round((row.shift-lastShift)/pitch)
    lastShift=row.shift
    return phase
   })
   return {pitch,offsets}
  }
  // Spread the best positions across the entire selection, including its end.
  const indices=Array.from({length:Math.min(count,capacity)},(_,i)=>i)
  const primary=spread(indices,centred)
  const order=[...new Set([...spread(primary,held),...primary,...indices])]
  const ids=rows.map(()=>new Map())
  for(const [i,{j,k}] of slots.entries()){
   const row=ids[j]
   let id=order[i%order.length]
   while(row.get(k-1)===id||row.get(k+1)===id)id=(id+1)%count
   row.set(k,id)
  }
  return {pitch,ids}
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
  const selected=spread([...unique],capacity)
  return {keys:selected.map(([key])=>key),covers:selected.map(([,s])=>s)}
 }
 // Integrate v = 1 + 3(1 - t/3)² until 3 s. Braking is strongest
 // at the start, then reaches zero exactly where normal speed takes over.
 function distance(t){
  const remaining=Math.max(0,1-t/3)
  return t-holdAt-3*remaining**3
 }
 function visit(layout,count,t,draw){
  cellsAt(t,(j,k,x,y)=>{
   const id=layout.ids?layout.ids[j].get(k):mod(layout.offsets[j]+k,count)
   if(id!==undefined)draw(id,x,y)
  })
 }
 // Cache only small square prints. Each tile is decoded once, not once per frame.
 async function prepare({covers},check=()=>{}){
  const layout=grid(covers.length)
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
   const alpha=1-ease((t-fadeAt)/fadeLength)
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
