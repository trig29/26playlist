'use strict'
const fs=require('node:fs')
const path=require('node:path')
const {execFileSync}=require('node:child_process')

const files=['src','Resources','package.json']
const seals=['MacOS/26playlist','_CodeSignature']
const json=file=>JSON.parse(fs.readFileSync(file,'utf8'))
const verify=app=>execFileSync('/usr/bin/codesign',['--verify','--strict','--deep',app])

function update(root,sign=app=>execFileSync('/usr/bin/codesign',['--force','--sign','-',app]),check=verify){
 const pkg=json(path.join(root,'package.json'))
 if(!/^\d+\.\d+\.\d+$/.test(pkg.version)||pkg.name!=='26playlist')throw Error('项目名称或版本号异常')
 const dir=path.join(root,'dist','mac-arm64-'+pkg.version)
 const app=path.join(dir,'26playlist.app'),contents=path.join(app,'Contents')
 const target=path.join(contents,'Resources','app')
 if(!fs.existsSync(target))throw Error('未找到当前应用，请检查路径：'+app)
 if(fs.realpathSync(target)!==target)throw Error('应用目录包含符号链接，已停止更新')
 const plist=key=>execFileSync('/usr/bin/plutil',['-extract',key,'raw','-o','-',path.join(contents,'Info.plist')],{encoding:'utf8'}).trim()
 const installed=json(path.join(target,'package.json'))
 if(plist('CFBundleIdentifier')!=='local.trig29.playlist26'||plist('CFBundleShortVersionString')!==pkg.version||
    installed.name!==pkg.name||installed.version!==pkg.version)throw Error('目标应用标识或版本与项目不符')
 if(installed.devDependencies?.electron!==pkg.devDependencies?.electron)throw Error('Electron 版本已变更，无法仅同步应用资源')
 if(!fs.existsSync(path.join(root,pkg.main)))throw Error('找不到应用入口 '+pkg.main)
 const work=path.join(dir,'.update-26playlist')
 // Keep the backup outside the signed bundle and on the same filesystem.
 try{fs.mkdirSync(work)}catch(e){
  if(e.code==='EEXIST')throw Error('已有更新在运行或上次更新中断，请检查备份目录 '+work)
  throw e
 }
 const fresh=path.join(work,'new'),backup=path.join(work,'old')
 const moved=[]
 let clean=true
 try{
  fs.mkdirSync(fresh);fs.mkdirSync(backup)
  for(const f of files)fs.cpSync(path.join(root,f),path.join(fresh,f),{recursive:true})
  for(const f of seals)fs.cpSync(path.join(contents,f),path.join(backup,f),{recursive:true})
  try{
   for(const f of files){
    fs.renameSync(path.join(target,f),path.join(backup,f))
    moved.push(f)
    fs.renameSync(path.join(fresh,f),path.join(target,f))
   }
   sign(app)
   check(app)
  }catch(error){
   clean=false
   try{
    for(const f of moved.reverse()){
     const dest=path.join(target,f)
     if(fs.existsSync(dest))fs.renameSync(dest,path.join(fresh,f))
     fs.renameSync(path.join(backup,f),dest)
    }
    // Ad hoc signing changes the main executable and resource seal.
    for(const f of seals){
     const dest=path.join(contents,f)
     if(fs.existsSync(dest))fs.renameSync(dest,path.join(work,path.basename(f)))
     fs.renameSync(path.join(backup,f),dest)
    }
    check(app)
    clean=true
   }catch(rollback){
    throw Error('更新失败，恢复未完成。请保留 '+work+'。'+error.message+' / '+rollback.message)
   }
   throw Error('更新失败，已恢复原应用。'+error.message)
  }
  return app
 }finally{
  if(clean)fs.rmSync(work,{recursive:true,force:true})
 }
}

if(require.main===module){
 try{
  if(process.platform!=='darwin'||process.arch!=='arm64')throw Error('仅适用于 Apple Silicon macOS')
  const app=update(path.resolve(__dirname,'..'))
  console.log('已原地更新并验证签名 · '+app+'\n如果应用正在运行，请保存工程后退出并重新打开。')
 }catch(error){console.error(error.message);process.exitCode=1}
}
module.exports={update}
