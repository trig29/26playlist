'use strict'
const {setTimeout:wait}=require('node:timers/promises')
const {webCover}=require('./media.cjs')
const {norm,plausible}=require('./lyric-match.js')
const labels={dz:'Deezer',ne:'网易云音乐',it:'iTunes'}
const text=s=>typeof s==='string'?s.trim().slice(0,240):''
const date=s=>/^\d{4}-\d\d-\d\d/.test(s)&&s.slice(0,4)!=='0000'?s.slice(0,10).replaceAll('-','.'):''
const chinaDate=ms=>Number.isSafeInteger(ms)&&ms!==0&&Math.abs(ms)<8640000000000000-28800000?date(new Date(ms+28800000).toISOString()):''
const albumKey=s=>norm(text(s).replace(/\s+-\s+(Single|EP)$/i,''))
const sameAlbum=(a,b)=>!!albumKey(a)&&albumKey(a)===albumKey(b)
function rymURL(artist,album){
 const title=text(album)
 if(!title)throw Error('请先填写专辑名，再到 RYM 搜索。')
 const url=new URL('https://rateyourmusic.com/search')
 url.searchParams.set('searchterm',[text(artist),title].filter(Boolean).join(' '))
 url.searchParams.set('searchtype','l')
 return url.href
}
function rank(rows,q){
 for(const row of rows){
  row.sameAlbum=sameAlbum(row.album,q.album)
  row.confident=plausible(q,row)&&(!norm(q.album)||row.sameAlbum)
  const delta=row.duration&&q.seconds?Math.abs(row.duration-q.seconds):null
  row.score=(row.confident?150:0)+(norm(row.title)===norm(q.title)?60:0)+
   (norm(row.artist)===norm(q.artist)?35:0)+(row.sameAlbum?40:0)+
   (delta===null?0:Math.max(-30,20-delta*3))+(row.provider==='dz'?6:row.provider==='ne'?3:0)
 }
 return rows.sort((a,b)=>b.score-a.score)
}
async function read(request,url,signal,picture=false){
 const res=await request(url,{signal,redirect:'error',headers:{Accept:picture?'image/jpeg,image/png,image/webp':'application/json'}})
 if(!res.ok)throw Error('HTTP '+res.status)
 const chunks=[],limit=picture?8*1024*1024:4*1024*1024
 let n=0
 for await(const chunk of res.body){
  n+=chunk.length
  if(n>limit)throw Error('数据过大')
  chunks.push(chunk)
 }
 const bytes=Buffer.concat(chunks)
 return picture?webCover(bytes):JSON.parse(bytes.toString('utf8'))
}
function coverURL(value,provider){
 try{
  const u=new URL(value)
  if(u.protocol!=='https:'||u.port||u.username||u.password)return null
  if(provider==='dz'&&/^(?:cdn-images|e-cdns-images)\.dzcdn\.net$/.test(u.hostname)&&u.pathname.startsWith('/images/cover/'))return u
  if(provider==='ne'&&/^p\d+\.music\.126\.net$/.test(u.hostname)){
   u.searchParams.set('param','1000y1000');return u
  }
 }catch{}
 return null
}
function client(request=fetch,disk){
 let version=0,controller,nextStore=0
 const candidates=new Map(),albums=new Map()
 function cancel(){controller?.abort();controller=null;version++;candidates.clear()}
 function activate(data,cached,force){
  const rows=data.rows.map((record,i)=>{
   const row={...record,id:version+'-'+i}
   candidates.set(row.id,{...row,force})
   const {pic,albumId,...visible}=row
   return visible
  })
  return {rows,failed:data.failed,cached}
 }
 async function search(input){
  cancel()
  const q={title:text(input?.title),artist:text(input?.artist),album:text(input?.album),seconds:Number(input?.seconds)||0}
  if(!q.title)throw Error('请填写歌名')
  const task=controller=new AbortController()
  const key=['catalog',q],hit=!input.force&&disk?.get(key)
  if(Array.isArray(hit?.rows)&&Array.isArray(hit.failed))return activate(hit,true,false)
  if(input.cacheOnly&&!input.force)throw Error('本机暂无候选。点「重新搜索」联网查询。')
  const keyword=[q.title,q.artist].filter(Boolean).join(' ')
  const get=(url,params)=>{
   const u=new URL(url);u.search=new URLSearchParams(params)
   return read(request,u,AbortSignal.any([task.signal,AbortSignal.timeout(8000)]))
  }
  const providers={
   dz:async()=>{
    const data=await get('https://api.deezer.com/search',{q:keyword,limit:12})
    return data.data.map(t=>({title:text(t.title),artist:text(t.artist?.name),album:text(t.album?.title),
     albumId:t.album?.id,duration:Number(t.duration)||null,pic:t.album?.cover_xl||t.album?.cover_big}))
   },
   ne:async()=>{
    const data=await get('https://music.163.com/api/search/get',{s:keyword,type:1,limit:12,offset:0})
    if(data.code!==200)throw Error('查询失败')
    return (data.result?.songs||[]).map(t=>({title:text(t.name),artist:(t.artists||[]).map(a=>text(a.name)).join(' / '),
     album:text(t.album?.name),albumId:t.album?.id,duration:t.duration/1000||null,date:chinaDate(t.album?.publishTime)}))
   },
   it:async()=>{
    // Use only text fields. Keep requests below the store's search rate limit.
    if(nextStore>Date.now())await wait(nextStore-Date.now(),undefined,{signal:task.signal})
    task.signal.throwIfAborted()
    nextStore=Date.now()+3100
    const data=await get('https://itunes.apple.com/search',{term:keyword,entity:'song',limit:12,
     country:/[ぁ-ヿ]/u.test(keyword)?'JP':'US'})
    return data.results.map(t=>({title:text(t.trackName),artist:text(t.artistName),album:text(t.collectionName),
     albumId:t.collectionId,duration:t.trackTimeMillis/1000||null,date:date(t.releaseDate),genre:text(t.primaryGenreName)}))
   }
  }
  const keys=Object.keys(providers)
  const groups=await Promise.allSettled(keys.map(async provider=>{
   const seen=new Set()
   return rank((await providers[provider]()).filter(row=>row.title&&Number.isSafeInteger(row.albumId)&&row.albumId>0)
    .map(row=>({date:'',genre:'',...row,provider,source:labels[provider]})),q).filter(row=>{
     if(seen.has(row.albumId))return false
     seen.add(row.albumId);return true
    }).slice(0,4)
  }))
  task.signal.throwIfAborted()
  const failed=keys.filter((_,i)=>groups[i].status==='rejected').map(k=>labels[k])
  if(failed.length===keys.length)throw Error('曲库查询失败，请检查网络或稍后重试')
  const rows=rank(groups.flatMap(r=>r.value||[]),q)
  for(const row of rows){
   row.albumKey=albumKey(row.album)
   // Borrow only genre, never artwork or dates, and only for the same release.
   const other=rows.find(x=>x.provider==='it'&&x.genre&&(!row.confident||x.confident)&&sameAlbum(x.album,row.album)&&
    norm(x.artist)===norm(row.artist)&&norm(x.title)===norm(row.title)&&Math.abs(x.duration-row.duration)<=3)
   if(other&&!row.genre){row.genre=other.genre;row.genreSource='iTunes'}
  }
  const data={rows,failed}
  disk?.set(key,data)
  return activate(data,false,!!input.force)
 }
 async function detail(id,needArt=true,cacheOnly=false){
  const row=candidates.get(id)
  if(!row||!controller)throw Error('请重新选择版本')
  const {provider,albumId}=row,task=controller,key=provider+':'+albumId
  if(provider==='it')return {date:row.date,genre:row.genre,art:'',genreSource:row.source}
  const signal=AbortSignal.any([task.signal,AbortSignal.timeout(11000)])
  if(!['dz','ne'].includes(provider)||!Number.isSafeInteger(albumId)||albumId<=0)throw Error('无效专辑')
  const diskKey=['album',key]
  const previous=albums.get(key)||disk?.get(diskKey)
  let album=!row.force&&previous
  if(cacheOnly&&(!album||(needArt&&!album.art&&!album.artChecked))){
   return {date:album?.date||row.date,genre:album?.genre||row.genre,art:'',genreSource:album?.genre?row.source:row.genreSource,pending:true}
  }
  row.force=false
  if(!album){
   try{
    const url=provider==='dz'?'https://api.deezer.com/album/':'https://music.163.com/api/album/'
    const r=await read(request,new URL(url+albumId),signal)
    const a=provider==='dz'?r:r.album
    if(a?.id!==albumId)throw Error('专辑不一致')
    album=provider==='dz'?{date:date(a.release_date),genre:text(a.genres?.data?.[0]?.name),pic:a.cover_xl||a.cover_big||row.pic}:
     {date:chinaDate(a.publishTime),pic:a.picUrl}
    if(albums.size>=16)albums.delete(albums.keys().next().value)
    albums.set(key,album)
   }catch{album=previous||{pic:row.pic}}
  }
  task.signal.throwIfAborted()
  const u=coverURL(album.pic,provider)
  if(needArt&&u&&!album.art&&!album.artChecked){
   try{album.art=await read(request,u,signal,true)}catch{album.art=previous?.art}
  }
  task.signal.throwIfAborted()
  if(needArt)album.artChecked=true
  if(!cacheOnly)disk?.set(diskKey,album)
  return {date:album.date||row.date,genre:album.genre||row.genre,genreSource:album.genre?row.source:row.genreSource,
   art:needArt&&album.art||''}
 }
 return {search,detail,cancel}
}
module.exports={client,rank,coverURL,rymURL}
