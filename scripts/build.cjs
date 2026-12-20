const fs=require('node:fs'),path=require('node:path'),os=require('node:os')
const {execFileSync:run}=require('node:child_process')
process.chdir(path.join(__dirname,'..'))
const pkg=require('../package.json')
const tool=t=>path.join(os.homedir(),'.local/opt/ffmpeg-9.0.2/node_modules/@seankit',t+'-darwin-arm64')
const drawIcon=()=>{
 const render=require('./icon.cjs')()
 const dir='.build/Playlist.iconset'
 fs.mkdirSync(dir,{recursive:true})
 for(const s of [16,32,128,256,512])for(const factor of [1,2]){
  const n=s*factor
  fs.writeFileSync(dir+'/icon_'+s+'x'+s+(factor===2?'@2x':'')+'.png',render(n))
 }
 run('iconutil',['-c','icns',dir,'-o','.build/Playlist.icns'])
}
if(process.platform!=='darwin'||process.arch!=='arm64')throw Error('仅适用于 Apple Silicon macOS')
const appFiles=require('./app-files.cjs')
const dir=appFiles.appDirectory(process.cwd(),'mac-arm64')
const dest=dir+'/26playlist.app',contents=dest+'/Contents',res=contents+'/Resources',root=res+'/app'
fs.mkdirSync(dir,{recursive:true})
drawIcon()
run('ditto',['node_modules/electron/dist/Electron.app',dest])
fs.rmSync(res+'/default_app.asar',{force:true})
fs.mkdirSync(root+'/tools',{recursive:true})
appFiles.copy(process.cwd(),root,pkg)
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
