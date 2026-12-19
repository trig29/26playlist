'use strict'
const fs=require('node:fs'),path=require('node:path')

function entries(pkg){
 const fonts=Object.keys(pkg.devDependencies||{}).filter(name=>name.startsWith('@fontsource-variable/'))
 return ['src','Resources','package.json',...(fonts.length?['node_modules']:[])]
}
function copy(root,target,pkg){
 for(const entry of entries(pkg)){
  if(entry!=='node_modules'){
   fs.cpSync(path.join(root,entry),path.join(target,entry),{recursive:true})
   continue
  }
  // Ship only the locally referenced font faces and their licences.
  for(const name of Object.keys(pkg.devDependencies).filter(name=>name.startsWith('@fontsource-variable/'))){
   for(const item of ['files','index.css','LICENSE']){
    const file=path.join(entry,name,item)
    fs.cpSync(path.join(root,file),path.join(target,file),{recursive:true})
   }
  }
 }
}
module.exports={entries,copy}
