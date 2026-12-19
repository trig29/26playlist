'use strict'
const PlaylistOrder=(()=>{
 const clean=s=>s.normalize('NFKC').trim().toLowerCase().replace(/[’‘]/g,"'").replace(/[‐‑–—]/g,'-').replace(/\s+/g,' ')
 const key=s=>clean(s).replace(/\s/g,'')
 function artists(value){
  return clean(value).split(/\s*[\/;,、]\s*| (?:feat\.?|ft\.?|&|x) /).filter(Boolean).map(name=>{
   const names=new Set([key(name)])
   const alias=name.match(/^(.+?)\s*\(([^()]+)\)$/)
   if(alias){names.add(key(alias[1]));names.add(key(alias[2]))}
   const bilingual=name.match(/^([\p{Script=Katakana}\p{Script=Hiragana}ー]+)\s+(\p{Script=Han}+)$/u)
   if(bilingual){names.add(bilingual[1]);names.add(bilingual[2])}
   return names
  })
 }
 const overlaps=(a,b)=>[...a].some(name=>b.has(name))
 function score(a,b){
  if(a.artist===b.artist)return 3
  if(!a.names.length||!b.names.length)return 0
  if(a.names.length===b.names.length&&a.names.every(n=>b.names.some(m=>overlaps(n,m)))&&
     b.names.every(n=>a.names.some(m=>overlaps(n,m))))return 2
  // Some audio tags only store the lead artist. Never compare by title alone.
  return (a.names.length===1||b.names.length===1)&&overlaps(a.names[0],b.names[0])?1:0
 }
 function parse(line){
  const match=clean(line).match(/^(.+?) - (.+)$/)
  return match&&{artist:match[1],title:match[2]}
 }
 function plan(tracks,text){
  const pool=new Map(),credits=[],matches=[],skipped=[]
  tracks.forEach((track,index)=>{
   const {artist,title}=!track.artist.trim()?parse(track.title)||track:track
   if(!artist.trim()||!title.trim())return
   const id=key(title)
   if(!pool.has(id))pool.set(id,new Map())
   const group=pool.get(id),name=key(artist)
   if(!group.has(name))group.set(name,{artist:name,names:artists(artist),indices:[],entries:[]})
   credits[index]=group.get(name)
   credits[index].indices.push(index)
  })
  text.split(/\r\n?|\n/).forEach((raw,i)=>{
   const line=raw.trim()
   if(!line)return
   const entry={line,number:i+1},song=parse(line)
   if(!song){skipped.push({...entry,reason:'格式不符'});return}
   const group=pool.get(key(song.title))
   if(!group){skipped.push({...entry,reason:'未找到'});return}
   const q={artist:key(song.artist),names:artists(song.artist)}
   let best=0,match=null
   for(const item of group.values()){
    const rank=score(q,item)
    if(rank>best){best=rank;match=item}
    else if(rank===best)match=null
   }
   if(!best)skipped.push({...entry,reason:'未找到'})
   else if(!match)skipped.push({...entry,reason:'匹配不唯一'})
   else match.entries.push({...entry,best})
  })
  for(const group of pool.values())for(const {indices,entries} of group.values()){
   // Prefer complete credits when there are more lines than copies, then
   // assign identical recordings in playlist order so reapplying is stable.
   if(entries.length>indices.length){
    entries.sort((a,b)=>b.best-a.best)
    for(const {line,number} of entries.splice(indices.length))skipped.push({line,number,reason:'重复条目'})
    entries.sort((a,b)=>a.number-b.number)
   }
   entries.forEach(({number,best},i)=>{
    matches.push({number,index:indices[i],partial:best===1})
   })
  }
  matches.sort((a,b)=>a.number-b.number)
  skipped.sort((a,b)=>a.number-b.number)
  // A surplus copy can precede a matched copy after sorting. If the list
  // already contains the requested sequence, keep those positions intact.
  const existing=[]
  for(let i=0;i<tracks.length&&existing.length<matches.length;i++){
   if(credits[i]===credits[matches[existing.length].index])existing.push(i)
  }
  if(existing.length===matches.length)matches.forEach((m,i)=>m.index=existing[i])
  return arrange(tracks.length,matches,skipped)
 }
 function arrange(length,matches,skipped){
  const used=new Set(matches.map(m=>m.index))
  const order=Array.from({length},(_,i)=>i)
  let next=0
  for(let i=0;i<length;i++)if(used.has(i))order[i]=matches[next++].index
  return {order,matches,skipped,moved:order.filter((from,to)=>from!==to).length}
 }
 // Manual selections refer to original playlist positions, even for copies
 // with identical credits. Keep the initial automatic matches fixed.
 function pair(base,choices){
  const matches=base.matches.slice(),used=new Set(matches.map(m=>m.index))
  const skipped=base.skipped.filter(({number})=>{
   if(!choices.has(number))return true
   const index=choices.get(number)
   if(!Number.isInteger(index)||index<0||index>=base.order.length||used.has(index))throw Error('请选择尚未配对的曲目')
   used.add(index)
   matches.push({number,index,manual:true})
   return false
  })
  matches.sort((a,b)=>a.number-b.number)
  return arrange(base.order.length,matches,skipped)
 }
 function candidates(tracks,matches,item,query=''){
  const used=new Set(matches.filter(m=>m.number!==item.number).map(m=>m.index))
  const terms=clean(query).split(' ').filter(Boolean)
  const name=parse(item.line),title=key(name?.title||item.line),artist=key(name?.artist||'')
  const rows=[]
  tracks.forEach((s,index)=>{
   if(used.has(index))return
   const file=s.file?.split(/[\\/]/).pop()||''
   const haystack=key([s.title,s.artist,s.album,file].join(' '))
   if(!terms.every(t=>haystack.includes(t)))return
   const exact=key(s.title)===title
   const rank=(exact?4:haystack.includes(title)?2:0)+(artist&&haystack.includes(artist)?1:0)
   rows.push({index,rank})
  })
  return rows.sort((a,b)=>b.rank-a.rank).map(r=>r.index)
 }
 async function read(file){
  if(!/\.txt$/i.test(file.name))throw Error('请选择 TXT 歌单文件。')
  if(file.size>2*1024*1024)throw Error('TXT 文件不能超过 2 MB。')
  const bytes=new Uint8Array(await file.arrayBuffer())
  const encoding=bytes[0]===255&&bytes[1]===254?'utf-16le':bytes[0]===254&&bytes[1]===255?'utf-16be':'utf-8'
  try{return new TextDecoder(encoding,{fatal:true}).decode(bytes)}
  catch{
   try{return new TextDecoder('gb18030',{fatal:true}).decode(bytes)}
   catch{throw Error('无法读取 TXT，请将文件另存为 UTF-8。')}
  }
 }
 return {plan,pair,candidates,read}
})()
if(typeof module!=='undefined')module.exports=PlaylistOrder
