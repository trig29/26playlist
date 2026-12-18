const test=require('node:test'),assert=require('node:assert/strict')
const {travel,logo,sleeve,info,reviewLine}=require('../src/motion.js')
const {distance}=require('../src/wall.js')
const near=(x,y,tol=1e-6)=>assert(Math.abs(x-y)<tol,x+' ≠ '+y)
test('封面墙从四倍速单调降至原速，减速度绝对值持续减小',()=>{
 const h=.0001,speed=t=>(distance(t+h)-distance(t-h))/(2*h)
 near(speed(0),4);near(speed(1.5),1.75);near(speed(3),1)
 let lastDrop=Infinity
 for(let i=1;i<=180;i++){
  const t=i/30,drop=speed(t-1/30)-speed(t)
  assert(speed(t)>=1-1e-8)
  if(i<=90){
   assert(drop>0&&drop<lastDrop)
   lastDrop=drop
  }else near(distance(t),t-3.1)
 }
 near(distance(3),-.1)
})
test('标志沿弧线移动、先缩后收，两个方向都在终点减速',()=>{
 near(travel(0),0);near(travel(1),1);near(travel(.5),.7734375)
 for(const width of [270,335,424,760,1480]){
  const zoom=Math.min(3.5,1480/width)
  for(const y of [540,604]){
   const at=t=>logo(travel(t),width,zoom,y)
   assert.deepEqual(at(0),{x:104,y:88,scale:1})
   near(at(1).x+at(1).scale*width/2,960);near(at(1).y,y);near(at(1).scale,zoom)
   const mid=logo(.5,width,zoom,y)
   assert(mid.y<(y+88)/2&&mid.scale<=(1+zoom)/2)
   for(let i=1;i<=60;i++){
    const a=at((i-1)/60),b=at(i/60)
    assert(a.x<=b.x&&a.y<=b.y&&a.scale<=b.scale)
    assert(b.x>=104&&b.x+width*b.scale<=1816)
   }
  }
 }
})
test('封面放大与缩小均提前减速，不越过目标，缩放略领先位移',()=>{
 const small={side:520,y:172},large={side:616,y:198}
 for(const [a,b] of [[small,large],[large,small]]){
  assert.deepEqual(sleeve(a,b,0),a);assert.deepEqual(sleeve(a,b,1),b)
  const mid=sleeve(a,b,.5)
  near((mid.side-a.side)/(b.side-a.side),5/6)
  near((mid.y-a.y)/(b.y-a.y),.75)
  const rates=Array.from({length:22},(_,i)=>Math.abs(sleeve(a,b,(i+1)/22).side-sleeve(a,b,i/22).side))
  const peak=Math.max(...rates),k=rates.indexOf(peak)
  assert(peak>13&&rates[0]<.1&&rates.at(-1)<.1)
  assert(k>5&&k<11)
  assert(rates.every((v,i)=>!i||(i<=k?v>rates[i-1]:v<rates[i-1])))
  for(let i=1;i<=60;i++){
   const p=sleeve(a,b,(i-1)/60),q=sleeve(a,b,i/60)
   assert((b.side-a.side)*(q.side-p.side)>=0&&(b.y-a.y)*(q.y-p.y)>=0)
  }
 }
})

test('标题、音乐家与资料错开入场，随后稳定不动',()=>{
 assert.deepEqual(info(.3),{title:0,artist:0,meta:0})
 assert(info(.46).title>.25&&info(.46).artist===0)
 assert(info(.62).artist>.3&&info(.62).meta===0)
 for(let n=0;n<36;n++){
  const {title,artist,meta}=info(n/30)
  assert(1>=title&&title>=artist&&artist>=meta&&meta>=0)
 }
 assert.deepEqual(info(1.2),{title:1,artist:1,meta:1})
 assert.deepEqual(info(Infinity),info(1.2))
})
test('乐评逐行交接，旧行退出耗时为新行入场的一半，首尾静止',()=>{
 for(let count=1;count<=5;count++){
  let last=-1
  for(let n=0;n<count;n++){
   const at=t=>reviewLine(t,n,count)
   near(at(-1).opacity,1);near(at(-1).dy,0)
   near(at(1).opacity,1);near(at(1).dy,0)
   const samples=Array.from({length:201},(_,k)=>at(k/100-1))
   const handoff=samples.findIndex(v=>v.incoming)
   assert(handoff>last&&samples[handoff].opacity<.001)
   last=handoff
   const fading=samples.filter(v=>v.opacity<.99999)
   const incoming=fading.filter(v=>v.incoming).length
   assert(Math.abs(incoming-2*(fading.length-incoming))<=3)
   assert(samples.every(v=>v.incoming?v.dy>=0:v.dy<=0))
  }
 }
})
