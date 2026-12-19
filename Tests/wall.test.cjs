const test=require('node:test'),assert=require('node:assert/strict')
const {grid,visit,plan,distance}=require('../src/wall.js')
const a=-14*Math.PI/180,c=Math.cos(a),s=Math.sin(a)
function positions(layout,n,t){
 const tiles=[]
 visit(layout,n,t,(id,x,y)=>tiles.push({id,x,y}))
 return tiles
}
test('封面墙固定为四张专辑时的尺寸，长歌单从头到尾均匀选取',()=>{
 assert.equal(grid(4).pitch,366)
 for(const length of [...Array.from({length:100},(_,i)=>i+1),128,256,500,1000]){
  const tracks=Array.from({length},(_,i)=>({art:'cover'+i}))
  const {covers}=plan(tracks),n=covers.length
  assert.equal(n,Math.min(35,length))
  assert.equal(covers[0],tracks[0])
  assert.equal(covers.at(-1),tracks.at(-1))
  assert.equal(grid(length).pitch,grid(4).pitch)
  const layout=grid(n),tiles=positions(layout,n,3.1)
  const inFrame=tiles.filter(({x,y})=>Math.abs(c*x-s*y)<960&&Math.abs(s*x+c*y)<540)
  assert(new Set(inFrame.map(p=>p.id)).size>=Math.min(12,n))
  assert(tiles.every(p=>p.id>=0&&p.id<n))
 }
})
test('滚动时持续带入新封面，每个格子在整段片头保持同一张图',()=>{
 for(const n of [12,13,18,24,25,35]){
  const layout=grid(n),centres=new Set(),visible=new Set(),atHold=new Set(),cells=new Map()
  const half=layout.pitch*.962/2,radius=half*(c-s)
  for(let frame=1;frame<=177;frame++){
   const t=frame/30,dt=distance(t)
   for(const {id,x,y} of positions(layout,n,t)){
    const j=Math.round(y/layout.pitch+32*dt/layout.pitch-.06)
    const speed=[-58,74,-48,61,-65,81][(j+6)%6]-34
    const cell=j+':'+Math.round((x-speed*dt)/layout.pitch)
    if(cells.has(cell))assert.equal(id,cells.get(cell))
    cells.set(cell,id)
    const u=Math.abs(c*x-s*y),v=Math.abs(s*x+c*y)
    if(u<960&&v<540){
     centres.add(id)
     if(frame===93)atHold.add(id)
    }
    if(u<960+radius&&v<540+radius&&Math.abs(x)<960*c-540*s+half&&Math.abs(y)<540*c-960*s+half)visible.add(id)
   }
  }
  assert.equal(visible.size,n)
  assert.equal(centres.size,Math.min(n,24))
  if(n>=18)assert(centres.size>atHold.size)
  assert(centres.has(0)&&centres.has(n-1))
 }
})
test('同专辑优先用真实封面，跨专辑同图和重复的默认封面只保留一次',()=>{
 const tracks=[{album:' Ａ  Side ',title:'first'},{album:'B',art:'b'},
  {album:'a side',art:'a'},{album:'A Side',art:'a2'},{album:'C',art:'b'},
  {album:'',art:'c'},{title:'Song',artist:'Singer'},{title:'Song',artist:'Singer'}]
 const {covers,keys}=plan(tracks)
 assert.deepEqual(covers,[tracks[2],tracks[1],tracks[5],tracks[6]])
 assert.deepEqual(keys,['a','b','c','["Song","Singer"]'])
})
test('先去重再取样，重复专辑不挤占其他封面的位置',()=>{
 const albums=Array.from({length:50},(_,i)=>({album:'album'+i,art:'cover'+i}))
 const expanded=albums.flatMap((s,i)=>Array.from({length:i===1?200:2},(_,j)=>({...s,title:'track'+j})))
 assert.deepEqual(plan(expanded).keys,plan(albums).keys)
 assert.equal(plan(expanded.slice(0,2)).keys.length,1)
})
test('至少两张不同封面时，整段滑动和循环接缝处左右不重复',()=>{
 for(const count of [...Array.from({length:34},(_,i)=>i+2),100]){
  const tracks=Array.from({length:100},(_,i)=>({album:'album'+(i%count),art:'image'+(i%count)}))
  const {covers}=plan(tracks),n=covers.length,layout=grid(n)
  assert.equal(n,Math.min(count,35))
  for(let frame=0;frame<=180;frame++){
   const tiles=positions(layout,n,frame/30)
   assert(tiles.length>0)
   for(let i=1;i<tiles.length;i++){
    const left=tiles[i-1],right=tiles[i]
    if(left.y!==right.y)continue
    assert(Math.abs(right.x-left.x-layout.pitch)<.001)
    assert.notEqual(covers[left.id].art,covers[right.id].art)
    assert.notEqual(covers[left.id].album,covers[right.id].album)
   }
  }
 }
})
test('整面墙持续覆盖四角，整排共用纵向运动并以不同横向速度滑动',()=>{
 for(const n of [1,2,4,5,6,12,19,24,35]){
  const layout=grid(n),h=layout.pitch/2+.001
  for(const t of [0,.5,2,3.1,4.8,6]){
   const tiles=positions(layout,n,t)
   for(const x of [-960,960])for(const y of [-540,540]){
    assert(tiles.some(p=>Math.abs(p.x-(x*c+y*s))<=h&&Math.abs(p.y-(y*c-x*s))<=h),'边角漏铺 '+n)
   }
  }
  const sample=t=>positions(layout,n,t).filter(p=>Math.abs(p.x)<960&&Math.abs(p.y)<520)
  const start=sample(3.1),after=sample(3.2)
  const dx=new Set()
  for(const p of start.filter(p=>Math.abs(p.x)<940&&Math.abs(p.y)<510)){
   const q=after.find(q=>q.id===p.id&&Math.abs(q.y-p.y)<5&&Math.abs(q.x-p.x)<12)
   assert(q&&Math.abs(q.y-p.y+3.2)<.001)
   dx.add(Math.sign(q.x-p.x))
  }
  assert.equal(dx.size,2)
 }
})
