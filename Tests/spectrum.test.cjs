const test=require('node:test'),assert=require('node:assert/strict')
const spectrum=require('../src/spectrum.js')
function tone(f,until=2){
 const a=Float32Array.from({length:96000},(_,i)=>i<until*48000?.35*Math.sin(2*Math.PI*i*f/48000):0)
 return {data:[a,a.map(t=>-t)]}
}
const peak=a=>a.indexOf(Math.max(...a))
test('静音时各频段归零',()=>{
 assert(spectrum(tone(0))(.5).every(v=>v===0))
})
test('低中高频落入对应的三分之一倍频带，立体声反相不会抵消',()=>{
 for(const [freq,index] of [[80,3],[640,12],[10240,24]]){
  const a=spectrum(tone(freq))(.5)
  assert.equal(a.length,27);assert.equal(peak(a),index)
  assert(Math.max(...a)>.4)
 }
})
test('回落平滑，停止后归零，拖动定位与按帧播放一致',()=>{
 const audio=tone(640,1),a=spectrum(audio)
 const levels=Array.from({length:46},(_,i)=>a(i/30))
 assert(levels[31][12]>levels[35][12]&&levels[35][12]>0)
 assert(levels[42].every(v=>v===0))
 assert.deepEqual(spectrum(audio)(35/30),levels[35])
 assert.deepEqual(a(31/30),levels[31])
})
