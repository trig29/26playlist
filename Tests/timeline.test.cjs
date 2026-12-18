const test=require('node:test'),assert=require('node:assert/strict')
const Timeline=require('../src/timeline.js')
const media=require('../src/media.cjs')
const Lyrics=require('../src/lyrics.js')
const song=(start=0,duration=20)=>({title:'试音',seconds:62,start,duration,file:'demo:1'})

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

test('片尾标志按原时间的一半速度归中，随后停留三秒',()=>{
 const Motion=require('../src/motion.js')
 for(let frame=0;frame<=150;frame++){
  const t=frame/30
  const original=Motion.travel((t/2-.16)/.84)
  assert.equal(Motion.travel(Timeline.returnProgress(t)),original)
 }
 assert.equal(Timeline.returnProgress(2),1)
 assert.equal(Timeline.outro-2,3)
})
