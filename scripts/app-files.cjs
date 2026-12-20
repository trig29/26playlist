'use strict'
const fs=require('node:fs'),path=require('node:path')

// Keep the path of the existing app, including older versioned directories.
// A fresh checkout gets one permanent directory per platform.
function appDirectory(root,platform){
 const dist=path.join(root,'dist')
 const bundle=platform==='mac-arm64'?'26playlist.app':'26playlist'
 const legacy=new RegExp('^'+platform+'-[0-9]+[.][0-9]+[.][0-9]+$')
 const existing=[]
 if(fs.existsSync(dist)){
  for(const name of fs.readdirSync(dist)){
   if(name!==platform&&!legacy.test(name))continue
   const dir=path.join(dist,name),app=path.join(dir,bundle)
   if(!fs.existsSync(app))continue
   if(fs.lstatSync(dir).isSymbolicLink()||fs.lstatSync(app).isSymbolicLink())throw Error('应用目录包含符号链接：'+app)
   existing.push(dir)
  }
 }
 if(existing.length>1)throw Error('找到多份 '+platform+' 应用，请只保留一份：'+existing.join('、'))
 return existing[0]||path.join(dist,platform)
}
function entries(pkg){
 const fonts=Object.keys(pkg.devDependencies||{}).filter(name=>name.startsWith('@fontsource-variable/'))
 return ['src','Resources','package.json',...(fonts.length||Object.keys(pkg.dependencies||{}).length?['node_modules']:[])]
}
function copy(root,target,pkg){
 for(const entry of entries(pkg)){
  if(entry!=='node_modules'){
   fs.cpSync(path.join(root,entry),path.join(target,entry),{recursive:true})
   continue
  }
  // Include the ZIP libraries and their runtime dependencies, never Electron's build tools.
  const pending=new Set(Object.keys(pkg.dependencies||{}))
  for(const name of pending){
   const dir=path.join(entry,name)
   fs.cpSync(path.join(root,dir),path.join(target,dir),{recursive:true})
   const info=JSON.parse(fs.readFileSync(path.join(root,dir,'package.json'),'utf8'))
   for(const dependency of Object.keys(info.dependencies||{}))pending.add(dependency)
  }
  for(const name of Object.keys(pkg.devDependencies).filter(name=>name.startsWith('@fontsource-variable/'))){
   for(const item of ['files','index.css','LICENSE']){
    const file=path.join(entry,name,item)
    fs.cpSync(path.join(root,file),path.join(target,file),{recursive:true})
   }
  }
 }
}
module.exports={appDirectory,entries,copy}
