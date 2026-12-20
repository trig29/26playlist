'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const VideoExport=require('../src/encoder.js')

test('自动直编、指定平台编码和 x264 兼容模式',async()=>{
 assert.equal(VideoExport.routes('auto',true)[0],'hardware')
 assert.equal(VideoExport.routes('native',false)[0],'nvenc')
 assert.equal(VideoExport.routes('native',true)[0],'videotoolbox')
 assert.deepEqual(VideoExport.routes('software',false),['software','x264'])
 assert.deepEqual(VideoExport.routes('x264',false),['x264'])
 assert.equal(await VideoExport.supported('hardware'),false)
})

test('兼容路径并行生成快照，乱序完成时仍按画面顺序发送',async()=>{
 const pending=[],sent=[]
 let at=0
 await VideoExport.snapshots({
  count:15,draw:i=>{at=i},check(){},progress(){},
  snapshot:()=>{
   const i=at
   pending.push(i)
   return new Promise(resolve=>setTimeout(()=>resolve(i),i%2?0:5))
  },
  send:async (i,n)=>{
   assert(pending.length<=4)
   assert.equal(n,1)
   assert.equal(pending.shift(),i)
   sent.push(i)
  }
 })
 assert.deepEqual(sent,Array.from({length:15},(_,i)=>i))
})

test('直编限制批次、回收帧，拒绝丢帧和乱序输出',async t=>{
 const oldFrame=global.VideoFrame,oldEncoder=global.VideoEncoder
 t.after(()=>{global.VideoFrame=oldFrame;global.VideoEncoder=oldEncoder})
 let fault,closed=0,freed=0
 global.VideoFrame=class{
  constructor(canvas,init){Object.assign(this,init)}
  close(){freed++}
 }
 global.VideoEncoder=class{
  constructor({output}){this.output=output}
  configure(config){assert.equal(config.avc.format,'annexb')}
  encode(frame,{keyFrame}){
   const i=Math.round(frame.timestamp*30/1e6)
   if(fault==='drop'&&i===62)return
   this.output({type:keyFrame?'key':'delta',byteLength:1,copyTo:data=>{data[0]=i},
    timestamp:fault==='order'&&i===9?0:frame.timestamp})
  }
  async flush(){}
  close(){closed++}
 }
 const sent=[],settings={draw(){},count:63,check(){},progress(){},send:async(bytes,count)=>{
  assert.equal(bytes.byteLength,count)
  assert(count<=8)
  sent.push(...new Uint8Array(bytes))
 }}
 await VideoExport.encode('hardware',settings)
 assert.equal(freed,63)
 assert.deepEqual(sent,Array.from({length:63},(_,i)=>i))
 fault='drop'
 await assert.rejects(VideoExport.encode('hardware',settings),/丢帧/)
 fault='order'
 await assert.rejects(VideoExport.encode('hardware',settings),/乱序/)
 assert.equal(closed,3)
})
