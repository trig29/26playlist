'use strict'
function setupCatalog(){
 const labels={date:'发行日期',genre:'音乐风格',art:'专辑封面'},keys=Object.keys(labels)
 const missing=s=>['date','art'].filter(k=>!s[k]?.trim())
 const dialog=$('metaDialog'),list=$('metaList'),apply=$('metaApply')
 let track,request=0,selection=0,patch={}
 function pauseForDialog(){
  clearTimeout(lookupTimer);lookupGeneration++
  if(playing||resumeOnLoad)pause()
  if($('lyricHint').textContent==='正在匹配…')$('lyricHint').textContent='也可拖入 LRC 文件'
 }
 function status(msg){$('metaStatus').textContent=msg}
 function pending(msg){
  $('metaCompare').hidden=true
  $('metaLoading').hidden=false;$('metaLoading').textContent=msg
  patch={};apply.disabled=true
 }
 function display(parent,key,value,empty='暂无'){
  if(key==='art'&&value){
   const img=add(parent,'img','');img.src=value;img.alt='专辑封面'
  }else add(parent,'span',value?'':'weak',value||empty)
 }
 function compare(row,data){
  const container=$('metaFields')
  container.replaceChildren()
  $('metaSource').textContent=row.source
  $('metaLoading').hidden=true;$('metaCompare').hidden=false
  function update(){
   const replacing=Object.keys(patch).filter(k=>track[k]?.trim())
   const hint=data.genreSource&&data.genreSource!==row.source?'风格来自 '+data.genreSource+'。':row.provider==='dz'?'该版本使用专辑的发行日期和分类。':''
   status(hint+(replacing.length?'将替换已有的'+replacing.map(k=>labels[k]).join('、')+'。':'勾选要应用的项目，保留其他资料。'))
   apply.disabled=!Object.keys(patch).length
  }
  for(const k of keys){
   const line=add(container,'div','metaGrid')
   const label=add(line,'label','check'),check=add(label,'input','')
   check.type='checkbox';check.dataset.key=k
   label.append(labels[k])
   display(line,k,track[k])
   const placeholder=k==='art'?(data.artError?'加载失败':data.pending?'待载入':row.provider==='it'?'仅文字':'暂无'):'暂无'
   display(line,k,data[k],placeholder)
   check.disabled=!data[k]||data[k]===track[k]
   check.checked=k!=='genre'&&!check.disabled&&!track[k].trim()
   if(check.checked)patch[k]=data[k]
   check.onchange=()=>{if(check.checked)patch[k]=data[k];else delete patch[k];update()}
  }
  update()
 }
 async function choose(row,button,cacheOnly=false){
  const v=++selection
  for(const el of list.children)el.setAttribute('aria-pressed',String(el===button))
  pending('正在读取专辑资料和封面…');status('');$('metaLoad').hidden=true
  try{
   const data=row.local?row:await api('catalogDetail',row.id,true,cacheOnly)
   if(v!==selection||!dialog.open)return
   compare(row,data)
   if(data.pending||data.artError){
    $('metaLoad').hidden=false
    $('metaLoad').textContent=data.artError?'重试封面':'载入详情'
    $('metaLoad').onclick=()=>choose(row,button)
    status(data.artError?data.artError+'，可稍后重试或选择其他版本。':'已显示缓存的候选，可以联网载入该版本详情。')
   }else if(!keys.some(k=>data[k]))status('该版本暂无可用资料，请换一个版本。')
  }catch(e){if(v===selection)pending(escError(e))}
 }
 const local=s=>s.missing?null:api('localDetails',s.file,!s.art).catch(()=>null)
 function query(s){return {title:s.title,artist:s.artist,album:s.album,seconds:s.seconds}}
 async function search(force=false){
  const token=++request
  selection++;list.replaceChildren();$('metaLoad').hidden=true
  const q={...query(track),title:$('metaTitle').value.trim(),artist:$('metaArtist').value.trim()}
  $('metaCount').textContent='正在搜索…'
  pending('正在核对本地标签、Deezer、网易云音乐和 iTunes…')
  status('只发送歌名和音乐家，不上传音频。')
  const cacheOnly=!force&&MatchState.state(track).tried.some(k=>k==='date'||k==='art')
  const [file,response]=await Promise.all([local(track),q.title?api('catalogSearch',{...q,force,cacheOnly}).catch(e=>({rows:[],error:escError(e)})):{rows:[],error:'请填写歌名'}])
  if(token!==request||!dialog.open)return
  const {rows,failed=[],error,cached}=response
  if(file&&keys.some(k=>file[k]&&track[k]!==file[k]))rows.unshift({...file,local:true,source:'本地文件'})
  $('metaCount').textContent=(cached?'本机缓存 · ':'匹配版本 · ')+rows.length+(failed.length?'  ·  '+failed.join('、')+' 暂不可用':'')
  if(!rows.length){pending(error||'未找到版本，试试简化歌名或修改音乐家。');return}
  for(const row of rows){
   const b=add(list,'button','')
   const info=[row.source]
   if(row.sameAlbum)info.push('同专辑')
   if(row.duration)info.push(clock(Math.round(row.duration)))
   if(row.provider==='it')info.push('仅文字')
   add(b,'small','',info.join(' · '))
   add(b,'b','',row.album||'未标注专辑')
   add(b,'small','',[row.title,row.artist].filter(Boolean).join(' · ')||'本地标签与同名图片')
   b.title=[row.title,row.artist,row.album,row.source].join('\n')
   b.onclick=()=>choose(row,b)
  }
  return choose(rows[0],list.firstElementChild,!!cached)
 }
 function open(){
  if(!current())return
  pauseForDialog()
  track=current()
  $('metaTitle').value=track.title;$('metaArtist').value=track.artist
  $('metaSummary').textContent='当前专辑  '+(track.album||'未填写')+'   ·   原曲 '+stamp(track.seconds)+'   ·   日期和风格可能因发行版本而异'
  dialog.showModal()
  return search()
 }
 on('metaStart',open)
 $('metaForm').onsubmit=e=>{e.preventDefault();search(true).catch(report)}
 $('metaClose').onclick=()=>dialog.close()
 dialog.onclose=()=>{
  if(dialog.open)return
  request++;selection++;track=null;patch={}
  list.replaceChildren();$('metaFields').replaceChildren();api('catalogCancel').catch(report)
 }
 on('metaApply',async()=>{
  if(track!==current()||!Object.keys(patch).length)return
  const s=track
  Object.assign(s,patch);batch.edited(s,'metadata');changed();dialog.close()
  await select(s.id,false,position)
  notify('已更新歌曲资料，原音频文件保持不变。')
 })
 async function fill(s,signal,force,requested,slot){
  const out={},sources=new Set()
  const todo=()=>missing(s).filter(k=>requested.includes(k)&&!out[k])
  function take(data,source){
   for(const k of todo()){
    if(!data?.[k])continue
    out[k]=data[k]
    sources.add(source)
   }
  }
  take(await local(s),'本地')
  let reason='',artError=''
  if(!signal.aborted&&todo().length){
   if(!s.title.trim())reason='请补充歌名'
   else try{
    const {rows,failed}=await api('batchCatalog',slot,{...query(s),force})
    if(failed?.some(label=>label!=='iTunes'))artError='封面来源暂不可用'
    const matches=rows.filter(r=>r.confident)
    reason=matches.length?'无可用补充资料':rows.length?'版本不确定':'未找到版本'
    // Keep release dates and artwork tied to one album, including when
    // the local track has no album tag.
    const first=matches[0]
    const album=first?.albumKey
    for(const row of matches){
     if(signal.aborted||!todo().length)break
     if(row!==first&&(!album||row.albumKey!==album))continue
     const data=await api('batchDetail',slot,row.id,todo().includes('art'))
     if(data.artError)artError=data.artError
     take(data,row.source)
    }
   }catch{reason=artError='在线查询失败'}
  }
  if(signal.aborted)return
  const filled=missing(s).filter(k=>out[k])
  for(const k of filled)s[k]=out[k]
  const artFailed=!!artError&&todo().includes('art')
  return {filled,artFailed,reason:artFailed?artError:reason,sources:[...sources]}
 }
 return {fill}
}
