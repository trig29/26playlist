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
function bin(name) {
  return [path.join(root,'tools',name),path.join(homedir(),'.local/bin',name),'/opt/homebrew/bin/'+name].find(existsSync) || name
}
function resolve(p) {
  if (/^demo:[0-3]$/.test(p)) return path.join(resources, 'demo'+p.at(-1)+'.wav')
  if (!path.isAbsolute(p) || !/\.(mp3|m4a|flac|wav|aac|ogg|aiff?|opus|alac|caf|wma)$/i.test(p)) throw Error('请选择本机音频文件')
  return path.normalize(p)
}
function launch(name,args,stdin='ignore') {
  const child=spawn(bin(name),['-hide_banner','-loglevel','error',...args],{stdio:[stdin,'pipe','pipe']})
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
async function extract(p){
  const bytes=await ff(['-i',p,'-map','0:v:0','-frames:v','1','-vf','scale=1000:1000:force_original_aspect_ratio=decrease','-q:v','2','-c:v','mjpeg','-f','image2pipe','pipe:1'])
  if(!bytes.length)throw Error('无法读取封面')
  return 'data:image/jpeg;base64,'+bytes.toString('base64')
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
async function inspect(p){
  const file=resolve(p),info=await probe(file),audio=info.streams.find(x=>x.codec_type==='audio')
  const seconds=Number(audio?.duration||info.format.duration)
  if(!audio||!Number.isFinite(seconds)||seconds<15)throw Error('没有可用的音频或时长不足 15 秒')
  const tags=Object.fromEntries(Object.entries({...info.format.tags,...audio.tags}).map(([k,v])=>[k.toLowerCase(),String(v)]))
  let title=tags.title?.trim(),artist=tags.artist?.trim()||tags.album_artist?.trim()||''
  const stem=path.parse(file).name
  // Only infer an artist from an untagged, explicitly delimited filename.
  if(!title&&!artist){
    const pair=stem.replace(/^\d{1,3}\s*[-.]\s+/,'').match(/^(.+?)\s+[-–—]\s+(.+)$/)
    if(pair&&!/^\d+$/.test(pair[1])){artist=pair[1].trim();title=pair[2].trim()}
  }
  const art=info.streams.some(x=>x.disposition?.attached_pic)?await extract(file).catch(()=>''):''
  return {id:randomUUID(),file:p,seconds,lyrics:await sidecar(file),title:title||stem,artist,album:tags.album||'',date:tags.date||tags.year||'',genre:tags.genre||'',art,note:'',start:0,duration:Math.min(20,Timeline.floorStep(seconds)),enabled:true}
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
  // Decode one continuous stream, with no gain change at either logo cue.
  const fadeIn=(head?1.6:.4)*96000,fadeOut=(tail?Timeline.hold:.4)*96000
  const end=Math.min(data.length,out.length)
  for(let i=0;i<end;i++){
    const gain=Math.min(1,i/fadeIn,(end-1-i)/fadeOut)
    out[i]=Math.round(32767*data[i]*scale*gain)
  }
  return out
}
class ExportJob {
  constructor(out){this.out=out;this.dir=path.join(path.dirname(out),'.26playlist-'+randomUUID());this.count=0;this.total=0}
  async init(){await fs.mkdir(this.dir);return this}
  assert(){if(this.aborted)throw Error('导出已取消')}
  async start(samples){
    this.assert()
    if(this.encoder||!(samples instanceof Int16Array)||!samples.length||samples.length%9600||samples.length>(60+Timeline.intro+Timeline.outro)*96000)throw Error('无效的音频片段')
    await fs.appendFile(path.join(this.dir,'sound.raw'),Buffer.from(samples.buffer,samples.byteOffset,samples.byteLength))
    this.assert()
    this.expected=samples.length/3200;this.frames=0
    this.encoder=launch('ffmpeg',['-f','image2pipe','-framerate','30','-c:v','mjpeg','-i','pipe:0','-an','-vf','scale=out_color_matrix=bt709:out_range=tv,format=yuv420p','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709','-c:v','libx264','-threads','4','-preset','veryfast','-crf','16','-video_track_timescale','30000',path.join(this.dir,this.count+'.mp4')],'pipe')
  }
  async frame(bytes){
    this.assert()
    const {child,done}=this.encoder
    if(child.stdin.destroyed){await done;throw Error('编码管道已关闭')}
    if(!child.stdin.write(Buffer.from(bytes)))await Promise.race([once(child.stdin,'drain'),done])
    this.frames++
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
    if(Number(v?.nb_frames)!==this.total||v?.width!==1920||v?.height!==1080||!a||Math.abs(+a.duration-this.total/30)>.06)throw Error('成片校验未通过，未替换原文件')
    this.assert();await fs.rename(file,this.out);await this.clean()
    return this.out
  }
  async clean(){
    this.aborted=true
    if(this.encoder){this.encoder.child.kill('SIGKILL');await this.encoder.done.catch(()=>{})}
    await fs.rm(this.dir,{recursive:true,force:true})
  }
}
module.exports={readLyrics,validate,inspect,cover,clip,waveform,demos,probe,resolve,ExportJob}
