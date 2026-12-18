// 80 bpm. Staggered electric piano, bass, felt mallets and two delay taps.
const {execFileSync}=require('node:child_process')
const rate=24000,mix=new Float32Array(62*rate),beat=.75
const chords=[[38,50,57,61,64,66],[33,49,56,59,64,68],[35,50,54,57,61,66],[31,47,54,57,62,66],
 [40,50,55,59,62,66],[33,49,55,59,62,64],[38,50,57,61,64,66],[38,50,54,57,61,64]]
const tune=[[1,76],[1.5,74],[2.5,69],[3.75,73],[5,71],[6.5,68],[7,64],
 [8,66],[9.5,69],[10,73],[11,76],[12,78],[13.5,76],[14,74],[15,71],
 [16,67],[17,69],[18.5,71],[19,74],[20,76],[21,73],[22,71],[23.5,69],[24,66],[25,64],[27,62]]
function key(b,n,amp,d,soft=false){
 const start=Math.round((.42+b*beat)*rate),omega=2*Math.PI*440*2**((n-69)/12)
 for(let i=0;i<d*rate&&i+start<mix.length;i++){
  const t=i/rate,x=omega*t,env=(1-Math.exp(-t*(soft?8:170)))*Math.exp(-t*3/d)*Math.min(1,(d-t)/.25)
  const v=Math.sin(x+.47*Math.sin(x*2.001)*Math.exp(-3*t))+.17*Math.sin(2.003*x)+.11*Math.sin(.998*x)
  mix[start+i]+=amp*env*v
 }
}
for(let bar=0;bar<21;bar++){
 const b=bar*4,c=chords[bar%8]
 key(b,c[0],.15,3.5,true)
 c.slice(1).forEach((n,j)=>key(b+j*.042,n,.063,3.25))
 if(bar%8>=2&&bar%8<7){
  key(b+1.5,c[2],.045,1.35);key(b+2.5,c[4],.048,1.65)
  key(b+3,c[0]+12,.052,.73)
 }
}
for(const b of [0,32,64])for(const [time,n] of tune)key(b+time,n,.153,2.4)
const data=new Float32Array(mix.length)
for(let j=0;j<data.length;j++){
 const t=j/rate,fade=Math.min(1,Math.max(0,(t-.42)/3)**1.6,(62-t)/2)
 data[j]=fade*(mix[j]+.18*(mix[j-13500]||0)+.11*(mix[j-22500]||0)+.07*(mix[j-3581]||0))
}
execFileSync('ffmpeg',['-loglevel','error','-y','-f','f32le','-ar',String(rate),'-ac','1','-i','pipe:0','-c:a','pcm_s16le','Resources/demo3.wav'],{input:Buffer.from(data.buffer)})
