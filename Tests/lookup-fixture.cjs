'use strict'
// Synthetic records for native UI tests. Never contact a service from QA.
module.exports=async url=>{
 const trackName=url.searchParams.get('track_name'),artistName=url.searchParams.get('artist_name')
 const row={trackName,artistName,albumName:'离岸以后',duration:62}
 return Response.json(trackName==='无结果'?[]:[
  {...row,id:3,albumName:'录音室笔记',plainLyrics:'沿着水岸走\n落日停在船尾'},
  {...row,id:2,albumName:'河畔现场',duration:79,syncedLyrics:'[00:06.20]沿着水岸走\n[00:09.00]落日停在船尾'},
  {...row,id:1,syncedLyrics:'[00:02.00]傍晚的码头\n[00:06.00]沿着水岸走\n[00:08.55]落日停在船尾\n[00:11.20]风把浪花吹向我\n[00:14.82]把灯留在窗前\n[00:19.00]我还看得见\n[00:23.30]夜色渐渐深了\n[00:27.01]最后一班船'}
 ])
}
