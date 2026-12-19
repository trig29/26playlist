'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const {plan,read,pair,candidates}=require('../src/playlist-order.js')
const fs=require('node:fs'),path=require('node:path')
const sample=fs.readFileSync(path.join(__dirname,'playlist-order.txt'),'utf8').trim()
const track=(artist,title)=>({artist,title})
test('手动配对按 TXT 原行号混排，允许更换、解除和未勾选曲目，不改动自动匹配',()=>{
 const songs=[track('A','一'),track('B','二'),track('C','三'),{...track('D','四'),enabled:false},track('E','五')]
 const base=plan(songs,'别名 - 四\n\nC - 三\n无分隔符\nA - 一')
 const choices=new Map([[4,1],[1,3]])
 const result=pair(base,choices)
 assert.deepEqual(result.order,[3,2,1,0,4])
 assert.deepEqual(result.matches.map(m=>m.number),[1,3,4,5])
 assert.equal(result.skipped.length,0);assert.equal(result.moved,4)
 choices.set(1,4)
 assert.deepEqual(pair(base,choices).order,[4,2,1,3,0])
 choices.clear()
 assert.deepEqual(pair(base,choices),base)
 for(const index of [-1,2,5,1.5])assert.throws(()=>pair(base,new Map([[1,index]])),/尚未配对/)
 assert.throws(()=>pair(base,new Map([[1,3],[4,3]])),/尚未配对/)
})
test('从零匹配起步，按歌名优先展示并支持搜索文件、音乐家和专辑',()=>{
 const songs=[track('甲','第一首'),{...track('サカナクション','怪獣'),album:'Demo',file:'/music/sakanaction - 怪獣.ogg'},track('乙','第三首')]
 const base=plan(songs,'sakanaction - 怪獣\n没有找到')
 assert.equal(base.matches.length,0)
 assert.deepEqual(candidates(songs,[],base.skipped[0]),[1,0,2])
 assert.deepEqual(candidates(songs,[],base.skipped[0],'ＳＡＫＡＮＡ Demo .ogg'),[1])
 const first=pair(base,new Map([[1,1]]))
 assert.deepEqual(candidates(songs,first.matches,base.skipped[1]),[0,2])
 assert.deepEqual(candidates(songs,first.matches,base.skipped[0],'サカナ'),[1])
 assert.deepEqual(pair(base,new Map([[1,1],[2,0]])).order,[1,0,2])
})
test('同名副本可以指定原序号，重复行和不唯一的署名都能手动配对',()=>{
 const songs=[track('A','X'),track('B','Y'),track('B','Y'),track('C / D','Z'),track('C / E','Z')]
 const base=plan(songs,'A - X\nC - Z\nA - X')
 assert.deepEqual(base.skipped.map(r=>r.reason),['匹配不唯一','重复条目'])
 assert.deepEqual(pair(base,new Map([[2,4],[3,2]])).order,[0,1,4,3,2])
})
test('15 首混合语种歌单，支持 Windows 换行、括号别名、多人署名和版本名',async()=>{
 const songs=sample.split('\n').map(s=>track(...s.split(' - ')))
 songs[1].artist='海豚刑警'
 songs[2].artist='イルカポリス'
 songs[2].title='安心共乘（Intro）'
 songs[4].artist='Tokyo Machine & Virtual Riot'
 songs[6].artist="EGO-WRAPPIN'"
 songs[7].artist='西村由纪江'
 songs[8].artist='Salty Salt;T3GOIZZ'
 songs[9].title='Tell Me If I’m Wrong'
 songs[11].artist='Wooden, Salty Salt, ShaoHan Jiang, Qiyan Wang'
 songs[13].artist='Wishbao'
 const reversed=songs.slice().reverse()
 const file=new File(['\uFEFF'+sample.replaceAll('\n','\r\n')],'顺序.TXT')
 const result=plan(reversed,await read(file))
 assert.equal(result.matches.length,15)
 assert.deepEqual(result.skipped,[])
 assert.equal(result.moved,14)
 assert.deepEqual(result.order.map(i=>reversed[i]),songs)
})
test('只交换匹配位置，跳过空行、格式错误、重名异人、其他版本和超额重复项',()=>{
 const songs=[track('a','first'),track('b','same'),track('c','last'),track('d','demo (live)')]
 const {order,skipped,matches}=plan(songs,'  C  —  LAST \n\nfoo\nx - same\nd - demo\na - first\nA - FIRST')
 assert.deepEqual(order,[2,1,0,3])
 assert.deepEqual(matches.map(m=>m.number),[1,6])
 assert.deepEqual(skipped.map(r=>[r.number,r.reason]),[[3,'格式不符'],[4,'未找到'],[5,'未找到'],[7,'重复条目']])
 assert.equal(songs[0].title,'first')
})
test('同名同艺人按原序逐首匹配，未勾选也能参与，结果不增删歌曲',()=>{
 const songs=[track('A','X'),track('A','X'),{...track('B','Y'),enabled:false}]
 assert.deepEqual(plan(songs,'A - X\nB - Y\nA - X').order,[0,2,1])
 assert.deepEqual(plan(songs,'A - X\nB - Y').order,[0,1,2])
 assert.equal(plan(songs,'\n').moved,0)
})
test('完整署名优先，主艺人匹配须唯一，含短横线的歌名保持完整',()=>{
 const song=track('A','B - C')
 const q='A / D - B - C\nA - B - C'
 const result=plan([song],q)
 assert.deepEqual(result.matches,[{number:2,index:0,partial:false}])
 assert.equal(plan([song],'A / D - B - C').matches[0].partial,true)
 assert.equal(plan([track('A / D','X'),track('A / E','X')],'A - X').skipped[0].reason,'匹配不唯一')
 assert.equal(plan([track('','A - X')],'A - X').matches.length,1)
})
test('本地 TXT 支持 UTF-16 和 GB18030，拒绝错误后缀和超大文件',async()=>{
 assert.equal(await read(new File([Buffer.from('\ufeff甲 - 乙','utf16le')],'a.txt')),'甲 - 乙')
 assert.equal(await read(new File([Uint8Array.of(0xd6,0xd0,0xce,0xc4)],'a.txt')),'中文')
 await assert.rejects(read(new File(['text'],'a.lrc')),/TXT/)
 await assert.rejects(read({name:'a.txt',size:2097153}),/2 MB/)
})

test('同一录音的完整署名和主艺人写法同时出现时，重复排序保持稳定',()=>{
 const songs=[track('A','X'),track('B','Y'),track('A','X')]
 const txt='A / D - X\nA - X\nB - Y'
 const {order}=plan(songs,txt)
 assert.deepEqual(order,[0,2,1])
 assert.equal(plan(order.map(i=>songs[i]),txt).moved,0)
})

test('重复录音多于 TXT 条目时，再次应用不会把未匹配的副本挪走',()=>{
 const songs=[track('A','X'),track('A','X'),track('B','Y'),track('C','Z')]
 const txt='C - Z\nB - Y\nA - X'
 const {order}=plan(songs,txt)
 assert.deepEqual(order,[3,1,2,0])
 assert.equal(plan(order.map(i=>songs[i]),txt).moved,0)
})
