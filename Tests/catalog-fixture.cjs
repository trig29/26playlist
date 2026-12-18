'use strict'
// Offline catalog for UI and integration tests.
const {execFileSync}=require('node:child_process')
let image
module.exports=async url=>{
 const title='末班渡轮',artist='南岸来信',album='离岸以后'
 const pic='https://cdn-images.dzcdn.net/images/cover/sample/test.jpg'
 switch(url.hostname){
  case 'api.deezer.com':
   if(url.pathname==='/search')return Response.json({data:[{title,artist:{name:artist},album:{title:album,id:10,cover_xl:pic},duration:62}]})
   return Response.json({id:10,release_date:'2026-04-17',genres:{data:[{name:'Dream Pop'}]},cover_xl:pic})
  case 'music.163.com':
   if(url.pathname.includes('/search/'))return Response.json({code:200,result:{songs:[{name:title,artists:[{name:artist}],album:{id:20,name:'渡轮现场',publishTime:1704124800000},duration:68*1000}]}})
   return Response.json({album:{id:20,publishTime:1704124800000}})
  case 'itunes.apple.com':
   return Response.json({results:[{trackName:title,artistName:artist,collectionName:album,collectionId:50,
    trackTimeMillis:62000,releaseDate:'2026-04-10T00:00:00Z',primaryGenreName:'Alternative'}]})
  case 'cdn-images.dzcdn.net':
   image??=execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','gradients=size=480x480:c0=0xdab57a:c1=0x284c74:x0=0:y0=0:x1=480:y1=480',
    '-frames:v','1','-c:v','mjpeg','-f','image2pipe','pipe:1'])
   return new Response(image)
 }
 throw Error('未知测试请求')
}
