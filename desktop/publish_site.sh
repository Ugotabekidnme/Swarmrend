#!/bin/bash
# Swarmrend release step 8: push the public build to GitHub Pages so the Windows app auto-updates.
set -e
S=/tmp/claude-0/-home-claude/ba880dc0-b510-5866-901c-9807ca9a3a2c/scratchpad;R=/home/claude/swarmrend;W=/home/claude/swarmrend-win
python3 $W/make_game.py $S/public/swarmbreaker.html $S/public/music /tmp/swr_site
cd $R && git pull -q --depth 1 origin main || true
find $R -mindepth 1 -maxdepth 1 ! -name .git ! -name README.md ! -name .nojekyll ! -name download ! -name desktop ! -name privacy.html ! -name patch-notes.html -exec rm -rf {} +
cp -r /tmp/swr_site/. $R/ && touch $R/.nojekyll && cp /home/claude/swarmrend-dev/sheet/swarmbreaker-balance.html $R/patch-notes.html
VER=$(python3 -c "import json;print(json.load(open('$R/manifest.json'))['ver'])")
git add -A && git -c user.name="Swarmrend" -c user.email="swarmrend@users.noreply.github.com" commit -qm "Swarmrend $VER" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01Be6av74gWJQQcdv8hte6KC" && git -c push.negotiate=true push -q origin main && echo "pushed $VER"
