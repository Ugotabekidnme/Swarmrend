const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('swarmrend',{onUpdate:cb=>ipcRenderer.on('upd',(_,m)=>cb(m)),desktop:true,
  bench:{info:()=>ipcRenderer.invoke('pb-info'),start:o=>ipcRenderer.invoke('pb-start',o),pause:p=>ipcRenderer.send('pb-pause',!!p),stop:()=>ipcRenderer.send('pb-stop'),
    onProgress:cb=>ipcRenderer.on('pb-prog',(_,m)=>cb(m)),onDone:cb=>ipcRenderer.on('pb-done',(_,m)=>cb(m))}});
/* Save file mirror (game pages only). On start: if the save file is newer than what this PC has (for example Steam Cloud brought it
   from another computer), or this PC has nothing, load it. While playing: write every change back to the file. */
if(location.protocol==='app:')try{
  const LS=window.localStorage,T='__swr_saveT';
  const raw=ipcRenderer.sendSync('save-read');
  if(raw){const f=JSON.parse(raw),mine=Number(LS.getItem(T))||0;
    if(f&&f.data&&(f.t>mine||LS.length===0)){LS.clear();for(const k in f.data)LS.setItem(k,f.data[k]);LS.setItem(T,String(f.t))}}
  let last='';
  const snap=()=>{try{const d={};for(let i=0;i<LS.length;i++){const k=LS.key(i);if(k!==T)d[k]=LS.getItem(k)}const body=JSON.stringify(d);if(body===last)return;last=body;
    const t=Date.now();LS.setItem(T,String(t));ipcRenderer.send('save-write',JSON.stringify({game:'Swarmrend',v:1,t,data:d}))}catch(_){}};
  setInterval(snap,10000);ipcRenderer.on('save-now',snap);addEventListener('beforeunload',snap);addEventListener('pagehide',snap);document.addEventListener('visibilitychange',()=>{if(document.hidden)snap()});
}catch(e){console.error('save mirror',e)}
