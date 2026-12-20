'use strict'
const fs=require('node:fs')
const path=require('node:path')
const {createHash}=require('node:crypto')

// Keep the query shapes (including property order) identical for searches and portable projects.
function query(input,lyrics=false){
 const text=s=>typeof s==='string'?s.trim().slice(0,240):''
 const q={title:text(input?.title),artist:text(input?.artist),album:text(input?.album),seconds:lyrics?input?.seconds:Number(input?.seconds)||0}
 if(lyrics)q.keyword=[q.title,q.artist].filter(Boolean).join(' ')
 return q
}
const name=key=>createHash('sha256').update(JSON.stringify(key)).digest('hex')+'.json'
function createCache(dir,maxBytes=256*1024*1024){
 const entries=new Map()
 let bytes=0,fallback
 function trim(){
  if(bytes<=maxBytes)return
  for(const [file,entry] of [...entries].sort((a,b)=>a[1].time-b[1].time)){
   if(bytes<=maxBytes)break
   try{fs.unlinkSync(path.join(dir,file));entries.delete(file);bytes-=entry.size}catch{}
  }
 }
 try{
  fs.mkdirSync(dir,{recursive:true,mode:0o700})
  for(const file of fs.readdirSync(dir)){
   if(!/^[0-9a-f]{64}\.json$/.test(file))continue
   const stat=fs.lstatSync(path.join(dir,file))
   if(!stat.isFile())continue
   entries.set(file,{size:stat.size,time:stat.mtimeMs});bytes+=stat.size
  }
  trim()
 }catch{} // A read-only cache must not prevent a search.
 // The imported cache is read-only. Never populate the global cache from a ZIP.
 function source(key){
  const file=name(key),entry=entries.get(file)
  if(entry){entry.time=Date.now();return path.join(dir,file)}
  if(!fallback)return
  const candidate=path.join(fallback,file)
  if(fs.lstatSync(candidate,{throwIfNoEntry:false})?.isFile())return candidate
 }
 function get(key){
  try{
   const file=source(key)
   if(file)return JSON.parse(fs.readFileSync(file,'utf8'))
  }catch{return undefined}
 }
 function set(key,value){
  const file=name(key),dest=path.join(dir,file),tmp=dest+'.'+process.pid+'.tmp'
  try{
   const data=JSON.stringify(value),size=Buffer.byteLength(data)
   if(size>maxBytes)return
   fs.writeFileSync(tmp,data,{mode:0o600})
   fs.renameSync(tmp,dest)
   bytes+=size-(entries.get(file)?.size||0)
   entries.set(file,{size,time:Date.now()})
   trim()
  }catch{try{fs.unlinkSync(tmp)}catch{}}
 }
 return {get,set,source,useFolder:folder=>{fallback=folder}}
}
module.exports={createCache,query,name}
