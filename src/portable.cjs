'use strict'
const fs=require('node:fs'),fsp=fs.promises,path=require('node:path')
const {randomUUID}=require('node:crypto')
const {crc32}=require('node:zlib')
const {pipeline}=require('node:stream/promises')
const {Transform,Writable}=require('node:stream')
const yazl=require('yazl'),yauzl=require('yauzl')
const media=require('./media.cjs'),files=require('./project-files.cjs')
const {name,query}=require('./match-cache.cjs')
const projectName='project.26playlist'
const audioPath=ref=>/^audio\/[0-9]{6}\.[a-z0-9]+$/.test(ref)&&media.audioExtensions.includes(path.extname(ref).slice(1))
const cachePath=ref=>/^cache\/[a-f0-9]{64}\.json$/.test(ref)
const limit=512*1024*1024

// Associate the cache with the extracted audio, even after restoring a local draft.
function cacheFolder(p){
 for(const s of p.tracks){
  const root=path.dirname(path.dirname(s.file))
  if(audioPath(path.relative(root,s.file).split(path.sep).join('/'))&&fs.existsSync(path.join(root,projectName))){
   const folder=path.join(root,'cache')
   if(fs.lstatSync(folder,{throwIfNoEntry:false})?.isDirectory())return folder
  }
 }
}
function relatedCache(tracks,disk){
 const found=new Map()
 const include=(key,alt)=>{
  const file=disk.source(key)||(alt&&disk.source(alt))
  if(file)found.set('cache/'+name(key),file)
  return file
 }
 for(const s of tracks){
  // A spacing-only change to credits should not lose the previous candidates.
  const compact=s.artist.replace(/\s+\/\s+/g,'/')
  const old=compact===s.artist?null:{...s,artist:compact}
  const key=['catalog',query(s)],alt=old&&['catalog',query(old)]
  if(include(key,alt)){
   const rows=(disk.get(key)||alt&&disk.get(alt))?.rows
   if(Array.isArray(rows))for(const row of rows){
    if(['ne','dz'].includes(row?.provider)&&Number.isSafeInteger(row.albumId))include(['album',row.provider+':'+row.albumId])
   }
  }
  const q=query(s,true),prev=old&&query(old,true)
  for(const provider of ['all','ne','qq','kg','lr']){
   include(['lyrics',provider,q],prev&&['lyrics',provider,prev])
  }
 }
 return found
}
function meter(total,report){
 let done=0,last=-1
 return bytes=>{
  done+=bytes
  const percent=Math.floor(100*done/total)
  if(percent!==last){last=percent;report(percent)}
 }
}
async function pack(p,dest,disk,{signal,progress=()=>{}}={}){
 signal?.throwIfAborted()
 // Check the same schema the destination will open, without changing the editor's tracks.
 const snapshot=files.validateProject({...p,tracks:p.tracks.map(s=>({...s,relative:undefined}))},dest)
 const audio=new Map(),entries=[]
 let total=0,cacheBytes=0
 const tracks=[]
 for(const s of snapshot.tracks){
  signal?.throwIfAborted()
  if(s.missing)throw Error('《'+s.title+'》缺少音频，请重新定位后再打包。')
  const file=media.resolve(s.file)
  if(!audio.has(file)){
   const stat=await fsp.stat(file).catch(()=>null)
   if(!stat?.isFile()||!stat.size)throw Error('《'+s.title+'》缺少音频，请重新定位后再打包。')
   const ref='audio/'+String(audio.size+1).padStart(6,'0')+path.extname(file).toLowerCase()
   audio.set(file,ref)
   entries.push({file,ref,size:stat.size})
   total+=stat.size
  }
  const ref=audio.get(file)
  tracks.push({...s,file:ref,relative:ref,missing:false})
 }
 const cache=relatedCache(tracks,disk)
 for(const [ref,file] of cache){
  const {size}=await fsp.stat(file)
  entries.push({file,ref,size})
  cacheBytes+=size;total+=size
 }
 const data=Buffer.from(JSON.stringify({...snapshot,tracks}))
 if(data.length>limit||cacheBytes>limit||entries.length>=100000)throw Error('工程或缓存超过打包上限，请拆分工程。')
 const tmp=path.join(path.dirname(dest),'.26playlist-'+randomUUID()+'.part')
 const zip=new yazl.ZipFile()
 const tick=meter(total,n=>progress('正在打包音频和资料',n))
 let active
 zip.on('error',err=>zip.outputStream.destroy(err))
 try{
  zip.addBuffer(data,projectName)
  for(const {file,ref,size} of entries){
   // Store compressed audio verbatim and deflate JSON. Open only one source at a time.
   zip.addReadStreamLazy(ref,{size,compress:cachePath(ref)},cb=>{
    if(signal?.aborted||zip.outputStream.destroyed)return cb(Error('打包已中止'))
    active=fs.createReadStream(file)
    active.on('error',err=>zip.outputStream.destroy(err))
    active.on('data',buf=>tick(buf.length))
    cb(null,active)
   })
  }
  zip.end()
  await pipeline(zip.outputStream,fs.createWriteStream(tmp,{flags:'wx',mode:0o600}),{signal})
  await readZip(tmp,null,signal,n=>progress('正在校验工程包',n))
  signal?.throwIfAborted()
  await fsp.rename(tmp,dest)
  return {audio:audio.size,cache:cache.size,file:dest}
 }finally{
  active?.destroy()
  await fsp.rm(tmp,{force:true})
 }
}

