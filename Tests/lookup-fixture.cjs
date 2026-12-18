'use strict'
// Synthetic records for native UI tests. Never contact a service from QA.
module.exports=async url=>{
 const title='末班渡轮',artist='南岸来信',album='离岸以后'
 const original='[00:02.00]At the evening pier\n[00:06.00]Walking by the water\n[00:08.55]Sunset on the stern\n[00:11.20]Waves are coming in\n[00:14.82]Keep a light by the window\n[00:19.00]I can see it still\n[00:23.30]Darkness settles in\n[00:27.01]The last ferry'
 const translation='[00:02.00]傍晚的码头\n[00:06.00]沿着水岸走\n[00:08.55]落日停在船尾\n[00:11.21]风把浪花吹向我\n[00:19.00]我还看得见\n[00:23.30]夜色渐渐深了\n[00:27.01]最后一班船'
 const b64=s=>Buffer.from(s).toString('base64')
 if(url.hostname==='music.163.com'){
  if(url.pathname.endsWith('/get'))return Response.json({code:200,result:{songs:[{id:1,name:title,artists:[{name:artist}],album:{name:album},duration:62000}]}})
  return Response.json({code:200,lrc:{lyric:original},tlyric:{lyric:translation},romalrc:{lyric:'[00:06.00]Romanization'}})
 }
 if(url.hostname==='u.y.qq.com'){
  const {req}=JSON.parse(url.searchParams.get('data'))
  const data=req.param.query?{body:{song:{list:[{id:1,title,singer:[{name:artist}],album:{name:album},interval:63}]}}}:
    {lyric:b64(original),trans:b64(translation.replace('沿着水岸走','漫步在岸边'))}
  return Response.json({req:{code:0,data}})
 }
 if(url.hostname==='mobiles.kugou.com')return Response.json({status:1,data:{info:[{album_audio_id:1,hash:'demo',songname:title,singername:artist,album_name:'河畔现场',duration:66}]}})
 if(url.hostname==='lyrics.kugou.com'){
  if(url.pathname==='/search')return Response.json({status:200,candidates:[{id:1,accesskey:'fixture',duration:66000}]})
  return Response.json({content:b64(original)})
 }
 const trackName=url.searchParams.get('track_name'),artistName=url.searchParams.get('artist_name')
 const row={trackName,artistName,albumName:'离岸以后',duration:62}
 return Response.json(['无结果','Midnight Ferry'].includes(trackName)?[]:[
  {...row,id:3,albumName:'录音室笔记',plainLyrics:'沿着水岸走\n落日停在船尾'},
  {...row,id:2,albumName:'河畔现场',duration:79,syncedLyrics:'[00:06.20]沿着水岸走\n[00:09.00]落日停在船尾'},
  {...row,id:1,syncedLyrics:'[00:02.00]傍晚的码头\n[00:06.00]沿着水岸走\n[00:08.55]落日停在船尾\n[00:11.20]风把浪花吹向我\n[00:14.82]把灯留在窗前\n[00:19.00]我还看得见\n[00:23.30]夜色渐渐深了\n[00:27.01]最后一班船'}
 ])
}
