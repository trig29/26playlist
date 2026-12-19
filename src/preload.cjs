const {contextBridge,ipcRenderer,webUtils}=require('electron')
contextBridge.exposeInMainWorld('studio',{
  mac:process.platform==='darwin',
  call:(key,...args)=>ipcRenderer.invoke('studio',key,...args),
  file:f=>webUtils.getPathForFile(f),
  closing:fn=>ipcRenderer.on('exporting',fn)
})
