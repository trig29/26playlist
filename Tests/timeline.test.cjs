const test=require('node:test'),assert=require('node:assert/strict')
const Timeline=require('../src/timeline.js')
const media=require('../src/media.cjs')
const Lyrics=require('../src/lyrics.js')
const song=(start=0,duration=20)=>({title:'试音',seconds:62,start,duration,file:'demo:1'})

test('章节从首个可听帧起算，片头属于首曲，片尾不另起一章',()=>{
 const a={...song(7.3),artist:' A / B ',title:' 歌名 '},b={...song(4,25),artist:'海豚刑警',title:'安平之光'}
 assert.equal(Timeline.chapters({},[]),'')
 assert.equal(Timeline.chapters({},[a]),'0:00 A / B - 歌名')
 assert.equal(Timeline.chapters({},[a,b]),'0:00 A / B - 歌名\n0:26 海豚刑警 - 安平之光')
 assert.equal(Timeline.chapters({outro:false},[b,a]),'0:00 海豚刑警 - 安平之光\n0:31 A / B - 歌名')
 assert.equal(Timeline.chapters({intro:false},[b,a]),'0:00 海豚刑警 - 安平之光\n0:25 A / B - 歌名')
 assert.equal(Timeline.chapters({},[{...a,artist:' ',title:'a\r\nb'}]),'0:00 未知音乐家 - a b')
})
test('章节时间按累计帧数四舍五入，跨分钟和小时正确进位',()=>{
 const list=Array.from({length:181},()=>({...song(0,19.6),artist:'Q'}))
 const starts=()=>Timeline.chapters({intro:false},list).split('\n').map(line=>line.split(' ')[0])
 assert.deepEqual(starts().slice(0,4),['0:00','0:20','0:39','0:59'])
 list.forEach(s=>s.duration=20)
 list[0].duration=19.5
 assert.deepEqual(starts().slice(-2),['59:40','1:00:00'])
})

test('片头和片尾跟随入选曲目，正片计时独立',()=>{
 const a=song(3.1),b=song(),c=song(8,25),p={}
 const spans=list=>[a,b,c].map(s=>Timeline.span(s,p,list)).map(x=>[x.head,x.tail,x.length,x.bodyStart])
 assert.deepEqual(spans([a,b,c]),[[6,0,26,9.1],[0,0,20,0],[0,5,30,8]])
 assert.deepEqual(spans([c,a]),[[0,5,25,3.1],[0,0,20,0],[6,0,31,14]])
 assert.equal(Timeline.total(p,[]),0)
 assert.equal(Timeline.total(p,[a,b,c]),76)
 assert.equal(Timeline.total({intro:false},[a]),25)
 assert.equal(Timeline.total({outro:false},[a]),26)
 assert.equal(Timeline.total({intro:false,outro:false},[a]),20)
 assert.equal(a.start,3.1)
})
test('同一首容纳片头、正片和片尾，不足时保留选段并报告',async()=>{
 const a=song(31)
 const span=Timeline.span(a,{},[a])
 assert.equal(span.invalid,false)
 assert.equal(span.length,31)
 const audio=await media.clip(a,true,span)
 assert.equal(audio.length,31*96000)
 a.start=31.1
 assert.match(Timeline.issue(a,Timeline.span(a,{},[a])),/提前起点/)
 await assert.rejects(media.clip(a,true,span),/首尾选段/)
 await assert.rejects(media.clip(a,true,{head:9}),/时长无效/)
 assert.equal(a.duration,20)
})
test('第一首歌词从正片开始读，跨越片头的句子不会丢失',async()=>{
 const [s]=await media.demos()
 const part=Timeline.span(s,{},[s])
 const data=Lyrics.clip({...s,start:part.bodyStart})
 assert.equal(data.cues[0].ms,-2900)
 assert.equal(data.cues[1].ms,900)
 assert.equal(data.cues[0].sub,'你在雾气里画了一艘船')
})

test('播放器和背景同时渐隐，纯黑后版权硬切出现并完整停留 60 帧',()=>{
 const frames=Array.from({length:Timeline.frames(Timeline.outro)},(_,i)=>Timeline.outroFrame(i/30))
 assert.equal(frames.length,150)
 assert.deepEqual(frames[0],{player:1,black:0,showCredit:false})
 assert(frames[1].player<1&&frames[1].black>0)
 assert(frames[45].player===0&&frames[45].black<1)
 assert.equal(frames.filter(f=>f.showCredit).length,60)
 for(const [i,f] of frames.entries()){
  assert.equal(f.showCredit,i>=90)
  if(i>=69)assert(f.black===1&&f.player===0)
  if(!i)continue
  const prev=frames[i-1]
  assert(f.player<=prev.player&&f.black>=prev.black)
 }
})

test('拖动终点保留起点，按十分之一秒吸附，限制正片时长和片头片尾',()=>{
 const s={...song(10.3),seconds:62.48},part=Timeline.span(s,{},[s])
 for(const [input,duration] of [[0,15],[19.34,19.3],[19.36,19.4],[65,41.1]]){
  const r=Timeline.resize(s,part,input)
  assert.deepEqual(r,{start:10.3,duration})
  assert(!Timeline.range({...s,...r},6,5).invalid)
 }
 const long={...s,seconds:400}
 assert.equal(Timeline.resize(long,Timeline.span(long,{},[]),70).duration,60)
 const fractional={...s,duration:16.2}
 assert.deepEqual(Timeline.move(fractional,part,80),{start:35.2,duration:16.2})
 assert.deepEqual(Timeline.move(fractional,part,-1),{start:0,duration:16.2})
})
test('每个 0.1 秒均对应 3 帧，连续小数选段不累积误差',async()=>{
 for(let n=150;n<=600;n++){
  const s=song(0,n/10)
  assert.equal(Timeline.frames(s.duration),3*n)
  assert.equal(Timeline.frames(Timeline.span(s,{},[s]).length),3*(n+110))
  const creditAt=frame=>Timeline.outroFrame(frame/30-s.duration).showCredit
  assert.equal(creditAt(3*n+89),false)
  assert.equal(creditAt(3*n+90),true)
 }
 assert.equal(Timeline.total({},[song(0,19.3),song(0,22.6)]),52.9)
 const s=song(1.2,19.3),part=Timeline.span(s,{},[s])
 const pcm=await media.clip(s,true,part)
 assert.equal(pcm.length,909*3200)
 assert.equal(pcm.at(-1),0)
})
