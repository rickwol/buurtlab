"""Maakt profielen/msr/*.json (adrespunten per MSR) uit de SQL-tabel van SlimLaden.

De verbinding komt uit de omgevingsvariabele SLIMLADEN_DB_URL:
    postgresql://gebruiker:wachtwoord@host:5432/database?sslmode=require
Er wordt alleen gelezen, en alleen de kolommen owner_msr en vbo_points. De verbinding wordt nergens getoond.

Gebruik: python tools/export_trafos.py --tabel datamichael06mei26 [--gebied amsterdam|alles] [--uit profielen/msr]
Uitvoer per MSR: [id, lon*1e5, lat*1e5, capaciteit kW, NBL kW, gemeten piek kW, naam, aantal transformatoren, adrespunten als offsets]
"""
import argparse, csv, gzip, json, math, os, re, sys
from collections import defaultdict

HIER = os.path.dirname(os.path.abspath(__file__))
GEBIED = {"amsterdam": (4.7287, 52.2780, 5.1077, 52.4311), "alles": None}  # lon/lat


def stop(tekst):
    print("FOUT: " + tekst, file=sys.stderr)
    sys.exit(1)


def lees(naam):
    with gzip.open(os.path.join(HIER, naam), "rt", encoding="utf-8") as f:
        return list(csv.DictReader(f))


def norm(v):
    s = str(v).strip()
    return s[:-2] if re.fullmatch(r"\d+\.0", s) else s


def punten(v):
    """RD-punten uit WKB (hex, bytes, ook PostGIS-EWKB) of WKT."""
    from shapely import wkb, wkt
    if v is None:
        return []
    if isinstance(v, memoryview):
        v = bytes(v)
    if isinstance(v, bytes):
        g = wkb.loads(v)
    else:
        s = str(v).strip()
        if not s:
            return []
        if s.startswith("\\x"):
            s = s[2:]
        g = wkb.loads(bytes.fromhex(s)) if re.fullmatch(r"[0-9A-Fa-f]+", s) else wkt.loads(re.sub(r"^SRID=\d+;", "", s))
    if g.is_empty:
        return []
    return [(p.x, p.y) for p in (g.geoms if hasattr(g, "geoms") else [g])]


