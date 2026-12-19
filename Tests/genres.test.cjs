const test=require('node:test'),assert=require('node:assert/strict')
const {suggest,format}=require('../src/genres.js')
const track=(album,genre='')=>({album,genre})
const labels=options=>options.map(o=>o.label)

test('按同专辑汇总风格，忽略大小写、空白和全半角，排除重复及已使用的风格',()=>{
 const song=track(' Blue   Sky ','jazz')
 const all=[track('BLUE ＳＫＹ','Jazz · Dream Pop'),track('夜','摇滚'),song,
  {...track('blue sky','dream pop，流行、Ambient'),enabled:false}]
 assert.deepEqual(labels(suggest(all,song)),['Dream Pop','流行','Ambient'])
 assert.equal(suggest(all,song)[0].value,'jazz · Dream Pop')
 song.genre='Jazz · Dream Pop · 流行 · Ambient'
 assert.deepEqual(suggest(all,song),[])
})
test('无同专辑风格时只推荐当前列表上一首，空白专辑不能相互匹配',()=>{
 const song=track(''),prev=track('海','Jazz; Rock'),first=track('','流行')
 assert.deepEqual(suggest([song,first],song),[])
 assert.deepEqual(labels(suggest([first,prev,song],song)),['Jazz','Rock'])
 song.album='云'
 assert.deepEqual(labels(suggest([track('云',' '),prev,first,song],song)),['流行'])
 assert.deepEqual(suggest([first,track('海'),song],song),[])
})
test('逐字检索项目中其他歌曲，优先词首，替换光标所在项并保留其他风格',()=>{
 const song=track('甲','民谣 · po · Jazz')
 const all=[song,track('甲','Dream Pop, Jazz'),track('乙','Pop Punk · pop punk · Rock')]
 assert.deepEqual(suggest(all,song,7),[
  {label:'Pop Punk',value:'民谣 · Pop Punk · Jazz'},
  {label:'Dream Pop',value:'民谣 · Dream Pop · Jazz'}])
 song.genre='民谣，ＰＯＰ Ｐ'
 assert.deepEqual(suggest(all,song,song.genre.length),[{label:'Pop Punk',value:'民谣 · Pop Punk'}])
 song.genre='摇'
 assert.deepEqual(suggest([...all,track('丙','后摇、摇滚')],song,1).map(o=>o.label),['摇滚','后摇'])
 song.genre='Jazz · '
 assert.deepEqual(suggest(all,song,song.genre.length),[{label:'Dream Pop',value:'Jazz · Dream Pop'}])
 assert.equal(format(' Jazz，流行、 Dream Pop;Rock；R&B\nHip-Hop\t电子 · Funk '),'Jazz · 流行 · Dream Pop · Rock · R&B · Hip-Hop · 电子 · Funk')
})
