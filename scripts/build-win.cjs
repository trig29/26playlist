'use strict'
const fs=require('node:fs'),path=require('node:path'),{execFileSync:run}=require('node:child_process')
const {createHash}=require('node:crypto')
const {downloadArtifact}=require('@electron/get')
const {extract}=require('@electron-internal/extract-zip')
const {NtExecutable,NtExecutableResource,Resource,Data}=require('resedit')
const pkg=require('../package.json')
const root=path.resolve(__dirname,'..'),dist=path.join(root,'dist')
const appFiles=require('./app-files.cjs')
const output=appFiles.appDirectory(root,'win-x64')
const archive=path.join(dist,'26playlist-'+pkg.version+'-win-x64.zip')
const version=pkg.devDependencies.electron
const hash=file=>createHash('sha256').update(fs.readFileSync(file)).digest('hex')

function brand(dir){
 const original=path.join(dir,'electron.exe')
 const exe=NtExecutable.from(fs.readFileSync(original),{ignoreCert:true})
 const res=NtExecutableResource.from(exe)
 const render=require('./icon.cjs')()
 const icons=[16,24,32,48,64,128,256].map(size=>new Data.RawIconItem(render(size),size,size,32))
 const [group]=Resource.IconGroupEntry.fromEntries(res.entries)
 Resource.IconGroupEntry.replaceIconsForResource(res.entries,group.id,group.lang,icons)
 const [info]=Resource.VersionInfo.fromEntries(res.entries)
 info.setFileVersion(pkg.version)
 info.setProductVersion(pkg.version)
 for(const lang of info.getAllLanguagesForStringValues()){
  info.setStringValues(lang,{ProductName:pkg.productName,FileDescription:pkg.productName,
   InternalName:pkg.name,OriginalFilename:pkg.name+'.exe',CompanyName:pkg.productName})
 }
 info.outputToResourceEntries(res.entries)
 res.outputResource(exe)
 fs.writeFileSync(path.join(dir,pkg.name+'.exe'),Buffer.from(exe.generate()))
 fs.unlinkSync(original)
 fs.renameSync(path.join(dir,'electron_wer.dll'),path.join(dir,pkg.name+'_wer.dll'))
}
async function build(){
 const checksums=require('electron/checksums.json')
 const zip=await downloadArtifact({version,checksums,platform:'win32',arch:'x64',artifactName:'electron'})
 if(hash(zip)!==checksums['electron-v'+version+'-win32-x64.zip'])throw Error('Electron 校验失败')
 fs.mkdirSync(dist,{recursive:true})
 const stage=fs.mkdtempSync(path.join(dist,'.windows-'))
 const dir=path.join(stage,pkg.name),app=path.join(dir,'resources','app')
 try{
  await extract(zip,{dir})
  fs.unlinkSync(path.join(dir,'resources','default_app.asar'))
  fs.mkdirSync(path.join(app,'tools'),{recursive:true})
  for(const name of ['ffmpeg','ffprobe']){
   const base=path.join(__dirname,'windows-tools','node_modules','@seankit',name+'-win32-x64')
   const binary=path.join(base,'bin',name+'.exe')
   const info=JSON.parse(fs.readFileSync(path.join(base,'BUILDINFO.json')))
   if(info.platform!=='win32-x64'||hash(binary)!==info.binary.sha256)throw Error(name+' 校验失败')
   fs.copyFileSync(binary,path.join(app,'tools',name+'.exe'))
   for(const file of ['LICENSE','README.md','BUILDINFO.json'])fs.copyFileSync(path.join(base,file),path.join(app,'tools',name+'-'+file))
  }
  if(process.platform==='win32')process.env.PATH=path.join(app,'tools')+path.delimiter+process.env.PATH
  brand(dir)
  appFiles.copy(root,app,pkg)
  if(process.platform==='win32')run('tar.exe',['-a','-cf','bundle.zip',pkg.name],{cwd:stage})
  else run('zip',['-qr','bundle.zip',pkg.name],{cwd:stage})
  fs.mkdirSync(output,{recursive:true})
  const target=path.join(output,pkg.name)
  if(fs.existsSync(target))fs.renameSync(target,path.join(stage,'previous'))
  try{
   fs.renameSync(dir,target)
   fs.renameSync(path.join(stage,'bundle.zip'),archive)
  }catch(e){
   if(fs.existsSync(target))fs.renameSync(target,dir)
   if(fs.existsSync(path.join(stage,'previous')))fs.renameSync(path.join(stage,'previous'),target)
   throw e
  }
  console.log(archive,hash(archive))
 }finally{fs.rmSync(stage,{recursive:true,force:true})}
}
build().catch(e=>{console.error(e);process.exitCode=1})
