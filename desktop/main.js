/* Swarmrend desktop (Windows + Linux).
   On every launch: check the update server, download any changed game files (verified by SHA-256), then play.
   If the player is offline or the server is down, the last installed version plays instead.
   STEAM MODE (config.steam, or launched by Steam): Steam delivers updates, so the self-updater is skipped and the bundled game runs.
   SAVES: the game's progress is mirrored to a real file (userData/save/swarmrend-save.json) so it can be backed up and synced by Steam Cloud. */
const {app,BrowserWindow,protocol,net,ipcMain,shell,dialog}=require('electron');
const path=require('path'),fs=require('fs'),crypto=require('crypto'),{pathToFileURL}=require('url');

const CFG=JSON.parse(fs.readFileSync(path.join(__dirname,'config.json'),'utf8'));   // {base:'https://<user>.github.io/swarmrend/'}
if(process.env.SWR_BASE)CFG.base=process.env.SWR_BASE;if(process.env.SWR_UD)app.setPath('userData',process.env.SWR_UD);   // test hooks
const BUNDLED=app.isPackaged?path.join(process.resourcesPath,'game'):path.join(__dirname,'game');   // the copy shipped inside the installer
const LIVE=()=>path.join(app.getPath('userData'),'game');                            // updates land here
const CHECK_TIMEOUT=6000;
const STEAM=!!CFG.steam||!!process.env.SteamAppId||!!process.env.SteamGameId||process.argv.includes('--steam');
const SAVE_DIR=()=>path.join(app.getPath('userData'),'save'),SAVE_FILE=()=>path.join(SAVE_DIR(),'swarmrend-save.json');

/* GRAPHICS BACKEND (F10): Auto, DirectX 11 (Windows), Vulkan or OpenGL. The game itself still draws with WebGL; this picks what
   the app turns WebGL into. A new choice gets one trial launch: if the game can't start with it, the app goes back to Auto. */
const GFX_FILE=()=>path.join(app.getPath('userData'),'graphics.json');
const GFX_NAMES={auto:'Auto',directx:'DirectX 11',vulkan:'Vulkan',opengl:'OpenGL'};
function gfxRead(){try{return JSON.parse(fs.readFileSync(GFX_FILE(),'utf8'))}catch(_){return {backend:'auto'}}}
function gfxWrite(o){try{fs.mkdirSync(path.dirname(GFX_FILE()),{recursive:true});fs.writeFileSync(GFX_FILE(),JSON.stringify(o))}catch(_){}}
let GFXP=gfxRead();
if(GFXP.backend!=='auto'&&!GFXP.ok&&(GFXP.tries||0)>=1){GFXP={backend:'auto',failed:GFXP.backend};gfxWrite(GFXP)}   // last trial never got the game running: back to Auto
if(GFXP.backend!=='auto'&&!GFXP.ok){GFXP.tries=(GFXP.tries||0)+1;gfxWrite(GFXP)}
{const b=GFXP.backend;if(b==='vulkan'){app.commandLine.appendSwitch('use-angle','vulkan');app.commandLine.appendSwitch('enable-features','Vulkan')}
  else if(b==='directx'&&process.platform==='win32')app.commandLine.appendSwitch('use-angle','d3d11');
  else if(b==='opengl')app.commandLine.appendSwitch('use-angle','gl')}
async function gfxConfirm(win){if(GFXP.backend==='auto'||GFXP.ok)return;let ok=false;
  try{const r=await win.webContents.executeJavaScript("(()=>{try{const c=document.createElement('canvas'),g=c.getContext('webgl2')||c.getContext('webgl');if(!g)return '';const x=g.getExtension('WEBGL_debug_renderer_info');return x?g.getParameter(x.UNMASKED_RENDERER_WEBGL):'webgl'}catch(_){return ''}})()");
    ok=!!r&&!/swiftshader|llvmpipe|software/i.test(r);if(process.env.SWR_TEST)console.log('SWR_GFX '+GFXP.backend+' renderer='+r+' ok='+ok);/* a software fallback counts as not working */}catch(_){}
  if(ok){GFXP.ok=true;gfxWrite(GFXP)}else{gfxWrite({backend:'auto',failed:GFXP.backend});app.relaunch();win._saved=1;app.exit(0)}}
