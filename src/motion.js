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
  // The sleeve reaches its final size slightly ahead of its vertical rest.
  const size=1-(1-x)**4*(1+4*x),lift=1-(1-x)**3*(1+3*x)
  return {side:from.side+(to.side-from.side)*size,y:from.y+(to.y-from.y)*lift}
 }
 return {travel,logo,sleeve}
})()
if(typeof module!=='undefined')module.exports=Motion
