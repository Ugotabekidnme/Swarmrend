#!/usr/bin/env python3
"""Build the desktop game folder + manifest.json from the public game file.
usage: make_game.py <public swarmbreaker.html> <music dir> <out dir>
The same folder is (1) bundled into the installer and (2) uploaded to the update server."""
import sys,os,re,json,hashlib,shutil
src,music,out=sys.argv[1:4];W=os.path.dirname(os.path.abspath(__file__))
shutil.rmtree(out,ignore_errors=True);os.makedirs(out+'/music');os.makedirs(out+'/fonts')
s=open(src,encoding='utf-8').read()
if '<meta charset' not in s:s='<meta charset="utf-8">\n'+s   # without this Electron reads the file as Windows-1252 and garbles emoji
def R(a,b):
    global s
    assert s.count(a)==1,a;s=s.replace(a,b)
# everything the game needs lives next to it, so it plays offline
R('<script src="https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js">','<script src="three.min.js">')
R('<script src="https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js">','<script src="peerjs.min.js">')
R('<link rel="preconnect" href="https://fonts.googleapis.com">','')
R('<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Lilita+One&family=Nunito:wght@600;800;900&display=swap">','<link rel="stylesheet" href="fonts/fonts.css">')
open(out+'/index.html','w',encoding='utf-8').write(s)
css=["@font-face{font-family:'Lilita One';font-weight:400;font-display:swap;src:url(lilita-one-latin-400-normal.woff2) format('woff2')}"]+[
 "@font-face{font-family:'Nunito';font-weight:%d;font-display:swap;src:url(nunito-latin-%d-normal.woff2) format('woff2')}"%(w,w) for w in (600,800,900)]
open(out+'/fonts/fonts.css','w').write('\n'.join(css))
for f in os.listdir(W+'/fonts'):shutil.copy(W+'/fonts/'+f,out+'/fonts/'+f)
for f in ('three.min.js','peerjs.min.js'):shutil.copy(W+'/vendor/'+f,out+'/'+f)
# 4.04 home-screen app (phones): icons + web app manifest (display fullscreen). The site's other manifest.json is the desktop updater's file list, so this one is app.webmanifest
os.makedirs(out+'/icons',exist_ok=True)
for f in os.listdir(W+'/icons'):shutil.copy(W+'/icons/'+f,out+'/icons/'+f)
json.dump({'name':'Swarmrend','short_name':'Swarmrend','id':'./','start_url':'./','scope':'./','display':'fullscreen','display_override':['fullscreen','standalone'],'orientation':'any',
 'background_color':'#0d0820','theme_color':'#0d0820','description':'Endure the swarm. Break the Tyrant. Claim the spoils.',
 'icons':[{'src':'icons/icon-192.png','sizes':'192x192','type':'image/png'},{'src':'icons/icon-512.png','sizes':'512x512','type':'image/png'},{'src':'icons/maskable-512.png','sizes':'512x512','type':'image/png','purpose':'maskable'}]},open(out+'/app.webmanifest','w'),indent=1)
used=sorted(set(re.findall(r"music/([a-z0-9_]+\.mp3)",s)))
for f in used:shutil.copy(os.path.join(music,f),out+'/music/'+f)
m=re.search(r"BUILD=\{ver:'([^']+)',code:(\d+)\}",s);ver,code=m.group(1),int(m.group(2))
files=[]
for root,_,fs in os.walk(out):
    for f in fs:
        p=os.path.join(root,f);rel=os.path.relpath(p,out).replace(os.sep,'/')
        if rel=='manifest.json':continue
        b=open(p,'rb').read();files.append({'p':rel,'h':hashlib.sha256(b).hexdigest(),'s':len(b)})
files.sort(key=lambda f:f['p'])
json.dump({'ver':ver,'code':code,'files':files},open(out+'/manifest.json','w'),indent=1)
print(ver,code,len(files),'files',sum(f['s'] for f in files)//1024,'KB')
