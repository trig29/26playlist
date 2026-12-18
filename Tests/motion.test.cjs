const test=require('node:test'),assert=require('node:assert/strict')
const {travel,logo,sleeve}=require('../src/motion.js')
const {distance}=require('../src/wall.js')
const near=(x,y,tol=1e-6)=>assert(Math.abs(x-y)<tol,x+' ≠ '+y)
test('封面墙先快、放慢、恢复原速，三段连续，所有行保持方向',()=>{
 const h=.0001,speed=t=>(distance(t+h)-distance(t-h))/(2*h)
 near(speed(.25),2.7);near(speed(1.65),.55);near(speed(2.95),1)
 for(const t of [.35,1.65,2.95])near(speed(t-h),speed(t+h))
 for(let i=1;i<=180;i++){
  const t=i/30
  assert(distance(t)>distance(t-1/30))
  if(t>=2.95)near(distance(t),t-3.1)
 }
 assert(speed(.6)>speed(1.1)&&speed(1.1)>speed(1.6))
 assert(speed(1.7)<speed(2.3)&&speed(2.3)<speed(2.9))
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
  near((mid.side-a.side)/(b.side-a.side),.8125)
  near((mid.y-a.y)/(b.y-a.y),.6875)
  for(let i=1;i<=60;i++){
   const p=sleeve(a,b,(i-1)/60),q=sleeve(a,b,i/60)
   assert((b.side-a.side)*(q.side-p.side)>=0&&(b.y-a.y)*(q.y-p.y)>=0)
  }
 }
})
