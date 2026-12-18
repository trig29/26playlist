'use strict'
// Both the audio decoder and the export timeline have fixed clocks. Cache the
// raw bands on that grid, so seeking and skipped preview frames never change them.
function makeSpectrum(audio){
 const rate=48000, fps=30, size=4096, count=27, history=8
 const permutation=new Uint16Array(size),windowFn=new Float32Array(size)
 const re=new Float64Array(size),im=new Float64Array(size)
 const cosine=new Float64Array(size/2),sine=new Float64Array(size/2)
 const cache=new Map(),edges=Array.from({length:count+1},(_,i)=>40*2**(i/3-.166666667))
 for(let i=0;i<size;i++){
  permutation[i]=(permutation[i>>1]>>1)|((i&1)*(size>>1))
  const phase=2*Math.PI*i/size
  windowFn[i]=.5-.5*Math.cos(phase)
  if(i<size/2){cosine[i]=Math.cos(phase);sine[i]=-Math.sin(phase)}
 }
 function analyse(frame){
  if(cache.has(frame))return cache.get(frame)
  const power=new Float64Array(count)
  for(const samples of audio.data){
   im.fill(0)
   const start=frame*(rate/fps)-size/2
   for(let j=0;j<size;j++)re[permutation[j]]=(samples[start+j]||0)*windowFn[j]
   for(let block=2;block<=size;block*=2){
    const half=block/2,step=size/block
    for(let p=0;p<size;p+=block)for(let j=0;j<half;j++){
     const l=p+j,r=l+half,k=j*step
     const ar=re[r]*cosine[k]-im[r]*sine[k],ai=re[r]*sine[k]+im[r]*cosine[k]
     re[r]=re[l]-ar;im[r]=im[l]-ai;re[l]+=ar;im[l]+=ai
    }
   }
   // Integrate energy including fractional FFT bins at the band edges.
   for(let j=0;j<count;j++){
    const lo=edges[j]*size/rate,hi=edges[j+1]*size/rate
    for(let k=Math.round(lo);k<hi+.5;k++){
     const fraction=Math.min(k+.5,hi)-Math.max(k-.5,lo)
     power[j]+=fraction*(re[k]**2+im[k]**2)
    }
   }
  }
  const level=power.map((p,j)=>{
   const db=10*Math.log10(1e-12+p*16/(1.5*size*size*audio.data.length))
   const tilt=1.25*(j/3-3)
   return Math.min(1,Math.max(0,(db+62+tilt)/55))**1.5
  })
  cache.set(frame,level)
  return level
 }
 return time=>{
  const frame=Math.max(0,Math.floor(time*fps+1e-6)),levels=new Float32Array(count)
  // Quick attack, softer release. Finite history avoids stale peaks after a seek.
  for(let d=0;d<=Math.min(frame,history);d++){
   const row=analyse(frame-d),decay=(1-d/(history+1))**1.7
   for(let j=0;j<count;j++){
    const v=.76*row[j]+.12*((row[j-1]??row[j])+(row[j+1]??row[j]))
    levels[j]=Math.max(levels[j],v*decay)
   }
  }
  return levels
 }
}
if(typeof module!=='undefined')module.exports=makeSpectrum
