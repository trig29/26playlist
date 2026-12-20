'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const fs=require('node:fs'),os=require('node:os'),path=require('node:path')
const {pipeline}=require('node:stream/promises')
const {ZipFile}=require('yazl')
const {createCache,query}=require('../src/match-cache.cjs')
const {pack,unpack,cacheFolder}=require('../src/portable.cjs')
const files=require('../src/project-files.cjs')
const media=require('../src/media.cjs')
function setup(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'26 歌单-'))
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
 const zip=path.join(dir,'我的歌单.zip')
 const cache=createCache(path.join(dir,'local'))
 return {dir,zip,cache}
}
test('工程包迁移全部曲目，同名音频独立，相同路径复用，断开源目录后可播放、查缓存并重新打包',async t=>{
 const {dir,zip,cache}=setup(t)
 const tracks=(await media.demos()).slice(0,2)
 const source=path.join(dir,'源目录')
 for(const [i,s] of tracks.entries()){
  const file=path.join(source,String(i),'同名.WAV')
  fs.mkdirSync(path.dirname(file),{recursive:true})
  fs.copyFileSync(media.resolve(s.file),file)
  s.file=file
 }
 tracks[1].enabled=false
 tracks.push({...tracks[0],id:'second-clip',duration:17.6,start:3})
 const project={version:1,title:'歌单',author:'署名',intro:false,outro:true,tracks}
 const q=query(tracks[0]),lyricKey=['lyrics','all',query(tracks[0],true)]
 const catalog={rows:[{albumId:42,provider:'ne'}],failed:[]}
 cache.set(['catalog',q],catalog)
 cache.set(['album','ne:42'],{art:'cached'})
 cache.set(lyricKey,{rows:[],failed:[]})
 cache.set(['album','ne:73'],{art:'unrelated'})
 const before=structuredClone(project)
 const result=await pack(project,zip,cache)
 assert.deepEqual(project,before)
 assert.equal(result.audio,2);assert.equal(result.cache,3)
 fs.rmSync(source,{recursive:true});fs.rmSync(path.join(dir,'local'),{recursive:true})
 const out=await unpack(zip,dir)
 assert(!fs.readFileSync(out.file,'utf8').includes('源目录'))
 const moved=path.join(dir,'移到另一位置')
 fs.renameSync(path.dirname(out.file),moved)
 const p=files.readProject(path.join(moved,'project.26playlist'))
 assert.equal(p.tracks[0].file,p.tracks[2].file)
 assert.notEqual(p.tracks[0].file,p.tracks[1].file)
 assert(p.tracks.every(s=>!s.missing))
 const restored=p.tracks.map(({missing,...s},i)=>({...s,file:tracks[i].file}))
 assert.deepEqual({...p,tracks:restored},before)
 assert.equal((await media.clip(p.tracks[2],false)).length,176*9600)
 const fresh=createCache(path.join(dir,'fresh'))
 fresh.useFolder(cacheFolder(p))
 assert.deepEqual(fresh.get(['catalog',q]),catalog)
 assert.equal(fresh.get(['album','ne:42']).art,'cached')
 assert.equal(fresh.get(['album','ne:73']),undefined)
 assert.deepEqual(fresh.get(lyricKey),{rows:[],failed:[]})
 assert.equal((await pack(p,path.join(dir,'again.zip'),fresh)).cache,3)
 fresh.useFolder(null)
 assert.equal(fresh.get(lyricKey),undefined)
})
test('取消或缺少音频时不覆盖已有工程包，不留下临时文件',async t=>{
 const {dir,zip,cache}=setup(t)
 fs.writeFileSync(zip,'previous')
 const p={version:1,title:'歌单',author:'',tracks:await media.demos()}
 const ctrl=new AbortController()
 await assert.rejects(pack(p,zip,cache,{signal:ctrl.signal,progress:()=>ctrl.abort()}),/abort/i)
 p.tracks[2].file=path.join(dir,'missing.mp3')
 await assert.rejects(pack(p,zip,cache),/缺少音频/)
 assert.equal(fs.readFileSync(zip,'utf8'),'previous')
 assert.equal(fs.readdirSync(dir).length,2)
})
test('拒绝包外路径、重复条目、缺失引用、损坏的音频和非工程 ZIP，失败时清理解压目录',async t=>{
 const {dir,zip}=setup(t)
 const ref='audio/000001.wav'
 const create=async(file,extra=[],corrupt=false)=>{
  const z=new ZipFile()
  z.addBuffer(Buffer.from(JSON.stringify({version:1,title:'test',author:'',tracks:[{file,relative:file}]})),'project.26playlist')
  const content=Buffer.from('audio content')
  for(const name of [ref,...extra])z.addBuffer(content,name,{compress:false})
  z.end()
  await pipeline(z.outputStream,fs.createWriteStream(zip))
  if(corrupt){
   const bytes=fs.readFileSync(zip)
   bytes[bytes.indexOf(content)]^=1
   fs.writeFileSync(zip,bytes)
  }
  await assert.rejects(unpack(zip,dir),/工程包|请选择/)
  assert.equal(fs.readdirSync(dir).length,2)
 }
 await create('../audio/000001.wav')
 await create('audio/000002.wav')
 await create(ref,[ref])
 await create(ref,['other.exe'])
 await create(ref,[],true)
})
