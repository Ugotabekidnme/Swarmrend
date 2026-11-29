// Puts the Swarmrend icon and name into Swarmrend.exe (pure JS, no Wine needed)
const fs=require('fs'),path=require('path');
exports.default=async function(ctx){if(ctx.electronPlatformName!=='win32')return;
  const ResEdit=await import('resedit'),PE=await import('pe-library');
  const exe=path.join(ctx.appOutDir,ctx.packager.appInfo.productFilename+'.exe');
  const data=fs.readFileSync(exe),pe=PE.NtExecutable.from(data,{ignoreCert:true}),res=PE.NtExecutableResource.from(pe);
  const ico=ResEdit.Data.IconFile.from(fs.readFileSync(path.join(__dirname,'build','icon.ico')));
  const groups=ResEdit.Resource.IconGroupEntry.fromEntries(res.entries);const gid=groups.length?groups[0].id:1,lang=groups.length?groups[0].lang:1033;
  ResEdit.Resource.IconGroupEntry.replaceIconsForResource(res.entries,gid,lang,ico.icons.map(i=>i.data));
  const vi=ResEdit.Resource.VersionInfo.fromEntries(res.entries)[0];
  if(vi){const v=ctx.packager.appInfo.version.split('.').map(Number);const L={lang:1033,codepage:1200};
    vi.setStringValues(L,{FileDescription:'Swarmrend',ProductName:'Swarmrend',CompanyName:'Swarmrend',LegalCopyright:'Swarmrend',InternalName:'Swarmrend',OriginalFilename:'Swarmrend.exe'});
    vi.setFileVersion(v[0],v[1],v[2],0,1033);vi.setProductVersion(v[0],v[1],v[2],0,1033);vi.outputToResourceEntries(res.entries)}
  res.outputResource(pe);fs.writeFileSync(exe,Buffer.from(pe.generate()));console.log('  • exe icon + name set')};
