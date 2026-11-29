#!/bin/bash
# Steam build: the full game bundled (music included), self-updater off (Steam delivers updates).
# Output folders are what you upload with SteamPipe: out-steam/win-unpacked and out-steam/linux-unpacked.
# When the Steam app ID exists: put it in steam_appid.txt next to the exe for local testing, and add steamworks.js for achievements/cloud.
set -e
cd "$(dirname "$0")"
cp config.json /tmp/swr_config_backup.json
python3 -c "import json;c=json.load(open('config.json'));c['steam']=True;json.dump(c,open('config.json','w'))"
trap 'cp /tmp/swr_config_backup.json config.json' EXIT
python3 -c "import json;b=json.load(open('package.json'))['build'];b['directories']['output']='out-steam';b['extraResources']=[{'from':'game','to':'game'}];json.dump(b,open('/tmp/swr_steam_builder.json','w'))"
npx electron-builder --win dir --linux dir --x64 --config /tmp/swr_steam_builder.json
echo "Steam folders: out-steam/win-unpacked  out-steam/linux-unpacked"
