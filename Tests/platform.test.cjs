const test=require('node:test'),assert=require('node:assert/strict')
const {posix,win32}=require('node:path')
const {filename,relative,locate}=require('../src/project-files.cjs')
const {candidates}=require('../src/playlist-order.js')
test('跨系统保存相对路径，兼容 Windows 反斜线与中文、空格',()=>{
 const mac='/Users/music/年度歌单.26playlist',win='D:/音乐/年度歌单.26playlist'
 const audio='专辑/夜 路.flac'
 assert.equal(relative(mac,'/Users/music/'+audio,posix),audio)
 assert.equal(relative(win,'D:/音乐/'+audio,win32),audio)
 assert.equal(locate(win,{file:'/Users/music/'+audio,relative:audio},win32,()=>true),win32.normalize('D:/音乐/'+audio))
 assert.equal(locate(mac,{file:'D:/音乐/'+audio,relative:'专辑\\夜 路.flac'},posix,()=>true),'/Users/music/'+audio)
 assert.equal(relative(win,'C:/歌曲.wav',win32),undefined)
 assert.equal(locate(mac,{file:'D:/音乐/'+audio},posix),null)
 assert.equal(locate(win,{file:'/Users/music/'+audio},win32),null)
 assert.equal(locate(win,{file:'D:/保留.mp3',relative:'C:/其他.mp3'},win32,()=>true),'D:/保留.mp3')
})
test('保存时处理 Windows 文件名保留字符和设备名',()=>{
 assert.equal(filename('歌单:2026/冬?'),'歌单-2026-冬-')
 assert.equal(filename(' NUL. '),'_NUL')
 assert.equal(filename('COM1.lrc'),'_COM1.lrc')
 assert.equal(filename('...'),'年度歌单')
})
test('手动配对搜索文件名时不包含 Windows 目录名',()=>{
 const tracks=[{artist:'甲',title:'第一首',file:'D:\\歌曲目录\\原名.flac'}]
 assert.equal(candidates(tracks,[],{line:'原名'},'原名').length,1)
 assert.equal(candidates(tracks,[],{line:'原名'},'歌曲目录').length,0)
})
