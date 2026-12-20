const fs = require('node:fs/promises')
const path = require('node:path')
const {spawn} = require('node:child_process')
const {once} = require('node:events')
const {homedir} = require('node:os')
const {randomUUID} = require('node:crypto')
const {existsSync} = require('node:fs')
const Lyrics=require('./lyrics.js')
const Timeline=require('./timeline.js')
const root = path.resolve(__dirname, '..')
const resources = path.join(root, 'Resources')
const qqExtensions=['mgg','mgg1','mgg2','mflac','mflac0','mflac1','mflac2']
const audioExtensions=['mp3','flac','m4a','wav','aac','aif','aiff','ogg','opus','caf','alac','wma',...qqExtensions]
function bin(name) {
  const windows=process.platform==='win32',tool=windows?name+'.exe':name
  const bundled=path.join(root,'tools',tool)
  if(existsSync(bundled))return bundled
  if(windows)return tool
  return [path.join(homedir(),'.local/bin',name),'/opt/homebrew/bin/'+name].find(existsSync)||name
}
function resolve(p) {
  if (/^demo:[0-3]$/.test(p)) return path.join(resources, 'demo'+p.at(-1)+'.wav')
  if (!path.isAbsolute(p) || !audioExtensions.includes(path.extname(p).slice(1).toLowerCase())) throw Error('请选择本机音频文件')
  return path.normalize(p)
}
function launch(name,args,stdin='ignore') {
  const child=spawn(bin(name),['-hide_banner','-loglevel','error',...args],{windowsHide:true,stdio:[stdin,'pipe','pipe']})
  const out=[];let error=''
  child.stdout.on('data',b=>out.push(b))
  child.stderr.on('data',b=>error=(error+b).slice(-2400))
  child.stdin?.on('error',()=>{})
  const done=new Promise((ok,fail)=>{
    child.once('error',fail)
    child.once('close',code=>code===0?ok(Buffer.concat(out)):fail(Error(error||'编码已中止')))
  })
  done.catch(()=>{})
  return {child,done}
}
const local=['-protocol_whitelist','file,pipe']
const ff=args=>launch('ffmpeg',['-nostdin',...local,...args]).done
const probe=async p=>JSON.parse(await launch('ffprobe',[...local,'-show_streams','-show_format','-of','json',p]).done)
async function cover(p){
  if(!path.isAbsolute(p)||!/\.(png|webp|jpg|jpeg|bmp)$/i.test(p))throw Error('请选择 PNG、JPG 或 WebP 封面')
  return extract(p)
}
const jpegArgs=['-frames:v','1','-vf','scale=1000:1000:force_original_aspect_ratio=decrease','-q:v','2','-c:v','mjpeg','-f','image2pipe','pipe:1']
function jpeg(bytes){
  if(!bytes.length)throw Error('无法读取封面')
  return 'data:image/jpeg;base64,'+bytes.toString('base64')
}
async function extract(p,stream='0:v:0'){
  return jpeg(await ff(['-i',p,'-map',stream,...jpegArgs]))
}
async function webCover(bytes){
  if(bytes.length<12)throw Error('封面数据不完整')
  const codec=bytes[0]===255&&bytes[1]===216?'mjpeg':bytes.readUInt32BE(0)===0x89504e47?'png':
    bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8,12)==='WEBP'?'webp':''
  if(!codec)throw Error('不支持的封面格式')
  const job=launch('ffmpeg',['-nostdin','-protocol_whitelist','pipe','-f','image2pipe','-c:v',codec,
    '-max_pixels','24000000','-i','pipe:0',...jpegArgs],'pipe')
  job.child.stdin.end(bytes)
  return jpeg(await job.done)
}
function metadata(info,audio){
  const tags=Object.create(null)
  for(const group of [info.format?.tags,audio?.tags]){
    for(const [key,value] of Object.entries(group||{})){
      const v=String(value).trim()
      if(v)tags[key.toLowerCase().replace(/[^a-z0-9]/g,'')]=v
    }
  }
  const get=(...keys)=>keys.map(k=>tags[k]).find(Boolean)||''
  const date=get('releasedate','datereleased','tdrl','date','originaldate','originalreleasedate','tdor','tdrc','year','originalyear','tyer','wmoriginalreleaseyear','wmoriginalreleasetime','wmyear')
  const genre=get('genre','genres','tcon','wmgenre','style','styles','musicgenre')
  return {title:get('title'),artist:get('artist','albumartist'),album:get('album'),
    date:date.replace(/^(\d{4}-\d{2}-\d{2})T.*$/,'$1'),genre}
}
async function localCover(file,info){
  const priority=s=>/front|正面|封面/i.test([s.tags?.comment,s.tags?.title].join(' '))?2:s.disposition?.attached_pic?1:0
  const pics=info.streams.filter(s=>s.codec_type==='video'&&(s.disposition?.attached_pic||
    ['mjpeg','png','webp','bmp'].includes(s.codec_name))).sort((a,b)=>priority(b)-priority(a))
  for(const stream of pics){
    try{return await extract(file,'0:'+stream.index)}catch{}
  }
  const stem=file.slice(0,-path.extname(file).length)
  for(const ext of ['jpg','jpeg','png','webp','JPG','JPEG','PNG','WEBP']){
    const name=stem+'.'+ext
    if(existsSync(name))try{return await cover(name)}catch{}
  }
  return ''
}
async function localDetails(p,needArt=true){
  const file=resolve(p),info=await probe(file)
  const audio=info.streams.find(x=>x.codec_type==='audio')
  return {...metadata(info,audio),art:needArt?await localCover(file,info):''}
}
async function readLyrics(file){
  if(!path.isAbsolute(file)||!/[.]lrc$/i.test(file))throw Error('请选择本机 LRC 歌词')
  const stat=await fs.stat(file)
  if(!stat.isFile()||stat.size>2*1024*1024)throw Error('请选择不超过 2 MB 的 LRC 文件')
  const bytes=await fs.readFile(file)
  const enc=bytes[0]===255&&bytes[1]===254?'utf-16le':bytes[0]===254&&bytes[1]===255?'utf-16be':'utf-8'
  let source
  try{source=new TextDecoder(enc,{fatal:true}).decode(bytes)}
  catch{source=new TextDecoder('gb18030').decode(bytes)}
  return Lyrics.parse(source,path.basename(file))
}
async function sidecar(file){
  const stem=file.slice(0,-path.extname(file).length)
  for(const ext of ['.lrc','.LRC']){
    try{return await readLyrics(stem+ext)}
    catch(e){if(e.code!=='ENOENT')return null}
  }
  return null
}
function downloadName(file){
  const {name,ext}=path.parse(file)
  const suffix=path.extname(name)
  const marked=x=>qqExtensions.includes(x.slice(1).toLowerCase())
  const base=marked(suffix)?name.slice(0,-suffix.length):name
  const stem=base.replace(/\s*\[mqms\d*\]$/i,'').trim()||name
  return {stem,qq:marked(ext)||marked(suffix)||/\[mqms\d*\]$/i.test(base)}
}
async function audioInfo(file,qq){
  await fs.access(file)
  try{
    const info=await probe(file),audio=info.streams.find(x=>x.codec_type==='audio')
    // A guessed FLAC stream can have neither samples nor a sample rate.
    if(!audio||!(Number(audio.sample_rate)>0)||!(audio.channels>0))throw Error('没有可解码的音轨')
    let seconds=[audio.duration,info.format.duration].map(Number).find(n=>Number.isFinite(n)&&n>0)
    if(!seconds){
      // Streamed files may omit the total sample count. Measure decoded audio
      // without buffering the PCM or trusting the container timestamps.
      const progress=await ff(['-i',file,'-map','0:a:0','-vn','-af','asetpts=N/SR/TB','-progress','pipe:1','-f','null','-'])
      const times=[...progress.toString().matchAll(/^out_time_us=(\d+)$/gm)]
      seconds=Number(times.at(-1)?.[1])/1e6
      if(!Number.isFinite(seconds)||seconds<=0)throw Error('无法读取音频时长')
    }else if(qq){
      const sample=await ff(['-i',file,'-map','0:a:0','-vn','-t','0.25','-ac','1','-ar','8000','-f','s16le','pipe:1'])
      if(!sample.length)throw Error('没有可解码的音频')
    }
    return {info,audio,seconds}
  }catch(e){
    if(e.code)throw e
    if(qq)throw Error('QQ 音乐文件无法解码，可能受保护或已损坏。请使用可直接播放的标准音频，改后缀无效。')
    throw e
  }
}
async function inspect(p){
  const file=resolve(p),{stem,qq}=downloadName(file)
  const {info,audio,seconds}=await audioInfo(file,qq)
  if(seconds<15)throw Error('音频时长不足 15 秒')
  let {title,artist,album,date}=metadata(info,audio)
  // Only infer an artist from an untagged, explicitly delimited filename.
  if(!title&&!artist){
    const pair=stem.replace(/^\d{1,3}\s*[-.]\s+/,'').match(/^(.+?)\s+[-–—]\s+(.+)$/)
    if(pair&&!/^\d+$/.test(pair[1])){artist=pair[1].trim();title=pair[2].trim()}
  }
  const art=await localCover(file,info)
  return {id:randomUUID(),file:p,seconds,lyrics:await sidecar(file),title:title||stem,artist,album,date,genre:'',art,note:'',start:0,duration:Math.min(20,Timeline.floorStep(seconds)),enabled:true}
}
async function demos(){
  const names=[['末班渡轮','南岸来信','离岸以后','2026.04.17','Dream Pop'],['Side B','June Arcade','Turn It Over','2024.08.02','Indie Rock'],['凌晨一点','折返线','夜间公路','2025.11.21','Ambient'],
    ['Midnight Ferry Across the Harbor (Live at Blue Note Tokyo, 2026 Remaster)','The South Shore Collective feat. Haruka Sato & Midnight Ensemble','Postcards From the Quiet Terminal (Deluxe Anniversary Edition)','2026.10.16','Ambient Pop']]
  const notes=[await fs.readFile(path.join(resources,'notes.txt'),'utf8'),'最喜欢鼓手在最后一段抢进来的那半拍。跑步的时候放这首，总会忍不住提前冲刺。','交稿那晚，电脑上的时间停在01:17 AM。原本只想找一首Ambient当背景，听着听着却停了笔。那段带点lo-fi底噪的钢琴，正好填上了键盘声的间隙。再抬头，窗外的树已经被雪压弯了腰。',
    '每次听这段现场，我都会把音量调大一点。开头几乎听不见的琴声慢慢靠近，像船从雾里驶出来。等低音落下，才发现自己一直屏着呼吸。冬天的歌单就这样有了最后一首。']
  return Promise.all(names.map(async ([title,artist,album,date,genre],i)=>({
    id:'harbor-26-'+i,file:'demo:'+i,lyrics:await sidecar(resolve('demo:'+i)),title,artist,album,date,genre,note:notes[i],seconds:62,duration:i===3?25:20,start:0,enabled:true,
    ...(i===0?{titleTag:{text:'年度私藏',color:'#aedcfc'},albumTag:{text:'Best Album Pick',color:'#ffda89'}}:i===1?{titleTag:{text:'On Repeat',color:'#ffc2b5'}}:i===3?{albumTag:{text:'Hidden Gem',color:'#cfc0ff'}}:{}),
    art:'data:image/svg+xml;base64,'+(await fs.readFile(path.join(resources,'cover'+i+'.svg'))).toString('base64')
  })))
}
async function waveform(p){
  const buf=await ff(['-i',resolve(p),'-map','0:a:0','-vn','-ac','1','-ar','4000','-f','s16le','pipe:1'])
  const arr=new Int16Array(buf.buffer,buf.byteOffset,buf.length/2),peaks=new Float32Array(1500)
  for(let i=0;i<arr.length;i++){
    const k=Math.floor(i*peaks.length/arr.length)
    peaks[k]=Math.max(peaks[k],Math.abs(arr[i]))
  }
  const top=Math.max(1,...peaks)
  return peaks.map(v=>Math.sqrt(v/top))
}
function validate(s){
  if(!Number.isFinite(s.duration)||!Number.isInteger(s.duration*10)||s.duration<15||s.duration>60||!Number.isFinite(s.start)||s.start<0||s.start+s.duration>s.seconds+.002)throw Error('片段超出音频范围，请调整起点或时长')
}
async function clip(s,match,{head=0,tail=0}={}){
  validate(s)
  if(![0,Timeline.intro].includes(head)||![0,Timeline.outro].includes(tail))throw Error('片头或片尾时长无效')
  const file=resolve(s.file),d=Timeline.range(s,head,tail).length
  if(s.start+d>s.seconds+.002)throw Error('首尾选段超出音频范围，请调整选段')
  const buf=await ff(['-ss',String(s.start),'-i',file,'-t',String(d),'-map','0:a:0','-vn','-ar','48000','-ac','2','-f','f32le','pipe:1'])
  const data=new Float32Array(buf.buffer,buf.byteOffset,buf.length/4)
  if(data.length<(d-.25)*96000)throw Error('素材不足，请重新定位音频或调整起点')
  const out=new Int16Array(Timeline.frames(d)*3200)
  let sum=0,peak=0
  for(const v of data){sum+=v*v;peak=Math.max(peak,Math.abs(v))}
  const scale=Math.min(.992/Math.max(.001,peak),match?Math.min(6,.125/Math.sqrt(sum/data.length||1)):1)
  // Keep the last song continuous through the transition to black.
  const fadeIn=(head?1.6:.4)*96000,fadeOut=(tail?Timeline.audioFade:.4)*96000
  const end=Math.min(data.length,out.length)
  for(let i=0;i<end;i++){
    const gain=Math.min(1,i/fadeIn,(end-1-i)/fadeOut)
    out[i]=Math.round(32767*data[i]*scale*gain)
  }
  return out
}
function videoArgs(mode){
 if(mode==='direct')return ['-f','h264','-framerate','30','-i','pipe:0','-an','-c:v','copy',
  '-bsf:v','setts=ts=N/(30*TB):duration=1/(30*TB)']
 const encoders={
  x264:['libx264','-threads','4','-preset','veryfast','-crf','16'],
  nvenc:['h264_nvenc','-preset','p4','-rc','vbr','-cq','17','-b:v','10M','-maxrate','20M','-bufsize','20M'],
  videotoolbox:['h264_videotoolbox','-allow_sw','0','-b:v','10M']
 }
 if(!Object.hasOwn(encoders,mode))throw Error('未知视频编码器')
 return ['-f','image2pipe','-framerate','30','-c:v','mjpeg','-i','pipe:0','-an','-vf','scale=out_color_matrix=bt709:out_range=tv,format=yuv420p',
  '-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709','-c:v',...encoders[mode]]
}
class ExportJob {
  constructor(out){this.out=out;this.dir=path.join(path.dirname(out),'.26playlist-'+randomUUID());this.count=0;this.total=0}
  async init(){await fs.mkdir(this.dir);return this}
  assert(){if(this.aborted)throw Error('导出已取消')}
  async start(samples,mode='x264'){
    this.assert()
    if(this.encoder||!(samples instanceof Int16Array)||!samples.length||samples.length%9600||samples.length>(60+Timeline.intro+Timeline.outro)*96000)throw Error('无效的音频片段')
    await fs.appendFile(path.join(this.dir,'sound.raw'),Buffer.from(samples.buffer,samples.byteOffset,samples.byteLength))
    this.assert()
    this.expected=samples.length/3200
    this.beginVideo(mode)
  }
  beginVideo(mode){
    this.assert()
    this.frames=0
    this.encoder=launch('ffmpeg',['-y',...videoArgs(mode),'-video_track_timescale','30000',path.join(this.dir,this.count+'.mp4')],'pipe')
  }
  async retry(mode){
    this.assert()
    // Retry only the current clip. Its PCM is already in the soundtrack.
    const previous=this.encoder
    previous.child.kill('SIGKILL')
    await previous.done.catch(()=>{})
    this.beginVideo(mode)
  }
  async frame(bytes,count=1){
    this.assert()
    if(!Number.isSafeInteger(count)||count<1||this.frames+count>this.expected)throw Error('视频帧数异常')
    const {child,done}=this.encoder
    if(child.stdin.destroyed){await done;throw Error('编码管道已关闭')}
    if(!child.stdin.write(Buffer.from(bytes)))await Promise.race([once(child.stdin,'drain'),done])
    this.frames+=count
  }
  async end(){
    this.assert()
    this.encoder.child.stdin.end();await this.encoder.done
    if(this.expected!==this.frames)throw Error('渲染帧数不完整')
    this.total+=this.frames;this.count++;this.encoder=null
  }
  async finish(){
    this.assert()
    const file=path.join(this.dir,'result.mp4'),list=path.join(this.dir,'parts.txt')
    await fs.writeFile(list,Array.from({length:this.count},(_,i)=>'file '+i+'.mp4').join('\n'))
    this.encoder=launch('ffmpeg',['-nostdin','-f','concat','-safe','1','-i',list,'-f','s16le','-ar','48000','-ac','2','-i',path.join(this.dir,'sound.raw'),'-map','0:v:0','-map','1:a:0','-c:v','copy','-c:a','aac','-b:a','256k','-movflags','+faststart',file])
    await this.encoder.done;this.assert()
    const info=await probe(file),v=info.streams.find(x=>x.codec_name==='h264'),a=info.streams.find(x=>x.codec_name==='aac')
    if(Number(v?.nb_frames)!==this.total||v?.width!==1920||v?.height!==1080||v.r_frame_rate!=='30/1'||
      !(Math.abs(Number(v.duration)-this.total/30)<.001)||!(Math.abs(Number(a?.duration)-this.total/30)<=.06))
      throw Error('成片帧率、时长或音轨校验未通过，未替换原文件')
    this.assert();await fs.rename(file,this.out);await this.clean()
    return this.out
  }
  async clean(){
    this.aborted=true
    if(this.encoder){this.encoder.child.kill('SIGKILL');await this.encoder.done.catch(()=>{})}
    await fs.rm(this.dir,{recursive:true,force:true})
  }
}
module.exports={audioExtensions,webCover,metadata,localDetails,readLyrics,validate,inspect,cover,clip,waveform,demos,probe,resolve,ExportJob}
