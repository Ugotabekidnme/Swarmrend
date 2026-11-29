# Swarmrend desktop app (Windows + Linux)

Source for the installers in `/download`. The app checks `manifest.json` on this site at every launch and downloads changed game files before play.

- `npm install`
- Windows: `npm run dist` (Linux build host, uses bundled NSIS) -> out/SwarmrendSetup.exe
- Linux: `npx electron-builder --linux AppImage --x64` -> out/Swarmrend-x86_64.AppImage
- `make_game.py <public game html> <music dir> game` builds the game folder + manifest; the installers bundle `game-lite` (same, without music).
- `publish_site.sh` pushes a new game build to this site (players get it on next launch).
