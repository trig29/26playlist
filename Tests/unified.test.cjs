'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const fs=require('node:fs'),os=require('node:os'),path=require('node:path')
const {createCache}=require('../src/match-cache.cjs')
const {run,todo,mark,state}=require('../src/match-state.js')
const catalog=require('../src/catalog.cjs'),providers=require('../src/providers.cjs')
const catalogFixture=require('./catalog-fixture.cjs'),lyricFixture=require('./lookup-fixture.cjs')
const q={title:'末班渡轮',artist:'南岸来信',album:'离岸以后',seconds:62}
const song=()=>({...q,art:'',genre:'',date:'',lyrics:null})
const opts={signal:new AbortController().signal,delay:0,progress(){},save(){}}
function directory(t){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'26playlist-cache-'))
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}))
 return root
}
test('重建查询客户端后断网复用歌词、来源筛选、专辑版本和已看过的封面',async t=>{
 const dir=directory(t),cache=createCache(dir)
 const l=await providers.client(lyricFixture,cache).search(q)
 const c=catalog.client(catalogFixture,cache)
 const result=await c.search(q),first=await c.detail(result.rows[0].id)
 const offline=createCache(dir)
 let n=0
 const unavailable=async()=>{n++;throw Error('断网')}
 const next=providers.client(unavailable,offline)
 const hit=await next.search({...q,provider:'all'})
 assert.ok(hit.cached);assert.deepEqual(hit.rows,l.rows)
 assert.equal((await next.search({...q,provider:'qq'})).rows.length,1)
 const lookup=catalog.client(unavailable,offline)
 const restored=await lookup.search(q)
 assert.ok(restored.cached)
 assert.equal((await lookup.detail(restored.rows[0].id,true,true)).art,first.art)
 assert.equal((await lookup.detail(restored.rows[2].id,true,true)).pending,true)
 assert.equal(n,0)
 await assert.rejects(next.search({...q,force:true}))
 await assert.rejects(lookup.search({...q,force:true}))
 assert.ok(n>0)
 const count=n
 assert.ok((await next.search(q)).cached)
 assert.ok((await lookup.search(q)).cached)
 assert.equal(n,count)
})
test('重搜绕过内存与磁盘缓存，修改歌名、音乐家、专辑或原曲时长时不串版本',async t=>{
 const cache=createCache(directory(t))
 let n=0
 const c=providers.client(async url=>{n++;return lyricFixture(url)},cache)
 await c.search(q)
 const calls=n
 await c.search(q);assert.equal(n,calls)
 await c.search({...q,force:true});assert.equal(n,2*calls)
 for(const change of [{title:'别名'},{artist:'其他人'},{album:'现场'},{seconds:66}]){
  const before=n
  await c.search({...q,...change});assert.ok(n>before)
 }
})
test('空候选也可复用，缓存损坏和容量淘汰不影响查询',async t=>{
 const dir=directory(t),cache=createCache(dir,110)
 cache.set(['old'],{data:'a'.repeat(60)})
 cache.set(['new'],{data:'b'.repeat(60)})
 assert.equal(cache.get(['old']),undefined)
 assert.ok(cache.get(['new']))
 fs.writeFileSync(path.join(dir,fs.readdirSync(dir)[0]),'{')
 assert.equal(cache.get(['new']),undefined)
 const c=createCache(dir)
 const empty={...q,title:'无结果',provider:'lr'}
 assert.equal((await providers.client(lyricFixture,c).search(empty)).rows.length,0)
 assert.ok((await providers.client(async()=>{throw Error('离线')},createCache(dir)).search(empty)).cached)
})
test('一次补齐多个缺项，保留已有数据。无结果只显式重试，已核对歌曲跳过',async()=>{
 const a=song(),b=song(),c=song()
 a.date='手动';b.lyrics={hidden:true};mark(c,true)
 const log=[]
 const params={...opts,lyrics:async(s,retry)=>{log.push(['l',retry]);s.lyrics={name:'中译'}},
  metadata:async(s,retry,keys)=>{log.push(['m',retry]);s.date='自动';s.genre='Jazz';return {reason:'无图',sources:['测试']}}}
 await run([a,b,c],params)
 assert.equal(a.date,'手动');assert.equal(a.genre,'');assert.equal(a.lyrics.name,'中译')
 assert.ok(b.lyrics.hidden);assert.equal(b.date,'自动');assert.equal(c.genre,'')
 assert.equal(log.length,3)
 const loaded=structuredClone(a)
 assert.deepEqual(todo(loaded),[]);assert.deepEqual(todo(loaded,true),['art'])
 await run([loaded],params);assert.equal(log.length,3)
 await run([loaded],{...params,retry:true});assert.deepEqual(log.at(-1),['m',true])
 mark(loaded,true);assert.deepEqual(todo(loaded,true),[])
 loaded.title='新版本'
 assert.equal(state(loaded).checked,false);assert.deepEqual(todo(loaded),['art'])
})
test('一项失败不阻塞另一项，取消时丢弃当前歌曲的迟到结果',async()=>{
 const a=song(),b=song(),controller=new AbortController()
 const first=Promise.withResolvers()
 await run([a,b],{...opts,signal:controller.signal,lyrics:async()=>{throw Error('offline')},
  save(){controller.abort();first.resolve()},
  metadata:async(s,force,keys,slot)=>{if(slot===1)await first.promise;s.date='2026'}})
 assert.equal(a.date,'2026');assert.equal(a.lyricReview.state,'error')
 assert.equal(b.date,'');assert.equal(b.matchReview,undefined)
})
test('旧工程的歌词核对记录不阻止首次补全资料',()=>{
 const s={...song(),lyrics:{hidden:true},lyricReview:{checked:true}}
 assert.deepEqual(todo(s),['date','art'])
 assert.ok(!state(s).checked)
 Object.assign(s,{date:'2026',art:'cover'})
 assert.deepEqual(todo(s,true),[])
 assert.ok(state(s).checked)
})
test('缺失缓存时从核对页打开候选不联网，明确重试后才请求',async t=>{
 const cache=createCache(directory(t))
 let n=0
 const c=catalog.client(u=>{n++;return catalogFixture(u)},cache)
 const l=providers.client(u=>{n++;return lyricFixture(u)},cache)
 for(const client of [c,l])await assert.rejects(client.search({...q,cacheOnly:true}),/重新搜索/)
 assert.equal(n,0)
 await c.search({...q,force:true});await l.search({...q,force:true})
 assert.ok(n>0)
})
