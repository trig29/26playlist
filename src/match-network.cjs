'use strict'
const {setTimeout:wait}=require('node:timers/promises')

// Share slots across search, lyrics, album metadata and image hosts. Count
// response bodies, not just the time it takes fetch() to return headers.
function createNetwork({storeInterval=3100,backoff=400}={}){
 const queues=new Map()
 function acquire(source,signal){
  signal.throwIfAborted()
  if(!queues.has(source))queues.set(source,{active:0,waiting:[],next:0,blocked:0})
  const q=queues.get(source)
  return new Promise((resolve,reject)=>{
   function start(){
    signal.removeEventListener('abort',cancel)
    q.active++
    resolve(q)
   }
   function cancel(){
    q.waiting.splice(q.waiting.indexOf(start),1)
    reject(signal.reason)
   }
   if(q.active<2)start()
   else{q.waiting.push(start);signal.addEventListener('abort',cancel,{once:true})}
  })
 }
 return async function run(source,signal,load,timeout=15000){
  for(let attempt=0;;attempt++){
   const q=await acquire(source,signal)
   try{
    signal.throwIfAborted()
    if(source==='it'){
     while(q.next>Date.now())await wait(q.next-Date.now(),undefined,{signal})
     q.next=Date.now()+storeInterval
    }
    if(q.blocked>Date.now())throw Error('请求频繁，请稍后重试')
    const deadline=AbortSignal.any([signal,AbortSignal.timeout(timeout)])
    const result=await load(deadline)
    deadline.throwIfAborted()
    return result
   }catch(e){
    signal.throwIfAborted()
    if(e.status===429)q.blocked=Date.now()+1000*Math.min(86400,Math.max(1,Number(e.retryAfter)||60))
    const transient=e instanceof TypeError||e.name==='TimeoutError'||e instanceof SyntaxError||e.status===408||e.status>=500||e.transient
    if(!transient||attempt>=2)throw e
   }finally{
    q.active--
    q.waiting.shift()?.()
   }
   await wait(backoff*2**attempt,undefined,{signal})
  }
 }
}
function httpError(res){
 return Object.assign(Error('HTTP '+res.status),{status:res.status,retryAfter:res.headers.get('retry-after')})
}
module.exports={createNetwork,httpError}
