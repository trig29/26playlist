'use strict'
// Run against the unpacked application, without development tools on PATH.
const assert=require('node:assert/strict')
const fs=require('node:fs'),os=require('node:os'),path=require('node:path')
const root=path.resolve(process.argv[2],'resources/app')
const media=require(path.join(root,'src/media.cjs'))
const pkg=require(path.join(root,'package.json'))
assert.equal(pkg.version,require('../package.json').version)
assert.equal(process.platform,'win32')
process.env.PATH=process.env.SystemRoot+'\\System32'
async function verify(){
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'年度 歌单-'))
 try{
  const audio=path.join(tmp,'第一首 音乐.wav')
  fs.copyFileSync(media.resolve('demo:0'),audio)
  const track=await media.inspect(audio)
  const samples=await media.clip(track,true)
  assert.equal(samples.length,20*96000)
  assert(samples.some(v=>v!==0))
  const dest=path.join(tmp,'测试 片段.mp4')
  const job=await new media.ExportJob(dest).init()
  try{
   const {execFileSync}=require('node:child_process')
   const frame=execFileSync(path.join(root,'tools/ffmpeg.exe'),['-v','error','-f','lavfi','-i','color=s=1920x1080','-frames:v','1','-c:v','mjpeg','-f','image2pipe','pipe:1'])
   await job.start(samples.slice(0,96000))
   for(let i=0;i<30;i++)await job.frame(frame)
   await job.end()
   await job.finish()
   assert.equal(Number((await media.probe(dest)).format.duration),1)
   console.log('Packaged FFmpeg and ffprobe passed Unicode path import and MP4 export')
  }finally{await job.clean()}
 }finally{fs.rmSync(tmp,{recursive:true,force:true})}
}
verify().catch(e=>{console.error(e);process.exitCode=1})
