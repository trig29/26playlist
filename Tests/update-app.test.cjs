'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs'),os=require('node:os'),path=require('node:path')
const {update}=require('../scripts/update-app.cjs')

function fixture(t){
 const root=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'26playlist-update-')))
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}))
 const dir=path.join(root,'dist/mac-arm64-0.11.0'),app=path.join(dir,'26playlist.app')
 const contents=path.join(app,'Contents'),target=path.join(contents,'Resources/app')
 const pkg=JSON.stringify({name:'26playlist',version:'0.11.0',main:'src/main.cjs'})
 function write(base,name,data){
  const file=path.join(base,name)
  fs.mkdirSync(path.dirname(file),{recursive:true})
  fs.writeFileSync(file,data)
 }
 const read=(base,name)=>fs.readFileSync(path.join(base,name),'utf8')
 for(const [base,label] of [[root,'new'],[target,'old']]){
  write(base,'package.json',pkg)
  write(base,'src/main.cjs',label)
  write(base,'Resources/cover.svg',label)
 }
 write(contents,'Info.plist','<plist version="1.0"><dict><key>CFBundleIdentifier</key><string>local.trig29.playlist26</string><key>CFBundleShortVersionString</key><string>0.11.0</string></dict></plist>')
 write(contents,'MacOS/26playlist','binary')
 write(contents,'_CodeSignature/CodeResources','seal')
 write(target,'src/deleted.js','obsolete')
 write(target,'tools/ffmpeg','unchanged')
 return {root,dir,app,contents,target,read,write}
}

const mac={skip:process.platform!=='darwin'}
test('原地同步删除过期文件，保留工具并可重复更新',mac,t=>{
 const {root,dir,app,target,read}=fixture(t)
 for(let i=0;i<2;i++){
  assert.equal(update(root,()=>{},()=>{}),app)
  assert.equal(read(target,'src/main.cjs'),'new')
  assert.equal(read(target,'Resources/cover.svg'),'new')
  assert.equal(read(target,'tools/ffmpeg'),'unchanged')
  assert.ok(!fs.existsSync(path.join(target,'src/deleted.js')))
  assert.deepEqual(fs.readdirSync(dir),['26playlist.app'])
 }
})
test('签名校验失败时原样还原源码、素材、可执行文件和签名',mac,t=>{
 const {root,dir,contents,target,write,read}=fixture(t)
 let checks=0
 assert.throws(()=>update(root,()=>{
  write(contents,'MacOS/26playlist','signed')
  write(contents,'_CodeSignature/CodeResources','modified')
 },()=>{if(++checks===1)throw Error('test failure')}),/已恢复原应用/)
 assert.equal(checks,2)
 assert.equal(read(target,'src/main.cjs'),'old')
 assert.equal(read(target,'src/deleted.js'),'obsolete')
 assert.equal(read(target,'Resources/cover.svg'),'old')
 assert.equal(read(contents,'MacOS/26playlist'),'binary')
 assert.equal(read(contents,'_CodeSignature/CodeResources'),'seal')
 assert.deepEqual(fs.readdirSync(dir),['26playlist.app'])
})
test('版本不匹配时不修改应用',mac,t=>{
 const {root,target,write,read}=fixture(t)
 write(target,'package.json',JSON.stringify({name:'26playlist',version:'0.10.0'}))
 assert.throws(()=>update(root),/版本与项目不符/)
 assert.equal(read(target,'src/main.cjs'),'old')
})
