'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const {client,coverURL,rank}=require('../src/catalog.cjs')
const fixture=require('./catalog-fixture.cjs')
const q={title:'末班渡轮',artist:'南岸来信',album:'离岸以后',seconds:62}
test('按录音和专辑选择候选，日期、风格和封面来自选中版本',async()=>{
 const requests=[]
 const c=client(url=>{requests.push(url.href);return fixture(url)})
 const {rows,failed}=await c.search({...q,file:'private',note:'private'})
 assert.deepEqual(failed,[])
 assert.equal(rows.length,3)
 assert.ok(rows[0].confident&&rows[0].sameAlbum)
 assert.equal(rows[0].source,'Deezer')
 assert.ok(!rows.at(-1).confident)
 assert.ok(requests.every(url=>!url.includes('private')&&!decodeURI(url).includes(q.album)))
 const d=await c.detail(rows[0].id)
 assert.equal(d.date,'2026.04.17');assert.equal(d.genre,'Dream Pop')
 assert.match(d.art,/^data:image\/jpeg;base64,\/9j/)
 assert.equal((await c.detail(rows[0].id,false)).art,'')
 assert.equal(requests.length,5)
 const txt=await c.detail(rows[1].id)
 assert.equal(txt.genre,'Alternative');assert.equal(txt.date,'2026.04.10');assert.equal(txt.art,'')
 assert.equal((await c.detail(rows[2].id)).date,'2024.01.02')
 c.cancel()
 await assert.rejects(c.detail(rows[0].id),/重新选择/)
})
test('一个来源或封面不可用时保留文本资料',async()=>{
 const c=client(url=>url.hostname==='music.163.com'||url.hostname.includes('dzcdn')?new Response('',{status:503}):fixture(url))
 const {rows,failed}=await c.search(q)
 assert.deepEqual(failed,['网易云音乐'])
 const d=await c.detail(rows[0].id)
 assert.equal(d.date,'2026.04.17');assert.equal(d.art,'')
})
test('禁止任意地址和重定向图源，同名不同专辑不自动补齐',()=>{
 for(const url of ['https://localhost/1.jpg','https://p1.music.126.net.example.org/image','file:///tmp/test','http://p1.music.126.net/1.jpg','https://p1.music.126.net:99/1']){
  assert.equal(coverURL(url,'ne'),null)
 }
 assert.ok(coverURL('https://p1.music.126.net/sample.jpg','ne'))
 const rows=rank([{...q,album:'其他专辑',duration:62},{...q,duration:89},{...q,artist:'另一个人',duration:62}],q)
 assert.ok(rows.every(r=>!r.confident))
})
test('取消曲库请求后，迟到的候选不会重新生效',async()=>{
 const c=client(async u=>{await new Promise(r=>setTimeout(r,15));return fixture(u)})
 const search=c.search(q)
 c.cancel()
 await assert.rejects(search,{name:'AbortError'})
})
