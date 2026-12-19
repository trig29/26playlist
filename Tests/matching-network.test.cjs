'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const {setTimeout:wait}=require('node:timers/promises')
const {createNetwork}=require('../src/match-network.cjs')
const catalog=require('../src/catalog.cjs'),lyrics=require('../src/providers.cjs')
const fixture=require('./catalog-fixture.cjs'),lookup=require('./lookup-fixture.cjs')
const {run,todo}=require('../src/match-state.js')
const q={title:'末班渡轮',artist:'南岸来信',album:'离岸以后',seconds:62}
const opts={progress(){},save(){},signal:new AbortController().signal}
const fast=()=>createNetwork({storeInterval:0,backoff:1})

test('最多四首同时匹配，先完成的空位继续处理下一首，保留手动封面和歌单顺序',async()=>{
 const tracks=Array.from({length:7},(_,i)=>({...q,title:String(i),date:'手动',lyrics:{},art:''}))
 const slow=Promise.withResolvers(),saved=[],slots=new Set()
 let peak=0
 await run(tracks,{...opts,metadata:async(s,force,keys,slot)=>{
  assert(!slots.has(slot));slots.add(slot);peak=Math.max(peak,slots.size)
  await Promise.resolve()
  if(s.title==='0')await slow.promise
  if(s.title==='4'){tracks[0].art='手动';slow.resolve()}
  s.art='图'+s.title;slots.delete(slot)
 },save(s,i){saved.push(i)}})
 assert.equal(peak,4);assert.equal(new Set(saved).size,7);assert.notEqual(saved[0],0)
 assert.deepEqual(tracks.map(t=>t.art),['手动','图1','图2','图3','图4','图5','图6'])
})
test('多个歌词和资料客户端共用网易云两条连接，跨曲目候选与取消状态隔离',async()=>{
 const net=fast()
 let active=0,peak=0
 const track=fn=>async url=>{
  if(url.hostname!=='music.163.com')return fn(url)
  active++;peak=Math.max(active,peak);await wait(3);active--
  return fn(url)
 }
 const jobs=Array.from({length:4},()=>({c:catalog.client(track(fixture),null,net),l:lyrics.client(track(lookup),null,net)}))
 const requests=jobs.map(async({c,l},i)=>{
  const [s,t]=await Promise.all([c.search({...q,title:q.title+i}),l.search({...q,provider:'ne'})])
  assert.equal(t.rows[0].provider,'ne')
  return c.detail(s.rows.find(r=>r.provider==='ne').id)
 })
 jobs[0].c.cancel()
 const results=await Promise.allSettled(requests)
 assert.equal(results[0].status,'rejected')
 for(const r of results.slice(1))assert.equal(r.value.date,'2024.01.02')
 assert.equal(peak,2)
})
test('停止时取消等待、下载和退避，不再触发请求',async()=>{
 const net=createNetwork(),c=new AbortController()
 let calls=0
 const pending=Array.from({length:6},()=>net('ne',c.signal,async signal=>{
  calls++;await wait(5000,null,{signal})
 }))
 const retry=net('dz',c.signal,()=>{calls++;throw TypeError('network')})
 await wait(5);c.abort()
 const results=await Promise.allSettled([...pending,retry])
 assert(results.every(r=>r.reason?.name==='AbortError'))
 assert.equal(calls,3)
})
test('专辑和图片独立计时，临时失败最多再尝试两次，限流不重复请求',async()=>{
 let albums=0,images=0
 const deadlines=[],net=fast()
 const network=(provider,signal,fn,ms=15000)=>net(provider,signal,deadline=>{
  deadlines.push([ms,deadline]);return fn(deadline)
 },ms)
 const c=catalog.client(u=>{
  if(u.pathname==='/album/10'&&++albums<3)return new Response(null,{status:503})
  if(u.hostname.includes('dzcdn')&&++images<3)throw TypeError('offline')
  return fixture(u)
 },null,network)
 const result=await c.search(q)
 assert((await c.detail(result.rows[0].id)).art)
 assert.deepEqual([albums,images],[3,3])
 assert.deepEqual(deadlines.map(x=>x[0]),[15000,15000,15000,15000,15000,15000,30000,30000,30000])
 assert.equal(new Set(deadlines.map(x=>x[1])).size,9)
 let n=0
 for(let i=0;i<2;i++)await assert.rejects(net('lr',opts.signal,()=>{n++;throw Object.assign(Error('限流'),{status:429})}))
 assert.equal(n,1)
})
test('旧空记录、临时失败和有效缓存均可恢复，离线核对不联网，失败刷新不丢图',async()=>{
 const records=new Map([['ne:20',{artChecked:true}]])
 const disk={get:([type,id])=>type==='album'?records.get(id):null,set:([type,id],data)=>{if(type==='album')records.set(id,data)}}
 let mode='detail',calls=0
 const request=u=>{
  if(u.pathname==='/api/album/20'){
   calls++
   return mode==='detail'?new Response(null,{status:503}):Response.json({album:{id:20,publishTime:1704124800000,picUrl:'https://p1.music.126.net/a.jpg'}})
  }
  if(u.hostname==='p1.music.126.net')return mode==='pic'?new Response(null,{status:503}):fixture(new URL('https://cdn-images.dzcdn.net/images/cover/test.jpg'))
  return fixture(u)
 }
 const c=catalog.client(request,disk,fast())
 const id=(await c.search(q)).rows.find(r=>r.provider==='ne').id
 assert((await c.detail(id,true,true)).pending);assert.equal(calls,0)
 assert((await c.detail(id)).artError);assert.equal(calls,3)
 mode='pic'
 const broken=await c.detail(id)
 assert(broken.artError);assert.equal(broken.date,'2024.01.02')
 assert(!records.get('ne:20').artChecked)
 assert((await c.detail(id,true,true)).pending)
 mode='ok'
 const art=(await c.detail(id)).art
 assert(art)
 mode='pic'
 const refresh=(await c.search({...q,force:true})).rows.find(r=>r.provider==='ne')
 assert.equal((await c.detail(refresh.id)).art,art)
 assert.equal(records.get('ne:20').art,art)
})
test('网易云详情受限时只采用公开目录中同编号的 HTTPS 图片',async()=>{
 let pictures=0
 const c=catalog.client(u=>{
  if(u.pathname==='/api/album/20')return Response.json({code:-462})
  if(u.searchParams.get('type')==='10')return Response.json({code:200,result:{albums:[
   {id:21,picUrl:'https://p1.music.126.net/wrong.jpg'},
   {id:20,picUrl:'http://p2.music.126.net/right.jpg'}
  ]}})
  if(u.hostname.endsWith('126.net')){
   pictures++;assert.equal(u.href,'https://p2.music.126.net/right.jpg?param=1000y1000')
   return fixture(new URL('https://cdn-images.dzcdn.net/images/cover/test.jpg'))
  }
  return fixture(u)
 },null,fast())
 const row=(await c.search(q)).rows.find(r=>r.provider==='ne')
 assert((await c.detail(row.id)).art);assert.equal(pictures,1)
})
test('暂时失败的封面可再次补全，不重复请求已匹配的歌词和日期',async()=>{
 const s={...q,date:'',art:'',lyrics:{}}
 await run([s],{...opts,metadata:async d=>{d.date='2026';return {artFailed:true}}})
 assert.deepEqual(todo(s),['art'])
 await run([s],{...opts,metadata:async d=>{d.art='封面';return {}}})
 assert.equal(s.date,'2026');assert.deepEqual(todo(s),[])
})
test('单次超时后换新计时器重试，排队时间不占下载时限',async()=>{
 const net=fast(),gate=Promise.withResolvers()
 const occupied=Array.from({length:2},()=>net('ne',opts.signal,()=>gate.promise))
 let calls=0
 const task=net('ne',opts.signal,async signal=>{
  assert(!signal.aborted)
  if(++calls===1)await new Promise((resolve,reject)=>signal.addEventListener('abort',()=>reject(signal.reason),{once:true}))
  return '完成'
 },15)
 await wait(30)
 assert.equal(calls,0)
 gate.resolve()
 // AbortSignal.timeout uses an unreferenced timer.
 const keepAlive=setTimeout(()=>{},1000)
 try{await Promise.all(occupied);assert.equal(await task,'完成');assert.equal(calls,2)}
 finally{clearTimeout(keepAlive)}
})
test('专辑访问受限且搜索只返回同名不同编号时，不使用错误图片或缓存空结果',async()=>{
 let downloads=0
 const disk={get(){},set([kind]){if(kind==='album')downloads++}}
 const c=catalog.client(url=>{
  if(url.pathname==='/api/album/20')return Response.json({code:-462})
  if(url.searchParams.get('type')==='10')return Response.json({code:200,result:{albums:[{id:21,name:'渡轮现场',picUrl:'https://p1.music.126.net/other.jpg'}]}})
  if(url.hostname.includes('126.net'))downloads++
  return fixture(url)
 },disk,fast())
 const row=(await c.search(q)).rows.find(r=>r.provider==='ne')
 const detail=await c.detail(row.id)
 assert.equal(detail.art,'');assert.match(detail.artError,/限制/);assert.equal(downloads,0)
})