async function gfxMenu(win){const opts=['auto',...(process.platform==='win32'?['directx']:[]),'vulkan','opengl'];
  const r=await dialog.showMessageBox(win,{type:'question',title:'Swarmrend · Graphics',message:'Graphics backend',
    detail:'Now using: '+GFX_NAMES[GFXP.backend]+'\n\nVulkan can run faster on some PCs (often AMD graphics, Linux and Steam Deck) and slower on others. Try it, then compare the FPS counter.\n\nIf the game cannot start with your choice, Swarmrend switches back to Auto by itself.\n\nChanging restarts the game. Your progress is saved first.',
    buttons:[...opts.map(o=>GFX_NAMES[o]+(o==='auto'?' (recommended)':'')+(o===GFXP.backend?'  ✓':'')),'Cancel'],cancelId:opts.length,defaultId:opts.indexOf(GFXP.backend),noLink:true});
  const pick=opts[r.response];if(!pick||pick===GFXP.backend)return;gfxWrite({backend:pick,tries:0,ok:pick==='auto'});app.relaunch();win.close()}

protocol.registerSchemesAsPrivileged([{scheme:'app',privileges:{standard:true,secure:true,supportFetchAPI:true,stream:true,corsEnabled:true}}]);
if(!app.requestSingleInstanceLock())app.quit();

const readJSON=f=>{try{return JSON.parse(fs.readFileSync(f,'utf8'))}catch(_){return null}};
const sha=f=>crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
function gameDir(){if(STEAM)return BUNDLED;const l=readJSON(path.join(LIVE(),'manifest.json')),b=readJSON(path.join(BUNDLED,'manifest.json'));
  return l&&(!b||l.code>=b.code)&&fs.existsSync(path.join(LIVE(),'index.html'))?LIVE():BUNDLED}

async function getJSON(url,ms){const c=new AbortController(),t=setTimeout(()=>c.abort(),ms);
  try{const r=await net.fetch(url+(url.includes('?')?'&':'?')+'t='+Date.now(),{signal:c.signal,cache:'no-store'});if(!r.ok)throw new Error('HTTP '+r.status);return await r.json()}finally{clearTimeout(t)}}

/* bring the live copy up to the server's version. Only changed files are downloaded; nothing is swapped in until every file checks out */
async function update(say){
  say('Checking for updates…',0);
  let remote;try{remote=await getJSON(CFG.base+'manifest.json',CHECK_TIMEOUT)}catch(e){say('Offline: playing your installed version',1);return}
  const curDir=gameDir(),cur=readJSON(path.join(curDir,'manifest.json'))||{code:0,files:[]};
  const have={};for(const f of cur.files)if(fs.existsSync(path.join(curDir,f.p)))have[f.p]=f.h;
  const todo=remote.files.filter(f=>have[f.p]!==f.h),total=todo.reduce((a,f)=>a+f.s,0)||1;let done=0;
  if(remote.code<=cur.code&&!todo.length){say('Up to date · '+cur.ver,1);return}   /* also fills in anything missing, like the music on first launch */
  const live=LIVE(),tmp=live+'.new';fs.rmSync(tmp,{recursive:true,force:true});fs.mkdirSync(tmp,{recursive:true});
  try{
    for(const f of remote.files){const dst=path.join(tmp,f.p);fs.mkdirSync(path.dirname(dst),{recursive:true});
      if(have[f.p]===f.h){fs.copyFileSync(path.join(curDir,f.p),dst);continue}   // unchanged: reuse what's installed
      say(remote.code>cur.code?'Updating to '+remote.ver+'…':'Downloading music…',done/total);
      const r=await net.fetch(CFG.base+f.p.split('/').map(encodeURIComponent).join('/')+'?h='+f.h.slice(0,12),{cache:'no-store'});if(!r.ok)throw new Error(f.p+' HTTP '+r.status);
      const buf=Buffer.from(await r.arrayBuffer());if(crypto.createHash('sha256').update(buf).digest('hex')!==f.h)throw new Error(f.p+' failed its check');
      fs.writeFileSync(dst,buf);done+=f.s;say('Updating to '+remote.ver+'…',done/total)}
    fs.writeFileSync(path.join(tmp,'manifest.json'),JSON.stringify(remote));
    fs.rmSync(live,{recursive:true,force:true});fs.renameSync(tmp,live);say('Updated to '+remote.ver,1)
  }catch(e){fs.rmSync(tmp,{recursive:true,force:true});say('Update failed, playing your installed version',1);console.error(e)}}

