'use strict'
;(()=>{
 const {providers}=LyricMatch
 const dialog=$('lookup'),list=$('lookupList'),lines=$('lookupLines')
 const use=$('useLyrics'),download=$('downloadLyrics'),listen=$('listenLyrics')
 let track,choice,lyric,requestId=0,sound,frame,highlight,listenId=0
 const status=message=>{$('lookupStatus').textContent=message;$('lookupStatus').title=message}
 const start=()=>playable(track).bodyStart
 const stem=()=>track.file.startsWith('demo:')?track.title:track.file.split(/[\\/]/).at(-1).replace(/\.[^.]+$/,'')
 function stopListening(){
  listenId++;cancelAnimationFrame(frame)
  if(sound){sound.onended=null;sound.stop();sound.disconnect();sound=null}
  listen.textContent='试听选段'
 }
 function highlightAt(seconds){
  if(!lyric)return
  const i=Lyrics.at(lyric.cues,Math.round(seconds*1000))
  if(i===highlight)return
  lines.children[highlight]?.classList.remove('now')
  highlight=i
  const el=lines.children[i]
  if(!el)return
  el.classList.add('now')
  lines.scrollTop+=el.getBoundingClientRect().top-lines.getBoundingClientRect().top-lines.clientHeight*.3
 }
 async function audition(){
  if(sound){stopListening();return}
  if(!clip||track!==current()||clip.key!==key(track)){status('请等待本地音频载入。');return}
  const id=++listenId,source=clip
  audioCtx??=new AudioContext({sampleRate:48000})
  await audioCtx.resume()
  if(id!==listenId||!dialog.open||source!==clip)return
  sound=createSource(source)
  const now=audioCtx.currentTime,origin=start()
  sound.onended=stopListening
  sound.start(now,playable(track).head,track.duration)
  listen.textContent='停止试听'
  highlight=null
  const tick=()=>{
   highlightAt(origin+audioCtx.currentTime-now)
   frame=requestAnimationFrame(tick)
  }
  tick()
 }
 function choose(row,button){
  stopListening()
  choice=row;lyric=null;highlight=null
  for(const item of list.children)item.setAttribute('aria-pressed',String(item===button))
  lines.replaceChildren();lines.scrollTop=0
  download.disabled=false
  download.textContent=row.timed?'下载 LRC':'下载 TXT'
  use.disabled=!row.timed;listen.hidden=!row.timed||track.missing
  if(!row.timed){
   lines.textContent=row.source
   $('lookupType').textContent='纯文本 · 无时间戳'
   status('纯文本可下载，无法同步到视频。')
   return
  }
  lyric=LyricMatch.parse(row)
  const label=row.zh?'中译 '+row.zh+' 行 · ':''
  $('lookupType').textContent=label+'同步歌词 · '+lyric.cues.filter(c=>c.main).length+' 行'
  const fragment=document.createDocumentFragment()
  for(const cue of lyric.cues){
   const el=add(fragment,'div','cue')
   add(el,'span','',stamp(Math.max(0,cue.ms/1000)))
   el.append(document.createTextNode(cue.main+(cue.sub?'\n'+cue.sub:'')))
  }
  lines.append(fragment)
  highlightAt(start())
  if(!Lyrics.clip({...track,start:start(),lyrics:lyric}))status('当前选段没有歌词，可调整选段或选择其他版本。')
  else if(row.duration&&Math.abs(row.duration-track.seconds)>2)status('与原曲时长相差超过 2 秒，建议先试听。')
  else status(track.lyrics?'使用后会替换工程内的歌词，原文件保留。':'可先试听选段，确认时间戳与原曲一致。')
 }
 function reset(){
  stopListening();choice=lyric=null
  list.replaceChildren();lines.replaceChildren()
  $('lookupType').textContent='歌词预览'
  $('lookupCount').textContent='匹配结果'
  use.disabled=download.disabled=true;listen.hidden=true
  use.textContent=track.lyrics?'替换工程歌词':'使用歌词'
  download.textContent='下载 LRC'
  $('lookupFailed').textContent=''
  status('按歌名和音乐家搜索，优先显示带中文译文的同步歌词。')
 }
 async function search(force=false){
  const token=++requestId
  reset()
  const title=$('queryTitle').value.trim(),artist=$('queryArtist').value.trim()
  if(!title){status('请填写歌名。');$('queryTitle').focus();return}
  $('lookupCount').textContent='正在搜索…'
  try{
   const cacheOnly=!force&&$('lookupProvider').value==='all'&&MatchState.state(track).tried.includes('lyrics')
   const {rows,failed,cached}=await api('searchLyrics',{title,artist,force,cacheOnly,album:track.album,seconds:track.seconds,provider:$('lookupProvider').value})
   if(token!==requestId||!dialog.open||track!==current())return
   $('lookupFailed').textContent=failed.length?failed.join('、')+' 暂不可用':''
   $('lookupCount').textContent=(cached?'本机缓存 · ':'匹配结果 · ')+rows.length+' 个版本'
   if(!rows.length){
    add(list,'div','emptyResult','没有可用歌词。试试去掉歌名里的版本说明，或清空音乐家再搜。')
    return
   }
   for(const row of rows){
    const button=add(list,'button')
    const distance=row.duration?Math.abs(track.seconds-row.duration):null
    const details=[providers[row.provider],row.zh?'中文双语':row.timed?'同步 LRC':'纯文本 TXT']
    if(row.duration)details.push(clock(Math.round(row.duration)))
    if(row.sameAlbum)details.push('同专辑')
    if(distance!==null)details.push(distance<.05?'时长一致':'差 '+Number(distance.toFixed(1))+' 秒')
    add(button,'small','kind'+(row.timed?'':' plain'),details.join(' · '))
    add(button,'b','',row.title)
    add(button,'small','',[row.artist,row.album].filter(Boolean).join(' · ')||providers[row.provider]+' #'+row.id.split(':')[1])
    button.title=[row.title,row.artist,row.album,providers[row.provider]+' #'+row.id.split(':')[1]].filter(Boolean).join('\n')
    button.onclick=()=>choose(row,button)
   }
   const index=Math.max(0,rows.findIndex(row=>row.timed&&track.lyrics?.name===LyricMatch.filename(row)))
   choose(rows[index],list.children[index])
   list.children[index].scrollIntoView({block:'nearest'})
  }catch(e){
   if(token!==requestId||!dialog.open)return
   $('lookupCount').textContent='搜索失败'
   add(list,'div','emptyResult',escError(e))
   status('可重新搜索，或关闭后导入本地 LRC。')
  }
 }
 on('lyricSearch',()=>{
  if(!current())return
  if(playing||resumeOnLoad)pause()
  clearTimeout(lookupTimer);lookupGeneration++
  if($('lyricHint').textContent==='正在匹配…')$('lyricHint').textContent='也可拖入 LRC 文件'
  track=current()
  $('lookupProvider').value='all'
  $('queryTitle').value=track.title
  $('queryArtist').value=track.artist
  $('lookupSource').textContent='原曲 '+stamp(track.seconds)+'  ·  '+(track.album||'未填专辑')+'  ·  正片 '+stamp(start())+' – '+stamp(start()+track.duration)
  dialog.showModal()
  return search()
 })
 $('lookupProvider').onchange=()=>search()
 $('lookupForm').onsubmit=e=>{e.preventDefault();search(true)}
 listen.onclick=()=>audition().catch(e=>{stopListening();status(escError(e))})
 use.onclick=()=>{
  if(!lyric||track!==current())return
  changeLyrics(lyric)
  dialog.close()
  notify('已将同步歌词加入工程。')
 }
 download.onclick=async()=>{
  if(!choice)return
  const row=choice
  download.disabled=true
  try{
   const file=await api('downloadLyrics',row.id,stem())
   if(file&&row===choice)status('已保存 '+file)
  }catch(e){if(row===choice)status(escError(e))}
  finally{if(row===choice)download.disabled=false}
 }
 $('lookupClose').onclick=()=>dialog.close()
 dialog.onclose=()=>{
  if(dialog.open)return
  requestId++;stopListening();track=choice=lyric=null
  list.replaceChildren();lines.replaceChildren()
  api('clearSearch').catch(report)
 }
})()

