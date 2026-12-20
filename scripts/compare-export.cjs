'use strict'
// Run the tagged renderer and the candidate with the same Electron, fonts,
// FFmpeg and project. Time only exportVideo(), excluding startup and UI checks.
const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path')
const {execFileSync}=require('node:child_process')
const root=path.resolve(__dirname,'..')
const previous=path.join(root,'.build','v111')
const sample=path.resolve(process.argv[2]||'mac-sample.zip')
const run=(cmd,args)=>execFileSync(cmd,args,{encoding:'utf8',maxBuffer:8*1024*1024})
function verify(file){
 const frames=JSON.parse(run('ffprobe',['-v','error','-select_streams','v:0','-show_entries','frame=pts_time','-of','json',file])).frames
 assert.equal(frames.length,1587)
 frames.forEach(({pts_time},i)=>assert(Math.abs(Number(pts_time)-i/30)<.00001,'Wrong PTS at frame '+i))
 const {streams}=JSON.parse(run('ffprobe',['-v','error','-show_streams','-of','json',file]))
 const video=streams.find(s=>s.codec_name==='h264'),audio=streams.find(s=>s.codec_name==='aac')
 assert.equal(video.width,1920);assert.equal(video.height,1080);assert.equal(video.r_frame_rate,'30/1')
 assert(Math.abs(Number(video.duration)-52.9)<.001&&Math.abs(Number(audio.duration)-52.9)<.06)
 console.log('Verified 1587 timestamps, 1080p30 H.264, 52.9s and AAC',fs.statSync(file).size,'bytes')
 return run('ffmpeg',['-v','error','-i',file,'-map','0:a:0','-c','copy','-f','hash','-']).trim()
}
assert.equal(require(path.join(previous,'package.json')).version,'1.1.1')
assert(fs.existsSync(sample))
const modules=path.join(previous,'node_modules')
if(!fs.existsSync(modules))fs.symlinkSync(path.join(root,'node_modules'),modules,'junction')
const file=path.join(previous,'src','studio.js')
const original=fs.readFileSync(file,'utf8')
const anchor='await api(\'qaDone\',!!(await exportVideo()))'
assert(original.includes(anchor))
try{
 // Instrument the isolated reference checkout only. Leave both export functions intact.
 fs.writeFileSync(file,original.replace(anchor,`const start=performance.now()
  const movie=await exportVideo()
  console.log('Reference export ms',performance.now()-start)
  await api('qaDone',!!movie)`))
 const times=[]
 let audioHash
 for(const dir of [previous,root]){
  const movie=path.join(dir,'.build','fractional.mp4')
  let log
  try{
   log=execFileSync(require('electron'),[dir,'--verify','--fractional'],{
    cwd:dir,encoding:'utf8',env:{...process.env,QA_PROJECT_ZIP:sample},stdio:['ignore','pipe','inherit']
   })
  }catch(e){console.error(e.stdout);throw e}
  console.log(log)
  const elapsed=Number(log.match(/(?:Reference|Candidate) export ms ([\d.]+)/)?.[1])
  assert(elapsed>0,'No export timing')
  times.push(elapsed)
  const hash=verify(movie)
  if(dir===previous)audioHash=hash
  else{
   assert.equal(hash,audioHash)
   assert.match(log,/Export stats (hardware|software|nvenc|videotoolbox) 1587 /,'No accelerated export path executed')
  }
 }
 console.log('Export comparison: v1.1.1',times[0]/1000,'s, candidate',times[1]/1000,'s, speedup',(times[0]/times[1]).toFixed(2),'x. Identical AAC.')
}finally{fs.writeFileSync(file,original)}
