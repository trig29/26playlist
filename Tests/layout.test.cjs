const test=require('node:test'),assert=require('node:assert/strict')
const Layout=require('../src/layout.js'),media=require('../src/media.cjs')
const spectrum=require('../src/spectrum.js')
// Predictable CJK advances for line-breaking tests. The full application
// verifier also exercises the real macOS font metrics on a Canvas.
const g={font:'',measureText(s){
 const size=Number(this.font.match(/(\d+)px/)[1])
 return {width:Array.from(s).reduce((sum,ch)=>sum+size*(ch===' '? .25:/[\x00-\x7F]/.test(ch)?.53:1),0)}
}}
test('片尾版权优先使用署名，留空时沿用片头用户名，年份跟随歌单标题',()=>{
 assert.equal(Layout.copyright({author:' 小满 ',introName:'河畔',title:'2026 年度歌单'}),'小满 Playlist © 2026')
 assert.equal(Layout.copyright({author:' ',introName:'河畔',title:'我的2025年'}),'河畔 Playlist © 2025')
 assert.equal(Layout.copyright({author:'',title:'年度歌单'}),'My Playlist © 2026')
})
test('混排窄空格可重复处理，组合字符和表情保持完整',()=>{
 const t=Layout.spacing('听Ambient到01:17，等车')
 assert.equal(t,'听\u2006Ambient\u2006到\u200601:17，等车')
 assert.equal(Layout.spacing(t),t)
 assert.equal(Layout.clusters('e\u0301🎙️👩‍🎤').length,3)
})
test('按词和中文标点换行，无法容纳的单词明确报错',()=>{
 assert.equal(Layout.canBreak('开','，'),false)
 assert.equal(Layout.canBreak('《','末'),false)
 const v=Layout.fit(g,'Late Night Radio',110,500,[20],[18])
 assert.deepEqual(v.rows,['Late Night','Radio'])
 assert.equal(Layout.fit(g,'Unbreakable',40,500,[30],[20]),null)
})
test('超出空间的正常长度字段进入导出前检查',()=>{
 const r=Layout.compute(g,{title:'海'.repeat(120),artist:'旅人',album:'岸'.repeat(120)},{title:'歌单'},121)
 assert(r.issues.includes('歌名'));assert(r.issues.includes('专辑'))
})
test('长专辑可占整行，日期与风格自动换到第二行',()=>{
 const v=Layout.compute(g,{title:'海港',artist:'海',album:'水'.repeat(66),genre:'Jazz',date:'2026.08.15'},{title:'歌单'},4)
 assert.deepEqual(v.issues,[]);assert.equal(v.meta.rows.length,2)
 assert.equal(v.meta.rows[1].length,2)
 assert(v.yArtist+v.artist.height<v.yMeta)
})
test('四首展示样片可复现，含静音、弱音和渐强段落',async()=>{
 const tracks=await media.demos()
 assert.deepEqual(tracks,await media.demos())
 assert.deepEqual(tracks.map(s=>s.duration),[20,20,20,25])
 const s=tracks[3],pcm=await media.clip(s,true)
 const audio={data:[Float32Array.from(pcm.filter((v,i)=>i%2===0),v=>v/32768)]}
 const bands=spectrum(audio)
 assert.equal(Math.max(...bands(.25)),0)
 assert(Math.max(...bands(.55))<Math.max(...bands(5)))
 assert(Math.max(...bands(5))>.25)
 const info=await media.probe(media.resolve(s.file))
 assert.equal(Number(info.format.duration),s.seconds)
})
test('多个风格优先在完整风格之间换行，分隔点不留在行首或行末',()=>{
 for(const names of [['Dream Pop','Shoegaze','Indie Pop'],['Contemporary R&B','Alternative Dance','Neo-Psychedelia']]){
  const genre=names.join(' · ')
  const {issues,meta}=Layout.compute(g,{title:'试音',artist:'歌手',album:'专辑名称',date:'2026.04.17',genre},{title:'歌单'},4)
  assert.deepEqual(issues,[])
  const {run,w,caption=0}=meta.rows.flat().find(f=>f.label==='音乐风格')
  assert.deepEqual(run.rows.flatMap(s=>s.split(' · ')),names)
  assert(run.widths.every(width=>width+caption<=w))
 }
})
