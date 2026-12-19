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
test('乐评单次回车换行，空行强制换页，时长按正文分配',()=>{
 const note='甲\n乙\n\n丙丁戊己\n\n庚辛'
 const pages=Layout.reviewPages(g,note,20)
 assert.deepEqual(pages,[
  {start:0,end:5,rows:['甲','乙']},
  {start:5,end:15,rows:['丙丁戊己']},
  {start:15,end:20,rows:['庚辛']}
 ])
 assert.equal(Layout.reviewLength(note),8)
})
test('首尾、连续和含空格的空行不会生成空白页，兼容粘贴的不同换行符',()=>{
 const note='\r\n甲\r\n \t\r\n\r\n乙\r\r丙\n\n'
 assert.deepEqual(Layout.reviewPages(g,note,19.3),Layout.reviewPages(g,'甲\n\n乙\n\n丙',19.3))
 assert.equal(Layout.reviewLength(note),3)
 assert.deepEqual(Layout.reviewPages(g,'\n \n\n',15),[{start:0,end:15,rows:['']}])
})
test('超长段落在手动分页范围内自动续页，380 字正文不因空行超限',()=>{
 const note='春'.repeat(189)+'\n\n夏秋\n\n'+'冬'.repeat(189)
 const pages=Layout.reviewPages(g,note,19.3)
 assert.equal(Layout.reviewLength(note),380)
 assert.equal(pages.length,5)
 assert.deepEqual(pages[2].rows,['夏秋'])
 assert.equal(pages.flatMap(p=>p.rows).join(''),note.replaceAll('\n',''))
 assert.equal(pages.at(-1).end,19.3)
 pages.forEach((p,i)=>{
  assert.equal(p.start,i?pages[i-1].end:0)
  assert(p.end>p.start&&p.rows.length<=5)
  assert(p.rows.every(line=>g.measureText(line).width<=992))
 })
})
