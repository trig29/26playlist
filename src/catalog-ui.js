'use strict'
function setupCatalog(){
 const labels={date:'发行日期',genre:'音乐风格',art:'专辑封面'},keys=Object.keys(labels)
 const missing=s=>keys.filter(k=>!s[k]?.trim())
 const dialog=$('metaDialog'),list=$('metaList'),apply=$('metaApply'),run=$('metaRun')
 let track,request=0,selection=0,patch={},running=false,stopped=false
 function refresh(){
  const count=project.tracks.filter(s=>missing(s).length).length
  $('metaBatch').hidden=!count
  $('metaBatch').textContent='批量补全资料 · '+count+' 首'
 }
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
 function display(parent,key,value){
  if(key==='art'&&value){
   const img=add(parent,'img','');img.src=value;img.alt='专辑封面'
  }else add(parent,'span',value?'':'weak',value||'暂无')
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
   display(line,k,track[k]);display(line,k,data[k])
   check.disabled=!data[k]||data[k]===track[k]
   check.checked=!check.disabled&&!track[k].trim()
   if(check.checked)patch[k]=data[k]
   check.onchange=()=>{if(check.checked)patch[k]=data[k];else delete patch[k];update()}
  }
  update()
 }
 async function choose(row,button){
  const v=++selection
  for(const el of list.children)el.setAttribute('aria-pressed',String(el===button))
  pending('正在读取专辑资料和封面…');status('')
  try{
   const data=row.local?row:await api('catalogDetail',row.id,true)
   if(v!==selection||!dialog.open)return
   compare(row,data)
   if(!keys.some(k=>data[k]))status('该版本暂无可用资料，请换一个版本。')
  }catch(e){if(v===selection)pending(escError(e))}
 }
 const local=s=>s.missing?null:api('localDetails',s.file,!s.art).catch(()=>null)
 function query(s){return {title:s.title,artist:s.artist,album:s.album,seconds:s.seconds}}
 async function search(){
  const token=++request
  selection++;list.replaceChildren()
  const q={...query(track),title:$('metaTitle').value.trim(),artist:$('metaArtist').value.trim()}
  $('metaCount').textContent='正在搜索…'
  pending('正在核对本地标签、Deezer、网易云音乐和 iTunes…')
  status('只发送歌名和音乐家，不上传音频。')
  const [file,response]=await Promise.all([local(track),q.title?api('catalogSearch',q).catch(e=>({rows:[],error:escError(e)})):{rows:[],error:'请填写歌名'}])
  if(token!==request||!dialog.open)return
  const {rows,failed=[],error}=response
  if(file&&keys.some(k=>file[k]&&track[k]!==file[k]))rows.unshift({...file,local:true,source:'本地文件'})
  $('metaCount').textContent='匹配版本 · '+rows.length+(failed.length?'  ·  '+failed.join('、')+' 暂不可用':'')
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
  return choose(rows[0],list.firstElementChild)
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
 $('metaForm').onsubmit=e=>{e.preventDefault();search().catch(report)}
 $('metaClose').onclick=()=>dialog.close()
 dialog.onclose=()=>{
  if(dialog.open)return
  request++;selection++;track=null;patch={}
  list.replaceChildren();$('metaFields').replaceChildren();api('catalogCancel').catch(report)
 }
 on('metaApply',async()=>{
  if(track!==current()||!Object.keys(patch).length)return
  const s=track
  Object.assign(s,patch);changed();dialog.close()
  await select(s.id,false,position)
  notify('已更新歌曲资料，原音频文件保持不变。')
 })
 async function fill(s){
  const out={},sources=new Set()
  const todo=()=>missing(s).filter(k=>!out[k])
  function take(data,source){
   for(const k of todo()){
    if(!data?.[k])continue
    out[k]=data[k]
    sources.add(k==='genre'&&data.genreSource||source)
   }
  }
  take(await local(s),'本地')
  let reason=''
  if(!stopped&&todo().length){
   if(!s.title.trim())reason='请补充歌名'
   else try{
    const {rows}=await api('catalogSearch',query(s))
    const matches=rows.filter(r=>r.confident)
    reason=matches.length?'无可用补充资料':rows.length?'版本不确定':'未找到版本'
    // Keep release dates and artwork tied to one album, including when
    // the local track has no album tag.
    const first=matches[0]
    // Prefer the track's genre to a broader album category.
    if(first?.genre)take({genre:first.genre},first.genreSource||first.source)
    const album=first?.albumKey
    for(const row of matches){
     if(stopped||!todo().length)break
     if(row!==first&&(!album||row.albumKey!==album))continue
     const data=await api('catalogDetail',row.id,todo().includes('art'))
     take(data,row.source)
    }
   }catch{reason='在线查询失败'}
  }
  if(stopped||!project.tracks.includes(s))return
  const filled=missing(s).filter(k=>out[k])
  for(const k of filled)s[k]=out[k]
  if(filled.length)changed()
  return {filled,reason,sources:[...sources]}
 }
 async function start(){
  const targets=project.tracks.filter(s=>missing(s).length)
  if(!targets.length||running)return
  pauseForDialog();running=true;stopped=false
  const bar=$('metaProgress'),results=$('metaResults'),stop=$('metaStop')
  stop.textContent='停止匹配';stop.disabled=false
  $('metaRunTitle').textContent='正在补全资料'
  $('metaRunNote').textContent='优先读取本地资料，缺失时使用歌名和音乐家查询三个曲库。已有内容保留。'
  bar.max=targets.length;bar.value=0;bar.hidden=false
  results.replaceChildren()
  run.showModal()
  let complete=0,updated=0,processed=0
  try{
   for(const [i,s] of targets.entries()){
    if(stopped)break
    $('metaRunCount').textContent=(i+1)+' / '+targets.length+' 首'
    const item=add(results,'div','batchItem')
    add(item,'span','index',pad(i+1))
    const song=add(item,'div','')
    add(song,'b','',s.title||'未命名曲目');add(song,'small','',s.artist||'未知音乐家')
    const detail=add(item,'div','batchDetail','正在匹配…')
    item.scrollIntoView({block:'nearest'})
    const result=await fill(s)
    if(!result){item.remove();continue}
    const {filled,reason,sources}=result
    if(filled.length)updated++
    const left=missing(s)
    if(!left.length)complete++
    processed++;bar.value=i+1
    detail.replaceChildren()
    add(detail,'b',left.length?'unmatched':'found',filled.length?'已补 '+filled.map(k=>labels[k]).join('、'):reason)
    const note=[sources.join('、'),left.length?'缺'+left.map(k=>labels[k]).join('、'):''].filter(Boolean).join(' · ')
    add(detail,'small','',note).title=note
    const review=add(item,'button','',left.length?'选版本':'查看')
    review.disabled=true
    review.onclick=()=>selectResult().catch(report)
    async function selectResult(){
     run.close()
     await select(s.id)
     if(left.length&&s===current())await open()
    }
   }
  }finally{
   running=false;bar.hidden=true
   if(!stopped)api('catalogCancel').catch(report)
   $('metaRunTitle').textContent=stopped?'已停止匹配':'资料匹配完成'
   $('metaRunCount').textContent='已处理 '+processed+' / '+targets.length+' 首'
   $('metaRunNote').textContent='已更新 '+updated+' 首，资料齐全 '+complete+' 首，仍缺资料 '+(targets.length-complete)+' 首。可逐首选择其他版本。'
   for(const b of results.querySelectorAll('button'))b.disabled=false
   results.scrollTop=0;stop.disabled=false;stop.textContent='关闭'
   if(current())await select(selected,false,position)
   else queue()
  }
 }
 function closeRun(){
  if(!running){run.close();return}
  stopped=true;$('metaStop').disabled=true
  api('catalogCancel').catch(report)
 }
 on('metaBatch',start)
 $('metaStop').onclick=closeRun
 run.oncancel=e=>{e.preventDefault();closeRun()}
 run.onclose=()=>{if(!run.open)$('metaResults').replaceChildren()}
 return {refresh}
}
