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

Blokken in dezelfde rastercel en met hetzelfde label worden samengevoegd, en het grid schaalt mee met de buurt. Energielabels komen per pand uit EP-Online via de RIVM-dienst `rvo_energielabels`. Waar geen label geregistreerd is, schat Buurtlab het uit het bouwjaar. Elk blok wordt gekoppeld aan een MSR met het kabelmodel (zie *Trafo per gebouw*). De trafo's komen als huisjes in 3D, met kleuring per trafo en de belasting per trafo. In het Liander-gebied komen per trafo de capaciteit, de NBL-limiet en de gemeten piek mee. Bij een eigen ontwerp kun je zelf trafo's toevoegen en gebouwen toewijzen.

## Startsituatie volgens het CBS

Bij het importeren zet Buurtlab de woningen op de CBS Kerncijfers wijken en buurten 2024 (via PDOK):
- Verwarming: aandeel stadsverwarming, aardgasvrij en gas. Welk gebouw wat krijgt, is geschat: warmtenet eerst voor flats van na 1960 en nieuwbouw, daarna warmtepompen voor de nieuwste woningen. Is het aandeel stadsverwarming onbekend en is 20% of meer aardgasvrij, dan geldt de regel op bouwjaar.
- Basisverbruik per woning: naar oppervlakte, type en bouwjaar, daarna geschaald op de gemiddelde elektriciteitslevering in de buurt. De verdeling komt uit `tools/woningverbruik.py`: CBS-verbruik per postcode-6 (2023) gekoppeld aan de BAG-woningen in Amsterdam (412.690 woningen in 15.356 postcodes). Op wijken buiten de fit is de gemiddelde afwijking per postcode 221 kWh, tegen 450 kWh met één vast getal per type. Oppervlakte bepaalt bijna alles; bouwjaar scheelt hooguit 6%. Buiten Amsterdam kan het niveau afwijken, bijvoorbeeld door grotere huishoudens.
- Andere gebouwen: een kental per m².

  | Functie | kWh/m² per jaar | Herkomst |
  |---|---|---|
  | Kantoor en zorg | 65 | [CBS 83374NED](https://www.cbs.nl/nl-nl/cijfers/detail/83374NED), gemeten in 2012 (kantoren 51-91) |
  | Industrie | 50 | CBS 83374NED, groothandel zonder koeling (46-70); productiebedrijven liggen vaak veel hoger |
  | Horeca, bijeenkomst en sport | 200 tot 75 m², 110 bij 300 m², 50 vanaf 1.000 m² | Afgeleid uit [CBS-leveringen per postcode-6](https://www.cbs.nl/nl-nl/maatwerk/2023/46/energielevering-aan-woningen-en-bedrijven-naar-postcode), 2022: 82 postcodes waar deze functie minstens 80% van het oppervlak heeft |
  | Winkel | 180 | Aanname; de CBS-leveringen per postcode wijzen op ongeveer 130 |
  | Logies | 110 | Aanname; CBS 83374NED geeft 65-114 |
  | Onderwijs | 45 | Aanname; CBS 83374NED geeft 21-54 |

  De specifieke warmtevraag per label, het warme water en de sessieparameters van het laden zijn ook aannames.
- Warmtevraag: geschaald op het gasverbruik per gaswoning (8,8 kWh per m³, 95% rendement, 37 m³ voor koken), alleen als 20% of meer op gas zit.
- Zonnepanelen en auto's per woning.

Ontbreekt een cijfer, dan gelden de kentallen. Netbewust laden toont bewust de piek die ontstaat als alle auto's na 21 uur hervatten.

## Trafo per gebouw

`tools/koppel_trafos.py` koppelt elk pand in Amsterdam aan een MSR, met open data van Liander:
- **Kabelmodel:** de goedkoopste route langs de laagspanningskabels, met 100 m toeslag per kast en een voorkeur voor grotere trafo's. Bekende laadpalen tellen mee als extra vertrekpunt.
- **Correctie met laadpalen:** hebben alle laadpalen op een kabelstuk (tussen kasten en stations) dezelfde trafo, en ligt de dichtstbijzijnde binnen 100 m, dan geldt die trafo.
- **Geen kabelroute** (ongeveer 6% van de adrespunten): het dichtstbijzijnde station.

Score op 2.727 laadpalen in Amsterdam die niet waren meegenomen: 89,6% juist, en 89,5% met de instelling voor panden. Voor gebouwen zelf is er geen controle. De grootste foutbron zijn de open punten in het net; die staan niet op de kaart. Voor een buurt zonder bestand in `profielen/koppeling/` geldt het dichtstbijzijnde adrespunt uit SlimLaden.

Verversen, met de twee CSV's van de Liander-pagina *Netbewust publiek laden* (deze niet in de repo zetten):
```
pip install numpy pandas scipy shapely pyproj
python3 tools/koppel_trafos.py --knelpunt knelpunt.csv --laadpaal laadpaal.csv --pakketten ../buurtlab-data/pakketten
```
Met `--toets` geeft het script alleen de score.

## Trafo's en grote gebouwen

- Een pand krijgt automatisch een eigen klanttrafo als één verblijfsobject een basispiek vanaf 100 kW heeft, als het hele pand vanaf 200 kW vraagt, of als er binnen 10 m een middenspanningskabel eindigt (buiten een Liander-station) en het hele pand vanaf 50 kW vraagt. Zo tellen veel kleine winkels in één pand niet als klant. Ze tellen niet mee in de buurtpiek en niet op de buurttrafo. De grens is instelbaar (0 = nooit; bij een eigen ontwerp staat hij uit) en per gebouw te overrulen.
- Nieuwbouw (bouwjaar vanaf 2025) staat apart onder "Nieuwbouw, trafo onbekend" als er samen minstens 50 nieuwe woningen op één station uitkomen. Het telt mee in de buurtpiek, niet op een bestaande trafo.
- Verwijzen twee MSR's uit SlimLaden naar hetzelfde Liander-station, dan voegt Buurtlab ze samen tot één trafo.
- Beperking: `profielen/msr/` is gemaakt uit `LIEV_WP4_NL_data.xlsx`, dat per MSR hooguit 100 adrespunten bevat (de westelijkste). Deze lijst geldt alleen nog voor een buurt zonder bestand in `profielen/koppeling/`.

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
- `profielen/koppeling/<buurtcode>.json`: `t` = trafo's `[stationsnummer, lon·1e5, lat·1e5, capaciteit kW, NBL kW, jaarpiek kW, naam, aantal transformatoren]`, `p` = per pand het volgnummer in `t`; negatief (−1 = nummer 0) als de trafo uit laadpaaldata volgt, `k` = panden waar een middenspanningskabel eindigt, `n` = nieuwbouw zonder bekende trafo
- `profielen/msr/{lon*20}_{lat*20}.json`: MSR's per kaarttegel `[id, lon·1e5, lat·1e5, capaciteit kW, NBL kW, gemeten piek kW, naam, aantal transformatoren, adrespunten als offsets]`, uit SlimLaden gekoppeld aan het dichtstbijzijnde Liander-station (≤200 m); alleen nog gebruikt zonder koppelbestand
- `profielen/trafos_liander.json`: per buurtcode `[aantal trafo's, capaciteit kW, NBL kW, som gemeten pieken kW]`, geteld op ligging binnen de CBS-buurten 2025 (de buurtcodes in het Liander-bestand zijn deels verouderd)

## Lokaal draaien

De profielen worden met `fetch` geladen, dus open de app via een webserver: `python3 -m http.server` in deze map, en dan http://localhost:8000.

## Status

Dit is een prototype voor onderwijs en verkenning. Alle kentallen zijn indicatief; ze staan onder "Bronnen en rekenaannames" in de app.

Hogeschool van Amsterdam, Centre of Expertise City Net Zero.
