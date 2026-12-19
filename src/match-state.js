'use strict'
const MatchState=(()=>{
 const parallel=4
 const fields={lyrics:'歌词',date:'日期',art:'封面'}
 const identity=s=>JSON.stringify([s.title.trim(),s.artist.trim(),s.album.trim(),s.seconds])
 const missing=s=>Object.keys(fields).filter(k=>k==='lyrics'?!s.lyrics:!s[k]?.trim())
 function state(s){
  if(s.matchReview?.key===identity(s))return s.matchReview
  // Before 0.11, checking lyrics never confirmed the artwork or other fields.
  const legacy=!s.matchReview&&!!s.lyricReview?.checked
  return {checked:legacy&&!missing(s).some(k=>k!=='lyrics'),tried:legacy?['lyrics']:[]}
 }
 function todo(s,retry=false){
  const prev=state(s)
  if(prev.checked)return []
  return missing(s).filter(k=>retry||!prev.tried.includes(k)||(k==='art'&&prev.artFailed===true))
 }
 function mark(s,checked){
  s.matchReview={...state(s),key:identity(s),checked}
  if(s.lyricReview)s.lyricReview.checked=checked
 }
 // Both searches use a private snapshot. Commit only the completed song,
 // and recheck that the user hasn't populated a field while it was loading.
 async function run(tracks,{signal,retry=false,lyrics,metadata,progress,save}){
  const queue=tracks.entries()
  async function worker(slot){
   while(!signal.aborted){
    const next=queue.next()
    if(next.done)return
    const [i,s]=next.value
    await processSong(s,i,slot)
   }
  }
  async function processSong(s,i,slot){
   const keys=todo(s,retry)
   if(!keys.length)return
   progress(s,i,keys)
   const key=identity(s),draft={...s}
   const [lyric,meta]=await Promise.allSettled([
    keys.includes('lyrics')?lyrics(draft,retry,s,slot):null,
    keys.some(k=>k!=='lyrics')?metadata(draft,retry,keys,slot):null
   ])
   if(signal.aborted||key!==identity(s))return
   const prev=state(s),left=missing(s)
   const filled=keys.filter(k=>left.includes(k)&&draft[k])
   for(const k of filled)s[k]=draft[k]
   if(keys.includes('lyrics')&&left.includes('lyrics')){
    s.lyricReview=lyric.status==='rejected'?{state:'error',failed:[],checked:false}:draft.lyricReview
   }
   s.matchReview={...prev,key,checked:false,tried:[...new Set([...prev.tried,...keys])]}
   if(keys.includes('art'))s.matchReview.artFailed=!s.art&&(meta.status==='rejected'||!!meta.value?.artFailed)
   if(meta.status==='rejected')s.matchReview.reason='资料查询失败'
   else if(meta.value){
    s.matchReview.reason=meta.value.reason
    s.matchReview.sources=meta.value.sources
   }
   save(s,i,filled)
  }
  await Promise.all(Array.from({length:Math.min(parallel,tracks.length)},(_,i)=>worker(i)))
 }
 return {parallel,fields,missing,state,todo,mark,run}
})()
if(typeof module!=='undefined')module.exports=MatchState
