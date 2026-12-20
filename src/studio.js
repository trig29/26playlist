'use strict'
const $=id=>document.getElementById(id),api=window.studio.call
for(const [id,x] of [['prev',deck.x-deck.skip],['play',deck.x],['next',deck.x+deck.skip]]){
 $(id).style.left=(100*x/1920-3.425)+'%'
}
$('seek').style.left=100*deck.left/1920+'%'
$('seek').style.width=100*(deck.right-deck.left)/1920+'%'
const qa=location.search.startsWith('?verify=1')
const empty=()=>({version:1,title:new Date().getFullYear()+' 年度歌单',author:'',introName:'',intro:true,outro:true,match:true,tracks:[]})
let project=empty(),selected='',active=null,clip=null,peaks=null,art=null,loadVersion=0,position=0
let playing=false,audioCtx,node,anchor=0,loop=false,draftTimer,noticeTimer,prepareTimer,dragId,exporting=false,cancelled=false,dirty=false
let artVersion=0,waveDrag=null,sourceKey='',resumeOnLoad=false,animationId=0
let previous=null,upcoming=null,playOnce=false
let introWall=null,wallRequest=null
async function prepareWall(){
 const plan=CoverWall.plan(included()),{keys}=plan
 if(wallRequest&&keys.length===wallRequest.keys.length&&keys.every((k,i)=>k===wallRequest.keys[i]))return wallRequest.promise
 const request=wallRequest={keys}
 request.promise=CoverWall.prepare(plan).then(wall=>{
  if(request===wallRequest)introWall=wall
  return wall
 }).catch(e=>{
  if(request===wallRequest)wallRequest=null
  throw e
 })
 return request.promise
}
const fields={song:'title',artist:'artist',album:'album',date:'date',genre:'genre',note:'note'}
const current=()=>project.tracks.find(s=>s.id===selected)
const included=()=>project.tracks.filter(s=>s.enabled)
const spanFor=s=>Timeline.span(s,project,included())
function playable(s){
 const part=spanFor(s)
 // An invalid title range must still allow editing and auditioning the source.
 return part.invalid?Timeline.span(s,project,[]):part
}
const bodyTrack=(s,part)=>part.head?{...s,start:part.bodyStart}:s
const finishAt=()=>current().duration+(loop?0:playable(current()).tail)
const stamp=x=>clock(x)+'.'+Math.floor(x*10+.00001)%10
const escError=e=>String(e.message||e).replace(/^Error invoking remote method .*?: Error: /,'')
function notify(msg){
 clearTimeout(noticeTimer);$('notice').textContent=msg;$('notice').hidden=false
 noticeTimer=setTimeout(()=>$('notice').hidden=true,4400)
}
function report(e){console.error(escError(e));notify(escError(e))}
function on(id,action){$(id).onclick=()=>Promise.resolve().then(action).catch(report)}
function changed(){
 dirty=true;$('saved').textContent='正在保存草稿…'
 clearTimeout(draftTimer);draftTimer=setTimeout(flush,300)
}
async function flush(){
 clearTimeout(draftTimer)
 try{await api('saveDraft',project);$('saved').textContent='草稿已保存到本机'}catch(e){$('saved').textContent='草稿未保存';report(e)}
}
async function save(copy=false){
 const file=await api('save',project,copy)
 if(file){dirty=false;notify('工程已保存 · '+file.split(/[\\/]/).pop())}
 return !!file
}
async function canReplace(){
 if(!project.tracks.length||!dirty)return true
 const dlg=$('confirm');dlg.returnValue='cancel';dlg.showModal()
 const action=await new Promise(ok=>dlg.onclose=()=>ok(dlg.returnValue))
 return action==='skip'||(action==='save'&&await save())
}
async function replace(p,keep=false){
 if(!p)return
 if(!keep)await api('detach')
 introWall=wallRequest=null
 project=p;$('title').value=p.title;$('author').value=p.author;$('match').checked=p.match
 $('introName').value=p.introName||''
 for(const k of ['intro','outro'])$(k).checked=p[k]!==false
 await select(p.tracks[0]?.id||'');dirty=false;await flush()
}
function add(parent,tag,className,txt){
 const el=document.createElement(tag);el.className=className;el.textContent=txt||'';parent.append(el);return el
}
const batch=setupBatch(),catalogUI=setupCatalog()
function queue(){
 batch.refresh()
 refreshGenres()
 if(playing){
  const nextTrack=following()
  if(upcoming?.key!==(nextTrack?key(nextTrack):undefined))prefetch()
 }
 const listElement=$('queue'),items=included(),sum=Timeline.total(project,items)
 const problems=items.map(s=>Timeline.issue(s,Timeline.span(s,project,items))).filter(Boolean)
 $('spanAlert').hidden=!problems.length;$('spanAlert').textContent=problems.join(' ')
 $('watchIntro').disabled=!items.length||project.intro===false||items[0].missing||spanFor(items[0]).invalid
 $('watchOutro').disabled=!items.length||project.outro===false||items.at(-1).missing||spanFor(items.at(-1)).invalid
 const s=current()
 if(s&&art){
  updateTrim()
  if(sourceKey&&sourceKey!==key(s)){
   stop();clip=null;position=0;previous=null;$('play').disabled=true
   clearTimeout(prepareTimer);prepare()
  }
 }
 $('summary').textContent=items.length+' 首 · '+durationClock(sum)
 $('export').disabled=$('chapters').disabled=!items.length
 $('exportMore').disabled=!project.tracks.length
 $('sortTxt').disabled=project.tracks.length<2
 listElement.replaceChildren()
 project.tracks.forEach((s,i)=>{
  const row=add(listElement,'div','track'+(s.id===selected?' picked':'')+(s.enabled?'':' skipped'))
  row.draggable=true;row.dataset.id=s.id
  const num=add(row,'span','num',s.enabled?pad(items.indexOf(s)+1):'–')
  num.title='拖动调整顺序'
  const image=add(row,'img','');image.alt='';image.draggable=false;image.src=s.art||thumb(s)
  const desc=add(row,'div','name');add(desc,'b','',s.title||'未命名曲目')
  add(desc,'span',s.missing?'error':'',s.missing?'文件丢失 · 请定位':(s.artist||'未知音乐家')+'  ·  '+s.duration+'s')
  const actions=add(row,'div','actions'),enabled=add(actions,'input','')
  enabled.type='checkbox';enabled.checked=s.enabled;enabled.title='包含在歌单中'
  enabled.onclick=e=>{e.stopPropagation();s.enabled=enabled.checked;changed();queue();rebuild()}
  const remove=add(actions,'button','','×');remove.title='从歌单移除'
  remove.onclick=e=>{e.stopPropagation();removeItem(i)}
  row.onclick=()=>{if(s.id!==selected)select(s.id)}
  row.ondblclick=()=>{if(s.id===selected)toggle()}
  row.ondragstart=e=>{dragId=s.id;e.dataTransfer.setData('text/plain',s.id);e.dataTransfer.effectAllowed='move'}
  row.ondragend=()=>{dragId='';document.querySelectorAll('.drop').forEach(el=>el.classList.remove('drop'))}
  row.ondragover=e=>{if(dragId){e.preventDefault();row.classList.add('drop')}}
  row.ondragleave=()=>row.classList.remove('drop')
  row.ondrop=e=>{
   if(!dragId)return
   e.preventDefault();e.stopPropagation()
   const from=project.tracks.findIndex(item=>item.id===dragId)
   if(from>=0)moveTrack(from,i)
   dragId=''
  }
 })
}
const thumbnails=new WeakMap()
function thumb(s){
 const old=thumbnails.get(s),key=s.title+' / '+s.artist
 if(old?.key===key)return old.src
 const small=canvas(96,96);small.getContext('2d').drawImage(fallback(s),0,0,96,96)
 const src=small.toDataURL('image/jpeg',.88);thumbnails.set(s,{key,src});return src
}
function moveTrack(from,to){
 if(from===to||from<0||to<0||to>=project.tracks.length)return
 project.tracks.splice(to,0,project.tracks.splice(from,1)[0]);queue();rebuild();changed()
}
async function previewOrder(file){
 if(!file)return
 if(project.tracks.length<2)return notify('请先向歌单中添加至少两首歌。')
 const owner=project,text=await PlaylistOrder.read(file)
 if(project!==owner||exporting||document.querySelector('dialog[open]'))return
 const tracks=project.tracks.slice()
 const base=PlaylistOrder.plan(tracks,text),choices=new Map()
 const dialog=$('orderDialog'),rows=$('orderRows'),issues=$('orderIssues')
 const picker=$('pairDialog'),search=$('pairSearch'),list=$('pairList')
 let result=base,limit=100
 if(playing||resumeOnLoad)pause()
 $('orderFilename').textContent=file.name
 function choose(item){
  $('pairHeading').textContent='手动配对 · 第 '+item.number+' 行'
  $('pairLine').textContent=item.line
  search.value=''
  function filter(){
   const indices=PlaylistOrder.candidates(tracks,result.matches,item,search.value)
   $('pairCount').textContent='可选 '+indices.length+' 首 · 点击曲目配对，已分配给其他行的曲目不显示'
   list.replaceChildren()
   if(!indices.length)add(list,'p','',search.value.trim()?'没有符合搜索条件的曲目。':'歌单中没有剩余曲目。可先解除其他手动配对。')
   for(const index of indices){
    const track=tracks[index],button=add(list,'button','pairOption')
    const selected=choices.get(item.number)===index
    button.setAttribute('aria-pressed',String(selected))
    add(button,'small','',pad(index+1))
    const desc=add(button,'div','name')
    add(desc,'b','',(track.enabled?'':'[未勾选] ')+(track.title||'未命名曲目'))
    add(desc,'span','',[track.artist||'未知音乐家',track.album,clock(Math.round(track.seconds))].filter(Boolean).join(' · '))
    const file=track.file.split(/[\\/]/).pop()
    if(!track.file.startsWith('demo:'))add(desc,'span','pairFile',file)
    button.title=[track.artist,track.title,track.album,file].filter(Boolean).join(' · ')
    add(button,'small','',selected?'当前配对':'选择')
    button.onclick=()=>{
     picker.close()
     choices.set(item.number,index)
     render(item.number)
    }
   }
   list.scrollTop=0
  }
  search.oninput=filter
  search.onkeydown=e=>{
   if(e.key==='Enter'&&!e.isComposing&&list.querySelectorAll('button').length===1){
    e.preventDefault();list.querySelector('button').click()
   }
  }
  filter()
  picker.showModal()
 }
 function render(focusLine){
  result=PlaylistOrder.pair(base,choices)
  const {order,matches,skipped,moved}=result
  $('orderSummary').textContent='匹配 '+matches.length+' 首'+(choices.size?'（手动 '+choices.size+' 首）':'')+' · '+moved+' 首将移动 · 跳过 '+skipped.length+' 行'
  const scroll=$('orderPreview').scrollTop
  rows.replaceChildren();issues.replaceChildren()
  let focus
  if(base.skipped.length){
   const details=add(issues,'details','')
   details.open=!!focusLine||!base.matches.length
   add(details,'summary','','手动配对 · '+(skipped.length?'还有 '+skipped.length+' 行未配对':'已全部配对'))
   for(const item of base.skipped.slice(0,limit)){
    const track=tracks[choices.get(item.number)]
    const row=add(details,'div','orderRow pairRow')
    const label=add(row,'small','','第 '+item.number+' 行')
    add(label,'span',track?'paired':'',track?'已配对':item.reason)
    const desc=add(row,'div','',item.line)
    if(track)add(desc,'div','paired','→ '+pad(choices.get(item.number)+1)+' · '+[track.artist,track.title].filter(Boolean).join(' - '))
    const actions=add(row,'div','row')
    const button=add(actions,'button','pairStart',track?'更换':'手动配对')
    button.setAttribute('aria-label',button.textContent+'第 '+item.number+' 行')
    button.onclick=()=>choose(item)
    if(item.number===focusLine)focus=button
    if(track){
     const undo=add(actions,'button','pairUndo','解除')
     undo.setAttribute('aria-label','解除第 '+item.number+' 行的配对')
     undo.onclick=()=>{choices.delete(item.number);render(item.number)}
    }
   }
   if(base.skipped.length>limit)add(details,'button','pairMore','显示更多').onclick=()=>{
    const first=base.skipped[limit].number
    limit+=100;render(first)
   }
  }
  if(matches.length){
   const byIndex=new Map(matches.map(m=>[m.index,m]))
   const head=add(rows,'div','orderRow orderHead')
   for(const label of ['原位 → 新位','排序后的歌单','匹配依据'])add(head,'small','',label)
   order.forEach((from,to)=>{
    const track=tracks[from],match=byIndex.get(from)
    const row=add(rows,'div','orderRow'+(from!==to?' moved':''))
    add(row,'span','orderIndex',pad(from+1)+' → '+pad(to+1))
    const desc=add(row,'div','name')
    add(desc,'b','',(track.enabled?'':'[未勾选] ')+(track.title||'未命名曲目'))
    add(desc,'span','',track.artist||'未知音乐家')
    desc.title=[track.artist,track.title].filter(Boolean).join(' - ')
    add(row,'small',match?.manual?'paired':match?.partial?'partial':'',match?(match.manual?'手动 · ':match.partial?'主艺人 · ':'')+'第 '+match.number+' 行':'保留原位')
   })
  }else add(rows,'p','',skipped.length?'尚未匹配曲目。可在上方手动配对。':'TXT 文件中没有歌曲。')
  $('orderHint').textContent=moved?'未匹配的歌保留原位，勾选状态不变。':matches.length?'当前顺序无需调整。':'请核对文件内容后重试。'
  $('orderApply').disabled=!moved
  $('orderPreview').scrollTop=scroll
  if(focus){
   focus.focus({preventScroll:true})
   focus.scrollIntoView({block:'nearest'})
  }
 }
 render()
 $('orderApply').onclick=()=>{
  const {order,moved}=result
  dialog.close()
  if(project!==owner||tracks.length!==project.tracks.length||tracks.some((s,i)=>s!==project.tracks[i]))return notify('歌单已变更，请重新选择 TXT。')
  project.tracks=order.map(i=>tracks[i])
  previous=null
  queue();rebuild();changed()
  $('queue').querySelector('.picked')?.scrollIntoView({block:'nearest'})
  notify('已按 TXT 排序，移动了 '+moved+' 首歌曲。')
 }
 dialog.onclose=()=>{if(!dialog.open){$('orderApply').onclick=null;rows.replaceChildren();issues.replaceChildren()}}
 dialog.showModal()
 $('orderPreview').scrollTop=0
}
$('sortTxt').onclick=()=>$('orderFile').click()
$('orderFile').onchange=e=>{
 const file=e.target.files[0]
 e.target.value=''
 previewOrder(file).catch(report)
}
$('orderCancel').onclick=()=>$('orderDialog').close()
$('pairCancel').onclick=()=>$('pairDialog').close()
$('pairDialog').onclose=()=>{
 if($('pairDialog').open)return
 $('pairSearch').oninput=$('pairSearch').onkeydown=null
 $('pairList').replaceChildren()
}
function removeItem(i){
 const s=project.tracks[i]
 if(s.note&&!confirm('从歌单中移除《'+s.title+'》和它的乐评？原音频会保留。'))return
 project.tracks.splice(i,1)
 if(s.id===selected)select(project.tracks[Math.min(i,project.tracks.length-1)]?.id||'')
 else{queue();rebuild()}
 changed()
}
function showImportIssues(count,failed){
 const dialog=$('importDialog'),issues=$('importIssues')
 $('importSummary').textContent='已导入 '+count+' 首 · '+failed.length+' 个文件未导入'
 issues.replaceChildren()
 for(const [reason,items] of Map.groupBy(failed,item=>item.reason)){
  const detail=add(issues,'details','')
  add(detail,'summary','',items.length+' 个文件 · '+reason)
  add(detail,'p','',items.map(item=>item.name).join('\n'))
  detail.open=issues.children.length===1
 }
 dialog.showModal()
 issues.scrollTop=0
}
let importVersion=0
async function importFiles(files){
 if(!files?.length)return
 const owner=project,added=[],failed=[],progress=files.length>1?$('importProgress'):null
 const version=progress?++importVersion:null
 progress?.showModal()
 try{
  for(const [i,p] of files.entries()){
   const name=p.split(/[\\/]/).pop()
   if(progress){
    $('importStatus').textContent='正在读取音频 · '+(i+1)+' / '+files.length
    $('importFile').textContent=name
   }
   try{added.push(await api('inspect',p))}catch(e){failed.push({name,reason:escError(e)})}
   if(project!==owner||(progress&&(!progress.open||version!==importVersion)))return false
  }
 }finally{
  if(progress&&version===importVersion)progress.close()
 }
 if(added.length){
  project.tracks.push(...added);changed();await select(added[0].id)
  $('queue').scrollTop=$('queue').scrollHeight
 }
 if(failed.length&&project===owner){
  showImportIssues(added.length,failed)
  await new Promise(done=>$('importDialog').addEventListener('close',done,{once:true}))
 }
}
function updateTrim(preview=null){
 const track=current();if(!track)return
 const s=preview?{...track,...preview}:track
 const {head,tail}=spanFor(track),part=Timeline.range(s,head,tail)
 const {bodyStart,length}=part
 $('start').value=stamp(s.start);$('whole').textContent='全长 '+stamp(s.seconds)
 $('duration').max=Math.max(s.duration,Timeline.resizeLimit(s,part));$('duration').value=s.duration
 $('segments').hidden=!head&&!tail
 $('startLabel').textContent=head?'片头起点':'起点'
 $('bodyField').hidden=!head;$('bodyStart').value=stamp(bodyStart)
 $('leadRange').textContent=head?'片头 '+head+' 秒':''
 $('mainRange').textContent='正片 '+stamp(bodyStart)+' – '+stamp(bodyStart+s.duration)
 $('tailRange').textContent=tail?'片尾 '+tail+' 秒':''
 $('returnBody').disabled=part.invalid
 if(document.activeElement!==$('length')||preview)$('length').value=s.duration.toFixed(1)
 $('range').textContent=stamp(s.start)+' – '+stamp(s.start+length)+' · '+length+' 秒'
 if(!preview)$('seek').max=s.duration
 const canvas=$('wave'),g=canvas.getContext('2d'),w=canvas.width,h=canvas.height
 g.clearRect(0,0,w,h)
 const unit=w/s.seconds,x=s.start*unit,body=bodyStart*unit,end=body+s.duration*unit,last=x+length*unit
 const zones=[[x,body,'#57432b','#f6cb91'],[body,end,'#25493f','#ade5cb'],[end,last,'#3e375b','#c8bbff']]
 for(const [left,right,fill] of zones){g.fillStyle=fill;g.fillRect(left,0,right-left,h)}
 for(let i=0;i<w;i+=4){
  const a=peaks?peaks[Math.floor(i/w*peaks.length)]*43:0
  line(g,i,50-a,i,50+a,zones.find(([l,r])=>i>=l&&i<r)?.[3]||'#516066',2)
 }
 for(const k of new Set([x,body,end]))line(g,k,0,k,h,'#cdffe4',5)
 if(tail)line(g,last,0,last,h,'#c8bbff',5)
 $('endGrip').style.left=Math.min(100,end/w*100)+'%'
 $('tailGrip').hidden=!tail||last>w+.001
 $('tailGrip').style.left=Math.min(100,last/w*100)+'%'
 separateGrips()
 if(preview&&waveDrag){
  const at=waveDrag.mode==='move'?s.start:waveDrag.mode==='tail'?s.start+length:bodyStart+s.duration
  $('trimTip').hidden=false
  $('trimTip').style.left='clamp(96px,'+at/s.seconds*100+'%,100% - 96px)'
  $('trimTip').textContent=({move:'起点',end:'正片结束',tail:'截断'})[waveDrag.mode]+' '+stamp(at)+' · '+s.duration.toFixed(1)+' 秒'
 }
}
function paint(){
 if(!active||resumeOnLoad)return
 const edge=position<0||position>current().duration
 const page=active.draw($('player'),position,playing||edge,previous,!loop&&(playing||edge),introWall)
 $('mark').disabled=edge
 $('pauseEdge').hidden=!edge
 $('pauseEdge').textContent=playing?'暂停':position>=finishAt()?'重播':'继续'
 $('seek').value=clamp(position,0,current().duration)
 const pages=active.pages,p=pages[page]
 for(const [i,b] of [...$('pagebuttons').children].entries())b.classList.toggle('active',i===page)
 $('reading').textContent=pages.length>1?'本页 '+Number((p.end-p.start).toFixed(2))+' 秒':'全程显示'
}
function rebuild(){
 const s=current();if(!s||!art)return
 const songs=included(),i=songs.indexOf(s)
 const part=playable(s)
 if(part.head&&position<0)prepareWall().then(()=>{if(!playing&&position<0)paint()}).catch(report)
 active=scene(bodyTrack(s,part),project,art,clip?.audio,i<0?project.tracks.indexOf(s):i,i<0?project.tracks.length:songs.length,part)
 const issues=active.layout.issues
 $('overflow').hidden=!issues.length
 $('overflow').textContent=issues.length?'排版空间不足，请调整「'+issues.join('、')+'」后再导出。':''
 refreshLyrics()
 const n=Layout.reviewLength(s.note)
 $('count').textContent=n+' / 380 字 · '+Number((n/s.duration).toFixed(1))+' 字/秒'
 $('count').classList.toggle('error',n>380)
 $('pagebuttons').replaceChildren()
 active.pages.forEach((p,i)=>{
  const b=add($('pagebuttons'),'button','',String(i+1));b.title='查看第 '+(i+1)+' 页';b.onclick=()=>seek(p.start)
 })
 paint()
}
function key(s){const {head,tail}=playable(s);return [s.id,s.file,s.start,s.duration,head,tail,project.match].join('/')}
async function prepare(){
 const s=current();if(!s||s.missing)return
 const k=key(s),v=loadVersion
 sourceKey=k
 try{
  const pcm=await api('clip',s,project.match,playable(s))
  if(v!==loadVersion||sourceKey!==k||key(s)!==k)return
  clip={audio:pcmView(pcm),key:k}
  $('play').disabled=false;rebuild()
  if(resumeOnLoad){resumeOnLoad=false;await play()}
 }catch(e){if(v===loadVersion){resumeOnLoad=false;paint();notify('片段读取失败，请重新定位音频。'+escError(e))}}
}
async function select(id,autoplay=false,at=0,from=null,ready=null){
 previous=from
 clearTimeout(prepareTimer);stop();loadVersion++;const v=loadVersion
 genreCaret=null
 selected=id;clip=active=peaks=art=null;sourceKey='';position=at;resumeOnLoad=autoplay;queue()
 const s=current()
 document.querySelector('.movie').hidden=!s;document.querySelector('.empty').hidden=!!s;$('editor').hidden=!s
 if(!s)return
 for(const [id,k] of Object.entries(fields))$(id).value=s[k]
 showTagButtons();refreshLyrics();scheduleLookup(autoplay)
 $('play').disabled=true;$('relink').classList.toggle('error',!!s.missing)
 $('relink').textContent=s.missing?'重新定位':'替换音频'
 $('wave').style.opacity='.65';updateTrim()
 const token=++artVersion,newArt=ready?.art||await artwork(s)
 if(v!==loadVersion||token!==artVersion)return
 art=newArt
 if(s.missing)resumeOnLoad=false
 if(ready){
  sourceKey=ready.key;clip=ready.clip;node=ready.node;anchor=ready.when;playing=true;resumeOnLoad=false
  node.onended=advance;$('play').disabled=false;position=readTime()
 }
 rebuild()
 if(s.missing){notify('请点击「重新定位」找回这首歌。');return}
 api('waveform',s.file).then(values=>{if(v===loadVersion){peaks=values;updateTrim();$('wave').style.opacity='1'}}).catch(e=>{if(v===loadVersion)report(e)})
 if(ready){animate();prefetch()}else await prepare()
}
function readTime(){return playing?clamp(audioCtx.currentTime-anchor,-playable(current()).head,finishAt()):position}
function cancelUpcoming(){
 if(upcoming?.node){upcoming.node.stop();upcoming.node.disconnect()}
 upcoming=null
}
function createSource(c){
 if(!c.buffer){
  c.buffer=audioCtx.createBuffer(2,c.audio.data[0].length,48000)
  c.audio.data.forEach((d,i)=>c.buffer.copyToChannel(d,i))
 }
 const src=audioCtx.createBufferSource();src.buffer=c.buffer;src.connect(audioCtx.destination)
 return src
}
function following(){
 const list=included(),i=list.indexOf(current())
 return loop?current():list[i+1]
}
async function prefetch(){
 cancelUpcoming()
 const s=following()
 if(playOnce||!playing||!s||s.missing)return
 const pending=upcoming={key:key(s),when:anchor+current().duration}
 try{
  if(loop){
   pending.clip=clip;pending.art=art;pending.node=createSource(clip)
   pending.node.start(pending.when,playable(s).head,s.duration)
   return
  }
  const [pcm,pic]=await Promise.all([api('clip',s,project.match,playable(s)),artwork(s)])
  if(pending!==upcoming||!playing||following()!==s||key(s)!==pending.key)return
  pending.art=pic
  pending.clip={key:pending.key,audio:pcmView(pcm)}
  pending.node=createSource(pending.clip)
  pending.node.start(pending.when,playable(s).head)
 }catch(e){if(upcoming===pending){cancelUpcoming();report(e)}}
}
function advance(){
 const s=following()
 if(s&&upcoming?.node&&upcoming.key===key(s)){
  const ready=upcoming;upcoming=null
  if(loop){
   node.disconnect();node=ready.node;node.onended=advance;anchor=ready.when
   previous=active.endpoint(previous);position=readTime();paint();prefetch()
  }else select(s.id,true,0,active.endpoint(previous),ready).catch(report)
 }else if(loop){previous=active.endpoint(previous);position=0;play().catch(report)}
 else next(1,true)
}
function stop(){
 cancelUpcoming()
 cancelAnimationFrame(animationId)
 if(node){node.onended=null;try{node.stop()}catch{}node.disconnect();node=null}
 if(playOnce)$('reviewPlay').textContent='试听正片'
 playing=false;resumeOnLoad=false;playOnce=false
}
function pause(){position=readTime();stop();paint()}
async function play(once=false){
 const s=current()
 if(!s||s.missing)return
 if(!clip||clip.key!==key(s)){resumeOnLoad=true;return}
 const before=clip
 if(!loop&&playable(s).head&&(position<0||position>=finishAt()-.001))await prepareWall()
 if(before!==clip||exporting)return
 audioCtx??=new AudioContext({sampleRate:48000});await audioCtx.resume()
 if(before!==clip||exporting)return
 stop()
 const part=playable(s)
 if(position>=finishAt()-.001){position=loop?0:-part.head;previous=null}
 if(loop&&position<0)position=0
 playOnce=once
 if(once)$('reviewPlay').textContent='暂停试听'
 node=createSource(clip)
 node.onended=once?()=>{stop();position=s.duration;paint()}:advance
 anchor=audioCtx.currentTime-position;node.start(0,part.head+position,(once?s.duration:finishAt())-position);playing=true;animate();prefetch()
}
function toggle(){
 if(playing)return pause()
 if(!loop&&position===0&&!previous&&current())position=-playable(current()).head
 play().catch(report)
}
function animate(){if(!playing)return;position=readTime();paint();animationId=requestAnimationFrame(animate)}
function seek(t){position=t;if(playing)play();else paint()}
function next(delta,auto=false){
 const list=included(),i=list.indexOf(current())
 if(!list.length||auto&&i===list.length-1){position=finishAt();stop();paint();return}
 const dest=list[(i+delta+list.length)%list.length]
 select(dest.id,auto||playing,0,playing&&position>=0&&position<=current().duration?active.endpoint(previous,auto?current().duration:position):null)
}
function applyTrim({start,duration}){
 const s=current()
 const resume=playing||resumeOnLoad
 stop();resumeOnLoad=resume;clip=null;position=0
 s.start=start;s.duration=duration
 previous=null
 sourceKey='';queue();rebuild();changed()
 clearTimeout(prepareTimer);prepareTimer=setTimeout(prepare,150)
}
function trim(at){
 const s=current();if(s)applyTrim(Timeline.move(s,spanFor(s),at))
}
function setDuration(value){
 const s=current();if(!s)return
 if(Number.isFinite(value)){
  const next=Timeline.resize(s,spanFor(s),value)
  if(next.duration!==s.duration)applyTrim(next)
 }
 $('length').value=s.duration.toFixed(1)
}
const wavebox=$('wavebox')
// On long recordings the fixed outro can be narrower than a hit target.
function separateGrips(){
 const s=current()
 wavebox.classList.toggle('tight',!!s&&!$('tailGrip').hidden&&Timeline.outro*wavebox.clientWidth/s.seconds<22)
}
new ResizeObserver(separateGrips).observe(wavebox)
function dragRange(e){
 const {track,part,mode,origin,offset,scale}=waveDrag
 const delta=(e.clientX-origin)*scale
 return mode==='move'?Timeline.move(track,part,offset+delta):Timeline.resize(track,part,track.duration+delta)
}
wavebox.onpointerdown=e=>{
 if(e.button!==0||waveDrag||!current())return
 const track=current(),part=spanFor(track),r=$('wave').getBoundingClientRect()
 const scale=track.seconds/r.width,t=(e.clientX-r.left)*scale
 const mode=e.target===$('endGrip')?'end':e.target===$('tailGrip')?'tail':'move'
 const offset=t>=track.start&&t<=track.start+part.length?track.start:t
 waveDrag={track,part,mode,origin:e.clientX,offset,scale,id:e.pointerId}
 wavebox.setPointerCapture(e.pointerId)
 wavebox.classList.add(mode==='move'?'moving':'resizing')
 updateTrim(dragRange(e))
}
wavebox.onpointermove=e=>{
 if(waveDrag?.id===e.pointerId&&waveDrag.track===current())updateTrim(dragRange(e))
}
function finishDrag(e){
 if(waveDrag?.id!==e.pointerId)return
 const track=waveDrag.track
 const next=e.type==='pointerup'&&track===current()?dragRange(e):null
 waveDrag=null;wavebox.classList.remove('moving','resizing');$('trimTip').hidden=true
 if(next&&(next.start!==track.start||next.duration!==track.duration))applyTrim(next)
 else updateTrim()
}
wavebox.onpointerup=wavebox.onpointercancel=wavebox.onlostpointercapture=finishDrag
$('duration').oninput=()=>setDuration(+$('duration').value)
$('length').onchange=e=>setDuration(Number(e.target.value.trim().replace(',','.')||NaN))
$('length').onkeydown=e=>{
 if(e.key==='Enter')e.target.blur()
 if(e.key==='Escape'){e.target.value=current().duration.toFixed(1);e.target.blur()}
 if(e.key==='ArrowDown'||e.key==='ArrowUp'){
  e.preventDefault();setDuration(current().duration+(e.key==='ArrowUp' ? .1 : -.1))
 }
}
for(const field of ['start','bodyStart']){
 $(field).onchange=()=>{
 const v=$(field).value.trim().replace('：',':').split(':').map(Number)
 const t=v.length===2?v[0]*60+v[1]:v[0]
 if(!Number.isFinite(t))return updateTrim()
 const head=field==='bodyStart'?spanFor(current()).head:0
 if(t<head&&head)notify('片头需要前面 6 秒音频，正片最早从 0:06 开始。')
 trim(t-head)
 }
 $(field).onkeydown=e=>{if(e.key==='Enter')e.target.blur()}
}
$('seek').oninput=()=>seek(+$('seek').value)
$('match').onchange=()=>{project.match=$('match').checked;if(current())applyTrim(current());changed()}
for(const k of ['title','author','introName'])$(k).oninput=()=>{project[k]=$(k).value;changed();rebuild()}
const genreInput=$('genre'),genreOptions=$('genreOptions'),genreList=$('genreList'),moreGenres=$('moreGenres')
const genreField=genreInput.closest('.genreField')
let genreCaret=null
function refreshGenres(){
 const s=current()
 const options=s?Genres.suggest(project.tracks,s,genreCaret):[]
 const limit=genreField.clientWidth<400?2:3
 genreList.hidePopover()
 genreOptions.replaceChildren();genreList.replaceChildren()
 moreGenres.hidden=options.length<=limit
 moreGenres.textContent='+'+Math.max(0,options.length-limit)
 for(const [i,{label,value}] of options.entries()){
  const button=add(i<limit?genreOptions:genreList,'button','',label)
  button.title=label
  button.onclick=()=>{
   if(current()!==s)return
   if(value.length>genreInput.maxLength)return notify('风格总长不能超过 80 字，请先缩短已有风格。')
   genreInput.value=value
   genreCaret=null
   editField('genre','genre')
   genreInput.focus()
  }
 }
}
new ResizeObserver(refreshGenres).observe(genreField)
function finishGenreEdit(){
 if(genreCaret===null)return
 genreCaret=null
 refreshGenres()
}
genreField.addEventListener('focusout',e=>{
 if(!genreField.contains(e.relatedTarget))finishGenreEdit()
})
genreInput.onkeydown=e=>{
 if(e.key==='Enter'&&!e.isComposing){finishGenreEdit();genreInput.blur()}
}
function editField(id,k){
 const s=current();s[k]=$(id).value
 if(k!=='note')batch.edited(s,k)
 if(!s.art&&['title','artist'].includes(k))art=fallback(s)
 changed()
 if(k==='genre')refreshGenres()
 else if(k!=='note')queue()
 rebuild()
}
for(const [id,k] of Object.entries(fields))$(id).oninput=e=>{
 if(k==='genre')genreCaret=e.inputType==='insertFromPaste'?null:genreInput.selectionStart
 editField(id,k)
}
on('openRYM',()=>{
 const s=current()
 if(s)return api('openRYM',s.artist,s.album)
})
$('genre').onpaste=e=>{
 const input=e.currentTarget,raw=e.clipboardData.getData('text/plain')
 const text=Genres.format(raw)
 const {selectionStart:start,selectionEnd:end}=input
 if(input.value.length-(end-start)+text.length>input.maxLength){
  e.preventDefault()
  return notify('风格总长不能超过 80 字，请缩短后再粘贴。')
 }
 if(text===raw)return
 e.preventDefault()
 if(!text)return
 input.setRangeText(text,start,end,'end')
 input.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertFromPaste'}))
}
const presets=[
 {text:'Best Album Pick',color:'#ffda89'},{text:'Best Track Pick',color:'#a9ebcf'},
 {text:'On Repeat',color:'#ffc2b5'},{text:'Hidden Gem',color:'#cfc0ff'},
 {text:'年度新人',color:'#acd9ff'},{text:'最爱现场',color:'#ffb8dc'}
]
const sameTag=(a,b)=>a.text===b.text&&a.color===b.color
function chip(el,tag){
 el.textContent=tag?.text||'＋ 标签'
 el.style.backgroundColor=tag?.color||''
 el.style.color=tag?badgeInk(tag.color):''
 el.title=tag?.text||'添加标签'
}
function showTagButtons(){
 for(const key of ['titleTag','albumTag'])chip($(key),current()[key])
}
let tagField
function editTag(field){
 if(playing||resumeOnLoad)pause()
 tagField=field
 $('tagHeading').textContent=field==='titleTag'?'歌名标签':'专辑标签'
 const tag=current()[field]
 $('clearTag').disabled=!tag
 const options=$('tagOptions')
 options.replaceChildren()
 const choose=t=>{
  $('tagText').value=t.text;$('tagColor').value=t.color;styleTagInput()
 }
 for(const t of [...presets,...(project.customTags||[])]){
  const b=add(options,'button','')
  b.type='button';chip(b,t);b.onclick=()=>choose(t)
 }
 choose(tag||{text:'',color:presets[field==='albumTag'?0:1].color})
 $('tagDialog').showModal()
}
function styleTagInput(){
 const color=$('tagColor').value
 $('tagText').style.backgroundColor=color
 $('tagText').style.color=badgeInk(color)
 $('applyTag').disabled=!$('tagText').value.trim()
}
for(const t of presets){
 const b=add($('swatches'),'button','')
 b.type='button';b.title=t.color;b.style.backgroundColor=t.color
 b.setAttribute('aria-label','选择颜色 '+t.color)
 b.onclick=()=>{$('tagColor').value=t.color;styleTagInput()}
}
$('tagText').oninput=$('tagColor').oninput=styleTagInput
function applyTag(t){
 if(t){
  project.customTags??=[]
  if(![...presets,...project.customTags].some(v=>sameTag(t,v)))project.customTags.unshift(t)
  current()[tagField]=t
 }else delete current()[tagField]
 $('tagDialog').close();showTagButtons();changed();rebuild()
}
$('tagForm').onsubmit=e=>{
 e.preventDefault()
 const text=$('tagText').value.trim()
 if(text)applyTag({text,color:$('tagColor').value})
}
on('titleTag',()=>editTag('titleTag'));on('albumTag',()=>editTag('albumTag'))
on('closeTags',()=>$('tagDialog').close());on('clearTag',()=>applyTag(null))

