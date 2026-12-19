'use strict'
function setupBatch(){
 const dialog=$('batch'),list=$('batchRows')
 const {fields,missing,state,todo,mark}=MatchState
 const reasons={empty:'未找到歌词',uncertain:'歌词版本待选',plain:'仅有纯文本',error:'歌词查询失败',untitled:'请补充歌名',removed:'已移除歌词'}
 const pending=s=>!state(s).checked
 const targets=retry=>project.tracks.filter(s=>todo(s,retry).length)
 let task
 function describe(s){
  const l=s.lyrics
  if(!l)return reasons[s.lyricReview?.state]||'缺歌词'
  const zh=Lyrics.chineseLines(l)
  return (zh?'中译 '+zh+' 行':l.cues.some(c=>c.sub)?'双语歌词':'单语歌词')+
   (l.hidden?' · 已隐藏':!Lyrics.clip({...s,start:playable(s).bodyStart})?' · 正片无歌词':'')
 }
 function metadata(s){
  const left=missing(s).filter(k=>k!=='lyrics')
  if(left.includes('art')&&state(s).artFailed)return (left.includes('date')?'缺日期 · ':'')+(state(s).reason||'封面加载失败')
  return left.length?'缺'+left.map(k=>fields[k]).join('、'):'资料齐全'
 }
 function refresh(){
  const all=project.tracks,s=current(),n=targets(false).length,count=all.filter(pending).length
  $('batchBar').hidden=!all.length
  $('batchStart').hidden=!n
  $('batchStart').textContent='一键补全 · '+n+' 首'
  $('batchReview').textContent=count?'核对结果 · '+count:'全部已核对'
  $('batchReview').title='查看全部结果，不重新搜索'
  $('reviewStrip').hidden=!s
  if(!s)return
  const done=!pending(s),remaining=count-(done?0:1)
  $('reviewInfo').textContent=(done?'已核对':'待核对')+' · '+describe(s)+' · '+metadata(s)
  $('reviewInfo').title=$('reviewInfo').textContent
  $('reviewNext').textContent=done?'重新核对':remaining?'已核对，下一首':'完成核对'
  $('reviewPlay').disabled=!clip||s.missing
  $('reviewFill').hidden=!todo(s).length
 }
 function open(){
  if(playing||resumeOnLoad)pause()
  clearTimeout(lookupTimer);lookupGeneration++
  if($('lyricHint').textContent==='正在匹配…')$('lyricHint').textContent='也可拖入 LRC 文件'
  list.replaceChildren();list.scrollTop=0
  $('batchCheck').hidden=$('batchRetry').hidden=!!task
  $('batchProgress').hidden=!task
  $('batchClose').disabled=false
  $('batchClose').textContent=task?'停止匹配':'关闭'
  if(!dialog.open)dialog.showModal()
 }
 function row(s,i){
  const item=add(list,'div','batchItem')
  add(item,'span','index',pad(i+1))
  const song=add(item,'div','')
  add(song,'b','',s.title||'未命名曲目')
  add(song,'small','',s.artist||'未知音乐家')
  song.title=[s.title,s.artist,s.album].filter(Boolean).join('\n')
  const detail=add(item,'div','batchDetail')
  return {item,detail}
 }
 function result({item,detail},s){
  const info=state(s)
  detail.replaceChildren()
  const l=add(detail,'b',s.lyrics?'found':'unmatched',describe(s))
  l.title=[s.lyrics?.name,...(s.lyricReview?.failed||[]).map(n=>n+' 暂不可用')].filter(Boolean).join(' · ')
  const text=metadata(s)
  const sub=add(detail,'small',text==='资料齐全'?'':'unmatched',text==='资料齐全'?[s.date,s.genre,'有封面'].filter(Boolean).join(' · '):text)
  sub.title=[text,...(info.sources||[]),text!=='资料齐全'&&info.reason].filter(Boolean).join(' · ')
  if(!task){
   add(item,'span','checkStatus',pending(s)?'待核对':'已核对')
   const button=add(item,'button','',pending(s)?'核对':'查看')
   button.onclick=()=>review(s).catch(report)
  }
 }
 function showResults(heading='匹配与核对'){
  const all=project.tracks
  open()
  const count=all.filter(pending).length,complete=all.filter(s=>!missing(s).length).length
  $('batchHeading').textContent=heading
  $('batchTotal').textContent=count?'待核对 '+count+' 首':'全部核对完毕'
  $('batchNote').textContent='共 '+all.length+' 首  ·  已齐全 '+complete+' 首  ·  缺歌词 '+all.filter(s=>!s.lyrics).length+' 首  ·  缺资料 '+all.filter(s=>missing(s).some(k=>k!=='lyrics')).length+' 首'
  all.forEach((s,i)=>result(row(s,i),s))
  $('batchCheck').hidden=!count
  $('batchCheck').textContent=count===all.length?'逐首核对':'继续核对'
  $('batchRetry').hidden=!targets(true).length
  $('batchHint').textContent='查看结果不联网。可在歌曲详情逐项修改。'
 }
 async function review(s){
  if(!s||!project.tracks.includes(s))return
  dialog.close()
  await select(s.id)
  if(current()===s){
   $('queue').querySelector('.picked')?.scrollIntoView({block:'nearest'})
   $('reviewStrip').scrollIntoView({block:'nearest'})
  }
 }
 async function start(retry=false,only=null){
  const tracks=only?[only]:targets(retry)
  if(!tracks.length||task)return
  task=new AbortController()
  const {signal}=task
  open()
  const bar=$('batchProgress')
  bar.value=0;bar.max=tracks.length
  $('batchHeading').textContent=retry?'正在重新匹配缺项':'正在补全歌词和资料'
  $('batchNote').textContent='只补缺失的歌词、日期和封面。优先选择含中文译文的同步歌词。'
  $('batchHint').textContent='停止后保留已完成的曲目。'
  const rows=tracks.map((s,i)=>{
   const slot=row(s,i)
   slot.detail.textContent='等待匹配'
   return slot
  })
  let done=0,updated=0
  $('batchTotal').textContent='已完成 0 / '+tracks.length+' 首'
  try{
   await MatchState.run(tracks,{
    signal,retry,
    lyrics:(draft,force,s,slot)=>LyricMatch.match(draft,{signal,search:q=>api('batchLyrics',slot,{...q,force}),bodyStart:()=>playable(s).bodyStart}),
    metadata:(s,force,keys,slot)=>catalogUI.fill(s,signal,force,keys,slot),
    progress(s,i,keys){
     rows[i].detail.textContent='正在匹配'+keys.map(k=>fields[k]).join('、')+'…'
     rows[i].item.scrollIntoView({block:'nearest'})
    },
    save(s,i,filled){
     done++;if(filled.length)updated++
     bar.value=done
     $('batchTotal').textContent='已完成 '+done+' / '+tracks.length+' 首'
     result(rows[i],s);changed()
    }
   })
  }finally{
   task=null
   if(!signal.aborted)cancelSearch()
   if(current())select(selected,false,position).catch(report)
   else queue()
   if(only){dialog.close();notify(signal.aborted?'已停止匹配。':updated?'已补全本首可用的资料和歌词。':'没有新增内容，可手动选择版本。')}
   else showResults((signal.aborted?'已停止':'匹配完成')+' · 处理 '+done+' 首，更新 '+updated+' 首')
  }
 }
 function cancelSearch(){
  api('batchCancel').catch(report)
 }
 function close(){
  if(!task){dialog.close();return}
  task.abort();$('batchClose').disabled=true
  cancelSearch()
 }
 dialog.onclose=()=>{if(!dialog.open)list.replaceChildren()}
 dialog.oncancel=e=>{e.preventDefault();close()}
 on('batchStart',()=>start())
 on('batchReview',()=>showResults())
 on('batchClose',close)
 on('batchRetry',()=>start(true))
 on('batchCheck',()=>review(project.tracks.find(pending)))
 on('reviewFill',()=>start(false,current()))
 on('reviewPlay',()=>{
  if(!clip||!current())return
  if(playOnce)return pause()
  previous=null;position=0;return play(true)
 })
 on('reviewNext',()=>{
  const s=current()
  if(!s)return
  if(!pending(s)){mark(s,false);changed();refresh();return}
  if(playing||resumeOnLoad)pause()
  mark(s,true);changed();refresh()
  const all=project.tracks,i=all.indexOf(s)
  const next=all.slice(i+1).find(pending)||all.find(pending)
  if(next)return review(next)
  notify('已核对全部 '+all.length+' 首歌曲。')
 })
 function edited(s,field='lyrics'){
  if(['title','artist','album'].includes(field)&&!s.lyrics)delete s.lyricReview
  if(field==='lyrics'&&s.lyricReview)s.lyricReview={state:s.lyrics?'matched':'removed',checked:false,failed:[]}
  if(s.matchReview||s.lyricReview)mark(s,false)
  refresh()
 }
 return {refresh,edited}
}
