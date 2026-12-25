#!/usr/bin/env python3
"""Lijst van gemeenten voor de keuze op het eerste scherm: ../buurtlab-data/gebieden.json = [[gemeentecode, naam, [zuid, west, noord, oost]], ...]

  python3 tools/gebieden.py

Neemt de gemeenten waarvoor in een van de datarepo's zowel buurtpakketten als msr_gebieden/<gemeentecode>.json bestaan."""
import argparse, glob, gzip, json, os
import numpy as np, shapely

DATA = ['../buurtlab-data', '../buurtlab-data-2', '../buurtlab-data-3', '../buurtlab-data-4']
ap = argparse.ArgumentParser(); ap.add_argument('--data', nargs='+', default=DATA); A = ap.parse_args(); uit = []
for m in sorted(m for d in A.data for m in glob.glob(d + '/msr_gebieden/GM*.json')):
    gm = os.path.basename(m)[:6]; B = [json.load(gzip.open(f))['in']['buurt'] for f in glob.glob(f'{os.path.dirname(os.path.dirname(m))}/pakketten/BU{gm[2:]}*.json.gz')]
    if not B: continue
    w, z, o, n = shapely.total_bounds(shapely.from_geojson([json.dumps(b['geometry']) for b in B]))
    uit.append([gm, next(b['properties']['gemeentenaam'] for b in B if b['properties'].get('gemeentenaam')), [round(float(v), 4) for v in (z, w, n, o)]])
uit.sort(key=lambda r: r[1]); json.dump(uit, open('../buurtlab-data/gebieden.json', 'w'), ensure_ascii=False, separators=(',', ':')); print(len(uit), 'gemeenten')