// Opt in for this session only. Never look up the next song during playback.
let lookupTimer,lookupGeneration=0
function scheduleLookup(autoplay=false){
 clearTimeout(lookupTimer)
 const version=++lookupGeneration,s=current(),hint=$('lyricHint')
 hint.textContent='也可拖入 LRC 文件'
 if(autoplay||!$('autoLookup').checked||!s||s.lyrics||s.missing||!s.title.trim()||MatchState.state(s).tried.includes('lyrics'))return
 lookupTimer=setTimeout(async()=>{
  if(s!==current()||s.lyrics||playing||exporting||document.querySelector('dialog[open]'))return
  hint.textContent='正在匹配…'
  try{
   const {title,artist,album,seconds}=s
   const {rows}=await api('searchLyrics',{title,artist,album,seconds})
   if(lookupGeneration===version&&current()===s&&!s.lyrics)
    hint.textContent=rows.length?'找到 '+rows.length+' 个版本，点「歌词版本」查看':'未匹配到歌词，可修改搜索词'
  }catch(e){
   if(lookupGeneration===version&&current()===s)hint.textContent='自动查询失败，可点「歌词版本」重试'
  }
 },650)
}
for(const id of ['autoLookup','song','artist'])$(id).onchange=()=>scheduleLookup()
function refreshLyrics(){
 batch.refresh()
 const s=current(),l=s?.lyrics
 if(!s)return
 $('lyricFile').textContent=l?'更换 LRC':'导入 LRC'
 $('lyricTools').hidden=!l
 $('lyricHint').hidden=$('autoLookupLabel').hidden=!!l
 if(!l)return
 $('showLyrics').checked=!l.hidden
 const kind=Lyrics.chineseLines(l)?'含中文译文':l.cues.some(c=>c.sub)?'双语':'单语'
 const status=!l.hidden&&!active?.lyrics?' · 片段内无歌词':''
 $('lyricName').textContent=kind+' · '+l.name+status
 $('lyricName').title=l.name
 $('lyricDelay').value=String(l.delay/1000)
}
function changeLyrics(l){
 const s=current()
 if(!s)return
 s.lyrics=l;batch.edited(s);changed();rebuild();scheduleLookup()
}
async function importLyrics(file,s=current()){
 if(!file)return
 if(!s)throw Error('请先选择一首歌曲。')
 const lyric=await api('readLyrics',file)
 if(!project.tracks.includes(s))return
 if(s===current())changeLyrics(lyric)
 else{s.lyrics=lyric;batch.edited(s);changed()}
}
function adjustLyrics(ms){
 const l=current()?.lyrics
 if(!l)return
 if(!Number.isFinite(ms))return refreshLyrics()
 changeLyrics({...l,delay:clamp(Math.round(ms),-3600000,3600000)})
}
on('lyricFile',async()=>{
 const s=current()
 if(playing)pause()
 const [file]=await api('select','lyrics')
 await importLyrics(file,s)
})
on('removeLyrics',()=>changeLyrics(null))
$('showLyrics').onchange=()=>changeLyrics({...current().lyrics,hidden:!$('showLyrics').checked})
on('earlier',()=>adjustLyrics(current().lyrics.delay-100))
on('later',()=>adjustLyrics(current().lyrics.delay+100))
$('lyricDelay').onchange=()=>adjustLyrics(Number($('lyricDelay').value)*1000)
$('lyricDelay').onkeydown=e=>{if(e.key==='Enter')e.target.blur()}