// Edits are local to this dialog until the user commits. Both imported and
// online lyrics already share the same absolute, millisecond-based cues.
;(()=>{
 const dialog=$('translations'),panel=$('translationRows'),filter=$('onlyClip')
 const status=$('translationStatus')
 let song,draft,original,entries
 function summary(){
  const n=entries.filter(x=>x.cue.sub.trim()).length
  status.textContent='已填写 '+n+' / '+entries.length+' 行 · 保留原文和时间戳'
 }
 function showRows(){
  for(const entry of entries)entry.row.hidden=filter.checked&&!entry.inClip
  panel.scrollTop=0
 }
 on('editTranslations',()=>{
  song=current()
  if(!song?.lyrics)return
  if(playing||resumeOnLoad)pause()
  original=song.lyrics;draft=structuredClone(original)
  $('translationSong').textContent=song.title+' · '+song.artist
  entries=[]
  const start=Math.round(playable(song).bodyStart*1000)-draft.delay
  const end=start+Math.round(song.duration*1000)
  const fragment=document.createDocumentFragment()
  draft.cues.forEach((cue,i)=>{
   if(!cue.main)return
   const inClip=cue.ms<end&&(draft.cues[i+1]?.ms??Infinity)>start
   const row=add(fragment,'div','translationLine')
   add(row,'time','',(cue.ms<0?'−':'')+Lyrics.timestamp(Math.abs(cue.ms)))
   add(row,'span','',cue.main)
   const input=add(row,'input')
   input.value=cue.sub;input.placeholder='补写中文译文'
   input.setAttribute('aria-label','中文译文 · '+cue.main)
   input.oninput=()=>{cue.sub=input.value;summary()}
   const n=entries.length
   input.onkeydown=e=>{
    if(e.isComposing||e.key!=='Enter')return
    e.preventDefault()
    if(e.metaKey||e.ctrlKey){$('saveTranslation').click();return}
    const step=e.shiftKey?-1:1
    for(let k=n+step;entries[k];k+=step){
     if(!entries[k].row.hidden){entries[k].input.focus();break}
    }
   }
   entries.push({input,row,cue,inClip})
  })
  panel.replaceChildren(fragment)
  filter.checked=entries.some(x=>x.inClip);filter.disabled=!filter.checked
  showRows();summary();dialog.showModal()
 })
 filter.onchange=showRows
 $('saveTranslation').onclick=()=>{
  if(current()!==song||song.lyrics!==original){status.textContent='当前歌词已变化，请关闭后重新编辑。';return}
  changeLyrics(draft)
  dialog.close();notify('译文已保存到工程。')
 }
 $('exportTranslation').onclick=async()=>{
  const stem=song.file.startsWith('demo:')?song.title:song.file.split(/[\\/]/).at(-1).replace(/\.[^.]+$/,'')
  try{
   const file=await api('saveTranslation',draft,stem)
   if(file)status.textContent='已另存 '+file+' · 工程尚未更改'
  }catch(e){status.textContent=escError(e)}
 }
 $('cancelTranslation').onclick=()=>dialog.close()
 dialog.onclose=()=>{if(!dialog.open){panel.replaceChildren();entries=original=draft=song=null}}
})()
