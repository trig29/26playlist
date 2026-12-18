const fs=require('node:fs'),path=require('node:path'),os=require('node:os')
const {execFileSync:run}=require('node:child_process')
process.chdir(path.join(__dirname,'..'))
const pkg=require('../package.json')
const tool=t=>path.join(os.homedir(),'.local/opt/ffmpeg-9.0.2/node_modules/@seankit',t+'-darwin-arm64')
const drawIcon=()=>{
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
 const dir='.build/Playlist.iconset'
 fs.mkdirSync(dir,{recursive:true})
 for(const s of [16,32,128,256,512])for(const factor of [1,2]){
  const n=s*factor
  run('ffmpeg',['-v','error','-y','-f','rawvideo','-pixel_format','rgba','-video_size','1024x1024','-i','pipe:0','-frames:v','1','-vf','scale='+n+':'+n+':flags=lanczos',dir+'/icon_'+s+'x'+s+(factor===2?'@2x':'')+'.png'],{input:pixels})
 }
 run('iconutil',['-c','icns',dir,'-o','.build/Playlist.icns'])
}
if(process.platform!=='darwin'||process.arch!=='arm64')throw Error('仅适用于 Apple Silicon macOS')
const dir='dist/mac-arm64-'+pkg.version,dest=dir+'/26playlist.app',contents=dest+'/Contents',res=contents+'/Resources',root=res+'/app'
fs.mkdirSync(dir,{recursive:true})
drawIcon()
run('ditto',['node_modules/electron/dist/Electron.app',dest])
fs.rmSync(res+'/default_app.asar',{force:true})
fs.mkdirSync(root+'/tools',{recursive:true})
for(const f of ['src','Resources','package.json'])fs.cpSync(f,root+'/'+f,{recursive:true})
for(const f of ['LICENSE','LICENSES.chromium.html'])fs.copyFileSync('node_modules/electron/dist/'+f,res+'/'+f)
for(const t of ['ffmpeg','ffprobe']){
 fs.copyFileSync(tool(t)+'/bin/'+t,root+'/tools/'+t)
 for(const file of ['LICENSE','README.md','BUILDINFO.json'])fs.copyFileSync(tool(t)+'/'+file,root+'/tools/'+t+'-'+file)
}
fs.copyFileSync('.build/Playlist.icns',res+'/Playlist.icns')
const plist=contents+'/Info.plist'
for(const [key,value] of Object.entries({
 CFBundleDisplayName:'26playlist',CFBundleName:'26playlist',CFBundleIdentifier:'local.trig29.playlist26',
 CFBundleExecutable:'26playlist',CFBundleIconFile:'Playlist.icns',CFBundleVersion:pkg.version,CFBundleShortVersionString:pkg.version,
 LSApplicationCategoryType:'public.app-category.video'
}))run('plutil',['-replace',key,'-string',value,plist])
run('plutil',['-remove','ElectronAsarIntegrity',plist])
fs.renameSync(contents+'/MacOS/Electron',contents+'/MacOS/26playlist')
run('codesign',['--force','--deep','--sign','-',dest],{stdio:'inherit'})
run('codesign',['--verify','--strict','--deep',dest],{stdio:'inherit'})
run('ditto',['-c','-k','--keepParent',dest,'dist/26playlist-'+pkg.version+'-mac-arm64.zip'])
console.log(path.resolve(dest))