async function changeArt(file){
 if(!file||!current())return
 const s=current(),version=++artVersion
 s.art=await api('cover',file);batch.edited(s,'art')
 const pic=await artwork(s);if(s===current()&&version===artVersion){art=pic;rebuild()}
 queue();changed()
}
on('art',async()=>changeArt((await api('select','art'))[0]))
on('relink',async()=>{
 const [file]=await api('select','one');if(!file)return
 const info=await api('inspect',file),s=current()
 if(!s.lyrics)s.lyrics=info.lyrics
 delete s.matchReview;delete s.lyricReview
 Object.assign(s,{file,seconds:info.seconds,missing:false});s.duration=Math.min(s.duration,Timeline.floorStep(s.seconds))
 s.start=Math.min(s.start,Timeline.floorStep(s.seconds-s.duration));if(!s.art)s.art=info.art
 if(!s.date.trim())s.date=info.date
 changed();await select(s.id)
})
on('less',()=>trim(current().start-.1))
on('more',()=>trim(current().start+.1))
on('mark',()=>{
 const s=current(),at=readTime()
 // Reserve the preceding intro when marking a body cue.
 trim(s.start+at)
})
on('play',toggle);on('prev',()=>next(-1));on('next',()=>next(1))
function setLoop(value){
 loop=value;$('loop').setAttribute('aria-pressed',String(loop))
}
on('loop',()=>{
 const resume=playing
 position=readTime();stop();setLoop(!loop)
 if(position<0||position>=current().duration)position=0
 if(resume)return play()
 paint()
})
for(const field of ['intro','outro'])$(field).onchange=()=>{
 project[field]=$(field).checked;changed();queue();rebuild()
}
async function previewEdge(opening){
 const s=opening?included()[0]:included().at(-1)
 if(!s)return
 setLoop(false)
 await select(s.id,true,opening?-spanFor(s).head:s.duration-3)
}
on('watchIntro',()=>previewEdge(true));on('watchOutro',()=>previewEdge(false))
on('pauseEdge',toggle)
on('returnBody',()=>{previous=null;position=0;return play()})
on('previewPart',()=>{setLoop(false);position=current().duration-3;return play()})
on('new',async()=>{if(await canReplace())await replace(empty())})
on('example',async()=>{if(await canReplace())await replace({...empty(),introName:'小满',tracks:await api('demos')})})
const transferDialog=$('transferDialog'),transferBar=transferDialog.querySelector('progress')
window.studio.transfer((label,n)=>{
 if(!transferDialog.open){
  pause()
  transferBar.hidden=false
  $('showPackage').hidden=true
  $('stopTransfer').disabled=false;$('stopTransfer').textContent='取消'
  transferDialog.showModal()
 }
 $('transferTitle').textContent=label+' · '+n+'%'
 $('transferInfo').textContent=label.includes('解压')?'将创建独立的工程文件夹，保留原 ZIP。':'包含全部曲目、完整音频、歌词、封面和相关资料缓存。'
 transferBar.value=n
})
on('stopTransfer',async()=>{
 if(transferBar.hidden)return transferDialog.close()
 $('stopTransfer').disabled=true
 await api('stopTransfer')
})
transferDialog.oncancel=e=>{if(!transferBar.hidden){e.preventDefault();$('stopTransfer').click()}}
on('showPackage',()=>api('revealPackage'))
on('pack',async()=>{
 $('exportMenu').hidePopover()
 try{
  const result=await api('pack',project)
  if(!result)return transferDialog.close()
  transferBar.hidden=true;$('showPackage').hidden=false
  $('transferTitle').textContent='工程包已导出并通过校验'
  $('transferInfo').textContent=result.audio+' 份音频 · '+result.cache+' 份缓存\n'+result.file+'\n\n在另一台电脑上点击「打开」选择此 ZIP 即可。'
  $('stopTransfer').disabled=false;$('stopTransfer').textContent='关闭'
 }catch(e){transferDialog.close();throw e}
})
async function openProject(file){
 if(!await canReplace())return
 let result
 try{result=await api('open',file)}finally{transferDialog.close()}
 if(!result)return
 await replace(result.project,true)
 if(result.file)notify('已解压，后续保存到 '+result.file+'。原 ZIP 保持不变。')
}
on('open',()=>openProject())
on('save',()=>save());on('copy',()=>save(true))
for(const id of ['add','first'])on(id,async()=>importFiles(await api('select','audio')))
window.ondragover=e=>e.preventDefault()
window.ondrop=async e=>{
 e.preventDefault();if(exporting||document.querySelector('dialog[open]'))return
 const dropped=Array.from(e.dataTransfer.files)
 if(dropped.some(f=>/\.(zip|26playlist)$/i.test(f.name))){
  if(dropped.length!==1)return notify('请单独拖入一份工程或 ZIP 工程包。')
  return openProject(window.studio.file(dropped[0])).catch(report)
 }
 const lists=dropped.filter(f=>/\.txt$/i.test(f.name))
 if(lists.length>1)return notify('请一次拖入一份 TXT 排序文件。')
 const files=dropped.filter(f=>f!==lists[0]).map(f=>window.studio.file(f)).filter(Boolean)
 try{
  const pic=files.find(x=>/\.(jpe?g|png|webp)$/i.test(x))
  const lyrics=files.filter(x=>/[.]lrc$/i.test(x))
  const audio=files.filter(x=>x!==pic&&!lyrics.includes(x))
  const before=project.tracks.length
  if(await importFiles(audio)===false)return
  const fresh=project.tracks.slice(before)
  if(lyrics.length===1&&audio.length===0)await importLyrics(lyrics[0])
  else if(lyrics.length){
   const stem=x=>x.split(/[\\/]/).pop().replace(/[.][^.]+$/,'').toLowerCase()
   let missed=0
   for(const file of lyrics){
    const pool=audio.length?fresh:project.tracks
    const matches=pool.filter(s=>stem(s.file)===stem(file))
    const s=matches.length===1?matches[0]:fresh.length===1&&lyrics.length===1?fresh[0]:null
    if(s)await importLyrics(file,s)
    else missed++
   }
   if(missed)notify(missed+' 份歌词未匹配到唯一的同名音频，可选中曲目后单独拖入。')
  }
  if(pic)await changeArt(pic)
  if(lists.length)await previewOrder(lists[0])
 }catch(e){report(e)}
}
window.onkeydown=e=>{
 if(exporting||document.querySelector('dialog[open]')||$('exportMenu').matches(':popover-open'))return
 if((window.studio.mac?e.metaKey:e.ctrlKey)&&!e.altKey){const map={s:e.shiftKey?'copy':'save',o:'open',n:'new',i:'add',e:'export'};const action=map[e.key.toLowerCase()];if(action){e.preventDefault();$(action).click()}return}
 if(e.code==='Space'&&!e.target.matches('input,textarea')&&current()){e.preventDefault();if(!e.repeat)toggle()}
 if(e.altKey&&['ArrowUp','ArrowDown'].includes(e.key)&&!e.target.matches('input,textarea')){
  e.preventDefault();const i=project.tracks.indexOf(current());moveTrack(i,i+(e.key==='ArrowUp'?-1:1))
  $('queue').querySelector('.picked')?.scrollIntoView({block:'nearest'})
 }
}

