'use strict'
// Track start is the first audible sample. Body time zero is the instant
// the opening logo lands. All playback and rendering use that same origin.
const Timeline=(()=>{
 const intro=6,hold=3
 // Stretch the entire return cue by 2×, keeping the final hold independent.
 const returnDelay=.32,returnDuration=1.68,outro=returnDelay+returnDuration+hold
 function returnProgress(t){
  return Math.max(0,Math.min(1,(t-returnDelay)/returnDuration))
 }
 function span(s,p,list){
  const head=list[0]===s&&p.intro!==false?intro:0
  const tail=list.at(-1)===s&&p.outro!==false?outro:0
  const length=head+s.duration+tail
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
  return list.length?list.reduce((n,s)=>n+s.duration,0)+(p.intro!==false?intro:0)+(p.outro!==false?outro:0):0
 }
 return {intro,outro,hold,returnProgress,span,issue,total}
})()
if(typeof module!=='undefined')module.exports=Timeline
