'use strict'
function setupLyricBatch(){
 const dialog=$('batch'),list=$('batchRows')
 const reasons={empty:'没有找到歌词',uncertain:'版本不确定',plain:'只有纯文本',error:'查询失败',untitled:'请补充歌名',removed:'已移除歌词'}
 const history=()=>project.tracks.filter(s=>s.lyricReview)
 const pending=s=>!s.lyricReview.checked
 let task,reviewing
 function describe(s){
  const l=s.lyrics
  if(!l)return reasons[s.lyricReview?.state]||'待手动匹配'
  const zh=Lyrics.chineseLines(l)
  return (zh?'中译 '+zh+' 行':l.cues.some(c=>c.sub)?'双语歌词':'单语歌词')+
   (l.hidden?' · 已隐藏':!Lyrics.clip({...s,start:playable(s).bodyStart})?' · 正片无歌词':'')
 }
 function refresh(){
  const all=history(),missing=project.tracks.filter(s=>!s.lyrics).length
  const count=all.filter(pending).length
  $('batchBar').hidden=!project.tracks.length
  $('batchStart').disabled=!missing
  $('batchStart').textContent=missing?'批量匹配歌词 · '+missing+' 首':'所有曲目已有歌词'
  $('batchReview').hidden=!all.length
  $('batchReview').textContent=count?'待核对 · '+count:'核对记录'
  if(reviewing!==current())reviewing=null
  $('reviewStrip').hidden=!reviewing
  if(!reviewing)return
  const remaining=all.filter(s=>s!==reviewing&&pending(s)).length
  $('reviewInfo').textContent='核对歌词 '+(all.indexOf(reviewing)+1)+' / '+all.length+' · '+describe(reviewing)
  $('reviewNext').textContent=remaining?'已核对，下一首':'完成核对'
  $('reviewPlay').disabled=!clip||reviewing.missing
 }
 function open(){
  if(playing||resumeOnLoad)pause()
  clearTimeout(lookupTimer);lookupGeneration++
  if($('lyricHint').textContent==='正在匹配…')$('lyricHint').textContent='也可拖入 LRC 文件'
  list.replaceChildren()
  list.scrollTop=0
  $('batchCheck').hidden=!!task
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
  detail.replaceChildren()
  add(detail,'b',s.lyrics?'found':'unmatched',describe(s))
  const source=s.lyrics?.name||'可在「在线匹配」里手动选择'
  const failed=s.lyricReview?.failed||[]
  const sub=add(detail,'small','',source)
  if(failed.length)sub.textContent='部分来源不可用 · '+source
  sub.title=source+(failed.length?'\n'+failed.join('、')+' 暂不可用':'')
  if(!task){
   add(item,'span','checkStatus',pending(s)?'待核对':'已核对')
   const button=add(item,'button','',s.lyrics?'核对':'处理')
   button.onclick=()=>review(s).catch(report)
  }
 }
 function showResults(heading='歌词核对记录'){
  const scope=history()
  open()
  const found=scope.filter(s=>s.lyrics)
  const count=scope.filter(pending).length
  $('batchHeading').textContent=heading
  $('batchTotal').textContent=count?'待核对 '+count+' 首':'全部核对完毕'
  $('batchNote').textContent='累计处理 '+scope.length+' 首  ·  已有歌词 '+found.length+' 首（含中译 '+found.filter(s=>Lyrics.chineseLines(s.lyrics)).length+' 首）  ·  未匹配 '+(scope.length-found.length)+' 首'
  scope.forEach((s,i)=>result(row(s,i),s))
  $('batchCheck').hidden=!count
  $('batchCheck').textContent=count===scope.length?'逐首核对':'继续核对'
  $('batchHint').textContent='可试听正片、换版本、调整偏移或编辑译文。'
 }
 async function review(s){
  if(!s||!project.tracks.includes(s))return
  dialog.close()
  reviewing=s
  $('lookupProvider').value='all'
  await select(s.id)
  if(current()===s){
   $('queue').querySelector('.picked')?.scrollIntoView({block:'nearest'})
   $('reviewStrip').scrollIntoView({block:'nearest'})
  }
 }
 async function start(){
  const targets=project.tracks.filter(s=>!s.lyrics)
  if(!targets.length||task||dialog.open)return
  task=new AbortController()
  reviewing=null
  open()
  const bar=$('batchProgress')
  bar.value=0;bar.max=targets.length
  $('batchHeading').textContent='正在匹配歌词'
  $('batchNote').textContent='用歌名和音乐家查询四个来源，优先选择带中文译文的同步歌词。'
  $('batchHint').textContent='已有歌词的曲目已跳过。停止后保留已完成的结果。'
  const rows=targets.map((s,i)=>{
   const slot=row(s,i)
   slot.detail.textContent='等待匹配'
   return slot
  })
  let done=0,matched=0
  try{
   await LyricMatch.run(targets,{
    signal:task.signal,search:q=>api('searchLyrics',q),bodyStart:s=>playable(s).bodyStart,
    progress(s,i){
     $('batchTotal').textContent=(i+1)+' / '+targets.length+' 首'
     rows[i].detail.textContent='正在查询…'
     rows[i].item.scrollIntoView({block:'nearest'})
    },
    save(s,i){
     done++;if(s.lyrics)matched++
     bar.value=i+1
     result(rows[i],s);changed()
     if(s===current()){refreshLyrics();rebuild()}
    }
   })
  }finally{
   const stopped=task.signal.aborted
   task=null
   refresh()
   if(!stopped)api('clearSearch').catch(report)
   if(history().length)showResults((stopped?'已停止':'匹配完成')+' · 本次匹配成功 '+matched+' / '+done+' 首')
   else{dialog.close();notify('已停止匹配，未修改歌词。')}
  }
 }
 function close(){
  if(!task){dialog.close();return}
  task.abort();$('batchClose').disabled=true
  api('clearSearch').catch(report)
 }
 dialog.onclose=()=>{if(!dialog.open)list.replaceChildren()}
 dialog.oncancel=e=>{e.preventDefault();close()}
 on('batchStart',start)
 on('batchReview',()=>showResults())
 on('batchClose',close)
 on('batchCheck',()=>review(history().find(pending)))
 on('reviewList',()=>showResults())
 on('reviewPlay',()=>{
  if(!clip||!reviewing)return
  if(playOnce)return pause()
  previous=null;position=0;return play(true)
 })
 on('reviewExit',()=>{reviewing=null;refresh()})
 on('reviewNext',()=>{
  if(!reviewing)return
  if(playing||resumeOnLoad)pause()
  reviewing.lyricReview.checked=true;changed()
  const all=history(),i=all.indexOf(reviewing)
  const next=all.slice(i+1).find(pending)||all.find(pending)
  if(next)return review(next)
  reviewing=null;refresh();notify('已核对全部 '+all.length+' 首歌曲。')
 })
 function edited(s){
  if(s.lyricReview)s.lyricReview={state:s.lyrics?'matched':'removed',checked:false,failed:[]}
  refresh()
 }
 return {refresh,edited}
}
