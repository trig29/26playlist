'use strict'
// A clip starts with its own IDR. Annex B is copied into MP4 without a JPEG
// round trip. Only accept display-order output: the muxer assigns a 30 Hz clock.
const VideoExport=(()=>{
 const labels={hardware:'直编 · 硬件优先',software:'软件直编',nvenc:'NVIDIA NVENC',videotoolbox:'Apple VideoToolbox',x264:'CPU · x264'}
 function routes(choice,mac){
  const native=mac?'videotoolbox':'nvenc'
  if(choice==='x264')return ['x264']
  if(choice==='software')return ['software','x264']
  if(choice==='native')return [native,'hardware','software','x264']
  return ['hardware','software',native,'x264']
 }
 const direct=mode=>mode==='hardware'||mode==='software'
 const config=mode=>({codec:'avc1.640028',width:1920,height:1080,framerate:30,bitrate:mode==='hardware'?4600000:6500000,
  hardwareAcceleration:'prefer-'+mode,latencyMode:'quality',avc:{format:'annexb'}})
 async function supported(mode){
  if(!direct(mode))return true
  try{return (await VideoEncoder.isConfigSupported(config(mode))).supported}
  catch{return false}
 }
 async function encode(mode,{target,count,draw,send,check,progress}){
  let packets=[],received=0,sent=0,error
  const encoder=new VideoEncoder({
   output(chunk){
    if(error)return
    if(!chunk.byteLength||(!received&&chunk.type!=='key')||Math.round(chunk.timestamp*30/1e6)!==received){
     error=Error('编码器返回了乱序或不完整的视频帧')
     return
    }
    const data=new Uint8Array(chunk.byteLength)
    chunk.copyTo(data)
    packets.push(data);received++
   },
   error:e=>{error=e}
  })
  function verify(){
   check()
   if(error)throw error
  }
  async function drain(){
   if(!packets.length)return
   const batch=packets;packets=[]
   const bytes=new Uint8Array(batch.reduce((n,b)=>n+b.length,0))
   let offset=0
   for(const packet of batch){bytes.set(packet,offset);offset+=packet.length}
   await send(bytes.buffer,batch.length)
   sent+=batch.length;progress(sent)
  }
  async function wait(flush=false){
   let timer,listener
   try{
    const ready=flush?encoder.flush():new Promise(ok=>{
     listener=ok;encoder.addEventListener('dequeue',ok,{once:true})
    })
    await Promise.race([ready,new Promise((_,reject)=>{
     timer=setTimeout(()=>reject(Error('视频编码器响应超时')),10000)
    })])
   }finally{
    clearTimeout(timer)
    if(listener)encoder.removeEventListener('dequeue',listener)
   }
   verify()
  }
  try{
   encoder.configure(config(mode))
   for(let i=0;i<count;i++){
    verify()
    draw(i)
    const frame=new VideoFrame(target,{timestamp:Math.round(i*1e6/30),duration:Math.round((i+1)*1e6/30)-Math.round(i*1e6/30)})
    try{encoder.encode(frame,{keyFrame:i%60===0})}finally{frame.close()}
    // Bound both the native queue and any internal lookahead. Avoid flushing
    // small batches, which serializes the GPU and forces extra keyframes.
    if(i-received>=48){
     await wait(true)
     if(received!==i+1)throw Error('编码器丢帧')
    }else if(encoder.encodeQueueSize>=8)await wait()
    if(packets.length>=8)await drain()
   }
   await wait(true)
   if(received!==count)throw Error('编码器丢帧')
   await drain()
  }finally{if(encoder.state!=='closed')encoder.close()}
 }
 // Compatibility path: overlap four snapshots, preserving presentation order.
 async function snapshots({count,draw,snapshot,send,check,progress}){
  const pending=[]
  let sent=0
  async function drain(){
   const data=await pending.shift()
   check();await send(data,1);progress(++sent)
  }
  for(let i=0;i<count;i++){
   check();draw(i)
   const next=snapshot()
   next.catch(()=>{})
   pending.push(next)
   if(pending.length===4)await drain()
  }
  while(pending.length)await drain()
 }
 return {labels,routes,supported,direct,encode,snapshots}
})()
if(typeof module!=='undefined')module.exports=VideoExport
