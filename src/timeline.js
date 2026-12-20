'use strict'
// Track start is the first audible sample. Body time zero is the instant
// the opening logo lands. All playback and rendering use that same origin.
const Timeline=(()=>{
 const intro=6,introHold=3,outro=5,audioFade=3
 const cardAt=outro-2
 function outroFrame(t){
  const fade=(start,end)=>{
   const x=Math.max(0,Math.min(1,(t-start)/(end-start)))
   return x*x*(3-2*x)
  }
  // Subtracting a fractional body duration can put the cut a few ulps early.
  return {player:1-fade(0,1.5),black:fade(0,2.3),showCredit:t>=cardAt-1e-9}
 }
 // One editing step is exactly 3 video frames or 4800 stereo samples.
 const frames=seconds=>Math.round(seconds*10)*3
 const floorStep=seconds=>Math.floor(seconds*10+1e-8)/10
 const snap=seconds=>Math.round(seconds*10)/10
 function resizeLimit(s,part){
  // If the enabled titles cannot fit even the minimum duration, allow
  // editing the body alone. The existing export warning remains in effect.
  const end=part.available-s.start>=15-1e-8?part.available:s.seconds
  return Math.max(15,Math.min(60,floorStep(end-s.start)))
 }
 function resize(s,part,duration){
  return {start:s.start,duration:Math.max(15,Math.min(resizeLimit(s,part),snap(duration)))}
 }
 function move(s,part,start){
  const limit=part.available>=s.duration?part.available:s.seconds
  return {start:Math.max(0,Math.min(floorStep(limit-s.duration),snap(start))),duration:s.duration}
 }
 function span(s,p,list){
  const head=list[0]===s&&p.intro!==false?intro:0
  const tail=list.at(-1)===s&&p.outro!==false?outro:0
  return range(s,head,tail)
 }
 function range(s,head,tail){
  const length=snap(head+s.duration+tail)
  const bodyStart=Math.round((s.start+head)*1e6)/1e6
  const available=s.seconds-head-tail
  const invalid=s.start+length>s.seconds+.002
  return {head,tail,length,bodyStart,available,invalid}
 }
 function issue(s,part){
  if(!part.invalid)return ''
  const edges=[part.head&&'片头',part.tail&&'片尾'].filter(Boolean).join('和')
  const fix=part.available>=s.duration?'请提前起点':part.available>=15?'请缩短正片或更换音频':'请更换音频'
  return '《'+s.title+'》含'+edges+'需 '+part.length+' 秒，起点后仅剩 '+Math.max(0,s.seconds-s.start).toFixed(1)+' 秒。'+fix+'，也可关闭'+edges+'。'
 }
 function total(p,list){
  return list.length?snap(list.reduce((n,s)=>n+s.duration,0)+(p.intro!==false?intro:0)+(p.outro!==false?outro:0)):0
 }
 function chapters(p,list){
  const pad=n=>String(n).padStart(2,'0')
  const label=(value,fallback)=>value.replace(/[\r\n\u2028\u2029]+/g,' ').trim()||fallback
  let frame=0
  return list.map(s=>{
   // Round each absolute cut only once. The first song plays over the intro.
   const t=Math.round(frame/30),minutes=Math.floor(t/60)
   const time=(minutes<60?minutes:Math.floor(minutes/60)+':'+pad(minutes%60))+':'+pad(t%60)
   frame+=frames(span(s,p,list).length)
   return time+' '+label(s.artist,'未知音乐家')+' - '+label(s.title,'未命名曲目')
  }).join('\n')
 }
 return {intro,outro,introHold,audioFade,outroFrame,span,range,issue,total,chapters,frames,floorStep,resizeLimit,resize,move}
})()
if(typeof module!=='undefined')module.exports=Timeline
