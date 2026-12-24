#!/usr/bin/env python3
"""Lijst van gemeenten voor de keuze op het eerste scherm: ../buurtlab-data/gebieden.json = [[gemeentecode, naam, [zuid, west, noord, oost]], ...]

  python3 tools/gebieden.py --pakketten ../buurtlab-data/pakketten

Neemt de gemeenten waarvoor zowel buurtpakketten als ../buurtlab-data/msr_gebieden/<gemeentecode>.json bestaan."""
import argparse, glob, gzip, json, os
import numpy as np, shapely

ap = argparse.ArgumentParser(); ap.add_argument('--pakketten', required=True); A = ap.parse_args(); uit = []
for m in sorted(glob.glob('../buurtlab-data/msr_gebieden/GM*.json')):
    gm = os.path.basename(m)[:6]; B = [json.load(gzip.open(f))['in']['buurt'] for f in glob.glob(os.path.join(A.pakketten, f'BU{gm[2:]}*.json.gz'))]
    if not B: continue
    w, z, o, n = shapely.total_bounds(shapely.from_geojson([json.dumps(b['geometry']) for b in B]))
    uit.append([gm, next(b['properties']['gemeentenaam'] for b in B if b['properties'].get('gemeentenaam')), [round(float(v), 4) for v in (z, w, n, o)]])
uit.sort(key=lambda r: r[1]); json.dump(uit, open('../buurtlab-data/gebieden.json', 'w'), ensure_ascii=False, separators=(',', ':')); print(uit)