function serve(){protocol.handle('app',req=>{const u=new URL(req.url);let p=decodeURIComponent(u.pathname);if(p==='/'||!p)p='/index.html';
  const root=gameDir(),f=path.normalize(path.join(root,p));if(!f.startsWith(root))return new Response('no',{status:403});
  return net.fetch(pathToFileURL(f).toString()).then(r=>f.endsWith('.html')?new Response(r.body,{status:r.status,headers:{'content-type':'text/html; charset=utf-8'}}):r)})}   // declare UTF-8 or Windows garbles emoji

/* save file: read once at start (before the game's own scripts run), written whenever the game saves */
ipcMain.on('save-read',e=>{try{e.returnValue=fs.readFileSync(SAVE_FILE(),'utf8')}catch(_){e.returnValue=null}});
ipcMain.on('save-write',(e,json)=>{try{if(typeof json!=='string'||json.length>20e6)return;fs.mkdirSync(SAVE_DIR(),{recursive:true});const f=SAVE_FILE(),tmp=f+'.tmp';
  fs.writeFileSync(tmp,json);if(fs.existsSync(f))fs.copyFileSync(f,f+'.bak');fs.renameSync(tmp,f)}catch(err){console.error('save',err)}});
app.whenReady().then(async()=>{
  serve();
  const win=new BrowserWindow({width:1280,height:760,minWidth:960,minHeight:540,show:false,backgroundColor:'#0e0a1a',autoHideMenuBar:true,title:'Swarmrend',
    icon:path.join(__dirname,'icon.png'),webPreferences:{preload:path.join(__dirname,'preload.js'),contextIsolation:true,backgroundThrottling:false}});
  win.setMenu(null);
  win.on('close',e=>{if(win._saved)return;e.preventDefault();win._saved=1;try{win.webContents.send('save-now')}catch(_){}setTimeout(()=>win.close(),500)});   // last save before quitting
  win.webContents.setWindowOpenHandler(({url})=>{if(/^https?:/.test(url))shell.openExternal(url);return {action:'deny'}});
  win.webContents.on('before-input-event',(e,i)=>{if(i.type!=='keyDown')return;if(i.key==='F11'){win.setFullScreen(!win.isFullScreen());e.preventDefault()}else if(i.key==='F10'){e.preventDefault();gfxMenu(win)}});
  await win.loadFile(path.join(__dirname,'launcher.html'));win.maximize();win.show();
  const gtxt='Graphics: '+GFX_NAMES[GFXP.backend]+(GFXP.failed?' ('+GFX_NAMES[GFXP.failed]+' did not work on this PC)':'')+' · F10 to change';
  const say=(t,p)=>{try{win.webContents.send('upd',{t,p,g:gtxt})}catch(_){}};
  const t0=Date.now();if(STEAM)say('Starting…',1);else await update(say);
  await new Promise(r=>setTimeout(r,Math.max(0,900-(Date.now()-t0))));   // let the player read the status for a moment
  win.loadURL('app://game/index.html');win.webContents.once('did-finish-load',()=>setTimeout(()=>gfxConfirm(win),2500));
  if(process.env.SWR_TEST)win.webContents.once('did-finish-load',()=>setTimeout(async()=>{let r;try{r=await win.webContents.executeJavaScript("({ver:(document.documentElement.innerHTML.match(/BUILD=\\{ver:'([^']+)'/)||[])[1],three:typeof THREE,peer:typeof Peer,font:document.fonts.check('20px \"Lilita One\"'),title:document.title,probe:(()=>{try{return eval(process_env_js)}catch(e){return String(e)}})()})".replace('process_env_js',JSON.stringify(process.env.SWR_JS||'null')))}catch(e){r=String(e)}console.log('SWR_RESULT '+JSON.stringify(r));app.quit()},5000));
});
app.on('second-instance',()=>{const w=BrowserWindow.getAllWindows()[0];if(w){if(w.isMinimized())w.restore();w.focus()}});
app.on('window-all-closed',()=>app.quit());
