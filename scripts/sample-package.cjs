'use strict'
// Only the bundled demo and a synthetic cache entry cross the CI job boundary.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os')
const {createCache,query}=require('../src/match-cache.cjs')
const {pack}=require('../src/portable.cjs')
const media=require('../src/media.cjs')
async function sample(){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'26playlist-sample-'))
 try{
  const demos=await media.demos()
  const tracks=[{...demos[0],start:1.2,duration:19.3},{...demos[3],duration:22.6}]
  const cache=createCache(dir)
  cache.set(['catalog',query(tracks[0])],{rows:[{provider:'ne',albumId:42}],failed:[]})
  cache.set(['album','ne:42'],{art:tracks[0].art})
  const project={version:1,title:'跨平台示例',author:'26playlist',intro:true,outro:true,match:true,tracks}
  console.log(await pack(project,path.resolve('mac-sample.zip'),cache))
 }finally{fs.rmSync(dir,{recursive:true,force:true})}
}
sample().catch(e=>{console.error(e);process.exitCode=1})
