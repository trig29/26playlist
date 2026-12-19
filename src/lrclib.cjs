'use strict'
const Lyrics=require('./lyrics.js')
const pkg=require('../package.json')
// A self-contained project description for private builds without a public site.
// Never infer the developer's name, email, Git remote or home directory.
const projectPage=pkg.homepage||'data:text/plain,'+encodeURIComponent(
 '26playlist | local playlist video editor for macOS and Windows | On-demand LRCLIB lyric search, preview and LRC export.')
const userAgent=pkg.name+' v'+pkg.version+' ('+projectPage+')'
const clean=s=>typeof s==='string'?s.trim().slice(0,240):''
const norm=s=>clean(s).normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'')
const usable=s=>typeof s==='string'&&s.length<=160000&&s.trim()
function rank(records,query){
 const title=norm(query.title),artist=norm(query.artist),album=norm(query.album)
 const result=[],ids=new Set()
 for(const row of records.slice(0,20)){
  if(!Number.isSafeInteger(row?.id)||row.id<=0||row.instrumental||ids.has(row.id))continue
  const name=clean(row.trackName)||clean(row.name)
  if(!name)continue
  let source='',timed=false
  if(usable(row.syncedLyrics)&&!row.syncedLyrics.split(/\r?\n/).some(line=>line.length>2048)){
   try{
    Lyrics.parse(row.syncedLyrics,'LRCLIB.lrc')
    source=row.syncedLyrics;timed=true
   }catch{}
  }
  if(!source&&usable(row.plainLyrics))source=row.plainLyrics
  if(!source)continue
  const by=clean(row.artistName),record=clean(row.albumName)
  const duration=Number.isFinite(row.duration)&&row.duration>0?row.duration:null
  const diff=duration&&Number.isFinite(query.seconds)?Math.abs(duration-query.seconds):null
  const sameTitle=!!title&&norm(name)===title,sameArtist=!!artist&&norm(by)===artist
  const sameAlbum=!!album&&norm(record)===album
  const score=(sameTitle?36:0)+(sameArtist?26:0)+(sameAlbum?14:0)+
    (diff===null?0:diff<=2?22-diff:Math.max(-20,14-diff*2))
  ids.add(row.id)
  result.push({id:row.id,title:name,artist:by,album:record,duration,source,timed,score,sameAlbum})
 }
 result.sort((a,b)=>Number(b.timed)-Number(a.timed)||b.score-a.score)
 // Reissues often carry identical files. Keep the best matching release.
 const distinct=new Set()
 return result.filter(row=>{
  const key=row.source.trim().replace(/\r/g,'')
  if(distinct.has(key))return false
  distinct.add(key);return true
 })
}
function filename(stem,timed){
 const base=clean(stem).replace(/[\\/:*?"<>|\u0000-\u001f]/g,'_').replace(/^\.+/,'').trim()||'lyrics'
 return Array.from(base).slice(0,60).join('')+(timed?'.lrc':'.txt')
}
function client(request=fetch,network){
 const cache=new Map()
 let blockedUntil=0,controller
 function cancel(){controller?.abort();controller=null}
 async function lookup(url,signal,force){
  const key=url.href,hit=cache.get(key)
  if(!force&&hit&&hit.expires>Date.now())return hit.data
  if(blockedUntil>Date.now())throw Error('请求较频繁，请在 '+Math.ceil((blockedUntil-Date.now())/1000)+' 秒后再试。')
  const response=await request(url,{headers:{'User-Agent':userAgent,Accept:'application/json'},redirect:'error',signal})
  if(response.status===429){
   const wait=Math.min(86400,Math.max(1,Number(response.headers.get('retry-after'))||60))
   blockedUntil=Date.now()+wait*1000
   throw Object.assign(Error('LRCLIB 请求过多，请在 '+wait+' 秒后再试。'),{status:429,retryAfter:wait})
  }
  if(!response.ok)throw Object.assign(Error('LRCLIB 暂时无法查询（HTTP '+response.status+'），请稍后重试。'),{status:response.status})
  const chunks=[]
  let size=0
  for await(const chunk of response.body){
   size+=chunk.length
   if(size>4*1024*1024)throw Error('LRCLIB 返回内容过大，请缩小搜索范围。')
   chunks.push(chunk)
  }
  const data=JSON.parse(Buffer.concat(chunks).toString('utf8'))
  if(!Array.isArray(data))throw Error('LRCLIB 返回格式异常，请稍后重试。')
  if(cache.size>=8)cache.delete(cache.keys().next().value)
  cache.set(key,{data,expires:Date.now()+600000})
  return data
 }
 async function search(input){
  cancel()
  const q={title:clean(input?.title),artist:clean(input?.artist),album:clean(input?.album),seconds:input?.seconds}
  if(!q.title)throw Error('请填写歌名。')
  // Search across albums. Release and original file duration are compared locally.
  const url=new URL('https://lrclib.net/api/search')
  url.searchParams.set('track_name',q.title)
  if(q.artist)url.searchParams.set('artist_name',q.artist)
  const task=controller=new AbortController()
  const signal=network?task.signal:AbortSignal.any([task.signal,AbortSignal.timeout(15000)])
  try{
   const load=s=>lookup(url,s,input.force)
   const data=await (network?network('lr',signal,load):load(signal))
   return rank(data,q)
  }catch(err){
   if(task.signal.aborted)throw Error('已取消搜索。')
   if(signal.aborted)throw Error('LRCLIB 请求超时，请稍后重试。')
   if(err instanceof TypeError)throw Error('无法连接 LRCLIB，请检查网络后重试。')
   if(err instanceof SyntaxError)throw Error('LRCLIB 返回格式异常，请稍后重试。')
   throw err
  }finally{if(controller===task)controller=null}
 }
 return {search,cancel}
}
module.exports={client,rank,filename}
