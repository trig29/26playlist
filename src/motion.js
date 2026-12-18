'use strict'
// Absolute-time curves keep preview, scrubbing and offline frames identical.
const Motion=(()=>{
 const unit=n=>Math.max(0,Math.min(1,n))
 // Peak speed at one third of the journey. Velocity and acceleration
 // both reach zero before the logo rests at either end.
 function travel(f){
  const x=unit(f)
  return unit(1-(1-x)**5*(1+5*x+15*x*x))
 }
 function logo(amount,width,zoom,center){
  const u=unit(amount),bend=u*(1-u)
  const left=960-width*zoom/2
  // Shrink before docking, grow after leaving the corner. Limit the phase
  // offset for wide titles so even their left edge travels monotonically.
  const lead=Math.min(.4,1.5*(left-104)/Math.max(1,width*(zoom-1)))
  const scale=1+(zoom-1)*(u-lead*bend)
  const x=104+(left-104)*u+width*(zoom-1)*lead*bend/2
  const y=88+(center-88)*u-224*bend
  return {x,y,scale}
 }
 function sleeve(from,to,f){
  const x=unit(f)
  // Concentrate motion in the middle of the dissolve, with flat ends.
  const a=x**3,b=(1-x)**3
  const size=5*a/(5*a+b),lift=3*a/(3*a+b)
  return {side:from.side+(to.side-from.side)*size,y:from.y+(to.y-from.y)*lift}
 }
 // Titles and their badges travel together. All delays use body time.
 function info(t){
  return {title:travel((t-.30)/.58),artist:travel((t-.46)/.54),meta:travel((t-.62)/.52)}
 }
 // Phase spans [-1, 1] even when short pages compress the handoff.
 // Each line gives the outgoing copy 1/3 and incoming copy 2/3 of its turn.
 function reviewLine(phase,n,count){
  const handoff=-.16+(count<2?0:n/(count-1)-.5)*1.04
  const incoming=phase>=handoff
  const x=unit((phase-handoff)/(incoming ? .64 : -.32))
  const opacity=x*x*(3-2*x)
  const dy=incoming?10*(1-travel(x)):-6*(1-opacity)
  return {incoming,opacity,dy}
 }
 return {travel,logo,sleeve,info,reviewLine}
})()
if(typeof module!=='undefined')module.exports=Motion
