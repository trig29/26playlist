const {app,BrowserWindow,ipcMain,dialog,Menu,shell,clipboard} = require('electron')
const path=require('node:path'),sync=require('node:fs')
const media=require('./media.cjs')
const files=require('./project-files.cjs')
const mac=process.platform==='darwin'
const Lyrics=require('./lyrics.js')
const qa=!app.isPackaged&&process.argv.includes('--verify')
const LRCLIB=require('./lrclib.cjs')
let candidates=[],searchVersion=0
const showcase=qa&&process.argv.includes('--showcase')
const fractional=qa&&process.argv.includes('--fractional')
const grainTest=qa&&process.argv.includes('--grain')
let trial=0
app.setName('26playlist')
if(qa){
  app.setPath('userData',path.resolve(__dirname,'../.build'))
  app.commandLine.appendSwitch('autoplay-policy','no-user-gesture-required')
}
const matchCache=require('./match-cache.cjs').createCache(path.join(app.getPath('userData'),qa?'qa-match-cache':'match-cache-v1'))
const {client,rymURL}=require('./catalog.cjs')
const network=require('./match-network.cjs').createNetwork()
const albums=new Map(),lyricResults=new Map()
// The editor owns its candidate lists. Each batch worker has a separate
// pair of cancellation controllers and can reuse them for its next song.
function matcher(){
  return {
    catalog:client(qa?require('../Tests/catalog-fixture.cjs'):undefined,matchCache,network,albums),
    online:require('./providers.cjs').client(qa?require('../Tests/lookup-fixture.cjs'):undefined,matchCache,network,lyricResults)
  }
}
const {catalog,online}=matcher()
const workers=Array.from({length:require('./match-state.js').parallel},matcher)
function worker(slot){
  if(!Number.isInteger(slot)||!workers[slot])throw Error('无效匹配任务')
  return workers[slot]
}
let win,job,lastMovie,projectFile
const draft=()=>path.join(app.getPath('userData'),'draft.json')
const projectFilter=[{name:'26playlist 工程',extensions:['26playlist']}]
async function select(type){
  const filters=type==='lyrics'?[{name:'同步歌词',extensions:['lrc']}]:type==='art'?[{name:'封面',extensions:['png','jpg','jpeg','webp']}]:type==='project'?projectFilter:[{name:'音频',extensions:media.audioExtensions}]
  return (await dialog.showOpenDialog(win,{filters,properties:type==='audio'?['openFile','multiSelections']:['openFile']})).filePaths
}
function store(p,data){
  const tmp=p+'.'+process.pid+'.part'
  sync.writeFileSync(tmp,JSON.stringify(data));sync.renameSync(tmp,p)
}
function validateTag(tag){
  if(typeof tag?.text!=='string'||!tag.text.trim()||tag.text.length>24||typeof tag.color!=='string'||!/^#[a-f0-9]{6}$/i.test(tag.color))throw Error('工程标签格式无效')
}
function readProject(file){
  const p=JSON.parse(sync.readFileSync(file,'utf8'))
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
    const local=/^demo:[0-3]$/.test(s.file)?s.file:files.locate(file,s)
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
async function saveLyricFile(record,stem){
  const name=files.filename(LRCLIB.filename(stem,record.timed))
  const ext=record.timed?'lrc':'txt'
  const file=qa?path.join(app.getPath('userData'),'download.'+ext):
    (await dialog.showSaveDialog(win,{title:'保存歌词',defaultPath:name,filters:[{name:record.timed?'同步歌词':'纯文本歌词',extensions:[ext]}]})).filePath
  if(!file)return null
  if(path.extname(file).toLowerCase()!=='.'+ext)throw Error('请使用 .'+ext+' 扩展名保存。')
  await sync.promises.writeFile(file,record.source,'utf8')
  return path.basename(file)
}
const api={
  localDetails:media.localDetails,
  catalogSearch:catalog.search,
  catalogDetail:catalog.detail,
  catalogCancel:catalog.cancel,
  batchLyrics:(slot,q)=>worker(slot).online.search(q),
  batchCatalog:(slot,q)=>worker(slot).catalog.search(q),
  batchDetail:(slot,id,needArt)=>worker(slot).catalog.detail(id,needArt),
  batchCancel:()=>{for(const w of workers){w.catalog.cancel();w.online.cancel()}},
  openRYM:(artist,album)=>{
    const url=rymURL(artist,album)
    if(qa)return url
    return shell.openExternal(url)
  },
  searchLyrics:async query=>{
    const version=++searchVersion
    candidates=[]
    const result=await online.search(query)
    if(version!==searchVersion)return {rows:[],failed:[]}
    candidates=result.rows
    return result
  },
  clearSearch:()=>{searchVersion++;online.cancel();candidates=[]},
  downloadLyrics:async(id,stem)=>{
    const record=candidates.find(row=>row.id===id)
    if(!record)throw Error('搜索结果已更新，请重新选择。')
    return saveLyricFile(record,stem)
  },
  saveTranslation:(lyric,stem)=>{
    const source=Lyrics.serialize(lyric)
    if(Buffer.byteLength(source)>2*1024*1024)throw Error('歌词文件不能超过 2 MB。')
    return saveLyricFile({timed:true,source},stem)
  },
  readLyrics:media.readLyrics,demos:media.demos,inspect:media.inspect,cover:media.cover,waveform:media.waveform,clip:media.clip,select,
  draft:()=>sync.existsSync(draft())?readProject(draft()):null,
  saveDraft:p=>{if(!qa)store(draft(),p)},
  open:async()=>{
    const [file]=await select('project');if(!file)return
    const p=readProject(file);projectFile=file;return p
  },
  save:async(p,copy)=>{
    let file=copy?null:projectFile
    if(!file)file=(await dialog.showSaveDialog(win,{defaultPath:files.filename(p.title)+'.26playlist',filters:projectFilter})).filePath
    if(!file)return
    for(const s of p.tracks)s.relative=files.relative(file,s.file)
    store(file,p);projectFile=file;return file
  },
  detach:()=>{projectFile=null},
  copyChapters:text=>clipboard.writeText(text),
  saveChapters:async(title,text)=>{
    const file=qa?path.join(app.getPath('userData'),'chapters.txt'):
      (await dialog.showSaveDialog(win,{title:'导出章节时间表',defaultPath:files.filename(title)+' - 章节.txt',filters:[{name:'纯文本',extensions:['txt']}]})).filePath
    if(!file)return null
    if(path.extname(file).toLowerCase()!=='.txt')throw Error('请使用 .txt 扩展名保存。')
    await sync.promises.writeFile(file,text,'utf8')
    return path.basename(file)
  },
  exportStart:async title=>{
    if(job)throw Error('已有导出任务')
    const dest=qa?path.join(app.getPath('userData'),grainTest?'trial'+(trial++)+'.mp4':showcase?'showcase.mp4':fractional?'fractional.mp4':'review.mp4'):(await dialog.showSaveDialog(win,{defaultPath:files.filename(title)+'.mp4',filters:[{name:'MP4 视频',extensions:['mp4']}]})).filePath
    if(!dest)return false
    job=await new media.ExportJob(dest).init();return true
  },
  start:s=>job.start(s),frame:bytes=>job.frame(bytes),end:()=>job.end(),
  finish:async()=>{lastMovie=await job.finish();job=null;return lastMovie},
  cancel:async()=>{if(job){await job.clean();job=null}},
  reveal:()=>{if(lastMovie)shell.showItemInFolder(lastMovie)}
}
if(qa){
  let copiedChapters
  api.copyChapters=text=>{copiedChapters=text}
  api.qaChapters=()=>[copiedChapters,sync.readFileSync(path.join(app.getPath('userData'),'chapters.txt'),'utf8')]
  api.qaImage=(name,bytes)=>{if(/^[a-z0-9]+$/.test(name))sync.writeFileSync(path.join(app.getPath('userData'),name+'.png'),Buffer.from(bytes))}
  api.qaClick=(x,x2,y)=>{
    const pointer=(type,at)=>win.webContents.sendInputEvent({type,x:at,y,button:'left',clickCount:1,modifiers:type==='mouseMove'?['leftButtonDown']:[]})
    pointer('mouseDown',x)
    if(x!==x2)pointer('mouseMove',x2)
    pointer('mouseUp',x2)
  }
  api.qaScreen=async name=>api.qaImage(name,(await win.webContents.capturePage()).toPNG())
  api.qaDone=async ok=>{await api.cancel();app.exit(ok?0:1)}
  api.qaOpen=()=>readProject(path.join(app.getPath('userData'),showcase?'showcase.26playlist':'test.26playlist'))
  api.qaSave=p=>store(path.join(app.getPath('userData'),showcase?'showcase.26playlist':'test.26playlist'),p)
}
ipcMain.handle('studio',async (e,key,...args)=>{
  if(e.sender!==win.webContents||!Object.hasOwn(api,key))throw Error('无法执行该操作')
  return api[key](...args)
})
app.whenReady().then(()=>{
  win=new BrowserWindow({width:1440,height:945,minWidth:1060,minHeight:720,show:false,backgroundColor:'#111619',title:'26playlist',titleBarStyle:mac?'hiddenInset':'default',autoHideMenuBar:!mac,webPreferences:{preload:path.join(__dirname,'preload.cjs'),sandbox:true,contextIsolation:true,nodeIntegration:false,backgroundThrottling:false}})
  win.webContents.setWindowOpenHandler(()=>({action:'deny'}))
  win.webContents.on('will-navigate',e=>e.preventDefault())
  if(qa){
    win.webContents.on('console-message',event=>console.log(event.message))
    win.webContents.on('render-process-gone',(_,d)=>{console.error(d);app.exit(1)})
  }
  win.once('ready-to-show',()=>{if(!qa)win.show()})
  win.on('close',e=>{
    if(job){e.preventDefault();win.webContents.send('exporting');return}
  })
  Menu.setApplicationMenu(Menu.buildFromTemplate([...(mac?[{role:'appMenu'}]:[]),{role:'editMenu'},{label:'视图',submenu:[{role:'resetZoom'},{role:'zoomIn'},{role:'zoomOut'},{role:'togglefullscreen'}]},{role:'windowMenu'}]))
  win.loadFile(path.join(__dirname,'index.html'),{query:qa?{verify:'1',fractional:Number(fractional),showcase:Number(showcase),grain:Number(grainTest),...(process.argv.includes('--quick')?{quick:'1'}:{})}:{}})
})
app.on('window-all-closed',()=>app.quit())
