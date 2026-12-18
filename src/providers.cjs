'use strict'
const {inflateSync}=require('node:zlib')
const Lyrics=require('./lyrics.js')
const LRCLIB=require('./lrclib.cjs')
const labels={ne:'网易云音乐',qq:'QQ 音乐',kg:'酷狗音乐',lr:'LRCLIB'}
const text=value=>typeof value==='string'?value.trim().slice(0,240):''
const normal=s=>text(s).normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'')
const valid=s=>typeof s==='string'&&s.length>0&&s.length<160000&&!s.split(/\r?\n/).some(line=>line.length>2048)
function scoreTrack(row,q){
 const title=normal(q.title),artist=normal(q.artist),album=normal(q.album)
 const name=normal(row.title),by=normal(row.artist)
 const exact=!!title&&name===title
 const sameArtist=!!artist&&by===artist
 const sameAlbum=!!album&&normal(row.album)===album
 const nearArtist=artist&&by&&(by.includes(artist)||artist.includes(by))
 const diff=row.duration&&q.seconds?Math.abs(row.duration-q.seconds):null
 const score=(exact?42:title&&name&&(name.includes(title)||title.includes(name))?24:0)+
   (sameArtist?30:nearArtist?20:0)+(sameAlbum?14:0)+
   (diff==null?0:diff<=2?22-diff:Math.max(-25,16-diff*2))
 return {...row,score,sameAlbum}
}
function rank(rows,q){
 return rows.map(row=>scoreTrack(row,q)).sort((a,b)=>b.score-a.score)
}
function coverage(row){
 // A few translated credits should not outrank a full translation.
 return row.zh?20+16*row.zh/Math.max(row.zh,row.lines||row.zh):0
}
function merge(groups,q){
 return rank(groups.flat(),q).sort((a,b)=>Number(b.timed)-Number(a.timed)||
  (b.score+coverage(b))-(a.score+coverage(a))||b.zh-a.zh)
}
function candidate(provider,row,original,translation){
 if(!valid(original))return null
 const l=Lyrics.pair(original,valid(translation)?translation:'')
 if(l.cues.length>4000||l.cues.every(c=>!c.main||/^(纯音乐，请欣赏|纯音乐，请欣赏纯音乐|此歌曲为没有填词的纯音乐)$/.test(c.main)))return null
 const {id,title,artist,album,duration}=row
 return {provider,id:provider+':'+id,title,artist,album,duration,source:Lyrics.serialize(l),timed:true,zh:Lyrics.chineseLines(l),lines:l.cues.filter(c=>c.main).length}
}
function decodeQQ(value){
 if(!value||typeof value!=='string')return ''
 const s=value.includes('[')?value:Buffer.from(value,'base64').toString('utf8')
 return s.replace(/&#(x[\da-f]+|\d+);/gi,(_,n)=>{
  const code=n[0].toLowerCase()==='x'?parseInt(n.slice(1),16):Number(n)
  return code<=0x10ffff?String.fromCodePoint(code):''
 }).replaceAll('&lt;','<').replaceAll('&gt;','>').replaceAll('&quot;','"').replaceAll('&apos;',"'").replaceAll('&amp;','&')
}
function parseKrc(content){
 const bytes=Buffer.from(content,'base64')
 if(bytes.toString('ascii',0,4)!=='krc1')return bytes.toString('utf8')
 // KRC1 uses a repeating 16-byte format mask on a zlib stream.
 const mask=Buffer.from('404761775e3274475136312dced26e69','hex')
 const compressed=bytes.subarray(4)
 for(let n=0;n<compressed.length;n++)compressed[n]^=mask[n%16]
 const raw=inflateSync(compressed,{maxOutputLength:1024*1024}).toString('utf8')
 const layer=raw.match(/\[language:([A-Za-z0-9+/=]+)\]/)?.[1]
 let translations=[]
 if(layer){
  try{
   const data=JSON.parse(Buffer.from(layer,'base64').toString('utf8'))
   const lines=data.content?.find(v=>Number(v.type)===1)?.lyricContent
   if(Array.isArray(lines))translations=lines
  }catch{} // Damaged secondary layers shouldn't discard the original.
 }
 const rows=[]
 let index=0
 for(const line of raw.split(/\r?\n/)){
  const m=line.match(/^\[(\d+),\d+\](.*)$/)
  if(!m)continue
  const stamp='['+Lyrics.timestamp(+m[1])+']'
  const main=m[2].replace(/<\d+,\d+,\d+>/g,'').trim()
  const words=translations[index++]
  const sub=Array.isArray(words)?words.join('').trim():''
  rows.push(stamp+main)
  if(sub&&main)rows.push(stamp+sub)
 }
 return rows.join('\n')
}
const artists=a=>Array.isArray(a)?a.map(x=>text(x.name)).filter(Boolean).join(' / '):''
async function collect(items,load){
 const results=await Promise.allSettled(items.map(load))
 const found=results.flatMap(v=>v.status==='fulfilled'&&v.value?[v.value]:[])
 if(!found.length&&results.length&&results.every(v=>v.status==='rejected'))throw results[0].reason
 return found
}
async function netease(q,get){
 const result=await get('https://music.163.com/api/search/get',{s:q.keyword,type:1,limit:8,offset:0})
 if(result.code!==200||typeof result.result!=='object')throw Error('搜索服务不可用')
 const songs=(result.result?.songs||[]).map(s=>({id:s.id,title:text(s.name),artist:artists(s.artists||s.ar),
  album:text((s.album||s.al)?.name),duration:(s.duration||s.dt)/1000||null}))
 return collect(rank(songs,q).slice(0,2),async song=>{
  const data=await get('https://music.163.com/api/song/lyric',{id:song.id,lv:-1,tv:-1,rv:-1})
  if(data.code!==200)throw Error('歌词暂不可用')
  return candidate('ne',song,data.lrc?.lyric,data.tlyric?.lyric)
 })
}
async function qqmusic(q,get){
 async function call(module,method,param){
  const data=JSON.stringify({req:{module,method,param}})
  const r=await get('https://u.y.qq.com/cgi-bin/musicu.fcg',{data})
  if(r.req?.code!==0||!r.req.data)throw Error('查询暂不可用')
  return r.req.data
 }
 const data=await call('music.search.SearchCgiService','DoSearchForQQMusicDesktop',
  {query:q.keyword,search_type:0,num_per_page:5,page_num:1,highlight:0})
 const songs=(data.body?.song?.list||[]).map(s=>({id:s.id,title:text(s.title||s.name),
  artist:artists(s.singer),album:text(s.album?.name),duration:Number(s.interval)||null}))
 return collect(rank(songs,q).slice(0,2),async song=>{
  const r=await call('music.musichallSong.PlayLyricInfo','GetPlayLyricInfo',
   {songID:song.id,crypt:0,qrc:0,trans:1,roma:0,type:0})
  return candidate('qq',song,decodeQQ(r.lyric),decodeQQ(r.trans))
 })
}
async function kugou(q,get){
 const data=await get('https://mobiles.kugou.com/api/v3/search/song',{keyword:q.keyword,pagesize:8,page:1})
 if(data.status!==1)throw Error('搜索服务不可用')
 const songs=(data.data?.info||[]).map(s=>({id:s.album_audio_id,hash:s.hash,title:text(s.songname),
  artist:text(s.singername),album:text(s.album_name),duration:Number(s.duration)||null}))
 const [song]=rank(songs,q)
 if(!song)return []
 const r=await get('https://lyrics.kugou.com/search',{ver:1,client:'pc',duration:Math.round(song.duration*1000),
  hash:song.hash,keyword:song.artist+' - '+song.title,lrctxt:1,man:'yes',album_audio_id:song.id})
 if(r.status!==200)throw Error('歌词索引暂不可用')
 const hits=(r.candidates||[]).filter(h=>h.id&&h.accesskey)
 hits.sort((a,b)=>Number(!!b.transname)-Number(!!a.transname))
 return collect(hits.slice(0,2),async hit=>{
  const load=async fmt=>{
   const file=await get('https://lyrics.kugou.com/download',{ver:1,client:'pc',id:hit.id,accesskey:hit.accesskey,fmt,charset:'utf8'})
   if(!file.content)throw Error('歌词暂不可用')
   return parseKrc(file.content)
  }
  const info={...song,id:hit.id,duration:hit.duration/1000||song.duration}
  try{
   const record=candidate('kg',info,await load('krc'))
   if(record)return record
  }catch(e){if(e.name!=='Error'&&e.code!=='Z_DATA_ERROR')throw e}
  return candidate('kg',info,await load('lrc'))
 })
}
function client(request=fetch,disk){
 const lr=LRCLIB.client(request),cache=new Map(),cooldown=new Map()
 const providers={ne:netease,qq:qqmusic,kg:kugou,lr:async q=>(await lr.search(q)).map(row=>{
  const lyric=row.timed?Lyrics.parse(row.source,'LRCLIB'):null
  return {...row,id:'lr:'+row.id,provider:'lr',zh:lyric?Lyrics.chineseLines(lyric):0,
   lines:lyric?.cues.filter(c=>c.main).length||0}
 })}
 let controller
 function cancel(){controller?.abort();controller=null;lr.cancel()}
 async function search(input){
  cancel()
  const q={title:text(input?.title),artist:text(input?.artist),album:text(input?.album),seconds:input?.seconds}
  if(!q.title)throw Error('请填写歌名。')
  q.keyword=[q.title,q.artist].filter(Boolean).join(' ')
  const selected=input.provider||'all'
  if(selected!=='all'&&!Object.hasOwn(providers,selected))throw Error('无效的歌词来源')
  const key=JSON.stringify([selected,q])
  const diskKey=['lyrics',selected,q]
  if(!input.force){
   const hit=cache.get(key)
   let data=hit?.expires>Date.now()?hit.data:disk?.get(diskKey)
   if(!data&&selected!=='all'){
    const all=disk?.get(['lyrics','all',q])
    if(Array.isArray(all?.rows)&&Array.isArray(all.failed)&&!all.failed.includes(labels[selected]))data={rows:all.rows.filter(r=>r.provider===selected),failed:[]}
   }
   if(Array.isArray(data?.rows)&&Array.isArray(data.failed))return {...data,cached:true}
   if(input.cacheOnly)throw Error('本机暂无这首歌的候选。点「重新搜索」联网查询。')
  }
  const task=controller=new AbortController()
  const signal=AbortSignal.any([task.signal,AbortSignal.timeout(12500)])
  const names=selected==='all'?Object.keys(providers):[selected]
  const all=await Promise.allSettled(names.map(async name=>{
   async function get(base,params){
    if(cooldown.get(name)>Date.now())throw Error('请求频繁，请稍后重试')
    const url=new URL(base);url.search=new URLSearchParams(params)
    const res=await request(url,{signal,redirect:'error',headers:{Accept:'application/json'}})
    if(res.status===429)cooldown.set(name,Date.now()+1000*Math.max(1,Number(res.headers.get('retry-after'))||60))
    if(!res.ok)throw Error('HTTP '+res.status)
    const bytes=[]
    let size=0
    for await(const chunk of res.body){
     size+=chunk.length
     if(size>4*1024*1024)throw Error('返回内容过大')
     bytes.push(chunk)
    }
    return JSON.parse(Buffer.concat(bytes).toString('utf8'))
   }
   const rows=await providers[name]({...q,force:!!input.force},get)
   const seen=new Set()
   return rows.filter(r=>{
    if(seen.has(r.source))return false
    seen.add(r.source);return true
   })
  }))
  if(task.signal.aborted)throw Error('已取消搜索。')
  controller=null
  const failed=names.filter((_,i)=>all[i].status==='rejected').map(k=>labels[k])
  if(failed.length===names.length)throw Error(failed.join('、')+' 查询失败，请检查网络或稍后再试。')
  const rows=merge(all.map(v=>v.value||[]),q)
  const data={rows,failed}
  disk?.set(diskKey,data)
  if(selected==='all'){
   for(const name of names){
    if(failed.includes(labels[name]))continue
    cache.delete(JSON.stringify([name,q]))
    disk?.set(['lyrics',name,q],{rows:rows.filter(r=>r.provider===name),failed:[]})
   }
  }else if(disk){
   // Refreshing a single source must also update the combined results.
   const old=disk.get(['lyrics','all',q])
   if(Array.isArray(old?.rows)&&Array.isArray(old.failed)){
    const rest=old.rows.filter(r=>r.provider!==selected)
    disk.set(['lyrics','all',q],{rows:merge([rest,rows],q),failed:old.failed.filter(label=>label!==labels[selected])})
    cache.delete(JSON.stringify(['all',q]))
   }
  }
  if(cache.size>=8)cache.delete(cache.keys().next().value)
  cache.set(key,{data,expires:Date.now()+(failed.length?15000:600000)})
  return data
 }
 return {search,cancel}
}
module.exports={client,parseKrc,decodeQQ,merge,labels}