const chapterText=$('chapterText'),chapterStatus=$('chapterStatus')
function chapterActions(){
 const disabled=!chapterText.value.trim()||chapterText.readOnly
 $('copyChapters').disabled=$('saveChapters').disabled=disabled
}
chapterText.oninput=()=>{chapterStatus.textContent='';chapterActions()}
on('chapters',()=>{
 $('exportMenu').hidePopover()
 const list=included()
 if(!list.length)return
 pause()
 $('chapterSummary').textContent=list.length+' 首 · '+durationClock(Timeline.total(project,list))
 chapterText.value=Timeline.chapters(project,list)
 chapterText.setSelectionRange(0,0)
 chapterText.scrollTop=0
 chapterStatus.textContent=''
 chapterActions()
 $('chapterDialog').showModal()
})
on('closeChapters',()=>$('chapterDialog').close())
async function outputChapters(copy){
 chapterText.readOnly=true
 chapterActions()
 chapterStatus.classList.remove('error')
 chapterStatus.textContent=''
 try{
  if(copy){
   await api('copyChapters',chapterText.value)
   chapterStatus.textContent='已复制到剪贴板'
  }else{
   const name=await api('saveChapters',project.title,chapterText.value)
   if(name)chapterStatus.textContent='已导出 · '+name
  }
 }catch(e){
  chapterStatus.classList.add('error')
  chapterStatus.textContent=escError(e)
 }finally{chapterText.readOnly=false;chapterActions()}
}
on('copyChapters',()=>outputChapters(true))
on('saveChapters',()=>outputChapters(false))
on('exportCurrent',()=>{$('exportMenu').hidePopover();$('single').click()})

