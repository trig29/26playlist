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
  const portable=require(path.join(root,'src/portable.cjs'))
  const {createCache,query}=require(path.join(root,'src/match-cache.cjs'))
  const {project}=await portable.unpack(path.resolve('mac-sample.zip'),tmp)
  const {spawnSync}=require('node:child_process')
  const nv=spawnSync(path.join(root,'tools/ffmpeg.exe'),['-v','error','-f','lavfi','-i','color=s=1920x1080:r=30',
   '-frames:v','12','-c:v','h264_nvenc','-preset','p4','-rc','vbr','-cq','17','-b:v','10M','-maxrate','20M','-bufsize','20M','-f','null','-'],
   {timeout:15000,encoding:'utf8'})
  console.log('NVENC probe:',nv.status===0?'available':'unavailable',nv.stderr?.slice(0,400)||nv.error?.message||'')
  const cache=createCache(path.join(tmp,'empty'))
  cache.useFolder(portable.cacheFolder(project))
  const first=project.tracks[0]
  assert.equal(cache.get(['catalog',query(first)]).rows[0].albumId,42)
  assert.equal(cache.get(['album','ne:42']).art,first.art)
  for(const song of project.tracks){
   assert(!song.missing&&song.file.startsWith(tmp+path.sep))
   assert((await media.clip(song,false)).some(sample=>sample!==0))
  }
  console.log('Packaged app decoded both macOS sample tracks and read the offline cache')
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