def verbind():
    import psycopg
    url = os.environ.get("SLIMLADEN_DB_URL", "").strip()
    if not url:
        stop("het geheim SLIMLADEN_DB_URL ontbreekt of is leeg.")
    try:
        return psycopg.connect(url, connect_timeout=20, options="-c default_transaction_read_only=on")
    except Exception as e:  # de melding zelf kan host of gebruiker bevatten: niet tonen
        t = str(e).lower()
        reden = ("gebruikersnaam of wachtwoord klopt niet" if "password" in t or "authentication" in t else
                 "de server is niet bereikbaar (adres, poort of firewall)" if any(x in t for x in ("timeout", "refused", "resolve", "translate", "unreachable")) else
                 "de database bestaat niet" if "does not exist" in t else
                 "SSL werkt niet met deze server (pas sslmode aan)" if "ssl" in t else "onbekende reden")
        stop(f"verbinden lukt niet: {reden} ({type(e).__name__}).")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--tabel", required=True)
    ap.add_argument("--gebied", choices=GEBIED, default="amsterdam")
    ap.add_argument("--uit", default=os.path.join(HIER, "..", "profielen", "msr"))
    a = ap.parse_args()
    if not re.fullmatch(r"[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z_][A-Za-z0-9_]*)?", a.tabel):
        stop("ongeldige tabelnaam.")
    from psycopg import sql
    from pyproj import Transformer
    naar = Transformer.from_crs(28992, 4326, always_xy=True).transform

    plek = {r["owner_msr"]: (float(r["rd_x"]), float(r["rd_y"])) for r in lees("msr_locaties.csv.gz")}
    # Liander-stations in een raster van 200 m, om het dichtstbijzijnde (<= 200 m) snel te vinden
    van = Transformer.from_crs(4326, 28992, always_xy=True).transform
    raster = defaultdict(list)
    for s in lees("liander_stations.csv.gz"):
        x, y = van(float(s["lon"]), float(s["lat"]))
        raster[int(x // 200), int(y // 200)].append((x, y, s))

    def station(x, y):
        i, j = int(x // 200), int(y // 200)
        k = [(math.hypot(px - x, py - y), s) for di in (-1, 0, 1) for dj in (-1, 0, 1) for px, py, s in raster.get((i + di, j + dj), [])]
        k = [q for q in k if q[0] <= 200]
        return min(k, key=lambda q: q[0])[1] if k else None

    box = GEBIED[a.gebied]
    tegel = lambda lon, lat: (math.floor(lon * 20), math.floor(lat * 20))
    if box:
        t0, t1 = tegel(box[0], box[1]), tegel(box[2], box[3])
        in_gebied = lambda t: t0[0] <= t[0] <= t1[0] and t0[1] <= t[1] <= t1[1]
    else:
        in_gebied = lambda t: True

    tegels, n = defaultdict(list), defaultdict(int)
    gezien, meest = set(), 0
    con = verbind()
    try:
        with con.cursor(name="export") as cur:
            cur.itersize = 500
            try:
                cur.execute(sql.SQL("SELECT owner_msr, vbo_points FROM {}").format(sql.Identifier(*a.tabel.split("."))))
            except Exception as e:
                stop(f"de tabel lezen lukt niet ({type(e).__name__}): controleer de tabelnaam en de leesrechten.")
            for oid, vbo in cur:
                n["rijen"] += 1
                oid = norm(oid)
                if not re.fullmatch(r"\d+", oid):
                    n["zonder MSR-nummer"] += 1
                    continue
                if oid in gezien:
                    n["dubbel MSR-nummer"] += 1
                    continue
                gezien.add(oid)
                try:
                    p = punten(vbo)
                except Exception:
                    n["onleesbare punten"] += 1
                    continue
                if not p:
                    n["zonder punten"] += 1
                    continue
                if oid in plek:
                    x, y = plek[oid]
                else:  # geen bekende locatie: midden van de adressen
                    n["locatie geschat"] += 1
                    x, y = sum(q[0] for q in p) / len(p), sum(q[1] for q in p) / len(p)
                if not (0 < x < 300000 and 300000 < y < 625000):
                    n["buiten Nederland"] += 1
                    continue
                lon, lat = naar(x, y)
                t = tegel(lon, lat)
                if not in_gebied(t):
                    continue
                meest = max(meest, len(p))
                n["adressen in gebied"] += len(p)
                LO, LA = round(lon * 1e5), round(lat * 1e5)
                xs, ys = naar([q[0] for q in p], [q[1] for q in p])
                uniek = sorted({(round(u * 1e5) - LO, round(v * 1e5) - LA) for u, v in zip(xs, ys)})  # adressen op dezelfde plek tellen een keer
                n["punten in gebied"] += len(uniek)
                s = station(x, y)
                if s:
                    kop = [int(s["cap_kw"]), int(s["nbl_kw"]), int(s["piek_kw"]), f'{s["station"]} · {s["adres"]}', int(s["transformatoren"])]
                else:
                    kop = [0, 0, 0, "", 0]
                    n["zonder Liander-station"] += 1
                tegels[t].append([oid, LO, LA, *kop, [c for q in uniek for c in q]])
                n["MSR's in gebied"] += 1
    finally:
        con.close()

    print("Resultaat:", ", ".join(f"{k}: {v}" for k, v in sorted(n.items())), f"; meeste adressen bij een MSR: {meest}")
    # veiligheidscheck: niets overschrijven bij een lege, afgekapte of verkeerde tabel
    oud = 0
    for (i, j) in tegels:
        f = os.path.join(a.uit, f"{i}_{j}.json")
        if os.path.exists(f):
            oud += len(json.load(open(f, encoding="utf-8")))
    if not tegels:
        stop("geen bruikbare MSR's gevonden; er is niets gewijzigd.")
    aantal = n["MSR's in gebied"]
    if aantal < .5 * oud:
        stop(f"slechts {aantal} MSR's tegen {oud} in de huidige bestanden; er is niets gewijzigd.")
    if meest <= 100:
        print("LET OP: geen enkele MSR heeft meer dan 100 adressen. Deze tabel lijkt nog afgekapt.")
    os.makedirs(a.uit, exist_ok=True)
    tot = 0
    for (i, j), m in tegels.items():
        d = json.dumps(sorted(m, key=lambda r: r[0]), ensure_ascii=False, separators=(",", ":")).encode()
        tot += len(d)
        with open(os.path.join(a.uit, f"{i}_{j}.json"), "wb") as f:
            f.write(d)
    print(f"{len(tegels)} tegels geschreven, {tot / 1e6:.1f} MB")


if __name__ == "__main__":
    main()