const bytes=async(c,type='image/png')=>(await new Promise((ok,fail)=>c.toBlob(blob=>blob?ok(blob):fail(Error('画面编码失败')),type,.96))).arrayBuffer()
if(window.studio.mac)$('nativeEncoder').textContent='Apple VideoToolbox 优先'
const speedClock=t=>clock(Math.max(0,Math.round(t)))
let busy=false
async function exportVideo(single=false){
 if(busy||exporting)return
 const p=structuredClone(project),list=single?p.tracks.filter(s=>s.id===selected):p.tracks.filter(s=>s.enabled)
 if(!list.length)throw Error('请先选择至少一首要导出的歌曲')
 const all=p.tracks.filter(x=>x.enabled)
 const parts=list.map(s=>{
  const part=Timeline.span(s,p,all)
  if(!single&&part.invalid)throw Error(Timeline.issue(s,part))
  const track=bodyTrack(s,part.invalid?{head:0}:part)
  const issues=preflight(track,p,s.enabled?all.length:list.length).layout.issues
  if(issues.length)throw Error('第 '+(p.tracks.indexOf(s)+1)+' 首《'+s.title+'》的'+issues.join('、')+'超出排版空间，请调整后导出。')
  if(s.missing)throw Error(s.title+' 缺少音频，请重新定位')
  if(Layout.reviewLength(s.note)>380)throw Error(s.title+' 的乐评超过 380 字，请先删减')
  return {track,source:single?track:s,span:single?Timeline.span(track,p,[]):part}
 })
 pause();busy=true
 try{if(!await api('exportStart',single?list[0].title:p.title||'年度歌单'))return}finally{busy=false}
 exporting=true;cancelled=false
 const dialog=$('modal'),progress=dialog.querySelector('progress'),total=parts.reduce((sum,x)=>sum+Timeline.frames(x.span.length),0)
 $('showFile').hidden=true;$('cancel').textContent='取消导出';$('cancel').disabled=false
 progress.value=0;progress.hidden=false;$('jobTitle').textContent='正在导出 · 1080p / 30 fps';dialog.showModal()
 const target=canvas(1920,1080),started=performance.now()
 const routes=VideoExport.routes($('encoder').value,window.studio.mac)
 const seconds=()=>(performance.now()-started)/1000
 let frameCount=0,outgoing=null,mode,lastProgress=0
 const check=()=>{if(cancelled)throw Error('导出已取消')}
 try{
  for(const [i,s] of list.entries()){
   check();$('jobDesc').textContent=(i+1)+' / '+list.length+'  ·  '+s.title+'  ·  读取音频'
   const {source,track,span}=parts[i]
   const [pcm,image]=await Promise.all([api('clip',source,p.match,span),artwork(s)])
   const wall=span.head?await CoverWall.prepare(CoverWall.plan(all),check):null
   const n=all.indexOf(s)
   const screen=scene(track,p,image,pcmView(pcm),n<0?i:n,n<0?list.length:all.length,span)
   const count=Timeline.frames(span.length)
   const render={
    target,count,check,draw:frame=>screen.draw(target,(frame-span.head*30)/30,true,outgoing,true,wall),
    snapshot:()=>bytes(target,'image/jpeg'),send:(data,n)=>api('frame',data,n),
    progress:n=>{
     if(n!==count&&performance.now()-lastProgress<200)return
     lastProgress=performance.now()
     const done=frameCount+n,fps=done/seconds()
     progress.value=done/total
     const eta=done>=30?'  ·  '+Math.round(fps)+' fps  ·  预计剩余 '+speedClock((total-done)/fps):''
     $('jobDesc').textContent=(i+1)+' / '+list.length+'  ·  '+s.title+'\n'+Math.floor(progress.value*100)+'%'+eta
    }
   }
   let retry=false
   for(;;){
    check()
    if(!mode){
     do{mode=routes.shift()}while(!await VideoExport.supported(mode))
     check()
     if(qa)console.log('Encoder',mode)
    }
    const direct=VideoExport.direct(mode),codec=direct?'direct':mode
    $('jobTitle').textContent='正在导出 · 1080p / 30 fps · '+VideoExport.labels[mode]
    if(retry)await api('retryVideo',codec)
    else await api('start',pcm,codec)
    try{
     if(direct)await VideoExport.encode(mode,render)
     else await VideoExport.snapshots(render)
     check();await api('end')
     break
    }catch(e){
     check()
     if(!routes.length)throw e
     console.warn('Encoder failed',mode,escError(e))
     $('jobDesc').textContent=VideoExport.labels[mode]+' 不可用，正在切换编码器…'
     progress.value=frameCount/total
     mode=null;retry=true
    }
   }
   frameCount+=count
   outgoing=screen.endpoint(outgoing)
   if(qa)console.log('clip',i,s.title,screen.pages.length,frameCount)
  }
  check();$('jobDesc').textContent='正在合并音轨并核对视频时长…'
  $('cancel').disabled=true
  const dest=await api('finish')
  if(qa)console.log('Export stats',mode,total,seconds(),total/seconds())
  progress.value=1;$('jobTitle').textContent='导出完成 · '+VideoExport.labels[mode];$('jobDesc').textContent=durationClock(total/30)+'  ·  '+list.length+' 首  ·  用时 '+speedClock(seconds())+'\n'+dest
  $('showFile').hidden=false
  return dest
 }catch(e){
  await api('cancel');$('jobTitle').textContent=cancelled?'导出已取消':'导出失败'
 $('jobDesc').textContent=cancelled?'临时文件已清理。':escError(e);progress.hidden=true
  if(qa)throw e
 }finally{exporting=false;$('cancel').disabled=false;$('cancel').textContent='关闭'}
}
on('export',()=>exportVideo(false));on('single',()=>exportVideo(true))
on('cancel',async()=>{if(!exporting)return $('modal').close();cancelled=true;$('cancel').disabled=true;await api('cancel')})
$('modal').oncancel=e=>{if(exporting){e.preventDefault();$('cancel').click()}}
on('showFile',()=>api('reveal'))
window.studio.closing(()=>notify('请先取消导出或等待导出完成。'))
window.onbeforeunload=()=>{if(dirty&&!qa)api('saveDraft',project)}
async function trialGrain(){
 const s=current(),target=canvas(1920,1080)
 for(const strength of [0,.01,.025]){
  grainStrength=strength
  await api('exportStart','grain')
  const pcm=await api('clip',s,project.match,playable(s))
  await api('start',pcm.slice(0,96000*4))
  for(let i=0;i<120;i++){
   active.draw(target,2+i/30,true)
   await api('frame',await bytes(target,'image/jpeg'))
  }
  await api('end');console.log('grain',strength,await api('finish'))
 }
 await api('qaDone',true)
}
async function checkLayout(assert,screen){
 const g=canvas(1,1).getContext('2d'),last=project.tracks[3]
 const stress={...last,titleTag:project.tracks[0].titleTag}
 const profile=preflight(stress,project,128)
 assert(!profile.layout.issues.length,'双标签排版检查失败')
 const sample={...last,art:'',note:'听到Ambient的时候，我正经过河边。'.repeat(18)}
 const image=fallback(sample)
 const fallbackScene=scene(sample,project,image,null,101,128)
 fallbackScene.draw(screen,5,true)
 const bodyFrame=screen.toDataURL()
 scene(sample,{...project,author:'小满',introName:'河畔'},image,null,101,128).draw(screen,5,true)
 assert(screen.toDataURL()===bodyFrame,'正片画面不应显示署名或片头用户名')
 await api('qaImage','stress',await bytes(screen))
 const pages=fallbackScene.pages
 font(g,40)
 assert(pages.every(p=>p.rows.length<=5&&p.rows.every(line=>g.measureText(line).width<=992)),'跨页文字越界')
 const clean=s=>s.replace(/\s/g,'')
 assert(clean(pages.flatMap(p=>p.rows).join(''))===clean(sample.note),'乐评内容丢失')
 for(const color of ['#000000','#ffffff','#a7a7a7','#e22819']){
  const tile=canvas(48,48),ctx=tile.getContext('2d')
  ctx.fillStyle=color;ctx.fillRect(0,0,48,48)
  ctx.fillStyle='#00ff18';ctx.fillRect(0,0,3,3)
  const colors=sampleCover(tile)
  assert(brightness(rgb(colors[3]))>220,'对比度异常')
  if(color!=='#e22819')assert(saturation(rgb(colors[4]))<12,'中性色封面偏色')
 }
 const original={...last,title:'海'.repeat(120)}
 assert(preflight(original,project,4).layout.issues.includes('歌名'),'未报告超长歌名')
 const t=5
 active.draw(screen,t,true)
 const firstFrame=screen.toDataURL()
 active.draw(screen,14,true)
 active.draw(screen,t,true)
 assert(firstFrame===screen.toDataURL(),'重新定位同一帧的结果不一致')
 const movie=$('player').getBoundingClientRect()
 for(const [id,x] of [['prev',275],['play',412],['next',549],['seek',1316]]){
  const pt=[movie.left+movie.width*x/1920,movie.top+movie.height*960/1080]
  const target=document.elementFromPoint(...pt)
  assert(target?.id===id,'控件位置异常 '+id)
 }
 console.log('Checked color, text bounds, seek and control geometry')
}

function handoffPixels(screen){
 const g=screen.getContext('2d')
 return [[64,144,696,900],[1576,48,264,80],[800,920,1040,80]].map(r=>g.getImageData(...r).data)
}
function checkHandoff(assert,screen,prior,endFrame){
 const pixels=()=>handoffPixels(screen)
 active.draw(screen,0,true,prior)
 const start=pixels()
 let worst=0
 for(const [n,region] of start.entries()){
  for(let i=0;i<region.length;i++)worst=Math.max(worst,Math.abs(region[i]-endFrame[n][i]))
  assert(worst<=2,['封面或黑胶','曲目序号','进度条和时间码'][n]+'在切歌时跳变 '+worst)
 }
 const mid=active.endpoint(prior,sleeveTime/2)
 const target=active.endpoint(prior)
 const settled=active.endpoint(prior,sleeveTime)
 for(const k of ['side','y']){
  const start=prior.pose[k],end=target.pose[k],delta=end-start
  assert(settled.pose[k]===end,'封面未到位')
  if(!delta)assert(mid.pose[k]===start,'同尺寸封面不应移动')
  else{
   const fraction=(mid.pose[k]-start)/delta
   assert(fraction>.6&&fraction<.9,'封面中段没有提前减速')
  }
 }
 assert(mid.elapsed===prior.elapsed+sleeveTime/2&&target.elapsed===prior.elapsed+current().duration,'黑胶时钟重置')
 if(prior.accent!==target.accent)assert(mid.accent!==prior.accent&&mid.accent!==target.accent,'黑胶标签未渐变')
 active.draw(screen,.3,true,prior)
 const sample=pixels()
 active.draw(screen,1,true,prior)
 active.draw(screen,.3,true,prior)
 assert(pixels().every((region,n)=>region.every((v,i)=>v===sample[n][i])),'重复定位转场画面不一致')
 const interrupted=active.endpoint(prior,.3)
 active.draw(screen,0,true,interrupted)
 const resumed=pixels()
 for(const n of [1,2])assert(resumed[n].every((v,i)=>Math.abs(v-sample[n][i])<=3),'连续切歌丢失控件状态 '+n)
 console.log('Checked handoff',prior.pose.side,target.pose.side,target.elapsed,worst)
}

