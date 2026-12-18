'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const {choose,run}=require('../src/lyric-match.js')
const song={title:'B-Side',artist:'June',album:'Blue',seconds:181,start:0,duration:20}
const mono={title:'B Side',artist:'June',duration:181,provider:'lr',id:'lr:1',timed:true,source:'[00:10]Blue'}
const zh={...mono,provider:'ne',id:'ne:1',source:'[00:10]Blue // 蓝色'}
const pick=(rows,s=song)=>choose(s,rows,6)
test('先核对录音，同版本优先正片内带中译的同步歌词',()=>{
 const other={...zh,source:'[00:01]Hello // 你好\n[00:04]\n[00:10]Blue'}
 const result=pick([mono,other,zh])
 assert.equal(result.lyrics.cues[0].sub,'蓝色')
 assert.equal(pick([{...zh,source:'[00:30]Blue // 蓝色'},mono]).lyrics.cues[0].main,'Blue')
 assert.equal(pick([mono]).lyrics.name,'LRCLIB #1 · B Side.lrc')
 assert.equal(pick([{...zh,artist:'June / Leo'}]).state,'matched')
})
test('不自动采用同名异人、错误版本、纯文本或损坏的时间轴',()=>{
 for(const row of [{...zh,artist:'Juneau'},{...zh,title:'B-Side Live'},{...zh,duration:196},{...zh,source:'bad'}]){
  assert.equal(pick([row]).state,'uncertain')
  assert.equal(pick([row,mono]).lyrics.cues[0].sub,'')
 }
 assert.equal(pick([{...mono,timed:false}]).state,'plain')
 assert.equal(pick([]).state,'empty')
 assert.equal(pick([zh],{...song,artist:''}).state,'matched')
 assert.equal(pick([{...zh,duration:null}],{...song,artist:''}).state,'uncertain')
})
const opts={signal:new AbortController().signal,bodyStart:()=>6,progress(){},save(){},delay:0}
test('整单逐首查询，跳过已有或隐藏歌词，单首失败后继续，重试保护已成功的歌词',async()=>{
 const keep={...song,lyrics:{hidden:true}},a={...song},b={...song,enabled:false,file:'private',note:'private'},c={...song,title:''}
 const tracks=[keep,a,b,c],queries=[]
 await run(tracks,{...opts,search:async q=>{
  queries.push(q)
  if(queries.length===1)throw Error('offline')
  return {rows:[mono,zh],failed:['QQ 音乐']}
 }})
 assert.deepEqual(queries,[song,song].map(({title,artist,album,seconds})=>({title,artist,album,seconds})))
 assert.deepEqual(keep.lyrics,{hidden:true})
 assert.equal(keep.lyricReview,undefined)
 assert.equal(a.lyricReview.state,'error')
 assert.equal(c.lyricReview.state,'untitled')
 assert.deepEqual(b.lyricReview.failed,['QQ 音乐'])
 const before=b.lyrics
 await run(tracks,{...opts,search:async()=>({rows:[mono],failed:[]})})
 assert.equal(a.lyricReview.state,'matched')
 assert.equal(b.lyrics,before)
})
test('停止时丢弃迟到的查询结果，保留已完成的曲目',async()=>{
 const tracks=[{...song},{...song},{...song}],controller=new AbortController()
 let calls=0
 await run(tracks,{...opts,signal:controller.signal,search:async()=>{
  if(++calls===2)controller.abort()
  return {rows:[zh],failed:[]}
 }})
 assert.equal(calls,2)
 assert.ok(tracks[0].lyrics)
 assert.ok(tracks.slice(1).every(s=>!s.lyricReview&&!s.lyrics))
})
test('查询期间新导入的手动歌词优先保留',async()=>{
 const track={...song}
 await run([track],{...opts,search:async()=>{
  track.lyrics={name:'手动.lrc'}
  return {rows:[zh],failed:[]}
 }})
 assert.deepEqual(track.lyrics,{name:'手动.lrc'})
 assert.equal(track.lyricReview,undefined)
})
