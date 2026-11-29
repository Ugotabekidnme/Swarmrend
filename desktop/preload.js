const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('swarmrend',{onUpdate:cb=>ipcRenderer.on('upd',(_,m)=>cb(m)),desktop:true});
