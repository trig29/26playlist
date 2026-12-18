'use strict'

// Times are integer milliseconds on the original recording. One timestamp can
// carry multiple lines, even when the translation is in a separate LRC stanza.
const Lyrics=(()=>{
 function parse(source,name){
  const groups=new Map()
  const offset=Number(source.match(/^\s*\[offset\s*:\s*([+-]?\d+)\s*\]/im)?.[1]||0)
  let times=[],expanded=0
  for(const raw of source.split(/\r\n?|\n/)){
   let line=raw.trim()
   if(!line||/^\[[a-z][\w-]*\s*:/i.test(line)){times=[];continue}
   const stamps=[]
   let match
   while((match=line.match(/^\[(\d{1,4}):([0-5]?\d)(?:[.:](\d{1,3}))?\]\s*/))){
    stamps.push((Number(match[1])*60+Number(match[2]))*1000+Number((match[3]||'').padEnd(3,'0'))-offset)
    line=line.slice(match[0].length)
   }
   if(stamps.length)times=stamps
   else if(line.startsWith('['))continue
   const rows=line.replace(/<\d+:\d{1,2}(?:[.:]\d{1,3})?>/g,'')
    .split(/\s*\/\/\s*|\s+[|/]\s+|\\n/).map(x=>x.trim()).filter(Boolean)
   expanded+=times.length*(line.length+1)
   if(expanded>4*1024*1024)throw Error('歌词重复段落过长')
   for(const ms of times){
    if(!groups.has(ms))groups.set(ms,[])
    const group=groups.get(ms)
    for(const row of rows)if(!group.includes(row))group.push(row)
   }
   if(!stamps.length)times=[]
  }
  const cues=Array.from(groups,([ms,rows])=>({ms,main:rows[0]||'',sub:rows.slice(1).join(' · ')})).sort((a,b)=>a.ms-b.ms)
  if(!cues.some(c=>c.main))throw Error('未找到带时间戳的歌词，请选择含 [分:秒.毫秒] 的 LRC 文件。')
  const lyric={name,cues,delay:0,hidden:false}
  validate(lyric)
  return lyric
 }
 function validate(l){
  if(!l||typeof l.name!=='string'||!Array.isArray(l.cues)||typeof l.hidden!=='boolean'||!Number.isSafeInteger(l.delay)||
     !l.cues.every((c,i)=>Number.isSafeInteger(c?.ms)&&(!i||c.ms>l.cues[i-1].ms)&&typeof c.main==='string'&&typeof c.sub==='string'))
   throw Error('歌词数据或时间戳无效')
 }
 function at(cues,ms){
  let lo=0,hi=cues.length
  while(lo<hi){
   const mid=(lo+hi)>>1
   if(cues[mid].ms<=ms)lo=mid+1
   else hi=mid
  }
  return lo-1
 }
 function clip(track){
  const l=track.lyrics
  if(!l||l.hidden)return null
  const origin=Math.round(track.start*1000)-l.delay
  const first=Math.max(0,at(l.cues,origin))
  const last=at(l.cues,origin+track.duration*1000-1)
  const cues=l.cues.slice(first,last+1).map(c=>({...c,ms:c.ms-origin}))
  if(!cues.some(c=>c.main))return null
  return {cues,bilingual:l.cues.some(c=>c.sub)}
 }
 function timestamp(ms){
  const pad=n=>String(n).padStart(2,'0')
  return pad(Math.floor(ms/60000))+':'+pad(Math.floor(ms/1000)%60)+'.'+String(ms%1000).padStart(3,'0')
 }
 // A shared offset keeps even a negative first cue lossless. Editor playback
 // delay stays a project setting, independent of the original time codes.
 function serialize(lyric){
  validate(lyric)
  const offset=Math.max(0,-(lyric.cues[0]?.ms||0))
  const rows=offset?['[offset:'+offset+']']:[]
  for(const {ms,main,sub} of lyric.cues){
   const stamp='['+timestamp(ms+offset)+']'
   rows.push(stamp+main)
   if(main&&sub)rows.push(stamp+sub)
  }
  return rows.join('\n')+'\n'
 }
 function chineseLines(lyric){
  return lyric.cues.filter(c=>c.main&&c.sub&&c.main!==c.sub&&/\p{Script=Han}/u.test(c.sub)&&
    !/[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(c.sub)).length
 }
 // Exact timestamps win before nearby matches. Never pair by row index:
 // translation tracks often omit instrumental breaks and repeated lines.
 function pair(original,translation){
  const base=parse(original,'lyrics.lrc')
  if(!translation)return base
  let translated
  try{translated=parse(translation,'translation.lrc').cues}catch{return base}
  const occupied=new Set(),pending=[]
  for(const line of translated){
   if(!line.main)continue
   const i=at(base.cues,line.ms)
   if(base.cues[i]?.ms===line.ms){
    occupied.add(i)
    if(base.cues[i].main&&base.cues[i].main!==line.main)base.cues[i].sub=line.main
   }else pending.push({i,line})
  }
  for(const {i,line} of pending){
   const j=[i,i+1].filter(n=>base.cues[n]).sort((a,b)=>Math.abs(base.cues[a].ms-line.ms)-Math.abs(base.cues[b].ms-line.ms))[0]
   const cue=base.cues[j]
   if(cue?.main&&!cue.sub&&!occupied.has(j)&&Math.abs(cue.ms-line.ms)<=350&&cue.main!==line.main){
    cue.sub=line.main;occupied.add(j)
   }
  }
  return base
 }
 return {parse,validate,clip,at,timestamp,serialize,chineseLines,pair}
})()
if(typeof module!=='undefined')module.exports=Lyrics
