#!/bin/sh
# Zet in dist/ alleen de bestanden die de app in de browser nodig heeft. Railway publiceert die map.
set -e
cd "$(dirname "$0")"
rm -rf dist
mkdir -p dist/profielen dist/verantwoording
cp index.html app.js geo.js stroom.js dist/
for f in cbs_buurten.json ev_msr.json laadpatroon.json liander.json profielen_2025.bin profielen_2025.json spreiding.bin spreiding.json trafos_liander.json; do cp "profielen/$f" dist/profielen/; done
cp verantwoording/verantwoording-buurtlab.pdf dist/verantwoording/
test -s dist/index.html
echo "dist klaar:"; find dist -type f
