"""ElaadNL Outlook Mobiliteit per buurt voor de app: ../buurtlab-data/outlook/<gemeentecode>.json. Gebruik met toestemming van ElaadNL.

  python3 tools/outlook.py outlook_mobiliteit_dso_liander_<datum>.csv

{v, s: scenario's, j: jaren, b: {buurtcode: {t: [auto's per jaar], d: [[laag per jaar], [midden], [hoog]]}}}, elk jaar:
[volledig elektrische auto's, plug-in hybrides, MWh thuis, MWh openbaar, MWh werk, MWh semi-publiek en snelladers, MWh depot en laadpleinen].
Thuis en openbaar zijn personen- en bestelauto's samen. Bouwplaatsen, verzorgingsplaatsen en truckparkings blijven buiten beschouwing.

t = totaal aantal personenauto's. De Outlook geeft dat niet. In 2050 is in scenario midden alles elektrisch, dus dat aantal is het totaal van 2050.
Voor 2025 geldt het CBS (Kerncijfers 2024); daartussen een rechte lijn. Dat laatste is een aanname. Zonder CBS-cijfer: t = null."""
import collections, json, os, sys, urllib.request
from concurrent.futures import ThreadPoolExecutor
import polars as pl
J = [2025, 2030, 2035, 2040, 2045, 2050]; S = ['laag', 'midden', 'hoog']; E = 'elektriciteitsvraag_per_locatie_per_modaliteit_MWh'
UIT = '../buurtlab-data/outlook'
GROEP = {'thuis': 0, 'publiek': 1, 'werk': 2, 'semi-publiek': 3, 'binnenstedelijk snelladen': 3, 'depot': 4, 'heavy-duty laadpleinen': 4}


def autos(g):
    u, o = f'https://api.pdok.nl/cbs/wijken-en-buurten-2024/ogc/v1/collections/buurten/items?f=json&limit=1000&gemeentecode={g}', {}
    while u:
        d = json.load(urllib.request.urlopen(u, timeout=120))
        o.update({f['properties']['buurtcode']: f['properties'].get('personenautos_totaal') for f in d['features']})
        u = next((l['href'] for l in d['links'] if l['rel'] == 'next'), None)
    return o


f = sys.argv[1]; Q = pl.scan_parquet(f) if f.endswith('.parquet') else pl.scan_csv(f, infer_schema_length=100000)
Q = Q.filter(pl.col('jaar').is_in(J)).with_columns(pl.col('modaliteit').str.strip_chars())
m = Q.select('cbs_buurt_code', 'jaar', 'scenario', 'modaliteit', 'laadlocatie', E, 'n_ev').filter(pl.col('modaliteit') != 'bouw').collect()
D = collections.defaultdict(lambda: [[[0] * 7 for _ in J] for _ in S])
for b, j, s, n in m.filter(pl.col('modaliteit') == 'car_bev').group_by('cbs_buurt_code', 'jaar', 'scenario').agg(pl.col('n_ev').first()).rows(): D[b][S.index(s)][J.index(j)][0] = round(n or 0)
for b, j, s, n in m.filter(pl.col('modaliteit') == 'car_phev').group_by('cbs_buurt_code', 'jaar', 'scenario').agg(pl.col('n_ev').first()).rows(): D[b][S.index(s)][J.index(j)][1] = round(n or 0)
for b, j, s, l, x in m.group_by('cbs_buurt_code', 'jaar', 'scenario', 'laadlocatie').agg(pl.col(E).sum()).rows():
    if l in GROEP: D[b][S.index(s)][J.index(j)][2 + GROEP[l]] += x
if len(sys.argv) > 2: A = dict(pl.read_parquet(sys.argv[2]).select('b', 'autos').rows())   # eigen cache
else:
    A = {}
    with ThreadPoolExecutor(3) as ex:
        for o in ex.map(autos, sorted({'GM' + b[2:6] for b in D})): A.update(o)
G = collections.defaultdict(dict)
for b, d in sorted(D.items()):
    a, z = A.get(b), d[1][-1][0]
    t = [round(a + (z - a) * (j - 2025) / 25) for j in J] if a is not None and a >= 0 else None
    G['GM' + b[2:6]][b] = dict(t=t, d=[[r[:2] + [round(v, 1) for v in r[2:]] for r in s] for s in d])
os.makedirs(UIT, exist_ok=True)
for g, b in G.items(): json.dump(dict(v=1, s=S, j=J, b=b), open(f'{UIT}/{g}.json', 'w'), separators=(',', ':'))
print(len(G), 'gemeenten', len(D), 'buurten', round(sum(os.path.getsize(f'{UIT}/{g}.json') for g in G) / 1e6, 1), 'MB')
for si, s in enumerate(S): print(s, [round(100 * sum(D[b][si][k][0] for g in G.values() for b in g if g[b]['t']) / sum(g[b]['t'][k] for g in G.values() for b in g if g[b]['t'])) for k in range(6)])
