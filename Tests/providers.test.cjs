const test=require('node:test'),assert=require('node:assert/strict')
const {deflateSync}=require('node:zlib')
const Lyrics=require('../src/lyrics.js'),providers=require('../src/providers.cjs')
const fixture=require('./lookup-fixture.cjs')
const q={title:'末班渡轮',artist:'南岸来信',album:'离岸以后',seconds:62}
test('四源合并优先中译，重号不冲突，罗马音不作译文',async()=>{
 const {rows,failed}=await providers.client(fixture).search(q)
 assert.deepEqual(failed,[])
 assert.equal(new Set(rows.map(r=>r.id)).size,6)
 assert.deepEqual(rows.slice(0,2).map(r=>r.provider),['ne','qq'])
 assert.equal(rows[0].zh,7)
 assert(!rows[0].source.includes('Romanization'))
 assert.equal(rows.at(-1).timed,false)
})
test('按时间戳就近配对，跳过空行，精确时间优先，缺译不串行',()=>{
 const lyric=Lyrics.pair('[00:01]Hello\n[00:02]世界よ\n[00:04]\n[00:05]Moon\n[00:09]星',
  '[00:00.9]错误\n[00:01]你好\n[00:04]跳过\n[00:05.25]月亮\n[00:08]不匹配')
 assert.deepEqual(lyric.cues.map(c=>c.sub),['你好','','','月亮',''])
 assert.equal(Lyrics.chineseLines(lyric),2)
 assert.equal(Lyrics.chineseLines(Lyrics.parse('[00:01]世界よ // sekai yo\n[00:02]星 // 星の光','test')),0)
})
test('KRC 内嵌翻译与逐字时间解析，忽略音译层',()=>{
 const language=Buffer.from(JSON.stringify({content:[{type:0,lyricContent:[['hoshi']]},{type:1,lyricContent:[['星星'],['月亮']]}]})).toString('base64')
 const z=deflateSync('[language:'+language+']\n[100,1000]<0,300,0>星\n[1500,900]<0,500,0>月')
 const mask=Buffer.from('404761775e3274475136312dced26e69','hex')
 for(let i=0;i<z.length;i++)z[i]^=mask[i%16]
 const raw=providers.parseKrc(Buffer.concat([Buffer.from('krc1'),z]).toString('base64'))
 assert.deepEqual(Lyrics.parse(raw,'demo').cues,[{ms:100,main:'星',sub:'星星'},{ms:1500,main:'月',sub:'月亮'}])
})
test('来源失败不影响其余平台，限定来源不会向其他平台请求',async()=>{
 const hosts=new Set()
 const client=providers.client(async u=>{hosts.add(u.hostname);if(u.hostname==='u.y.qq.com')return Response.json({req:{code:2001}});return fixture(u)})
 const one=await client.search({...q,provider:'ne'})
 assert.equal(one.rows.length,1);assert.deepEqual([...hosts],['music.163.com'])
 const {rows,failed}=await client.search(q)
 assert.deepEqual(failed,['QQ 音乐']);assert.equal(rows.length,5)
 await assert.rejects(client.search({...q,provider:'untrusted'}),/无效/)
})
test('手动修改后保留整首原文、空行和毫秒精度，兼容负时间戳',()=>{
 const l=Lyrics.parse('[offset:250]\n[00:00.100]One\n[00:02.009]\n[00:05.234]Two','local')
 l.cues[0].sub='第一行';l.cues[2].sub='第二行'
 assert.deepEqual(Lyrics.parse(Lyrics.serialize(l),'roundtrip').cues,l.cues)
})
