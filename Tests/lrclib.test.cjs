const test=require('node:test'),assert=require('node:assert/strict')
const {client,rank,filename}=require('../src/lrclib.cjs')
const query={title:'末班渡轮',artist:'南岸来信',album:'离岸以后',seconds:62,duration:20,file:'/private/song',note:'私密'}
const row={id:1,trackName:query.title,artistName:query.artist,albumName:query.album,duration:62,syncedLyrics:'[00:01.23]等候'}
test('按原曲时长、专辑和同步信息排序，去除重复、无歌词与纯音乐版本',()=>{
 const result=rank([{...row,id:2,duration:20,syncedLyrics:'[00:03]远方'},row,{...row,id:3,duration:60},
  {...row,id:4,instrumental:true},{...row,id:5,syncedLyrics:'无时间',plainLyrics:'纯文本'},
  {...row,id:6,syncedLyrics:null},null,{id:9}],query)
 assert.deepEqual(result.map(x=>x.id),[1,2,5])
 assert(result[0].timed&&result[0].sameAlbum)
 assert.equal(result[2].timed,false)
 assert.equal(result[2].source,'纯文本')
})
test('只发送歌名和音乐家，正确编码，复用缓存并用本地专辑重新排序',async()=>{
 let calls=0
 const api=client(async(url,config)=>{
  calls++
  assert.equal(url.origin+url.pathname,'https://lrclib.net/api/search')
  assert.deepEqual(Object.fromEntries(url.searchParams),{track_name:'晴 & 雨?',artist_name:'A+B'})
  assert.match(config.headers['User-Agent'],/^26playlist v/)
  assert.equal(config.redirect,'error')
  return Response.json([row,{...row,id:2,albumName:'现场',syncedLyrics:'[00:04]现场'}])
 })
 const q={...query,title:'晴 & 雨?',artist:'A+B'}
 assert.equal((await api.search(q))[0].id,1)
 assert.equal((await api.search({...q,album:'现场'}))[0].id,2)
 assert.equal(calls,1)
 await assert.rejects(api.search({title:' '}),/歌名/)
})
test('处理限流、网络错误、空结果和中断',async()=>{
 let count=0
 const api=client(async()=>{count++;return new Response(null,{status:429,headers:{'Retry-After':'32'}})})
 await assert.rejects(api.search(query),/32 秒/)
 await assert.rejects(api.search(query),/频繁/)
 assert.equal(count,1)
 await assert.rejects(client(async()=>{throw TypeError()}).search(query),/无法连接/)
 await assert.rejects(client(async()=>new Response('<html>')).search(query),/格式异常/)
 assert.deepEqual(await client(async()=>Response.json([])).search(query),[])
 const pending=client((url,{signal})=>new Promise((ok,fail)=>signal.addEventListener('abort',()=>fail(Error()))))
 const req=pending.search(query)
 pending.cancel()
 await assert.rejects(req,/取消/)
})
test('下载文件名保留曲名，禁止目录穿越，区分 LRC 和 TXT',()=>{
 assert.equal(filename('渡轮',true),'渡轮.lrc')
 assert.equal(filename('../a:b',false),'_a_b.txt')
 assert.equal(filename('',true),'lyrics.lrc')
})
