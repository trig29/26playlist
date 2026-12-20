'use strict'
const path=require('node:path')
const sync=require('node:fs'),{existsSync}=sync
const media=require('./media.cjs'),Lyrics=require('./lyrics.js')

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
function validateTag(tag){
  if(typeof tag?.text!=='string'||!tag.text.trim()||tag.text.length>24||typeof tag.color!=='string'||!/^#[a-f0-9]{6}$/i.test(tag.color))throw Error('工程标签格式无效')
}
function readProject(file){
  return validateProject(JSON.parse(sync.readFileSync(file,'utf8')),file)
}
function validateProject(p,file){
  if(p.version!==1||!Array.isArray(p.tracks))throw Error('无法识别此版本的工程')
  if(typeof p.title!=='string'||typeof p.author!=='string'||new Set(p.tracks.map(s=>s.id)).size!==p.tracks.length)throw Error('工程数据不完整')
  if(p.introName!==undefined&&(typeof p.introName!=='string'||p.introName.length>45))throw Error('片头用户名无效')
  for(const field of ['intro','outro'])if(p[field]!==undefined&&typeof p[field]!=='boolean')throw Error('片头片尾设置无效')
  if(p.customTags!==undefined){
    if(!Array.isArray(p.customTags))throw Error('工程标签列表无效')
    p.customTags.forEach(validateTag)
  }
  for(const s of p.tracks){
    for(const field of ['titleTag','albumTag'])if(s[field]!=null)validateTag(s[field])
    if(typeof s.file!=='string'||!Number.isFinite(s.seconds)||s.seconds<15)throw Error('工程内音频信息无效')
    const local=/^demo:[0-3]$/.test(s.file)?s.file:locate(file,s)
    if(local)s.file=local
    else if(!path.win32.isAbsolute(s.file)||!media.audioExtensions.includes(path.win32.extname(s.file).slice(1).toLowerCase()))throw Error('工程内音频路径无效')
    delete s.relative
    s.missing=!local||!sync.existsSync(media.resolve(local))
    for(const key of ['id','title','album','genre','artist','note','date','art'])if(typeof s[key]!=='string')throw Error('工程内曲目信息无效')
    if(s.art&&!/^data:image\/(jpeg|svg\+xml);base64,/.test(s.art))throw Error('内嵌封面格式错误')
    if(s.note.length>10000)throw Error('乐评内容异常')
    if(s.lyrics!=null)Lyrics.validate(s.lyrics)
    const review=s.lyricReview
    if(review!=null&&(typeof review.checked!=='boolean'||typeof review.state!=='string'||
       !Array.isArray(review.failed)||!review.failed.every(label=>typeof label==='string')))delete s.lyricReview
    const match=s.matchReview
    if(match!=null&&(typeof match.key!=='string'||typeof match.checked!=='boolean'||
       !Array.isArray(match.tried)||!match.tried.every(k=>['date','genre','art','lyrics'].includes(k))||
       (match.sources!=null&&(!Array.isArray(match.sources)||!match.sources.every(k=>typeof k==='string')))))delete s.matchReview
    media.validate(s)
  }
  return p
}
module.exports={relative,locate,filename,readProject,validateProject}
