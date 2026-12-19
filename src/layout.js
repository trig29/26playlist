'use strict'
const Layout=(()=>{
 const spacing=s=>s.replace(/([\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}])(?=[A-Za-z0-9])|([A-Za-z0-9])(?=[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}])/gu,'$1$2\u2006')
 const segmenter=new Intl.Segmenter('zh',{granularity:'grapheme'})
 const clusters=s=>Array.from(segmenter.segment(s),v=>v.segment)
 function canBreak(a,b){
  if(!a||!b)return true
  if(/[（“‘《【(\[]$/u.test(a)||/^[，。！？、；：”’》】）),.!?;:\]]/u.test(b))return false
  if(/[\p{Script=Latin}0-9'’]$/u.test(a)&&/^[\p{Script=Latin}0-9'’]/u.test(b))return false
  if(/\d$/.test(a)&&/^[.:]/.test(b)||/[.:]$/.test(a)&&/^\d/.test(b))return false
  return true
 }
 function type(g,size,weight=400){g.font=weight+' '+size+'px -apple-system, "PingFang SC","Microsoft YaHei",sans-serif'}
 function metric(g,s,numeric=false){
  if(!numeric)return g.measureText(s).width
  const slot=g.measureText('0').width
  return Array.from(s).reduce((w,c)=>w+(/\d/.test(c)?slot:g.measureText(c).width),0)
 }
 // Single line first. Two-line candidates are ranked by measured balance
 // with a separate width budget for a sticker on the final line.
 function fit(g,raw,width,weight,one,two=[],tail=0,numeric=false){
  const s=spacing(raw.trim())
  if(s.length>2048)return null
  const measure=t=>metric(g,t,numeric)
  for(const size of one){
   type(g,size,weight)
   const w=measure(s)
   if(w+tail<=width)return {rows:[s],size,weight,widths:[w],height:Math.ceil(1.16*size)}
  }
  if(!two.length||s.length>512)return null
  const a=clusters(s),cuts=[]
  for(let i=1;i<a.length;i++)if(canBreak(a[i-1],a[i])){
   const l=a.slice(0,i).join('').trimEnd(),r=a.slice(i).join('').trimStart()
   if(l&&r)cuts.push([l,r])
  }
  for(const size of two){
   type(g,size,weight)
   if(measure(s)>width*2-tail+size)continue
   let best=null,cost=Infinity
   for(const [l,r] of cuts){
    const left=measure(l),right=measure(r)
    const score=Math.abs(left-right-tail)+(right>left?size*.3:0)
    if(left<=width&&right+tail<=width&&score<cost){
     cost=score;best={rows:[l,r],size,weight,widths:[left,right],height:Math.ceil(2.32*size)}
    }
   }
   if(best)return best
  }
  return null
 }
 function sizes(a,b,step=2){
  const list=[]
  for(let k=a;k>b;k-=step)list.push(k)
  return [...list,b]
 }
 function sticker(g,tag,large){
  if(!tag)return null
  const px=large?17:13,h=large?46:38
  const run=fit(g,tag.text,large?520:410,600,sizes(large?25:22,16,1))
  return run?{tag,run,px,h,w:Math.ceil(run.widths[0])+px*2}:null
 }
 function tagged(g,str,w,weight,one,two,badge,gap){
  const run=fit(g,str,w,weight,one,two,badge?badge.w+gap:0)
  if(run){
   const extra=badge?Math.max(0,badge.h-run.size*1.16):0
   return {...run,badge,gap,extra,height:Math.ceil(run.height+extra)}
  }
  if(!badge||badge.w>w)return null
  const plain=fit(g,str,w,weight,one,two)
  return plain&&{...plain,badge,gap,below:true,height:plain.height+badge.h+6}
 }
 function genreLines(g,value,w,one){
  const single=fit(g,value,w,500,one)
  if(single)return single
  const parts=spacing(value).split(' · ')
  // Wrap between styles and suppress the separator at the line break.
  for(const size of sizes(26,20)){
   type(g,size,500)
   let best=null
   for(let i=1;i<parts.length;i++){
    const rows=[parts.slice(0,i).join(' · '),parts.slice(i).join(' · ')]
    const widths=rows.map(row=>metric(g,row))
    if(Math.max(...widths)<=w&&(!best||Math.max(...widths)<Math.max(...best.widths)))
     best={rows,widths,size,weight:500,height:Math.ceil(2.32*size)}
   }
   if(best)return best
  }
  return null
 }
 function fields(g,s,tag,issues){
  const data=[['专辑',s.album||(tag?'未填写专辑':'')],['发行日期',s.date],['音乐风格',s.genre]].filter(f=>f[1])
  if(!data.length)return {rows:[],height:0}
  function field(label,value,w,compact=false){
   const one=sizes(compact?28:36,compact?20:28)
   const run=label==='专辑'?tagged(g,value,w,500,one,sizes(26,20),tag,14):
    label==='音乐风格'&&value.includes(' · ')?genreLines(g,value,w,one):fit(g,value,w,500,one,sizes(26,20),0,label==='发行日期')
   return run&&{label,run,w}
  }
  // Reserve minimum widths for date and genre before growing the album.
  const available=1000-(data.length-1)*44
  const plans=[[...data.map(()=>available/data.length)]]
  if(data.length===3)plans.push([418,226,268],[480,216,216],[548,186,178],[584,162,166],[244,220,448],[240,440,232])
  if(data.length===2)plans.push([588,368],[684,272],[760,196],[330,626],[220,736])
  let best=null,bestScore=-Infinity
  for(const widths of plans){
   const row=data.map(([l,v],i)=>field(l,v,widths[i]))
   if(row.some(f=>!f||f.run.below))continue
   const score=row.reduce((sum,f)=>sum+f.run.size-(f.run.rows.length-1)*6,0)-2*(36-Math.min(...row.map(f=>f.run.size)))
   if(score>bestScore){bestScore=score;best=row}
   if(score===36*data.length)break
  }
  if(best)return {rows:[best],height:Math.max(88,38+Math.max(...best.map(f=>f.run.height)))}
  // Two compact rows with inline captions keep the review baseline fixed.
  const separate=s.genre?.includes(' · ')&&data.length===3&&field('专辑',s.album||'未填写专辑',588,true)&&field('发行日期',s.date,210,true)
  const groups=separate?[data.slice(0,2),data.slice(2)]:data.length>1?[data.slice(0,1),data.slice(1)]:[data]
  const rows=groups.map(group=>group.map(([label,value])=>{
   const span=separate&&group.length===2?(label==='专辑'?652:316):(1000-32*(group.length-1))/group.length
   const caption=label==='专辑'?64:106
   const f=field(label,value,span-caption,true)
   if(!f){issues.push(label);return null}
   return {...f,w:span,caption}
  }).filter(Boolean))
  const heights=rows.map(r=>Math.max(30,...r.map(f=>f.run.height)))
  return {rows,heights,height:heights.reduce((a,b)=>a+b,0)+12*(rows.length-1)}
 }
 function compute(g,s,project,total){
  const issues=[]
  const tag=sticker(g,s.titleTag,true),albumTag=sticker(g,s.albumTag,false)
  if(s.titleTag&&!tag)issues.push('歌名标签')
  if(s.albumTag&&!albumTag)issues.push('专辑标签')
  const meta=fields(g,s,albumTag,issues)
  const space=330-meta.height
  let title,artist
  for(const compact of [false,true]){
   title=tagged(g,s.title||'未命名曲目',1000,650,compact?[66]:sizes(84,66),sizes(compact?48:56,34),tag,22)
   artist=fit(g,s.artist||'未知音乐家',628,500,sizes(compact?30:44,28),sizes(compact?30:34,24))
   if((title?.height||0)+(artist?.height||0)+28<=space)break
  }
  if(!title)issues.push('歌名')
  if(!artist)issues.push('音乐家')
  const headerSpace=1816-193-128-2*Math.max(2,String(total).length)*24
  const by=project.author?fit(g,project.author,Math.min(480,headerSpace*.42),500,sizes(26,18),[20,18]):null
  if(project.author&&!by)issues.push('署名')
  const header=fit(g,project.title||'年度歌单',headerSpace-(by?Math.max(...by.widths)+45:0),600,sizes(34,22),[23,22,20,18])
  if(!header)issues.push('歌单标题')
  const th=title?.height||0,ah=artist?.height||0
  if(th+ah+28>space)issues.push('歌名、音乐家与资料栏组合')
  const free=space-th-ah
  const top=170+Math.min(12,Math.max(0,(free-28)*.25))
  const yArtist=top+th+Math.max(10,Math.min(28,(free-(top-170))*.44))
  return {issues,meta,title,artist,header,by,top,yArtist,yMeta:500-meta.height}
 }
 function reviewLines(g,str,width){
  const result=[]
  for(const paragraph of spacing(str).split('\n')){
   const a=clusters(paragraph)
   if(!a.length)result.push('')
   for(let i=0;i<a.length;){
    let j=i+1,cut=0
    while(j<=a.length&&g.measureText(a.slice(i,j).join('')).width<=width){
     if(canBreak(a[j-1],a[j]))cut=j
     j++
    }
    const end=j>a.length?a.length:cut||Math.max(i+1,j-1)
    result.push(a.slice(i,end).join('').trim());i=end
   }
  }
  return result
 }
 function reviewLength(note){
  return Array.from(note.replace(/^[^\S\r\n]+$/gm,'').replace(/[\r\n]/g,'')).length
 }
 function paginateSection(g,section,result){
  const src=clusters(section)
  while(src.length){
   const rest=src.join('').trim()
   if(!rest)break
   if(reviewLines(g,rest,992).length<=5){result.push(rest);break}
   const target=Math.round(src.length/Math.max(2,Math.ceil(src.length/95)))
   let best=-1,cost=Infinity
   for(let i=1;i<=Math.min(110,src.length-1);i++){
    const c=Math.abs(target-i)+(/[。！？.!?…\n]/.test(src[i-1])?0:/[，；,、]/.test(src[i-1])?6:15)+(/[。，！？、”’）]/.test(src[i])?28:0)
    if(c<cost&&canBreak(src[i-1],src[i])&&reviewLines(g,src.slice(0,i).join('').trim(),992).length<=5){cost=c;best=i}
   }
   if(best<0){
    best=Math.min(95,src.length)
    while(best>1&&reviewLines(g,src.slice(0,best).join(''),992).length>5)best--
   }
   const page=src.splice(0,best).join('').trim()
   if(page)result.push(page)
  }
 }
 function reviewPages(g,note,seconds){
  type(g,40)
  const result=[]
  // Each blank line ends a section. Automatic breaks stay within that section.
  for(const section of note.replace(/\r\n?/g,'\n').split(/\n(?:[^\S\n]*\n)+/)){
   if(section.trim())paginateSection(g,section.trim(),result)
  }
  if(!result.length)result.push('')
  const counts=result.map(reviewLength)
  const total=counts.reduce((sum,n)=>sum+n,0)||1
  let pos=0
  return result.map((page,i)=>{
   const start=seconds*pos/total
   pos+=counts[i]
   return {start,end:i===result.length-1?seconds:seconds*pos/total,rows:reviewLines(g,page,992)}
  })
 }
 function copyright(project){
  const owner=project.author?.trim()||project.introName?.trim()||'My'
  const year=project.title?.match(/(?<!\d)(?:19|20)\d{2}(?!\d)/)?.[0]||'2026'
  return owner+' Playlist © '+year
 }
 return {compute,reviewLength,reviewPages,spacing,clusters,canBreak,fit,sizes,type,copyright}
})()
if(typeof module!=='undefined')module.exports=Layout
