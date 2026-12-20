const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os')
const {execFileSync:run}=require('node:child_process')
const media=require('../src/media.cjs')
let dir
test.before(async()=>{dir=await fs.mkdtemp(path.join(os.tmpdir(),'26playlist-media-'))})
test.after(async()=>fs.rm(dir,{recursive:true,force:true}))
const ff=(...args)=>run('ffmpeg',['-hide_banner','-loglevel','error','-y',...args])
for(const ext of ['mp3','flac','m4a','wav']){
 test('标签、波形、双声道截取 · '+ext,async()=>{
  const file=path.join(dir,'声 音.'+ext)
  ff('-i',media.resolve('demo:1'),'-t','21','-metadata','artist=现场乐团','-metadata','title=傍晚','-metadata','album=2026 年现场',file)
  const s=await media.inspect(file)
  assert.equal(s.artist,'现场乐团');assert.equal(s.album,'2026 年现场');assert.equal(s.title,'傍晚')
  assert.equal(s.duration,20);assert(Math.max(...await media.waveform(file))>.9)
  s.duration=15;s.start=3.2
  const samples=await media.clip(s,true)
  assert.equal(samples.length,1440000);assert.equal(samples[0],0);assert(Math.abs(samples.at(-1))<=1)
  assert(samples.some(v=>Math.abs(v)>5000))
 })
}
test('内嵌封面读取',async()=>{
 const art=path.join(dir,'art.jpg'),mp3=path.join(dir,'cover.mp3')
 ff('-f','lavfi','-i','color=0xbe321a:s=480x480','-frames:v','1',art)
 ff('-i',media.resolve('demo:0'),'-i',art,'-t','17','-map','0:a','-map','1:v','-c:v','copy','-disposition:v','attached_pic',mp3)
 const s=await media.inspect(mp3)
 assert.match(s.art,/^data:image\/jpeg;base64,/);assert(s.duration<=17)
})
test('QQ 音乐文件按实际音频导入，清理下载标记并保留原路径',async()=>{
 const audio=ff('-i',media.resolve('demo:1'),'-t','18','-map_metadata','-1','-c:a','flac','-f','ogg','pipe:1')
 for(const suffix of [' [mqms].ogg',' [mqms2].mgg1.flac',' [mqms2].MGG2',' [mqms2].mflac']){
  const file=path.join(dir,'南岸来信 - 末班渡轮'+suffix)
  await fs.writeFile(file,audio)
  const track=await media.inspect(file)
  assert.deepEqual([track.artist,track.title,track.file],['南岸来信','末班渡轮',file])
  assert((await media.clip(track,false)).some(v=>v!==0))
  assert(Math.max(...await media.waveform(file))>.9)
  assert.deepEqual(await fs.readFile(file),audio)
 }
})
test('流式 FLAC 缺少总采样数时实测时长，内嵌标签优先',async()=>{
 const file=path.join(dir,'错误 - 文件名 [mqms2].mgg2.flac')
 await fs.writeFile(file,ff('-i',media.resolve('demo:1'),'-t','17.5','-metadata','artist=甲','-metadata','title=乙','-f','flac','pipe:1'))
 assert.equal((await media.probe(file)).format.duration,undefined)
 const track=await media.inspect(file)
 assert.deepEqual([track.seconds,track.artist,track.title],[17.5,'甲','乙'])
 assert((await media.clip(track,false)).some(v=>v!==0))
})
test('QQ 下载无法解码、短音频和路径失效分别提示',async()=>{
 const file=path.join(dir,'曲目 [mqms2].mgg2.flac')
 await assert.rejects(media.inspect(file),{code:'ENOENT'})
 await fs.writeFile(file,Buffer.alloc(8192,42))
 await assert.rejects(media.inspect(file),/QQ 音乐文件无法解码/)
 ff('-i',media.resolve('demo:1'),'-t','10',file)
 await assert.rejects(media.inspect(file),/时长不足 15 秒/)
})
test('时长与边界',async()=>{
 const s=await media.inspect('demo:0')
 for(const duration of [14,61,19.31,NaN,"19.3"])assert.throws(()=>media.validate({...s,duration}))
 for(const duration of [15,19.3,20,59.9,60])media.validate({...s,duration})
 assert.throws(()=>media.validate({...s,start:43}))
 assert.throws(()=>media.resolve('https://example.org/test.mp3'))
 const short=path.join(dir,'short.wav')
 ff('-i',media.resolve('demo:0'),'-t','10',short)
 await assert.rejects(media.inspect(short),/15 秒/)
})
test('取消导出不覆盖旧成片',async()=>{
 const out=path.join(dir,'keep.mp4')
 await fs.writeFile(out,'original')
 const job=await new media.ExportJob(out).init()
 await job.start(new Int16Array(15*96000))
 await job.clean()
 assert.equal(await fs.readFile(out,'utf8'),'original')
 await assert.rejects(fs.stat(job.dir))
})
test('首尾各 0.4 秒等长淡入和淡出',async()=>{
 const file=path.join(dir,'tone.wav')
 ff('-f','lavfi','-i','sine=frequency=1000:sample_rate=48000:duration=16',file)
 const pcm=await media.clip(await media.inspect(file),false)
 const peakAt=t=>Math.max(...pcm.subarray(Math.round(t*96000),Math.round(t*96000)+192))
 const full=peakAt(1)
 for(const t of [.1,.2,.3,.4]){
  for(const at of [t,16-t])assert(Math.abs(peakAt(at)/full-t/.4)<.01)
 }
})
test('连续 71 秒首尾音轨，正片两端无淡出或重启，最后三秒渐弱',async()=>{
 const file=path.join(dir,'full.wav')
 ff('-f','lavfi','-i','sine=frequency=1000:sample_rate=48000:duration=71',file)
 const s=await media.inspect(file)
 s.duration=60
 const pcm=await media.clip(s,false,{head:6,tail:5})
 assert.equal(pcm.length,71*96000)
 const volume=t=>Math.max(...pcm.subarray(Math.round(t*96000),Math.round(t*96000)+192))
 const full=volume(2)
 for(const [t,ratio] of [[0,0],[.8,.5],[1.6,1],[5.99,1],[6,1],[65.99,1],[66,1],[67,1],[68,1],[69.5,.5],[70.99,0]]){
  assert(Math.abs(volume(t)/full-ratio)<.01,'音量异常 '+t)
 }
 assert.equal(pcm.at(-1),0)
})
test('无标签时从常见文件名推断歌名与音乐家，标签优先',async()=>{
 const file=path.join(dir,'01 - 南岸来信 - 末班渡轮.wav')
 ff('-i',media.resolve('demo:1'),'-t','16','-map_metadata','-1',file)
 const s=await media.inspect(file)
 assert.equal(s.artist,'南岸来信');assert.equal(s.title,'末班渡轮')
 ff('-i',media.resolve('demo:1'),'-t','16','-metadata','artist=演奏者','-metadata','title=曲目','-metadata','album=唱片',file)
 const tagged=await media.inspect(file)
 assert.deepEqual([tagged.title,tagged.artist,tagged.album],['曲目','演奏者','唱片'])
})
test('兼容不同容器的发行时间和风格别名，忽略空白流标签',()=>{
 const tags=media.metadata({format:{tags:{RELEASE_DATE:'2020-07-01T00:00:00Z',STYLE:'City Pop',ALBUMARTIST:'歌手'}}},{tags:{STYLE:' '}})
 assert.deepEqual([tags.date,tags.genre,tags.artist],['2020-07-01','City Pop','歌手'])
 const wma=media.metadata({format:{tags:{'WM/Year':'1998','WM/Genre':'Jazz'}}})
 assert.deepEqual([wma.date,wma.genre],['1998','Jazz'])
})
test('FLAC 非标准标签、同名封面与旧工程重读',async()=>{
 const file=path.join(dir,'别名.flac')
 ff('-i',media.resolve('demo:0'),'-t','16','-metadata','ORIGINALDATE=2021-02-03','-metadata','STYLE=Chillwave',file)
 ff('-f','lavfi','-i','color=0x15542a:s=280x280','-frames:v','1',path.join(dir,'别名.png'))
 const s=await media.inspect(file)
 assert.deepEqual([s.date,s.genre],['2021-02-03',''])
 assert.equal((await media.localDetails(file,false)).genre,'Chillwave')
 assert.match(s.art,/^data:image\/jpeg;base64,/)
 assert.equal((await media.localDetails(file)).art,s.art)
 assert.equal((await media.localDetails(file,false)).art,'')
})
test('多图音频优先正面封面，不选第一张背面',async()=>{
 const file=path.join(dir,'多图.mp3')
 const a=path.join(dir,'red.jpg'),b=path.join(dir,'green.jpg')
 for(const [p,c] of [[a,'red'],[b,'green']])ff('-f','lavfi','-i','color='+c+':s=240x240','-frames:v','1',p)
 ff('-i',media.resolve('demo:0'),'-i',a,'-i',b,'-t','16','-map','0:a','-map','1:v','-map','2:v','-c:v','copy','-disposition:v','attached_pic',
  '-metadata:s:v:0','comment=Cover (back)','-metadata:s:v:1','comment=Cover (front)',file)
 const s=await media.inspect(file)
 assert.equal(s.art===await media.cover(b),true)
})

test('直编 H.264 以 30 fps 封装，重试只重写当前画面，音频不重复',async t=>{
 const out=path.join(dir,'直编重试.mp4')
 const job=await new media.ExportJob(out).init()
 t.after(()=>job.clean())
 const data=ff('-f','lavfi','-i','color=c=blue:s=1920x1080:r=25','-frames:v','30','-c:v','libx264','-preset','ultrafast','-bf','0','-f','h264','pipe:1')
 const samples=new Int16Array(96000)
 for(let i=0;i<2;i++){
  await job.start(samples,'direct')
  if(i===1){
   await job.frame(data,30)
   await job.retry('direct')
  }
  await assert.rejects(job.frame(data,31),/帧数/)
  await job.frame(data,30)
  await job.end()
 }
 assert.equal((await fs.stat(path.join(job.dir,'sound.raw'))).size,samples.byteLength*2)
 await job.finish()
 const {streams}=await media.probe(out)
 const video=streams.find(x=>x.codec_type==='video')
 assert.equal(video.r_frame_rate,'30/1')
 assert.equal(+video.duration,2)
 assert.equal(+video.nb_frames,60)
})
