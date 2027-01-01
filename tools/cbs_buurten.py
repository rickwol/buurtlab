"""Maakt profielen/cbs_buurten.json: de startsituatie per buurt in het Liander-gebied, uit de CBS Kerncijfers wijken en buurten 2025 (86165NED).

  python3 tools/cbs_buurten.py <map met MeasureCodes.csv en Observations.csv> [buurtlab-data ...]

De csv-bestanden komen uit de volledige download van dataportal.cbs.nl (86165NED). Per buurt, in de volgorde van k: stroom van het net (kWh per woning),
gas (m³ per woning), aardgaswoningen, aardgasvrije woningen, stadsverwarming en zonnepanelen (% van de woningen), auto's per woning. null = onbekend.
Auto's: 2024, via PDOK. Het CBS telt vanaf 2025 alleen auto's op naam van particulieren; het cijfer van 2024 telt alle auto's."""
import csv, glob, json, os, sys, urllib.request
NAAM = {'Gemiddelde elektriciteitslevering': 'kwh', 'Gemiddeld aardgasverbruik': 'm3', 'Aardgaswoningen': 'gas', 'Aardgasvrije woningen': 'vrij', 'Percentage woningen met stadsverwarming': 'net', 'Woningen met zonnestroom': 'zon'}
K = list(NAAM.values()) + ['autos']
lees = lambda f: csv.DictReader(open(os.path.join(sys.argv[1], f), encoding='utf-8-sig'), delimiter=';')
M = {r['Identifier']: NAAM[r['Title'].strip()] for r in lees('MeasureCodes.csv') if r['Title'].strip() in NAAM}; assert len(M) == len(NAAM)
B = {os.path.basename(f)[:10]: [None] * len(K) for d in (sys.argv[2:] or ['../buurtlab-data', '../buurtlab-data-2', '../buurtlab-data-3', '../buurtlab-data-4']) for f in glob.glob(d + '/pakketten/BU*.json.gz')}
for r in lees('Observations.csv'):
    c = r['WijkenEnBuurten'].strip()
    if r['Measure'] in M and c in B and r['Value']: B[c][K.index(M[r['Measure']])] = int(float(r['Value'].replace(',', '.')))
for g in sorted({c[2:6] for c in B}):
    u = f'https://api.pdok.nl/cbs/wijken-en-buurten-2024/ogc/v1/collections/buurten/items?f=json&limit=1000&gemeentecode=GM{g}'
    for f in json.load(urllib.request.urlopen(u, timeout=90))['features']:
        p = f['properties']; w, a = p.get('woningvoorraad') or 0, p.get('personenautos_totaal')
        if p['buurtcode'] in B and w >= 50 and a is not None and a >= 0: B[p['buurtcode']][-1] = round(a / w, 3)
B = {c: v for c, v in sorted(B.items()) if any(x is not None for x in v)}
json.dump({'jaar': 2025, 'k': K, 'b': B}, open('profielen/cbs_buurten.json', 'w'), separators=(',', ':')); print(len(B), 'buurten')
