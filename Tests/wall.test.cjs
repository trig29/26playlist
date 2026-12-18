const test=require('node:test'),assert=require('node:assert/strict')
const {grid,visit}=require('../src/wall.js')
const a=-14*Math.PI/180,c=Math.cos(a),s=Math.sin(a)
function positions(layout,n,t){
 const tiles=[]
 visit(layout,n,t,(id,x,y)=>tiles.push({id,x,y}))
 return tiles
}
test('封面墙完整展示入选列表，长歌单不截断',()=>{
 for(const n of [...Array.from({length:100},(_,i)=>i+1),128,256,500,1000]){
  const layout=grid(n),tiles=positions(layout,n,3.1)
  const inFrame=tiles.filter(({x,y})=>Math.abs(c*x-s*y)<960&&Math.abs(s*x+c*y)<540)
  assert.equal(new Set(inFrame.map(p=>p.id)).size,n,'未显示所有封面 '+n)
  assert(tiles.every(p=>p.id>=0&&p.id<n))
 }
})
test('整面墙持续覆盖四角，整排共用纵向运动并以不同横向速度滑动',()=>{
 for(const n of [1,4,13,50,120]){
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