// Re-read the archive before publishing it and again on import. Never extract
// arbitrary ZIP paths, links, or project references outside this private folder.
async function readZip(file,root,signal,report){
 const zip=await yauzl.openPromise(file,{autoClose:false,strictFileNames:true})
 try{
  const entries=new Map()
  let total=0,audioBytes=0,cacheBytes=0
  if(zip.entryCount>100000)throw Error('工程包文件数量异常')
  for await(const entry of zip.eachEntry()){
   signal?.throwIfAborted()
   const {fileName:ref,uncompressedSize:size}=entry
   const type=(entry.externalFileAttributes>>>16)&0xf000
   if(entries.has(ref)||entry.isEncrypted()||(type&&type!==0x8000)||!Number.isSafeInteger(size)||size<=0)throw Error('工程包条目无效')
   if(audioPath(ref)){
    if(entry.compressionMethod!==0)throw Error('工程包音频格式异常')
    audioBytes+=size
   }else if(cachePath(ref))cacheBytes+=size
   else if(ref!==projectName||size>limit)throw Error('请选择由 26playlist 导出的 ZIP 工程包。')
   total+=size
   entries.set(ref,entry)
  }
  if(!entries.has(projectName)||audioBytes>zip.fileSize||cacheBytes>limit)throw Error('工程包结构不完整或大小异常')
  const tick=meter(total,report)
  let project
  async function extract(entry){
   signal?.throwIfAborted()
   let crc=0
   const check=new Transform({transform(buf,enc,cb){
    crc=crc32(buf,crc);tick(buf.length);cb(null,buf)
   }})
   const input=await zip.openReadStreamPromise(entry)
   const output=root?fs.createWriteStream(path.join(root,entry.fileName),{flags:'wx'}):new Writable({write(buf,enc,cb){cb()}})
   await pipeline(input,check,output,{signal})
   if(crc!==entry.crc32)throw Error('工程包校验失败：'+entry.fileName)
  }
  await extract(entries.get(projectName))
  if(root){
   const dest=path.join(root,projectName)
   project=JSON.parse(await fsp.readFile(dest,'utf8'))
   if(!Array.isArray(project?.tracks)||project.tracks.some(s=>typeof s?.file!=='string'||s.file!==s.relative||!audioPath(s.file)||!entries.has(s.file))){
    throw Error('工程包缺少音频或引用了包外文件')
   }
  }
  for(const [ref,entry] of entries)if(ref!==projectName)await extract(entry)
  if(root)return files.validateProject(project,path.join(root,projectName))
 }finally{zip.close()}
}
async function unpack(file,parent,{signal,progress=()=>{}}={}){
 const stem=files.filename(path.basename(file,path.extname(file)).slice(0,48))
 const root=await fsp.mkdtemp(path.join(parent,stem+'-'))
 try{
  for(const dir of ['audio','cache'])await fsp.mkdir(path.join(root,dir))
  const project=await readZip(file,root,signal,n=>progress('正在解压并校验工程包',n))
  signal?.throwIfAborted()
  return {project,file:path.join(root,projectName)}
 }catch(e){
  await fsp.rm(root,{force:true,recursive:true})
  throw e
 }
}
module.exports={pack,unpack,cacheFolder}
