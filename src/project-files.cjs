'use strict'
const path=require('node:path')
const {existsSync}=require('node:fs')

// Keep the original absolute path for relinking. A relative reference is
// portable between systems only if it has no drive or share of its own.
function native(file,paths){
 return paths===path.win32?paths.isAbsolute(file)&&!file.startsWith('/'):file.startsWith('/')
}
function relative(project,file,paths=path){
 if(!native(file,paths))return
 const ref=paths.relative(paths.dirname(project),file)
 if(ref&&!paths.isAbsolute(ref))return ref.split(paths.sep).join('/')
}
function locate(project,track,paths=path,exists=existsSync){
 const {file,relative:ref}=track
 if(typeof ref==='string'&&ref&&!path.win32.isAbsolute(ref)&&!/^\w:/.test(ref)){
  const candidate=paths.resolve(paths.dirname(project),ref.replaceAll('\\','/'))
  if(exists(candidate))return candidate
 }
 return native(file,paths)?file:null
}
function filename(value,fallback='年度歌单'){
 const clean=value.replace(/[\\/:*?"<>|\u0000-\u001f]/g,'-').trim().replace(/[. ]+$/,'')||fallback
 return /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(clean)?'_'+clean:clean
}
module.exports={relative,locate,filename}
