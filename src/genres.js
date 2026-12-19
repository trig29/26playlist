'use strict'
const Genres=(()=>{
 const separator=/[·,，、;；\r\n\t]/
 const key=value=>(value||'').normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase()
 const parts=value=>value.split(separator).map(text=>text.trim()).filter(Boolean)
 const join=items=>items.join(' · ')
 // Only an active edit replaces a token. Choosing another suggestion after
 // completion appends it, even if it shares part of the previous label.
 function suggest(tracks,track,caret=null){
  const value=track.genre||'',album=key(track.album)
  const labels=value.split(separator).map(s=>s.trim())
  const index=caret===null?-1:value.slice(0,caret).split(separator).length-1
  const query=key(labels[index])
  const used=new Set(labels.map(key)),available=new Map()
  function collect(song){
   for(const label of parts(song.genre||'')){
    const id=key(label)
    if(!used.has(id)&&!available.has(id)&&id.includes(query))available.set(id,label)
   }
  }
  if(query){
   for(const song of tracks)if(song!==track)collect(song)
  }else{
   const siblings=album?tracks.filter(s=>s!==track&&key(s.album)===album&&parts(s.genre||'').length):[]
   if(siblings.length)siblings.forEach(collect)
   else{
    const previous=tracks[tracks.indexOf(track)-1]
    if(previous)collect(previous)
   }
  }
  const options=[...available.keys()]
  if(query)options.sort((a,b)=>Number(b.startsWith(query))-Number(a.startsWith(query)))
  return options.map(id=>{
   const tags=labels.slice(),label=available.get(id)
   if(query)tags[index]=label
   else tags.push(label)
   return {label,value:join(tags.filter(Boolean))}
  })
 }
 return {suggest,format:value=>join(parts(value))}
})()
if(typeof module!=='undefined')module.exports=Genres
