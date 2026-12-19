'use strict'
const {execFileSync:run}=require('node:child_process')
module.exports=function icon(){
 const pixels=Buffer.alloc(1024*1024*4)
 for(let j=0;j<1024;j++)for(let i=0;i<1024;i++){
   const x=i-511.5,y=j-511.5,r=Math.hypot(x,y)
   const mask=Math.hypot(Math.max(0,Math.abs(x)-232),Math.max(0,Math.abs(y)-232))
   if(mask>218)continue
   const p=(i+1024*j)*4,ref=Math.pow(Math.sin(Math.atan2(y,x)+.6),10)
   const gl=.5+.5*Math.sin(r*.63),a=(x-y+1024)/2048
   let col=[41+94*a,102+76*a,110+43*a]
   if(r<370)col=[15,24,32].map(c=>c+8*gl+ref*38)
   if(r<164)col=[249,212,149]
   for(let m=-2;m<=2;m++)if(Math.hypot(x-m*42,Math.max(0,Math.abs(y)-[30,75,97,57,19][m+2]))<13)col=[15,34,44]
   pixels.set([...col,255],p)
 }
 return n=>run('ffmpeg',['-v','error','-f','rawvideo','-pixel_format','rgba','-video_size','1024x1024','-i','pipe:0','-frames:v','1','-vf','scale='+n+':'+n+':flags=lanczos','-f','image2pipe','-c:v','png','pipe:1'],{input:pixels,maxBuffer:8*1024*1024})
}
