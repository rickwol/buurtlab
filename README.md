# Buurtlab

Een 3D-ontwerpomgeving in de browser voor de piekvraag op het laagspanningsnet. Je ontwerpt een nieuwe buurt op een kavelgrid, of importeert een bestaande buurt uit de BAG en ontwerpt daarop verder. Per object stel je de omvang, de functie, het energielabel, de verwarming, de zonnepanelen en de laadpunten in. Daarna vergelijk je laadstrategieën en batterijen.

**Live:** https://rickwol.github.io/buurtlab/

Buurtlab is de ontwerptegenhanger van [SlimLadenStreamlit](https://github.com/rickwol/SlimLadenStreamlit). SlimLaden analyseert bestaande MSR's; Buurtlab gebruikt dezelfde kwartierprofielen en laadstrategieën, maar dan per gebouw en ontwerpbaar.

## Wat het rekent

- Kwartierwaarden over 2024 (35.040 kwartieren) per object: basisverbruik, warmte, laden en zon. Een batterij werkt in op het buurtsaldo.
- Basisverbruik: de genormaliseerde LIEV WP4-profielen per gebruiksfunctie.
- Warmte: label, verwarmingstype en de KNMI-temperatuur van De Bilt in 2024. De COP hangt af van de temperatuur.
- Laden met losse sessies per laadpunt, zodat de gelijktijdigheid ook bij kleine aantallen klopt. De ElaadNL-gemiddelde profielen kun je kiezen om te vergelijken met SlimLaden.
- Laadstrategieën: ongestuurd, netbewust (begrensd tussen 16 en 21 uur), dynamisch (valley filling op de buurtbelasting) en de vier ElaadNL-profielen.
- Batterij: peak shaving op een doelvermogen, eigen verbruik van zonnestroom, of sturen op de day-ahead-prijs.

## BAG-import

Zoekt een CBS-buurt op en haalt via PDOK de panden en verblijfsobjecten uit de BAG op:
- Aaneengesloten woningen (gedeelde gevelpunten) worden rijen.
- Panden met 4 of meer woningen worden appartementen.
- Utiliteit krijgt een object per functie.

Blokken in dezelfde rastercel en met hetzelfde label worden samengevoegd, en het grid schaalt mee met de buurt. Energielabels komen per pand uit EP-Online via de RIVM-dienst `rvo_energielabels`. Waar geen label geregistreerd is, schat Buurtlab het uit het bouwjaar. Elk blok wordt gekoppeld aan de MSR waarvan een aangesloten adrespunt het dichtst bij ligt (uit SlimLaden). De trafo's komen als huisjes in 3D, met kleuring per trafo en de belasting per trafo. In het Liander-gebied komen per trafo de capaciteit, de NBL-limiet en de gemeten piek mee. Bij een eigen ontwerp kun je zelf trafo's toevoegen en gebouwen toewijzen.

## Startsituatie volgens het CBS

Bij het importeren zet Buurtlab de woningen op de CBS Kerncijfers wijken en buurten 2024 (via PDOK):
- Verwarming: aandeel stadsverwarming, aardgasvrij en gas. Welk gebouw wat krijgt, is geschat: warmtenet eerst voor flats van na 1960 en nieuwbouw, daarna warmtepompen voor de nieuwste woningen. Is het aandeel stadsverwarming onbekend en is 20% of meer aardgasvrij, dan geldt de regel op bouwjaar.
- Basisverbruik: geschaald op de gemiddelde elektriciteitslevering per woning.
- Warmtevraag: geschaald op het gasverbruik per gaswoning (8,8 kWh per m³, 95% rendement, 37 m³ voor koken), alleen als 20% of meer op gas zit.
- Zonnepanelen en auto's per woning.

Ontbreekt een cijfer, dan gelden de kentallen. Netbewust laden toont bewust de piek die ontstaat als alle auto's na 21 uur hervatten.

## Trafo's en grote gebouwen

- Winkels, kantoren en bedrijven met een basispiek vanaf 100 kW krijgen automatisch een eigen klanttrafo. Ze tellen niet mee in de buurtpiek en niet op de buurttrafo. De grens is instelbaar (0 = nooit; bij een eigen ontwerp staat hij uit) en per gebouw te overrulen.
- Verwijzen twee MSR's uit SlimLaden naar hetzelfde Liander-station, dan voegt Buurtlab ze samen tot één trafo.
- Beperking: de huidige `profielen/msr/` komt uit `LIEV_WP4_NL_data.xlsx`, met per MSR hooguit 100 adrespunten (de westelijkste). De toewijzing van gebouwen is daardoor onnauwkeurig tot de export hieronder is gedraaid.

### Trafodata verversen uit de SQL-database van SlimLaden

1. Maak in de database een gebruiker die alleen deze tabel mag lezen:
   ```sql
   CREATE USER buurtlab_lezer WITH PASSWORD 'kies-een-lang-wachtwoord';
   GRANT CONNECT ON DATABASE databasenaam TO buurtlab_lezer;
   GRANT USAGE ON SCHEMA public TO buurtlab_lezer;
   GRANT SELECT ON datamichael06mei26 TO buurtlab_lezer;
   ```
2. Zet op GitHub onder *Settings > Secrets and variables > Actions* een repository secret `SLIMLADEN_DB_URL`:
   `postgresql://buurtlab_lezer:wachtwoord@host:5432/databasenaam?sslmode=require`. Zet dit nooit in een bestand.
3. Start *Actions > Trafodata uit SlimLaden > Run workflow*. De nieuwe bestanden komen op een aparte branch; `main` verandert niet.

`tools/export_trafos.py` leest alleen `owner_msr` en `vbo_points`. De ligging van de MSR's en de Liander-stations komen uit `tools/*.csv.gz`.

## Echte kaart (3DBAG, BGT, bestemmingsplannen)

Met de optie "Echte kaart" bij het importeren gebruikt Buurtlab een raster van 12 m op de echte ligging van de buurt:
- Gebouwvormen uit [3DBAG](https://3dbag.nl) (LoD2.2, TU Delft). Elk BAG-blok krijgt de vormen van zijn eigen panden; panden zonder verblijfsobject (schuren, garages) staan er grijs bij.
- Wegen, paden, water, groen en erven uit de BGT (PDOK OGC API).
- Bouwvlakken uit de bestemmingsplannen (PDOK, WMS `kadaster/plu`, laag `bouwvlak`). De binnenkant wordt bepaald met een flood fill op de getekende vlakken.

Nieuwbouw kan alleen op vrije grond: niet op wegen, paden, water, bestaande panden of buiten de buurt. Groen = vrij en binnen een bouwvlak, geel = vrij maar buiten een bouwvlak (vraagt een planwijziging). Een echt pand verwijderen is slopen: de grond komt vrij. De knop "Bouwruimte" toont het raster; bij een geselecteerd gebouw staat de bestemming (GetFeatureInfo op `enkelbestemming`).
Coördinaten: RD naar WGS84 met de benaderingsformules (ongeveer 0,3 m nauwkeurig).

## Bestanden

- `index.html`: opmaak
- `app.js`: model, 3D (Three.js via CDN), editor en import
- `geo.js`: kaartlagen (3DBAG, BGT, bouwvlakken) en het bouwraster
- `profielen/profielen_2024.csv`: kwartierprofielen (gemiddelde = 1), temperatuur en day-ahead-prijs
- `profielen/ev_msr.json`: per MSR uit SlimLaden `[lon, lat, adrespunten (max 100), EV's, personenauto's]`
- `profielen/msr/{lon*20}_{lat*20}.json`: MSR's per kaarttegel `[id, lon·1e5, lat·1e5, capaciteit kW, NBL kW, gemeten piek kW, naam, aantal transformatoren, adrespunten als offsets]`, uit SlimLaden gekoppeld aan het dichtstbijzijnde Liander-station (≤200 m)
- `profielen/trafos_liander.json`: per buurtcode `[aantal trafo's, capaciteit kW, NBL kW, som gemeten pieken kW]`, geteld op ligging binnen de CBS-buurten 2025 (de buurtcodes in het Liander-bestand zijn deels verouderd)

## Lokaal draaien

De profielen worden met `fetch` geladen, dus open de app via een webserver: `python3 -m http.server` in deze map, en dan http://localhost:8000.

## Status

Dit is een prototype voor onderwijs en verkenning. Alle kentallen zijn indicatief; ze staan onder "Bronnen en rekenaannames" in de app.

Hogeschool van Amsterdam, Centre of Expertise City Net Zero.