async function checkStudio(){
 const assert=(b,m)=>{if(!b)throw Error(m)}
 const png=async(name,c)=>api('qaImage',name,await bytes(c))
 console.log('Loaded',project.tracks.length,active?.pages.length)
 assert(active&&clip,'No audio or scene')
 const args=new URLSearchParams(location.search)
 if(args.get('grain')==='1')return trialGrain()
 const first=current().id
 const screen=canvas(1920,1080)
 let prior=null,endFrame
 for(const [i,s] of project.tracks.entries()){
  await select(s.id)
  if(prior)checkHandoff(assert,screen,prior,endFrame)
  active.draw(screen,s.duration,true,prior)
  endFrame=handoffPixels(screen)
  prior=active.endpoint(prior)
  active.draw(screen,[3.5,4,8,5][i],true)
  await png('track'+i,screen)
  console.log('layout',i,active.pages.length,active.layout.title?.size,active.layout.meta.rows[0]?.map(x=>x.run.size),active.palette)
  assert(!active.layout.issues.length,'排版失败 '+s.title)
 }
 await checkLayout(assert,screen)
 await select(first)
 if(args.get('showcase')==='1'){
  await api('qaSave',project)
  const started=performance.now()
  const out=await exportVideo()
  console.log('showcase',out,(performance.now()-started)/1000)
  await api('qaDone',!!out)
  return
 }
 const until=async(test,msg,limit=120)=>{
  for(let n=0;n<limit;n++){
   if(test())return
   await new Promise(r=>setTimeout(r,50))
  }
  throw Error(msg)
 }
 assert($('summary').textContent.includes('1:36')&&$('bodyStart').value==='0:06.0','片头片尾时长或正片起点错误')
 assert(clip.audio.data[0].length===26*48000&&active.lyrics.cues[1].ms===900,'片头偏移未应用')
 const originalOrder=project.tracks.slice()
 const openChapters=async()=>{
  $('exportMore').click()
  assert($('exportMenu').matches(':popover-open'),'导出菜单未打开')
  $('chapters').click()
  await until(()=>$('chapterDialog').open,'章节时间表未打开')
 }
 await openChapters()
 const generated=chapterText.value
 assert(generated.startsWith('0:00 南岸来信 - 末班渡轮\n0:26 June Arcade - Side B\n0:46 折返线 - 凌晨一点\n1:06 '),'章节起点或顺序错误')
 await api('qaScreen','chapters')
 chapterText.value='  ';chapterText.dispatchEvent(new Event('input'))
 assert($('copyChapters').disabled&&$('saveChapters').disabled,'空白章节仍可导出')
 chapterText.value=generated.replace('末班渡轮','末班渡轮（现场）')
 chapterText.dispatchEvent(new Event('input'))
 $('copyChapters').click()
 await until(()=>chapterStatus.textContent.includes('已复制'),'复制章节失败')
 $('saveChapters').click()
 await until(()=>chapterStatus.textContent.includes('已导出'),'导出章节失败')
 assert((await api('qaChapters')).every(text=>text===chapterText.value),'复制或导出未保留编辑内容')
 $('chapterDialog').close()
 originalOrder[1].enabled=false
 await openChapters()
 assert(chapterText.value.startsWith('0:00 南岸来信 - 末班渡轮\n0:26 折返线 - 凌晨一点')&&chapterText.value.split('\n').length===3,'未按当前勾选重新生成章节')
 $('chapterDialog').close()
 originalOrder[1].enabled=true
 console.log('Checked chapter text, editing, copy and TXT export')
 async function checkPackagePlayback(file,before){
  dirty=false
  await openProject(file)
  assert(clip&&project.tracks.every(s=>!s.missing&&/[/\\]audio[/\\]\d+\.wav$/.test(s.file)),'工程包未加载独立音频')
  assert(Timeline.chapters(project,included())===before,'工程包时间轴不一致')
  await play()
  await until(()=>playing&&readTime()>.3,'工程包试听时钟未启动')
  assert(clip.audio.data[0].some(v=>v!==0),'工程包音轨静音')
  pause()
  console.log('Checked portable ZIP open and playback',project.title,position)
 }
 async function checkPackage(){
  const before=Timeline.chapters(project,included())
  $('exportMore').click();$('pack').click()
  await until(()=>transferDialog.open&&transferBar.hidden,'导出工程包失败',400)
  assert(!$('showPackage').hidden&&$('transferTitle').textContent.includes('通过校验'),'工程包未完成校验')
  await api('qaScreen','package')
  transferDialog.close()
  await checkPackagePlayback(await api('qaPackage'),before)
 }
 const pendingImport=importFiles(['demo:0','demo:1'])
 assert($('importProgress').open,'批量导入未显示进度')
 $('importProgress').close()
 assert(await pendingImport===false&&project.tracks.length===originalOrder.length,'取消批量导入后仍添加了歌曲')
 const rejected=Array.from({length:86},(_,i)=>({name:'曲目 '+(i+1)+' [mqms2].mgg2.flac',reason:'QQ 音乐文件无法解码'}))
 showImportIssues(14,rejected)
 assert($('importSummary').textContent==='已导入 14 首 · 86 个文件未导入'&&
  $('importIssues').children.length===1&&$('importIssues').textContent.includes('曲目 86 '),'批量导入失败清单不完整')
 $('importDialog').close()
 const txtOrder=new File(['折返线 - 凌晨一点\n找不到 - 歌名\n南岸来信 - 末班渡轮'],'演出顺序.txt')
 const chooseFile=new DataTransfer()
 chooseFile.items.add(txtOrder)
 $('orderFile').files=chooseFile.files
 $('orderFile').dispatchEvent(new Event('change'))
 await until(()=>$('orderDialog').open,'选择 TXT 未打开排序预览')
 assert($('orderSummary').textContent.includes('匹配 2 首')&&$('orderRows').children.length===5,'排序预览统计错误')
 $('orderIssues').querySelector('details').open=true
 await new Promise(r=>setTimeout(r,100))
 await api('qaScreen','order')
 const pairButton=()=>$('orderIssues').querySelector('.pairStart')
 pairButton().click()
 assert($('pairDialog').open&&$('pairList').children.length===2,'已占用的曲目仍可配对')
 await new Promise(r=>setTimeout(r,100))
 await api('qaScreen','pair')
 $('pairSearch').value='harbor'
 $('pairSearch').dispatchEvent(new Event('input'))
 assert($('pairList').querySelectorAll('button').length===1,'配对搜索结果错误')
 $('pairList').querySelector('button').click()
 assert($('orderSummary').textContent.includes('手动 1 首')&&$('orderRows').children[3].textContent.includes('手动 · 第 2 行'),'手动选择未更新预览')
 pairButton().click()
 $('pairList').querySelector('button').click()
 assert($('orderRows').children[2].textContent.includes('手动 · 第 2 行'),'未更换配对')
 $('orderIssues').querySelector('.pairUndo').click()
 assert($('orderSummary').textContent.includes('跳过 1 行')&&!$('orderRows').querySelector('.paired'),'解除配对失败')
 pairButton().click()
 $('pairList').querySelector('button').click()
 $('orderCancel').click()
 assert(project.tracks.every((track,i)=>track===originalOrder[i]),'取消排序改动了歌单')
 const dropFile=new DataTransfer()
 dropFile.items.add(txtOrder)
 await window.ondrop(new DragEvent('drop',{dataTransfer:dropFile}))
 assert($('orderDialog').open&&!$('orderApply').disabled,'拖入 TXT 未生成可用预览')
 $('orderApply').click()
 await until(()=>clip?.key===key(current()),'排序后未更新片头音频')
 assert([2,1,0,3].every((from,i)=>project.tracks[i]===originalOrder[from])&&current().id===first,'排序改变了当前曲目或未匹配项')
 assert(clip.audio.data[0].length===20*48000,'排序后片头仍在原曲目')
 assert(genreOptions.firstElementChild?.textContent==='Indie Rock','排序后未推荐上一首的风格')
 await api('qaSave',project)
 const reordered=await api('qaOpen')
 assert(reordered.tracks.every((s,i)=>s.id===project.tracks[i].id&&s.note===project.tracks[i].note),'排序后保存工程丢失顺序或乐评')
 await previewOrder(txtOrder)
 assert($('orderApply').disabled,'重复导入相同的 TXT 仍然提示移动')
 $('orderCancel').click()
 await previewOrder(new File(['别名 - 末班渡轮\n折返线 - 凌晨一点'],'原顺序.txt'))
 pairButton().click()
 $('pairList').querySelector('button').click()
 assert(!$('orderApply').disabled&&$('orderRows').children[1].textContent.includes('手动 · 第 1 行'),'手动配对没有启用排序')
 $('orderApply').click()
 await until(()=>clip?.key===key(current())&&clip.audio.data[0].length===26*48000,'还原顺序后未恢复片头音频')
 console.log('Checked TXT order preview, cancellation, drop, persistence and intro reassignment')
 const originalLyrics=current().lyrics
 $('lyricSearch').click()
 await until(()=>$('lookupList').children.length===6,'在线歌词候选未载入')
 assert($('lookupForm').querySelector('input').value===current().title&&$('queryArtist').value===current().artist,'搜索词未自动填充')
 assert($('lookupList').firstElementChild.textContent.includes('同专辑')&&!$('useLyrics').disabled,'候选排序或同步歌词状态异常')
 assert($('lookupList').firstElementChild.textContent.includes('中文双语')&&!$('lookupFailed').textContent,'中文译文未优先显示')
 await new Promise(r=>setTimeout(r,200))
 await api('qaScreen','lookup')
 $('lookupProvider').value='qq';$('lookupProvider').dispatchEvent(new Event('change'))
 await until(()=>$('lookupList').children.length===1&&$('lookupLines').textContent.includes('漫步在岸边'),'单一来源筛选失败')
 $('lookupProvider').value='all';$('lookupProvider').dispatchEvent(new Event('change'))
 await until(()=>$('lookupList').children.length===6,'切回全部来源失败')
 $('listenLyrics').click()
 await until(()=>$('listenLyrics').textContent==='停止试听'&&$('lookupLines').querySelector('.now'),'选段试听未开始')
 assert($('lookupLines').querySelector('.now').textContent.includes('沿着水岸走'),'试听未按正片起点定位')
 $('lookupList').lastElementChild.click()
 assert($('listenLyrics').hidden&&$('useLyrics').disabled&&$('downloadLyrics').textContent==='下载 TXT','纯文本误作同步歌词')
 $('downloadLyrics').click()
 await until(()=>$('lookupStatus').textContent.includes('download.txt'),'TXT 保存失败')
 $('lookupList').firstElementChild.click()
 $('downloadLyrics').click()
 await until(()=>$('lookupStatus').textContent.includes('download.lrc'),'LRC 保存失败')
 assert(current().lyrics===originalLyrics,'下载覆盖了原歌词')
 $('useLyrics').click()
 await until(()=>!$('lookup').open&&current().lyrics.name.includes('网易云音乐 #1'),'同步歌词未写入工程')
 assert(active.lyrics.cues[0].ms===0,'候选歌词时间错位')
 const beforeEdits=current().lyrics
 $('editTranslations').click()
 await until(()=>$('translations').open,'译文编辑器未打开')
 const visible=()=>[...$('translationRows').querySelectorAll('.translationLine:not([hidden]) input')]
 assert(visible().length===6&&visible()[0].value==='沿着水岸走','正片译文筛选异常')
 const edit=(n,v)=>{const field=visible()[n];field.value=v;field.dispatchEvent(new Event('input'))}
 edit(0,'沿着河岸慢慢走');edit(3,'给窗边留一盏灯')
 assert(current().lyrics.cues[1].sub==='沿着水岸走','编辑草稿覆盖原歌词')
 await new Promise(r=>setTimeout(r,200))
 await api('qaScreen','translations')
 $('onlyClip').click();assert(visible().length===8,'完整歌词显示异常')
 $('exportTranslation').click()
 await until(()=>$('translationStatus').textContent.includes('已另存'),'双语 LRC 导出失败')
 $('saveTranslation').click()
 assert(active.lyrics.cues[0].sub==='沿着河岸慢慢走'&&active.lyrics.cues[3].sub==='给窗边留一盏灯','译文未更新')
 assert(beforeEdits.cues.every((c,i)=>c.ms===current().lyrics.cues[i].ms&&c.main===current().lyrics.cues[i].main),'修改译文影响原文或时间')
 await until(()=>$('translationRows').children.length===0,'关闭编辑器未清理')
 $('editTranslations').click();await until(()=>$('translations').open,'译文编辑器重开失败');edit(0,'放弃这次修改');$('cancelTranslation').click()
 assert(current().lyrics.cues[1].sub==='沿着河岸慢慢走','取消未还原译文')
 await api('qaSave',project)
 assert((await api('qaOpen')).tracks[0].lyrics.cues[4].sub==='给窗边留一盏灯','未能离线读取已选歌词')
 changeLyrics(originalLyrics)
 $('autoLookup').click()
 changeLyrics(null)
 await until(()=>$('lyricHint').textContent.includes('找到 6 个版本'),'缺歌词时自动查询失败')
 assert(!current().lyrics,'自动查询覆盖了本地选择')
 $('autoLookup').click();changeLyrics(originalLyrics)
 console.log('Checked search, automatic matching, timed audition, plain text, downloads and project persistence')
 const beforeBatch=structuredClone(project)
 const [ferry,hiddenSong,unselected,uncertain]=project.tracks
 hiddenSong.lyrics.hidden=true
 const keepLyrics=hiddenSong.lyrics
 unselected.enabled=false
 uncertain.title='Midnight Ferry';uncertain.lyrics=null;uncertain.date=''
 const keepArt=uncertain.art
 Object.assign(ferry,{date:'',genre:'自定风格',art:'',lyrics:null})
 await select(first)
 assert(!$('reviewStrip').hidden&&!$('reviewFill').hidden,'详情里缺少直接匹配与核对入口')
 assert($('batchStart').textContent.includes('3 首'),'联合匹配重复计算了缺项')
 await new Promise(r=>setTimeout(r,200))
 await api('qaScreen','unified')
 $('batchStart').click()
 await Promise.resolve()
 assert($('batchRows').querySelectorAll('.batchDetail').length===3&&
  [...$('batchRows').querySelectorAll('.batchDetail')].every(el=>el.textContent.startsWith('正在匹配')),'未并行启动三首歌')
 $('batchClose').click()
 await until(()=>$('batchHeading').textContent.includes('已停止')&&clip,'停止批量匹配失败')
 assert(!ferry.lyrics&&!unselected.lyricReview&&!uncertain.lyricReview,'停止后仍写入结果')
 $('batchClose').click()
 await until(()=>!$('batch').open,'无法关闭结果')
 $('reviewFill').click()
 await until(()=>ferry.lyrics&&!$('batch').open&&clip,'单曲匹配失败',240)
 const firstMatch=ferry.lyrics
 assert(firstMatch.name.includes('网易云音乐')&&active.lyrics.cues[0].sub==='沿着水岸走','未优先采用中译或未刷新预览')
 assert(ferry.genre==='自定风格'&&ferry.date==='2026.04.17'&&ferry.art.startsWith('data:image/jpeg;base64,'),'统一补全覆盖手动值或遗漏封面')
 assert($('batchStart').textContent.includes('2 首'),'未跳过已完成的曲目')
 $('batchStart').click()
 await until(()=>$('batchHeading').textContent.includes('匹配完成')&&clip,'继续匹配失败',240)
 assert(firstMatch===ferry.lyrics&&hiddenSong.lyrics===keepLyrics&&!hiddenSong.lyricReview,'覆盖已有歌词')
 assert(unselected.lyrics?.name.includes('LRCLIB')&&!uncertain.lyrics&&uncertain.lyricReview.state==='uncertain','单语回退或版本过滤错误')
 assert(!uncertain.date&&uncertain.art===keepArt,'不确定版本覆盖原资料')
 assert($('batchRows').children.length===4&&!$('batchCheck').hidden&&$('batchStart').hidden&&!$('batchRetry').hidden,'结果和显式重试状态异常')
 await new Promise(r=>setTimeout(r,200))
 await api('qaScreen','batch')
 $('batchClose').click()
 await until(()=>!$('batch').open,'无法关闭结果')
 await select(hiddenSong.id)
 await select(first)
 assert(!$('reviewStrip').hidden&&!$('reviewPlay').disabled,'直接点歌曲未能核对')
 $('reviewPlay').click()
 await until(()=>playing&&playOnce&&!upcoming&&position>0,'核对试听未限定正片')
 await until(()=>position>2,'正片试听未推进')
 await api('qaScreen','review')
 $('reviewPlay').click()
 await until(()=>!playing&&!playOnce,'未暂停正片试听')
 $('lyricSearch').click()
 await until(()=>$('lookupCount').textContent.includes('本机缓存')&&$('lookupList').children.length===6,'核对未复用歌词候选')
 $('downloadLyrics').click()
 await until(()=>$('lookupStatus').textContent.includes('download.lrc'),'缓存歌词无法下载')
 $('lookupClose').click()
 const field=k=>$('metaFields').querySelector('[data-key="'+k+'"]')
 $('metaStart').click()
 await until(()=>$('metaDialog').open&&$('metaCount').textContent.includes('本机缓存')&&field('genre'),'核对未复用资料候选')
 assert(!field('genre').checked&&field('art').disabled&&$('metaList').children.length===3,'未保护已有资料或未恢复封面')
 await new Promise(r=>setTimeout(r,200))
 await api('qaScreen','catalog')
 $('metaList').children[1].click()
 await until(()=>!$('metaCompare').hidden&&$('metaSource').textContent==='iTunes','切换曲库失败')
 assert(field('art').disabled&&!field('genre').checked,'纯文字来源不应提供封面')
 field('genre').click();$('metaApply').click()
 await until(()=>!$('metaDialog').open&&ferry.genre==='Alternative'&&clip,'单独更改风格失败')
 assert(ferry.date==='2026.04.17'&&$('genre').value==='Alternative','未勾选的资料被改写')
 const searchURL=new URL(await $('openRYM').onclick())
 assert(searchURL.searchParams.get('searchterm')===ferry.artist+' '+ferry.album,'RYM 搜索词与当前专辑不符')
 const multi='Dream Pop · Shoegaze · Indie Pop · Noise Pop'
 const pasteGenres=value=>{
  const data=new DataTransfer()
  data.setData('text/plain',value)
  $('genre').select()
  $('genre').dispatchEvent(new ClipboardEvent('paste',{clipboardData:data,cancelable:true}))
 }
 pasteGenres('Dream Pop, Shoegaze，Indie Pop\nNoise Pop')
 assert(ferry.genre===multi&&$('genre').value===multi&&!active.layout.issues.length,'多风格粘贴或排版错误')
 pasteGenres('Shoegaze,'+'a'.repeat(80))
 assert(ferry.genre===multi,'超长粘贴覆盖了已有风格')
 $('genre').blur()
 $('reviewNext').click()
 await until(()=>current()===hiddenSong&&!playing&&clip,'未切换到下一首待核对曲目')
 $('reviewNext').click()
 await until(()=>current()===unselected&&clip,'未切换到未勾选曲目')
 $('editTranslations').click()
 await until(()=>$('translations').open,'核对时无法编辑译文')
 edit(0,'手动补译');$('saveTranslation').click()
 await api('qaSave',project)
 await replace(await api('qaOpen'),true)
 assert(current().art===ferry.art&&current().genre===multi&&current().date==='2026.04.17','离线重开未保留资料')
 assert(current().matchReview.checked&&project.tracks[2].lyrics.cues[0].sub==='手动补译'&&$('batchReview').textContent.includes('2'),'核对进度或译文未保存')
 assert($('batchStart').hidden,'重开工程误将已匹配的缺项视作新任务')
 $('batchReview').click()
 await until(()=>$('batch').open&&$('batchProgress').hidden,'重新查看时触发了匹配')
 $('batchCheck').click()
 await until(()=>current()===project.tracks[2]&&clip,'未从待核对曲目继续')
 $('reviewNext').click()
 await until(()=>current()===project.tracks[3]&&clip,'无法核对没匹配到的曲目')
 $('reviewNext').click()
 await until(()=>$('batchReview').textContent==='全部已核对','核对未结束')
 $('date').value='2026';$('date').dispatchEvent(new Event('input'))
 assert(!current().matchReview.checked,'改动已核对资料后未重新标记')
 const extra={...ferry,id:'qa-copy',genre:'',art:'',enabled:false,matchReview:null,lyricReview:null}
 project.tracks.push(extra);await select(extra.id)
 assert($('batchStart').textContent.includes('1 首'),'追加歌曲时重复查询旧曲目')
 $('reviewFill').click()
 await until(()=>extra.art===ferry.art&&!$('batch').open&&clip,'单曲补缺未恢复缓存封面')
 assert(!extra.genre&&$('reviewFill').hidden&&$('batchStart').hidden,'风格为空时不应自动写入或提示补缺')
 const genreLabels=()=>[...genreOptions.children,...genreList.children].map(b=>b.textContent)
 assert(genreLabels().join(' · ')===multi&&!moreGenres.hidden,'未展示同专辑全部风格')
 genreInput.scrollIntoView({block:'nearest'})
 await new Promise(r=>setTimeout(r,120))
 await api('qaScreen','genres')
 moreGenres.click()
 assert(genreList.matches(':popover-open'),'更多风格未展开')
 const lastGenre=genreList.lastElementChild
 const bounds=lastGenre.getBoundingClientRect()
 assert(document.elementFromPoint(bounds.x+bounds.width/2,bounds.y+bounds.height/2)===lastGenre,'风格选项被遮挡')
 lastGenre.click()
 assert(extra.genre==='Noise Pop'&&!genreLabels().includes('Noise Pop'),'未添加风格或重复推荐')
 genreOptions.firstElementChild.click()
 assert(genreInput.value==='Noise Pop · Dream Pop'&&extra.genre===genreInput.value,'连续添加风格失败')
 const typeGenre=value=>{
  genreInput.value=value
  genreInput.dispatchEvent(new InputEvent('input',{inputType:'insertText',bubbles:true}))
 }
 typeGenre('Jazz, i')
 assert(genreLabels().includes('Indie Rock')&&genreLabels().includes('Indie Pop'),'输入未跨专辑匹配')
 typeGenre('Jazz, indie r')
 assert(genreLabels().join()==='Indie Rock','逐字筛选未更新')
 const suggestion=genreOptions.firstElementChild.getBoundingClientRect()
 const x=Math.round(suggestion.x+suggestion.width/2)
 await api('qaClick',x,x,Math.round(suggestion.y+suggestion.height/2))
 await until(()=>extra.genre==='Jazz · Indie Rock','点击补全选项时输入框丢失匹配')
 assert(extra.genre==='Jazz · Indie Rock'&&active.layout.meta.rows.flat().some(f=>f.run.rows.includes(extra.genre)),'风格补全未更新成片')
 typeGenre('自定义')
 assert(!genreLabels().length,'无关推荐未清空')
 genreInput.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}))
 assert(genreLabels().join(' · ')===multi&&extra.genre==='自定义','回车后未保留手填内容或恢复推荐')
 typeGenre('电子')
 // The hidden verification window has no OS focus, so model a tab to another field.
 genreInput.dispatchEvent(new FocusEvent('focusout',{relatedTarget:$('album'),bubbles:true}))
 assert(genreLabels().join(' · ')===multi&&extra.genre==='电子','切换输入框后未恢复推荐')
 typeGenre('')
 assert(genreLabels().join(' · ')===multi,'清空后未恢复专辑风格')
 console.log('Checked genre suggestions, overflow, appending and typeahead')
 $('metaStart').click()
 await until(()=>$('metaDialog').open&&field('genre')&&!field('genre').disabled,'无法手选 Deezer 风格')
 assert(!field('genre').checked,'空白风格默认应不勾选')
 field('genre').click();$('metaApply').click()
 await until(()=>!$('metaDialog').open&&extra.genre==='Dream Pop'&&clip,'手选 Deezer 风格失败')
 await replace(beforeBatch,true)
 console.log('Checked unified matching, stop/resume, cached versions, downloads, direct review, manual edits and offline reopen')
 const dragWave=async(id,delta)=>{
  const s=current(),r=$('wave').getBoundingClientRect()
  const box=$(id).getBoundingClientRect()
  const x=Math.round(id==='wave'?r.left+(s.start+10)*r.width/s.seconds:box.left+box.width/2)
  const dest=x+Math.round(delta*r.width/s.seconds)
  const y=Math.round(r.top+r.height/2)
  assert(document.elementFromPoint(x,y)?.id===id,'波形拖动热区异常 '+id)
  const oldKey=key(s)
  await api('qaClick',x,dest,y)
  await until(()=>key(s)!==oldKey&&clip?.key===key(s),'波形拖动未生效 '+id)
  assert($('trimTip').hidden&&!waveDrag,'松手后未退出拖动')
 }
 await dragWave('endGrip',-.7)
 assert(active.endpoint().transport.length==='0:19','播放器未四舍五入到整秒')
 assert(current().start===0&&current().duration===19.3&&+$('duration').value===19.3,'首曲拖动终点改变了起点或时长精度')
 assert(clip.audio.data[0].length===253*4800&&active.pages.at(-1).end===19.3,'小数时长与试听或乐评时间不一致')
 await dragWave('wave',1.2)
 assert(current().start===1.2&&current().duration===19.3&&$('bodyStart').value==='0:07.2','整体移动改变了时长')
 await api('qaScreen','trimhead')
 await select(project.tracks.at(-1).id)
 await dragWave('tailGrip',-1.3)
 assert(current().start===0&&current().duration===23.7&&finishAt()===28.7,'片尾拖动改变了固定的片尾长度')
 await dragWave('endGrip',.6)
 assert(current().start===0&&current().duration===24.3&&$('length').value==='24.3','片尾前的正片结束手柄异常')
 await api('qaScreen','trimtail')
 $('length').value='22.6';$('length').dispatchEvent(new Event('change'))
 await until(()=>clip?.key===key(current()),'输入小数时长后未载入')
 assert(active.endpoint().transport.length==='0:23','播放器未正确四舍五入')
 assert(current().duration===22.6&&+$('duration').value===22.6,'时长输入框与滑块不同步')
 await api('qaSave',project)
 const reload=await api('qaOpen')
 assert(reload.tracks[0].duration===19.3&&reload.tracks.at(-1).duration===22.6,'小数时长未随工程保存')
 console.log('Checked trim handles, decimal playback, moving and round trip')
 if(args.get('fractional')==='1'){
  reload.tracks=[reload.tracks[0],reload.tracks.at(-1)]
  await replace(reload,true)
  assert($('summary').textContent.includes('0:52.9'),'总时长未保留小数')
  await checkPackage()
  const external=await api('qaExternalPackage')
  if(external){
   await checkPackagePlayback(external,Timeline.chapters(project,included()))
   assert(project.title==='跨平台示例'&&current().lyrics&&$('summary').textContent.includes('0:52.9'),'跨平台工程恢复失败')
  }
  await api('qaSave',project)
  const start=performance.now()
  const movie=await exportVideo()
  console.log('Candidate export ms',performance.now()-start)
  await api('qaDone',!!movie)
  return
 }
 setDuration(25)
 await select(first)
 setDuration(20);trim(0)
 await until(()=>clip?.key===key(current()),'选段恢复失败')
 $('introName').value='河畔';$('introName').dispatchEvent(new Event('input'))
 await previewEdge(true)
 assert(playing&&readTime()< -5,'片头预览未从黑场开始')
 pause();seek(-3);await png('opening',$('player'))
 const frame=$('player').toDataURL()
 const firstWall=introWall
 assert(firstWall&&wallRequest.keys.length===included().length,'片头缺少入选封面')
 const repeated=[...included(),...Array.from({length:96},(_,i)=>({...current(),title:'歌 '+i}))]
 const repeatedPlan=CoverWall.plan(repeated)
 assert(repeatedPlan.keys.length===4,'同专辑多首歌重复占位')
 const repeatedWall=await CoverWall.prepare(repeatedPlan)
 active.draw(screen,-3,true,previous,true,repeatedWall)
 assert(screen.toDataURL()===frame,'同专辑多首歌改变了封面墙的大小或排列')
 const many=Array.from({length:100},(_,i)=>({title:'Album '+(i+1),artist:'',album:'Album '+(i+1)}))
 const rolling=await CoverWall.prepare(CoverWall.plan(many))
 for(const [name,t] of [['start',-5],['middle',-3],['end',-1]]){
  active.draw(screen,t,true,previous,true,rolling)
  await png('rolling'+name,screen)
 }
 seek(-2);assert(frame!==$('player').toDataURL(),'封面墙未移动')
 seek(-3);assert(frame===$('player').toDataURL(),'再次定位片头时画面发生变化')
 await api('qaScreen','titleeditor')
 const second=$('queue').querySelectorAll('input')[1]
 second.click();await prepareWall()
 assert(introWall!==firstWall&&wallRequest.keys.length===3&&!wallRequest.keys.includes(project.tracks[1].art),'未入选封面仍在片头中')
 $('queue').querySelectorAll('input')[1].click();await prepareWall()
 seek(-3);assert(frame===$('player').toDataURL(),'重新勾选后封面墙未恢复')
 seek(-.15);await play()
 await until(()=>readTime()>.12,'正片未连续播放')
 assert(playing&&readTime()<.6,'正片时钟偏移')
 pause()
 $('bodyStart').value='0:12.5';$('bodyStart').dispatchEvent(new Event('change'))
 await until(()=>clip&&clip.key===key(current()),'首曲截取失败')
 assert(current().start===6.5&&$('start').value==='0:06.5','片头与正片起点未联动')
 trim(0)
 await previewEdge(false)
 assert(playing&&position>=22&&clip.audio.data[0].length===30*48000,'片尾试听时长异常')
 seek(24.9)
 await until(()=>readTime()>25.2,'片尾时钟中断')
 pause()
 const preview=$('player')
 // Read a copy so repeated checks do not switch the player's rendering backend.
 const probe=canvas(1920,1080).getContext('2d',{willReadFrequently:true})
 function previewPixels(){
  probe.drawImage(preview,0,0)
  return probe.getImageData(0,0,1920,1080).data
 }
 seek(26);await png('closingfade',preview)
 seek(28-1/30)
 const beforeCredit=previewPixels()
 assert(beforeCredit.every((v,i)=>i%4===3||v===0),'版权切入前一帧应为纯黑')
 seek(28);await png('closing',preview)
 const pixels=previewPixels()
 let ink=0
 for(let i=0;i<pixels.length;i+=4){
  if(!(pixels[i]||pixels[i+1]||pixels[i+2]))continue
  const x=i/4%1920,y=Math.floor(i/4/1920)
  assert(x>1200&&x<1830&&y>930&&y<1020,'版权卡右下角以外仍有播放器或背景')
  ink++
 }
 assert(ink>500,'片尾版权文字未显示')
 const sameCard=()=>previewPixels().every((v,i)=>v===pixels[i])
 seek(30-1/30);assert(sameCard(),'片尾最后两秒画面未保持静止')
 seek(25.5);seek(28);assert(sameCard(),'重新定位片尾画面不一致')
 await select(first)
 $('intro').click();$('outro').click()
 await until(()=>clip&&clip.key===key(current()),'关闭片头后音频范围未恢复')
 assert($('summary').textContent.includes('1:25')&&clip.audio.data[0].length===20*48000,'正片时长变化')
 console.log('Checked titles, audio offset and trim controls')
 project.tracks.pop();queue();rebuild()
 assert(active.lyrics?.bilingual&&active.lyrics.cues[1].sub==='你在雾气里画了一艘船','未识别双语')
 $('showLyrics').click();assert(!active.lyrics,'歌词开关未隐藏')
 $('showLyrics').click();assert(active.lyrics?.bilingual,'歌词开关未恢复')
 adjustLyrics(-100);assert(active.lyrics.cues[1].ms===3000,'歌词提前失败')
 adjustLyrics(0)
 $('queue').querySelector('input').click()
 assert(included().length===2&&$('summary').textContent.includes('2 首'),'勾选后时长未更新')
 $('queue').querySelector('input').click()
 moveTrack(0,2)
 assert(current().id===first&&project.tracks[2].id===first,'排序改变选中曲目')
 moveTrack(2,0)
 const originalNote=current().note
 const writeNote=value=>{
  $('note').value=value
  $('note').dispatchEvent(new Event('input'))
 }
 writeNote('前半\n两行\n\n后半一行')
 assert(active.pages.length===2&&active.pages[0].rows.join('|')==='前半|两行','乐评换行和手动分页冲突')
 assert($('count').textContent.startsWith('8 / 380')&&$('pagebuttons').children.length===2,'分页计数错误')
 $('pagebuttons').children[1].click()
 assert(position===10&&$('pagebuttons').children[1].classList.contains('active')&&active.pages[1].rows[0]==='后半一行','手动分页定位错误')
 writeNote('前半\n两行\n后半一行')
 assert(active.pages.length===1&&active.pages[0].rows.length===3,'删除空行未合并乐评页')
 writeNote(originalNote)
 $('pagebuttons').children[2].click()
 assert(position===10&&+$('seek').value===10,'乐评页定位失败 '+position)
 await play()
 await until(()=>readTime()>10.2,'音频时钟未启动')
 pause()
 assert(position>10.1&&position<12,'播放时钟异常 '+position)
 console.log('Checked playback and pagination',position)
 const rect=$('player').getBoundingClientRect()
 const click=(x,x2=x)=>api('qaClick',...[x,x2].map(px=>Math.round(rect.left+rect.width*px/1920)),Math.round(rect.top+rect.height*960/1080))
 await click(deck.x+deck.skip)
 await until(()=>current()===project.tracks[1]&&clip,'下一首热区失效')
 await click(deck.x-deck.skip)
 await until(()=>current().id===first&&clip,'上一首热区失效')
 await click(deck.left+30,deck.left+(deck.right-deck.left)*.7)
 await until(()=>Math.abs(position-14)<.18,'进度条拖动未命中 '+position)
 await click(deck.x)
 await until(()=>playing,'播放热区失效')
 await click(deck.x)
 await until(()=>!playing,'暂停热区失效')
 console.log('Checked native mouse input',position)
 editTag('titleTag')
 $('tagOptions').children[1].click()
 $('tagForm').requestSubmit()
 assert(current().titleTag.text==='Best Track Pick','预设未应用')
 editTag('titleTag');applyTag(null)
 assert(!current().titleTag,'移除失败')
 editTag('titleTag')
 $('tagText').value='年度私藏';$('tagColor').value='#aedcfc';styleTagInput()
 $('tagForm').requestSubmit()
 assert(current().titleTag.color==='#aedcfc'&&project.customTags.length===1,'自定义标签未保存')
 seek(3.5)
 const capture=async name=>{
  await new Promise(r=>setTimeout(r,250))
  await api('qaScreen',name)
 }
 await capture('editor')
 await png('preview',$('player'))
 editTag('albumTag');await capture('dialog');$('tagDialog').close()
 seek(18.5);await play()
 await until(()=>!!upcoming?.node,'未能预载下一首歌')
 const scheduled=upcoming.when
 await until(()=>current().id!==first&&readTime()>.2,'连续切歌失败')
 assert(playing&&anchor===scheduled&&previous&&current()===project.tracks[1],'缺少预加载转场')
 pause()
 assert(active.lyrics&&!active.lyrics.bilingual,'单语歌词识别失败')
 seek(4);await png('mono',$('player'))
 console.log('Checked timed handoff and lyrics',position)
 await select(project.tracks[2].id)
 assert(!active.lyrics,'无歌词布局错误')
 await png('instrumental',$('player'))
 await select(first)
 adjustLyrics(100)
 const items=project.tracks
 items[0].duration=15;items[1].duration=20;items[2].duration=60
 items[0].start=2.6;items[2].start=1.2
 ;[items[1],items[2]]=[items[2],items[1]]
 await api('qaSave',project);await replace(await api('qaOpen'),true)
 assert(project.introName==='河畔'&&!project.intro&&!project.outro,'片头片尾设置未保存')
 assert(current().titleTag.text==='年度私藏'&&current().albumTag.text==='Best Album Pick'&&project.customTags[0].color==='#aedcfc','工程标签读写失败')
 assert(active.lyrics?.cues[1].ms===600&&current().lyrics.delay===100,'未保留歌词偏移或片段定位异常')
 adjustLyrics(0)
 assert(active.lyrics.cues[1].ms===500,'原曲起点匹配失败')
 assert(current().start===2.6&&project.tracks[1].duration===60,'工程读写错误')
 ;[project.tracks[1],project.tracks[2]]=[project.tracks[2],project.tracks[1]]
 assert(active.pages.at(-1).end===15,'时间错误')
 console.log('Pages',active.pages.map(x=>[x.start,x.end,x.rows.length]))
 if(location.search.includes('quick')){await checkPackage();await api('qaDone',true);return}
 const out=await exportVideo()
 assert(!!out,'缺少输出');console.log('Verified',out)
 await api('qaDone',true)
}
async function boot(){
 try{
  document.documentElement.classList.toggle('mac',window.studio.mac)
  // Canvas needs every script available before the first measurement, including
  // songs that are not yet visible in the editor.
  const fonts=[...document.fonts].filter(face=>face.family.includes('Noto Sans'))
  if(qa&&new Set(fonts.map(face=>face.family)).size!==3)throw Error('缺少内置字体')
  const loading=fonts.map(face=>face.load())
  if(qa)await Promise.all(loading)
  else await Promise.allSettled(loading)
  const draft=qa?null:await api('draft')
  await replace(draft||{...empty(),introName:'小满',tracks:await api('demos')},!!draft)
  dirty=!!draft
  if(qa)await checkStudio()
 }catch(e){
  console.error(e.stack);notify(escError(e))
  if(qa)await api('qaDone',false)
 }
}
boot()

