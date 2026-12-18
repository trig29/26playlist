'use strict'
const LyricMatch=(()=>{
 const L=typeof module==='undefined'?Lyrics:require('./lyrics.js')
 const providers={ne:'网易云音乐',qq:'QQ 音乐',kg:'酷狗音乐',lr:'LRCLIB'}
 const filename=row=>providers[row.provider]+' #'+row.id.split(':')[1]+' · '+row.title+'.lrc'
 const parse=row=>L.parse(row.source,filename(row))
 const norm=str=>(str||'').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'')
 const credits=str=>(str||'').split(/\s+(?:feat\.?|ft\.?|with|x)\s+|\s*[、&,，;；/]\s*/i).map(norm).filter(Boolean)
 function plausible(song,row){
  // Don't let a translation bonus turn a different recording into an automatic pick.
  if(!norm(song.title)||norm(song.title)!==norm(row.title))return false
  const diff=row.duration?Math.abs(song.seconds-row.duration):Infinity
  if(!norm(song.artist))return diff<=2
  const exact=norm(song.artist)===norm(row.artist)
  if(exact)return !row.duration||diff<=5
  const local=credits(song.artist),online=credits(row.artist)
  return diff<=2&&local.length>0&&online.length>0&&
   (local.every(n=>online.includes(n))||online.every(n=>local.includes(n)))
 }
 function choose(song,rows,bodyStart){
  let best=null,rank=-1
  for(const row of rows){
   if(!row.timed||!plausible(song,row))continue
   let lyrics
   try{lyrics=parse(row)}catch{continue}
   const clip=L.clip({start:bodyStart,duration:song.duration,lyrics})
   // Preserve the providers' ranking within each tier. Prefer a translation
   // in the actual video segment to one found only elsewhere in the song.
   const priority=(clip?2:0)+(clip&&L.chineseLines(clip)?2:L.chineseLines(lyrics)?1:0)
   if(priority>rank){best=lyrics;rank=priority}
   if(rank===4)break
  }
  const state=best?'matched':!rows.length?'empty':rows.some(r=>r.timed)?'uncertain':'plain'
  return {state,lyrics:best}
 }
 async function match(s,{signal,search,bodyStart}){
  if(signal.aborted||s.lyrics)return
  const {title,artist,album,seconds}=s
  let result={state:'untitled'},failed=[]
  if(title.trim()){
   try{
    const response=await search({title,artist,album,seconds})
    if(signal.aborted)return
    failed=response.failed
    result=choose(s,response.rows,bodyStart(s))
   }catch{result={state:'error'}}
  }
  if(signal.aborted)return
  if(!s.lyrics){
   if(result.lyrics)s.lyrics=result.lyrics
   s.lyricReview={state:result.state,checked:false,failed}
   return true
  }
 }
 async function run(tracks,{signal,search,bodyStart,progress,save,delay=400}){
  const targets=tracks.filter(s=>!s.lyrics)
  for(const [i,s] of targets.entries()){
   if(signal.aborted)break
   if(s.lyrics)continue
   progress(s,i)
   if(await match(s,{signal,search,bodyStart}))save(s,i)
   if(i+1<targets.length&&delay)await new Promise(resolve=>setTimeout(resolve,delay))
  }
 }
 return {providers,filename,parse,choose,match,run,plausible,norm}
})()
if(typeof module!=='undefined')module.exports=LyricMatch
