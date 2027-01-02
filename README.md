# Energie Buurtlab

Een 3D-ontwerpomgeving in de browser voor de piekvraag op het laagspanningsnet. Je ontwerpt een nieuwe buurt op een kavelgrid, of importeert een bestaande buurt uit de BAG en ontwerpt daarop verder. Per object stel je de omvang, de functie, het energielabel, de verwarming, de zonnepanelen en de laadpunten in. Daarna vergelijk je laadstrategieën en batterijen.

**Live:** https://rickwol.github.io/buurtlab/

Energie Buurtlab is de ontwerptegenhanger van [SlimLadenStreamlit](https://github.com/rickwol/SlimLadenStreamlit). SlimLaden analyseert bestaande MSR's; Energie Buurtlab rekent per gebouw en per laadpunt, en is ontwerpbaar.

## Wat het rekent

- Kwartierwaarden over 2025 (35.040 kwartieren) per object: basisverbruik, warmte, laden en zon. Een batterij werkt in op het buurtsaldo.
- Basisverbruik: jaarverbruik maal een profiel per gebruiksfunctie. Het verbruik per pand komt uit het aansluitingenregister van Liander.
- Warmte: label, verwarmingstype en de KNMI-temperatuur van De Bilt in 2025. De COP hangt af van de temperatuur.
- Airco's in woningen: koelen op warme dagen en, in een scenario, ook verwarmen (zie *Airco's*).
- Laden met losse sessies per laadpunt, zodat de gelijktijdigheid ook bij kleine aantallen klopt. De ElaadNL-gemiddelde profielen kun je kiezen om te vergelijken met SlimLaden.
- Laadstrategieën: ongestuurd, netbewust (begrensd tussen 16 en 21 uur), dynamisch (valley filling op de buurtbelasting) en de vier ElaadNL-profielen. Een deel van de thuisladers kan een eigen strategie krijgen (zie *Slim laden aan de thuislader*).
- Batterij: peak shaving op een doelvermogen, eigen verbruik van zonnestroom, of sturen op de day-ahead-prijs.
- Per trafo een verwachte piek en een planningspiek (zie *Verwachte piek en planningspiek*).
- Grafiek van de netbelasting per dag, week of maand, op een zelf gekozen datum. Klik je een trafo aan, dan toont de grafiek die trafo in plaats van de hele buurt.
- Tijdlijn die de gekozen periode afspeelt: het 3D-beeld toont dan per kabel hoeveel stroom er loopt en welke kant op (zie *Stroom in beeld*).

## Data per onderdeel

De [verantwoording](verantwoording/verantwoording-buurtlab.pdf) werkt dit per onderdeel uit.

| Onderdeel | Data | Bewerking | Niet gedaan |
|---|---|---|---|
| Gebouwen | BAG via PDOK, december 2026 | Vervallen adressen eruit; samengevoegd tot rijen, flats en een blok per functie | Leegstand; controle van functie en oppervlakte |
| Basisverbruik, hoeveel | Liander, verbruik en teruglevering van kleine aansluitingen per postcode, 1 januari 2026; CBS-verbruik per woning, 2023; kentallen per m² | Laadpalen en warmtepompen eraf, rest verdeeld over bedrijven en woningen; eigen zonnestroom erbij | Meting per pand; correctie voor weer of jaar |
| Grote aansluitingen | Energiegebiedsprofielen van de netbeheerders, oktober 2025 tot en met september 2026; CBS-leveringen aan bedrijven per postcode, 2022; verbruik van datacenters uit de lijst van RVO, 2025; soort gebruiker uit Overture Places en TOP10NL | Per buurt gemeten: gebiedsprofiel min de kleine aansluitingen. Per gebouw geschat: kental naar soort en grootte, bijgesteld met de metingen in de omgeving. Datacenters met een openbaar verbruik staan vast | Verbruik per klant; welk gebouw het verschil met de meting maakt |
| Basisverbruik, wanneer | Woningen: standaardprofielen NEDU 2025 (nu MFFBAS). Andere functies: LIEV WP4 | Drie NEDU-profielen gewogen samengevoegd; alles op gemiddelde 1, in lokale tijd en op de weekdagen van 2025 | Verschil binnen een functie; het echte weer van 2025, behalve bij koelen |
| Verwarming | Labels (EP-Online via RIVM), CBS Kerncijfers 2025, temperatuur De Bilt 2025 | Warmtevraag naar label en oppervlakte (kentallen uit het gasverbruik per postcode, CBS 2023), geschaald op het gasverbruik in de buurt; COP naar temperatuur en label; dagritme afgestemd op gemeten woningen met een warmtepomp | Gemeten warmtevraag; regeling en ontdooien; eigen toeval per warmtepomp; warmtepompen die er nu al in bedrijven staan |
| Airco's in woningen | CBS: bezit per provincie, 2023, en aantal, warmte en stroom van airco's, 2025; TNO: wanneer mensen ermee verwarmen, 2024-2025; gebiedsprofielen en temperatuur De Bilt, mei tot en met 5 juli 2026 | Koelen volgt de temperatuur van het afgelopen etmaal, afgeleid uit 380 woonbuurten; extra airco's in een scenario verwarmen ook, in woningen met een cv-ketel | Bezit per buurt; meting per airco; koelen in andere gebouwen of met een warmtepomp |
| Laden, nu | Liander, laadpuntenlijst januari 2026; aandeel elektrisch uit de ElaadNL Outlook (2025), anders uit SlimLaden; auto's van het CBS | Elke laadpaal hetzelfde gemiddelde verbruik, op zijn eigen trafo | Echt verbruik per laadpaal; thuisladen van nu apart |
| Laden, extra auto's | Nationaal Laadonderzoek 2025; ElaadNL Outlook Mobiliteit 2026; laadprofielen ElaadNL (LIEV WP4); Kadastrale kaart en BGT, december 2026 | Thuis laden als er een auto op eigen grond past; aankomstkansen uit de profielen, voor thuis een half uur uitgesmeerd; losse sessies | Gemeten laadsessies; of er al een oprit ligt; snelladers, depots |
| Zonnepanelen | Liander, teruglevering van kleine aansluitingen per postcode, 1 januari 2026; luchtfoto's 2025 en 2026; zonprofiel uit de straling in De Bilt (KNMI, 2025); 3DBAG; RVO Kansrijke daken 2024 | Teruglevering plus eigen gebruik naar kWp; binnen de postcode verdeeld naar geschikt dak en belemmeringen. Grote daken zonder woning (vanaf 80 kWp) geteld op de luchtfoto | Panelen op woningen per huis; kleinere velden achter grote aansluitingen; ligging en schaduw per dak |
| Batterijen | Day-ahead-prijs 2024 | Op de weekdagen van 2025 gezet | Batterijen die er nu al staan; veroudering, tarieven |
| Trafo's | Liander, knelpuntenlijst en laadpuntenlijst januari 2026, kabelkaart december 2026 | Goedkoopste kabelroute per pand, laadpalen als houvast | Open punten in het net; netberekening |
| Stroom in beeld | Liander, kabelkaart december 2026; de trafo per gebouw; dakvormen uit 3DBAG | Per trafo de kortste route langs de kabels naar elk pand; per kabel de som van de gebouwen erachter | Huisaansluitingen; spanning, verlies en hoe vol een kabel zit |
| Piek | 64 huishoudens (Zonnedael 2013); pieken per station van Liander | Toeslag voor toeval; planningspiek afgesteld op Liander | Toeslag apart voor bedrijven |

## BAG-import

Zoekt een CBS-buurt op en haalt via PDOK de panden en verblijfsobjecten uit de BAG op:
- Aaneengesloten woningen (gedeelde gevelpunten) worden rijen.
- Panden met 4 of meer woningen worden appartementen.
- Utiliteit krijgt een object per functie.

Blokken in dezelfde rastercel en met hetzelfde label worden samengevoegd, en het grid schaalt mee met de buurt. Energielabels komen per pand uit EP-Online via de RIVM-dienst `rvo_energielabels`. Waar geen label geregistreerd is, schat Energie Buurtlab het uit het bouwjaar. Elk blok wordt gekoppeld aan een MSR met het kabelmodel (zie *Trafo per gebouw*). De trafo's komen als huisjes in 3D, met kleuring per trafo en de belasting per trafo. In het Liander-gebied komen per trafo de capaciteit, de NBL-limiet en de piek volgens Liander mee. Openbare laadpalen staan op hun eigen plek. Bij een eigen ontwerp kun je zelf trafo's toevoegen en gebouwen toewijzen.

## Per buurt of per MSR

Op het eerste scherm kies je een CBS-buurt of een MSR. Bij een MSR krijg je alle gebouwen die het model aan dat station hangt, ook over buurtgrenzen heen. De app bouwt elke betrokken buurt op en houdt de gebouwen van het station over; de uitkomst is dus gelijk aan die van dezelfde trafo in de buurt. De vlakken op de kaart staan in `buurtlab-data/msr_gebieden/<gemeentecode>.json` en zijn getekend rond de panden (`tools/msr_gebieden.py`, draaien na `koppel_trafos.py`). Ze zijn geschat, het is geen kaart van Liander.

## Gemeenten

De kaart en het zoeken beslaan het Liander-gebied: 131 gemeenten, plus 51 buurten met Liander-trafo's in 11 gemeenten aan de rand (`profielen/liander.json`, gemaakt met `tools/liander_gebied.py`). Alle 142 gemeenten zijn doorgerekend: 5.843 buurten met gebouwen, trafo's en verbruik, en 31.989 stations op de kaart. Nesselande (Rotterdam), Industrieterrein (Deventer) en Dammekant (Bodegraven-Reeuwijk) doen niet mee: er staan wel een paar Liander-trafo's, maar de meeste gebouwen zitten op het net van een andere netbeheerder.

De keuzelijst komt uit `buurtlab-data/gebieden.json`. Een gemeente toevoegen:
1. Bouw de buurtpakketten in `buurtlab-data` (Actions, *Buurtpakketten bouwen*).
2. Draai per gemeente, met de bestanden van Liander en de datarepo van die gemeente: `tools/koppel_trafos.py --gemeente GM0268 --pakketten ../buurtlab-data/pakketten --uit ../buurtlab-data/koppeling …` en `tools/registerverbruik.py --gemeente GM0268 --pakketten ../buurtlab-data/pakketten --uit ../buurtlab-data/verbruik …`, en daarna `tools/zonnepanelen.py` met dezelfde `--gemeente`, `--pakketten`, `--uit` en `--cache`, en `tools/eigenplek.py --gemeente GM0268 --pakketten ../buurtlab-data/pakketten --uit ../buurtlab-data/verbruik`.
3. Draai `tools/kabelroutes.py --gemeente GM0268 --koppeling ../buurtlab-data/koppeling --pakketten ../buurtlab-data/pakketten --uit ../buurtlab-data/kabels --cache …`, met dezelfde cache als bij `koppel_trafos.py`. Doe dat opnieuw als de koppeling verandert.
4. Draai daarna `tools/msr_gebieden.py --gemeente GM0268`, ook voor de buurgemeenten. Een station dat panden in twee gemeenten voedt, staat alleen bij de gemeente met de meeste panden. Amsterdam vraagt ongeveer 6 GB geheugen.
5. Draai `tools/gebieden.py`.

Vergelijking van de planningspiek met Liander (alleen stations in de lijst; percentages vanaf 20 kW). Liander geeft de piek van de levering door het net; teruglevering telt dus niet mee:

| Gebied | Stations | Gemiddelde afwijking | Binnen 25% | Som, Liander = 1 | Laadpalen op het juiste station |
|---|---|---|---|---|---|
| Alle 142 gemeenten | 29.272 | 49 kW | 53% | 0,98 | 89% (steekproef van 8) |
| Amsterdam | 2.189 | 85 kW | 48% | 0,84 | 88% |
| Almere | 732 | 47 kW | 67% | 1,01 | 94% |
| Nijmegen | 675 | 59 kW | 49% | 0,94 | 91% |
| Haarlem | 334 | 78 kW | 48% | 0,89 | 86% |

Per type station verschilt het sterk. Bij stations met meer dan 80% woningen ligt 76% binnen 25% van Liander, bij stations met vrijwel alleen bedrijven 26%. Het laden op het werk is 9,3 kWh per m²; de ElaadNL Outlook komt voor het hele Liander-gebied op 9,7. Het raster is hooguit 700 vakken van 12 m; oudere pakketten met 160 vakken houden hun raster.

## Startsituatie volgens het CBS

Bij het importeren zet Energie Buurtlab de woningen op de CBS Kerncijfers wijken en buurten 2025 (`profielen/cbs_buurten.json`, gemaakt met `tools/cbs_buurten.py`):
- Verwarming: aandeel stadsverwarming, aardgasvrij en gas. Welk gebouw wat krijgt, is geschat: warmtenet eerst voor flats van na 1960 en nieuwbouw, daarna warmtepompen voor de nieuwste woningen. Is het aandeel stadsverwarming onbekend en is 20% of meer aardgasvrij, dan geldt de regel op bouwjaar.
- Oppervlakte per woning uit de BAG. Een woning van 99.999 of 999.999 m² is daar een invulwaarde en telt als 120 m².
- Basisverbruik per woning, als er geen registerbestand is (zie *Stroom per pand*): naar oppervlakte, type en bouwjaar, daarna geschaald op de gemiddelde elektriciteitslevering in de buurt. De verdeling komt uit `tools/woningverbruik.py`: CBS-verbruik per postcode-6 (2023) gekoppeld aan de BAG-woningen in Amsterdam (412.690 woningen in 15.356 postcodes). Op wijken buiten de fit is de gemiddelde afwijking per postcode 221 kWh, tegen 450 kWh met één vast getal per type. Oppervlakte bepaalt bijna alles; bouwjaar scheelt hooguit 6%. Buiten Amsterdam kan het niveau afwijken, bijvoorbeeld door grotere huishoudens.
- Andere gebouwen zonder registerbestand: een kental per m². Grote aansluitingen hebben eigen kentallen (zie *Grote aansluitingen*).

  | Functie | kWh/m² per jaar | Herkomst |
  |---|---|---|
  | Kantoor en zorg | 65 | [CBS 83374NED](https://www.cbs.nl/nl-nl/cijfers/detail/83374NED), gemeten in 2012 (kantoren 51-91) |
  | Industrie | 50 | CBS 83374NED, groothandel zonder koeling (46-70); productiebedrijven liggen vaak veel hoger |
  | Horeca, bijeenkomst en sport | 200 tot 75 m², 110 bij 300 m², 50 vanaf 1.000 m² | Afgeleid uit [CBS-leveringen per postcode-6](https://www.cbs.nl/nl-nl/maatwerk/2023/46/energielevering-aan-woningen-en-bedrijven-naar-postcode), 2022: 82 postcodes waar deze functie minstens 80% van het oppervlak heeft |
  | Winkel | 130 | Postcodes met vooral winkels: 133 in het Liander-register (2026), 127 in de CBS-leveringen (2022) |
  | Logies | 110 | Aanname; CBS 83374NED geeft 65-114 |
  | Onderwijs | 45 | Aanname; CBS 83374NED geeft 21-54 |
  | Datacenter | 1.900 | Lijst van RVO, verbruik in 2025 (zie *Grote aansluitingen*) |
  | Garage, opslag en overig | 20 | Aanname |

  Het warme water, de COP per label en de sessieparameters van het laden zijn ook aannames.
- Warmtevraag: geschaald op het gasverbruik per gaswoning (8,8 kWh per m³, 95% rendement, 37 m³ voor koken), alleen als 20% of meer op gas zit.
- Auto's per woning: CBS 2024. De cijfers van 2025 tellen alleen auto's op naam van particulieren.
- Niet gebruikt: het CBS-aandeel hoofdzakelijk elektrisch verwarmde woningen (9% in dit gebied). Met het deel dat nog gas heeft als hybride warmtepomp wordt de gemiddelde afwijking van Liander 0,4 kW per station groter.
- Zonnepanelen, alleen als een buurt geen registerbestand heeft: het percentage woningen met panelen, met 3,5 kWp per huis en 1 kWp per appartement.

Ontbreekt een cijfer, dan gelden de kentallen. Netbewust laden toont bewust de piek die ontstaat als alle auto's na 21 uur hervatten.

## Buurtscenario

Schuifjes die de hele buurt aanpassen. Bij het inladen staan ze op de huidige situatie.
- **Elektrische auto's:** aandeel van de auto's per woning.
- **Isolatie:** kies het label dat gebouwen minstens krijgen (D, C, B of A) en welk deel van de slechtere gebouwen meedoet. De slechtst geïsoleerde en oudste gaan eerst, elk blok in zijn geheel; woningen en andere gebouwen apart. Daarna worden de warmtepompen opnieuw verdeeld, eerst over de best geïsoleerde woningen. In de netbelasting telt isolatie alleen bij gebouwen met een warmtepomp of elektrische verwarming.
- **Verwarming van de woningen:** een schuifje per optie (cv-ketel, hybride, lucht/water, bodem, warmtenet, elektrisch), samen altijd 100%. De cv-ketel vangt het verschil op; staat die op 0%, dan passen de andere opties zich naar verhouding aan. Alleen wat nodig is gaat over, per blok in zijn geheel: een warmtenet eerst in de grootste flats, warmtepompen eerst in de best geïsoleerde en nieuwste woningen. Winkels, kantoren en bedrijven pas je per gebouw aan.
- **Elektrisch koken:** woningen zonder gasverwarming koken standaard elektrisch, ook als ze in het scenario van het gas af gaan. De schuif gaat over woningen met een cv-ketel of hybride warmtepomp en begint bij 55%, een schatting van nu. Alleen overstappers tellen extra: 175 kWh per jaar (inductie, Milieu Centraal), waarvan 75% rond 18:00. Op het drukste moment is dat 0,3 kW per woning, zoals netbeheerders gemiddeld aanhouden; sommige rekenen met 0,8 kW. Een gebouw dat bij het inladen al geen gasverwarming had, telt niet extra. De 55% volgt uit landelijke cijfers: 39,8% van de huishoudens kookt op gas (KeukenDiscounters, 2026) en 87,7% van de woningen gebruikt gas (CBS, 2025), dus kookt 39,8 / 87,7 = 45% van de woningen met gas op gas. Aannames: dat aandeel is in elke buurt gelijk, het dagverloop, en een woning op een warmtenet heeft geen kookgas meer (landelijk gebruikt 90% van die woningen geen gas).
- **Airco's:** aandeel woningen met een vaste airco. De schuif begint bij een schatting van nu: 13% in Noord- en Zuid-Holland en 22% in de rest van het gebied. Extra airco's koelen op warme dagen. In woningen met een cv-ketel verwarmen ze ook; dat kun je uitzetten. Onder de schuif staat hoeveel kW het op de warmste en op de koudste avond scheelt. Zie *Airco's*.
- **Zonnepanelen:** deel van het kansrijke dak. De schuif begint bij de panelen van nu. Schuif je omhoog, dan krijgt elk gebouw hetzelfde deel van zijn vrije kansrijke dak erbij; wat er ligt, blijft liggen, ook op een dak met meer belemmeringen. Schuif je omlaag, dan gaat er overal evenveel af. Een dak is kansrijk bij hooguit één belemmering volgens RVO; die grens kun je aanpassen.
- **Buurtbatterij:** schuif de capaciteit omhoog en de batterij staat er, bij de zwaarst belaste trafo. Bij peak shaving zonder eigen doel zoekt de app het laagste vermogen waaronder de batterij de buurtpiek het hele jaar kan houden. Dat is met kennis van het hele jaar vooraf, dus een bovengrens.

## Warmtevraag per label

`tools/gaslabel.py` leidt de warmtevraag per label af uit het werkelijke gasverbruik. Bronnen: gasverbruik per postcode-6 (CBS, 2023), geregistreerde labels (EP-Online) en oppervlakte en bouwjaar (BAG), voor 153.190 woningen in 6.802 postcodes in negen gemeenten.

| Klasse | kWh warmte per m² per jaar | 95%-interval | Stookgrens | Factor op de COP |
|---|---|---|---|---|
| Nieuwbouw: A of hoger, vanaf 2006 | 27 | 26–29 | 13,4 °C | 1,15 |
| A of hoger, vóór 2006 | 44 | 42–46 | 14,8 °C | 1,12 |
| B | 47 | 45–49 | 15,0 °C | 1,05 |
| C | 56 | 54–58 | 15,5 °C | 1,00 |
| D | 63 | 59–66 | 15,8 °C | 0,92 |
| E, F of G | 69 | 65–73 | 16,0 °C | 0,85 |

- **Bewerking:** van het gas gaan koken (37 m³) en tapwater (1.800 kWh per huis, 1.500 per flat) af. De rest is verdeeld met kleinste kwadraten naar de m² per klasse. Huizen en flats tellen even zwaar.
- **Zonder geregistreerd label** krijgt een gebouw D (tot en met 1945), C (tot en met 1974), B (tot en met 1991), A (tot en met 2014) of A+. Huizen zonder label verbruiken in dezelfde bouwperiode ongeveer evenveel als woningen met zo'n label.
- **Stookgrens:** bij label C 15,5 °C. De warmte van zon, mensen en apparaten dekt dan 4,5 graden van het verschil met 20 °C binnen. Die warmte is per m² gelijk gehouden, dus een beter geïsoleerd gebouw begint later te stoken.
- **Controle:** de factor waarmee de app per buurt naar het gasverbruik schaalt, is gemiddeld 0,99 (steekproef van 300 buurten).
- **Dagritme:** van 6 tot 9 uur vraagt een woning 10% meer warmte dan overdag, en 's nachts 5% minder. Dat past bij gemeten woningen met een warmtepomp (zie *Gelijktijdigheid naast metingen*).
- **Aannames:** gebouwen zonder woonfunctie vragen per m² 1,2 keer zoveel, en de COP-factor.
- **Let op:** dit zijn verschillen tussen woningen met een ander label, geen metingen voor en na isoleren. Een label verbetert ook door zonnepanelen of een andere ketel.

```
python3 tools/gaslabel.py --pakketten ../buurtlab-data/pakketten ../buurtlab-data-2/pakketten ../buurtlab-data-3/pakketten ../buurtlab-data-4/pakketten --gemeenten 0034 0080 0200 0202 0228 0268 0392 0402 0479
```

## Airco's

Per airco is er in Nederland geen open meting. `tools/airco.py` leidt de stroomvraag daarom af uit open data over veel woningen samen.

**Hoeveel woningen hebben er een?** In 2023 had 12,3% van de huishoudens een vaste airco en 5,7% een mobiele, met grote verschillen per provincie: 7,5% vast in Noord-Holland en 15,1% in Gelderland ([CBS](https://www.cbs.nl/nl-nl/nieuws/2024/29/1-op-de-3-huishoudens-krijgt-woning-niet-koel-op-warme-dagen)). Eind 2025 stonden er 1,74 miljoen vaste airco's in woningen ([CBS 85523NED](https://www.cbs.nl/nl-nl/cijfers/detail/85523NED)), ongeveer 21 per 100 woningen. Opgehoogd met die groei is het 13% in Noord- en Zuid-Holland en 22% in de rest van het gebied. Per vaste airco rekent de app 0,46 mobiele, de verhouding van 2023.

**Koelen.** In 380 buurten met vrijwel alleen woningen (176.000 woningen) volgt de vraag in mei, juni en begin juli 2026 de temperatuur van het afgelopen etmaal.
- De temperatuur van De Bilt is uitgesmeerd met een halfwaardetijd van 18 uur, want een huis warmt langzaam op. Boven 20 °C stijgt de vraag. Die twee getallen passen het best bij de metingen.
- Een woning met een airco en een verbruik van 3.500 kWh per jaar vraagt 64 W per graad, van 51 W rond 6 uur tot 77 W rond 18 uur. Op het warmste moment van 2025 (2 juli, 17:15) is dat 0,47 kW.
- Bij een ander jaarverbruik gaat het naar verhouding. Zo zijn ook de gebiedsprofielen opgebouwd: kleine aansluitingen zijn daarin berekend als jaarverbruik maal een profiel per netgebied.
- De stroom van de airco's van nu zit al in het jaarverbruik per postcode. De app zet die op de warme dagen en haalt hetzelfde aantal kWh gelijkmatig van het basisverbruik af.

**Verwarmen.** Dit deel is het minst zeker.
- Een vaste airco levert volgens het CBS gemiddeld 1.170 kWh warmte per jaar en gebruikt daarvoor 450 kWh stroom. Dat zijn gemiddelden over alle vaste airco's, ook die alleen koelen. Het CBS schat de onnauwkeurigheid van zijn cijfers over warmte uit buitenlucht op [40%](https://www.cbs.nl/nl-nl/longread/rapportages/2025/hernieuwbare-energie-in-nederland-2024/7-warmte-en-koude-uit-bodem-en-buitenlucht). In de app is het 18% van de warmtevraag van de woning.
- De uren komen uit een enquête van [TNO](https://publications.tno.nl/publication/34645573/Kn0hMCxQ/TNO-2026-R10085.pdf) (2026): het meest tussen 18 en 23 uur, 90% daarvan tussen 15 en 18 uur, ongeveer de helft in de ochtend en 15% in de nacht.
- Hoe kouder onder 15,5 °C, hoe meer. Een gemiddelde vaste airco vraagt op de avond 0,28 kW bij 0 °C en 0,37 kW bij −5 °C. In de koude week van de rekenwaarde (−10 °C) is het 0,46 kW.
- Het telt alleen bij extra airco's in woningen met een cv-ketel, want daar vervangt de airco gas. De airco's van nu zitten in het winterverbruik van het woonprofiel.

**Toetsen.** De app is doorgerekend met het weer van 2026 en vergeleken met de vraag in dezelfde 380 buurten:

| kW per woning | Gemeten | Model | Model zonder airco's |
|---|---|---|---|
| Gewone avond, 1 tot en met 17 juni, 22-24 uur | 0,41 | 0,44 | 0,44 |
| 24 juni (34 °C), 22-24 uur | 0,56 | 0,54 | 0,44 |
| 25 juni (32 °C), 22-24 uur | 0,56 | 0,55 | 0,43 |
| 26 juni (36 °C), 22-24 uur | 0,58 | 0,56 | 0,42 |
| Hoogste kwartier van juni | 0,62 | 0,59 | 0,50 |
| 11 januari (gemiddeld −4 °C), 17-21 uur | 0,96 | 0,79 | 0,79 |

- **Hitte:** het model komt dicht bij de meting. Het koelen is wel op dezelfde dagen afgesteld. Het verschil tussen de regio's volgt uit het bezit volgens het CBS: op 26 juni kwam er in Noord- en Zuid-Holland 0,11 kW per woning bij en in de rest 0,21 kW. Het model geeft 0,10 en 0,19 kW.
- **Jaarpiek:** die viel op 11 januari (1,07 kW per woning). Met de airco's van nu bepaalt koelen de jaarpiek van woonbuurten dus nog niet.
- **Kou:** op 11 januari, de koudste avond, is het model 18% te laag, en op vijf avonden onder 0 °C buiten de kerstvakantie gemiddeld 12%. Het woonprofiel kent namelijk geen koude dagen. In de buurten steeg de vraag in de winter van 2025-2026 tussen 18 en 23 uur met 13,4 W per woning per graad kouder, en 's nachts met 8,7 W. Van dat verschil zouden de airco's van nu er met de cijfers hierboven 2,9 W verklaren. Dat past bij elkaar, maar bewijst het niet: ook andere apparaten staan op koude avonden vaker aan.

**Aannames:** extra airco's gaan gelijk over alle woningen; een nieuwe airco wordt net zo gebruikt als een airco van nu; vast en mobiel tellen bij het koelen even zwaar; wie al een mobiele airco heeft, vervangt die.

```
python3 tools/airco.py --reeksen reeksen --knmi uurgeg_260_2021-2030.txt --data ../buurtlab-data ../buurtlab-data-2 ../buurtlab-data-3 ../buurtlab-data-4
```
De map met reeksen hoort niet in de repo, net als bij `grootverbruik.py`.

## Stroom per pand (aansluitingenregister)

`tools/registerverbruik.py` verdeelt het stroomverbruik van alle kleine aansluitingen in een gemeente (hooguit 3x80 A) over de panden. Bron: Liander, *Verbruiksdata kleine aansluitingen* 2026, per postcode-6. Per postcode:
1. De openbare laadpalen eraf: 15.950 kWh per paal, het gemiddelde meerverbruik van postcodes met laadpalen en zonder bedrijven.
2. Wat na de woningen (CBS 2023, per postcode-6) overblijft, is voor de bedrijven. Past hun geschatte verbruik daar niet in, dan krijgt het grootste adres een grote aansluiting, tot de rest past.
3. De rest gaat naar de woningen, naar rato van hun geschatte verbruik. Daar zit ook het gezamenlijke verbruik van woongebouwen in.

**Zonnestroom die mensen zelf gebruiken.** Het register geeft het verbruik van het net. Stroom van het eigen dak zit daar niet in. Bij het verbruik komt daarom een derde van de opbrengst van de panelen die er nu liggen (zie *Zonnepanelen van nu*). Alle woningen kunnen dan hetzelfde profiel gebruiken, en de zon in de app haalt het eigen gebruik er overdag weer af. Drie bronnen wijzen op ongeveer een derde:
- **Standaardprofielen van NEDU:** woningen met teruglevering vragen op winteravonden en 's nachts per kWh van het net ongeveer 1,4 keer zoveel als andere woningen.
- **Gebiedsprofielen van de netbeheerders** (Amsterdam, oktober 2025 tot en met september 2026): in 129 woonbuurten is de afname overdag 0,46 kWh lager per kWh teruglevering. Bij een derde van de opbrengst hoort 0,50. De vorm komt uit een steekproef van slimme meters voor het hele netgebied (zie *Woonprofiel naast de gebiedsprofielen*), dus dit telt als één waarneming.
- **Kwartiermetingen van 64 huishoudens** (Zonnedael 2013) met het zonprofiel van de app: 34% als de panelen evenveel opwekken als het huishouden verbruikt.

Grote aansluitingen staan niet in het register (zie *Grote aansluitingen*). Het verbruik per pand is een verdeling van een postcodetotaal, geen meting. De stroom voor warmtepompen zit in het register en gaat er in de app weer af, omdat het model warmte apart rekent.

Verversen (de bestanden staan op de open-datapagina van Liander; zet ze niet in de repo, en de laadpuntenlijst ook niet):
```
pip install numpy pandas shapely
python3 tools/registerverbruik.py --kv verbruiksdata-kv-2026.csv --laadpaal laadpaal.csv --pakketten ../buurtlab-data/pakketten
python3 tools/zonnepanelen.py --tl terugleverdata-kv-2026.csv --pakketten ../buurtlab-data/pakketten --foto zonnepanelen-liander.parquet
```
Het bestand achter `--foto` is de telling op luchtfoto's (zie *Grote daken*) en hoort niet in de repo. Zonder `--foto` werkt alles, maar ontbreken de grote daken.

## Grote aansluitingen

Grote aansluitingen (meer dan 3x80 A) staan niet in het register. Per klant is er alleen open data van een deel van de datacenters. Per buurt zijn ze samen wel gemeten. `tools/grootverbruik.py` maakt daarom twee dingen: per buurt een gemeten totaal en per gebouw een schatting.

**Per buurt: gemeten.** De netbeheerders publiceren per buurt de afname en teruglevering per kwartier ([Energiegebiedsprofielen](https://data.partnersinenergie.nl/producten/energiegebiedsprofielen), oktober 2025 tot en met september 2026). Grote aansluitingen zijn daarin gemeten, kleine zijn berekend.
- Een meetfout gaat er eerst uit: kwartieren waarin afname en teruglevering tegelijk meer dan vijf keer zo hoog zijn als hun 98%-waarde, krijgen de waarde van een week eerder. Dat komt in één buurt voor: Zuiderzeeland in Nunspeet, met zes dagen tot 285 MW in augustus 2026.
- De kleine aansluitingen gaan eraf: woningen, kleine bedrijven en laadpalen uit het register, met een profiel per netgebied. Dat profiel komt uit 310 buurten zonder grote aansluiting. Daar wijkt het per kwartier ongeveer 3,5% af.
- Wat overblijft, zijn de grote aansluitingen: 13,1 TWh afname en 5,2 TWh teruglevering per jaar, in 2.594 buurten. Per buurt bewaart het script het gemiddelde per maand, soort dag en uur.
- Staan er in een buurt minder dan drie gebouwen met een grote aansluiting, dan gebruikt het script het gemeten totaal niet. Anders volgt daaruit het verbruik van een enkel bedrijf. Het gaat om ongeveer 2% van het grootverbruik.
- In 442 buurten ontbreekt het gebiedsprofiel. De netbeheerders laten ook aansluitingen weg die niet op afstand gemeten zijn of niet aan een buurt te koppelen zijn, en gebieden die om veiligheid of privacy zijn uitgesloten.

**Per gebouw: geschat.** Oppervlakte maal een kental naar soort gebruiker, en dan bijgesteld met metingen in de omgeving.
1. Het kental geldt bij 1.500 m². Een kleiner gebouw gebruikt meer per m²: maal (m² / 1.500) tot de macht −0,15 (kantoor) tot −0,45 (bijeenkomst en sport). Eindigt er een middenspanningskabel bij het pand, dan gaat het maal 1,1 (school) tot 2 (bedrijf).

   | Soort | kWh/m² per jaar | Soort | kWh/m² per jaar |
   |---|---|---|---|
   | Supermarkt | 170 | Kantoor, hoger onderwijs, opslag | 65 |
   | Hotel, ziekenhuis | 120 | Winkel, productiebedrijf | 60 |
   | Horeca, zwembad | 115 | School | 55 |
   | Logies | 80 | Ander bedrijf, autobedrijf, woon- of bouwwinkel, overig | 45 |
   | Sport, bijeenkomst | 75 | Kerk | 40 |
   | Zorg | 70 | Kas, per m² glas | 17 |

   De kentallen passen zo goed mogelijk bij drie bronnen tegelijk: de gemeten buurttotalen, het CBS-cijfer per postcode en de pieken van Liander per station.
2. Datacenters staan in `tools/datacenters.csv`: 47 stuks, uit de [lijst van RVO](https://www.rvo.nl/onderwerpen/energiebesparingsplicht/eed-auditplicht/rapportageplicht-datacentra) en vier uit Data Center Map.
   - Van 22 is het verbruik in 2025 openbaar. Dat staat vast. Bij NTT in Rozenburg is alleen het verbruik van de apparatuur openbaar; daar komt 22% bij, zoals bij de vijf datacenters boven 50 GWh.
   - De andere 24 krijgen 5.800 kWh per m² computerruimte, of 1.900 kWh per m² als alleen de totale oppervlakte bekend is. Dat is het verbruik gedeeld door de oppervlakte van de 44 datacenters in de hele lijst met een openbaar verbruik, zonder Microsoft.
   - Is het pand groter dan het datacenter, dan telt de rest als gewoon bedrijf.
   - De datacenters van Microsoft en Yondr bij Middenmeer doen niet mee. Hun verbruik zit niet in de gebiedsprofielen, dus ze hangen niet aan het net van Liander.
   - Van vier datacenters met een openbaar verbruik (KPN in Amsterdam en Arnhem, twee van Verizon) is het adres niet gevonden. Samen gaat het om 45 GWh.
3. Heeft de hele postcode een CBS-cijfer (gemiddelde levering per bedrijfsadres, 2022), dan schuift de schatting de helft op naar het grootverbruik dat daaruit volgt. In een postcode met een datacenter gebeurt dat niet.
4. Daarna schuift de schatting naar het gemeten buurttotaal, min het openbare verbruik van datacenters:
   - Is het buurttotaal lager dan de schattingen, dan gaat elke schatting de helft omlaag.
   - Is het hoger, dan gaan alleen klanten met een eigen trafo omhoog: een kwart, en een datacenter de helft. Een bedrijf aan een gewone trafo blijft staan, want het verschil zit bij een paar grote klanten.
   - Meer niet. Welke klanten het verschil maken is niet overal bekend, en anders volgt uit de meting het verbruik van een enkel bedrijf.

Het soort gebruiker komt uit [Overture Places](https://overturemaps.org) (april 2026, bedrijven tot 12 m van het pand) en TOP10NL (Kadaster, via PDOK). Voor een derde van de vloeroppervlakte is het bekend; de rest volgt de functie in de BAG. In de app staat het in de naam van het gebouw.

**In de app.** Klanten met een eigen trafo krijgen samen het gemeten totaal, min de schatting voor de grote aansluitingen aan een gewone trafo. Verander je een gebouw, dan schuift het totaal mee met de schatting voor dat gebouw. Voor een los station (MSR) en in buurten zonder gemeten totaal tellen de schattingen per gebouw op. Een gebouw volgt daarbij het profiel van zijn functie. Een datacenter vraagt dag en nacht evenveel; in drie buurten met vooral datacenters is het hoogste kwartier van het jaar 1,13 keer het gemiddelde.

**Hoe goed is dat?**
- **Onderstation Texel (gerekend met het weer van 2024).** Het hele eiland hangt aan één onderstation, waarvan Liander de kwartiermetingen van 2024 heeft vrijgegeven. Alle 13 buurten samen, met grote klanten en 2% netverlies, komen in het model op een hoogste afname van 13,1 MW. Gemeten is 15,1 MW, dus het model zit daar 14% onder. De hoogste teruglevering is in het model 9,4 MW en gemeten 7,9 MW, 19% te hoog: alle panelen volgen hetzelfde zonprofiel. Gemiddeld over het jaar klopt de afname vrijwel (6,4 tegenover 6,5 MW).
- **Per gebouw blijft de schatting ruw.** De kentallen zijn steeds afgesteld op zeven achtste van de gemeenten en getoetst op de rest. Van de gemeten buurttotalen ligt 64% binnen een factor 2 van de som van de schattingen, tegen 62% met één kental per functie. Met het CBS-cijfer per postcode erbij gaat dat van 65 naar 70% (342 buurten waar dat cijfer er voor bijna alle grote aansluitingen is).
- **Datacenters.** In Rozenburg Omgeving tellen de schattingen op tot 265 GWh, waarvan 255 GWh openbaar is. Gemeten is 270 GWh. De stap van de helft is getoetst op 16 datacenters met een openbaar verbruik, die elk om de beurt zijn geschat: 14 komen binnen een factor 2 uit.
- **Het buurttotaal zegt weinig over een enkel gebouw.** Zonder stap ligt 54% van de postcodes binnen een factor 2 van het CBS-cijfer, met deze stap 56% en helemaal naar het buurttotaal 51%. Bij de pieken per station helpt het dat gewone bedrijven niet omhoog gaan. In buurten waar het buurttotaal meer dan drie keer zo hoog is als de schattingen, komt de piek van stations met grote klanten anders een derde te hoog uit (mediaan), en nu 17%.
- **Samen blijven de schattingen te laag.** In de buurten met een gemeten totaal tellen ze op tot 9,2 TWh, tegen 13,1 TWh gemeten. Een derde van het verschil zit in 25 buurten met een paar heel grote klanten, zoals een fabriek, een ziekenhuis of kassen met veel lampen.

Verversen (de bestanden met reeksen, CBS-cijfers en bedrijven horen niet in de repo):
```
python3 tools/grootverbruik.py --data ../buurtlab-data ../buurtlab-data-2 ../buurtlab-data-3 ../buurtlab-data-4 --reeksen reeksen \
    --kv verbruiksdata-kv-2026.csv --tl terugleverdata-kv-2026.csv --laadpaal laadpaal.csv --cbs energie_postcode6_2022.csv --plaatsen plaatsen.parquet --cache cache
```
Het script doet alle gemeenten tegelijk. Draai het na `registerverbruik.py` en `zonnepanelen.py`.

## Zonnepanelen van nu

`tools/zonnepanelen.py` schat per pand hoeveel zonnepanelen er nu liggen. Bron: Liander, *Terugleverdata kleine aansluitingen* 2026, de verwachte teruglevering per jaar van alle kleine aansluitingen (hooguit 3x80 A), per postcode-6. Postcodes met minder dan 10 aansluitingen zijn samengevoegd. Per postcode of groep postcodes:
1. Het eigen gebruik erbij, want dat meet Liander niet: een derde van de opbrengst, dus de helft van de teruglevering, en hooguit 60% van het verbruik van het net.
2. Gedeeld door 900 kWh per kWp geeft dat het vermogen. In het hele gebied is het 5.415 MWp op 1,1 miljoen panden. Zijn in een postcode minder dan de helft van de aansluitingen teruggevonden (vaak nieuwbouw), dan telt de teruglevering naar verhouding mee.
3. Welk dak panelen heeft, is niet bekend. Het vermogen gaat over de daken naar rato van het deel van het geschikte dak dat in het hele gebied gemiddeld benut is:

   | Soort pand | Hooguit 1 belemmering (RVO) | 2 of meer |
   |---|---|---|
   | Huis, tot 8 kWp per woning | 31% | 11% |
   | Flat, tot 1,5 kWp per woning | 12% | 6% |
   | Bedrijf, tot 55 kWp per adres | 9% | 9% |

4. Binnen huizen, flats en bedrijven komt het als hele installaties op een deel van de daken, verspreid langs de straat: 4 kWp per woning in een huis, 1 kWp per woning in een flat en 30 kWp op een bedrijf, of minder als het dak kleiner is.
5. Het eigen gebruik telt op bij het verbruik van alle woningen of kleine bedrijven in die postcode.

Op een adres komt hooguit 80 kWp, ongeveer wat een kleine aansluiting aankan. Bedrijven met alleen een grote aansluiting staan niet in het bestand. Hun panelen ontbreken, behalve op grote daken (zie hieronder). Adressen zonder postcode in het bestand (ongeveer 1%) krijgen het gemiddelde voor hun soort dak. Welk huis panelen heeft, is dus een schatting; het totaal per postcode volgt uit Liander.

Toetsen:
- **Teruglevering per buurt:** in 114 Amsterdamse woonbuurten ligt de teruglevering in het model mediaan 2% boven de gebiedsprofielen van de netbeheerders, en bij 80% van de buurten tussen 28% eronder en 12% erboven. Dit controleert vooral de verwerking, want beide komen uit dezelfde meterstanden.
- **Verdeling over de daken:** verdeel je vijf postcodegroepen samen met deze percentages, dan komt 20% van het vermogen bij de verkeerde postcode terecht. Gelijk verdelen over de woningen geeft 23%.
- **Hoogste teruglevering:** in 25 woonbuurten met volgens de gebiedsprofielen een netto teruglevering vanaf 50 kW komt het model mediaan 12% hoger uit; opgeteld klopt het. Alle panelen volgen hetzelfde zonprofiel, terwijl ze in het echt in verschillende richtingen liggen.

### Grote daken

Een veld vanaf 80 kWp hangt meestal achter een grote aansluiting en staat dan niet in het bestand van Liander. Op panden zonder woning komt zo'n veld daarom uit een telling op luchtfoto's.

- **Telling:** een beeldherkenningsmodel heeft op de luchtfoto's van 2025 en 2026 (Beeldmateriaal Nederland, via PDOK) de panelen per pand geteld. Per paneel telt 0,365 kWp, het gemiddelde in de lijst van de gemeente Amsterdam in 2025.
- **Omvang:** 7.932 daken met samen 2.147 MWp, in 142 gemeenten. Panden die volgens de BAG gesloopt of nooit gebouwd zijn, doen niet mee, en gebouwen met ergens een woning ook niet.
- **Alleen panden zonder woning.** Voor woningen gebruikt de app de luchtfoto niet: daar blijft de verdeling uit de teruglevering gelden.
- **Waarom 80 kWp:** over 115.840 groepen postcodes is de telling vergeleken met de teruglevering van kleine aansluitingen. Velden tot 55 kWp zitten daar voor 70 tot 100% in, velden van 55 tot 80 kWp voor de helft, en velden vanaf 80 kWp voor hooguit een vijfde.
- **Dubbel tellen:** een pand met een geteld veld doet niet mee bij het verdelen van de teruglevering. Hangt zo'n veld toch achter een kleine aansluiting, dan telt het dubbel. Dat is naar schatting 80 MWp.
- **In het model:** de panelen staan bij de grootste grote aansluiting in het pand. Is die er niet, zoals bij een stal of loods zonder adres, dan komt er een blok *Dak met zonnepanelen* zonder verbruik.
- **Controle:** op 72 willekeurig gekozen daken buiten Amsterdam liggen volgens de foto overal panelen. In Amsterdam heeft 88% van de daken ook panelen in de lijst van de gemeente, die achterloopt op de foto; het aantal per dak ligt mediaan 5% hoger.

## Openbare laadpalen

De ligging en de trafo komen uit de laadpuntenlijst van Liander: 3.456 laadpalen in Amsterdam, elk met twee laadpunten van 7.975 kWh per jaar. Voor 476 palen staat er geen ligging in de lijst; die staan bij hun trafo. Per trafo is er één object met alle palen. Het tijdstip van laden volgt het LIEV-profiel voor publiek laden (zie *Tijdstip van laden*). De huidige e-auto's krijgen dan geen eigen laadpunt meer bij de woning: wie thuis laadt, zit al in het registerverbruik. Extra auto's uit een scenario laden thuis, openbaar of op het werk (zie *Waar extra auto's laden*).

### Waar extra auto's laden

`verdeelLaden` in `app.js` verdeelt de extra e-auto's (3.500 kWh per jaar) met de laadmix uit het Nationaal Laadonderzoek 2025 (aandeel van de kilometers):

| Woning | Thuis | Openbaar | Werk | Snellader |
|---|---|---|---|---|
| Er past een auto op eigen grond | 81% | 5% | 6% | 7% |
| Andere woning | - | 63% | 22% | 15% |

- **Eigen plek:** `tools/eigenplek.py` zoekt bij elke eengezinswoning of er een rechthoek van 3 x 5,5 m past op het eigen perceel. Die staat haaks op de perceelgrens, vrij van gebouwen, voor of naast de woning. Recht voor de grens ligt een weg, op hooguit 3 m bij een rijwoning en 10 m bij vrijstaand en twee-onder-een-kap. Een rijwoning moet een eigen perceel hebben. Vrijstaand en twee-onder-een-kap op meer dan 800 m² telt altijd mee. Data: Kadastrale kaart, BGT en BAG.
- **Uitkomst:** 27% van de woningen in het Liander-gebied heeft zo'n plek: 82% van vrijstaand en twee-onder-een-kap en 22% van de rijwoningen. Flats krijgen in het model geen eigen plek.
- **Ruimte is geen oprit.** Een voortuin die diep genoeg is, telt mee. Op luchtfoto's van 48 willekeurige rijwoningen met een plek was die ruimte er bij 46. Bij 21 daarvan lag al een oprit of stond er een auto. Van 24 rijwoningen zonder plek hadden er 3 toch een oprit, bijvoorbeeld achter een bredere stoep.
- **Vergeleken met ElaadNL.** Het Kadaster telde [voor ElaadNL](https://www.kadaster.nl/-/2-5-miljoen-mogelijke-thuisladers) per buurt de woningen met ruimte voor een auto op eigen grond. Die cijfers zijn hier niet gebruikt. Vergeleken is met de thuisladers per buurt in de Outlook. Daarin heeft in 2050 95% van de woningen met een plek een thuislader, tegen 0% van de eengezinswoningen zonder plek en 18% van de flats (kleinste kwadraten over 3.513 buurten met minstens 1 woning per hectare, R² = 0,65).
- **Zonder deze gegevens** krijgen alleen vrijstaande en twee-onder-een-kapwoningen een eigen plek.
- **Openbaar** laden krijgt het patroon van de openbare laadpaal en komt bij de trafo van de woning.
- **Werk** is over de hele stad verdeeld: 9,3 kWh per m² per jaar bij 100% elektrisch, voor kantoren, zorg, onderwijs en bedrijven (207 GWh over 22,4 miljoen m²). Forenzen van buiten de stad tellen niet mee. Per laadpunt 4.000 kWh per jaar (ElaadNL Outlook Mobiliteit 2026).
- **Snelladers** hebben een eigen netaansluiting en tellen niet mee.

SlimLaden gebruikt voor alle auto's bij een MSR één gemiddeld profiel.

### Scenario's van ElaadNL

Onder de EV-schuif staat een keuze voor scenario (laag, midden, hoog) en jaar (2030 tot en met 2050) uit de ElaadNL Outlook Mobiliteit. `verdeelOutlook` in `app.js` verdeelt de groei sinds 2025 per buurt: thuis en openbaar naar aantal woningen, eerst thuis bij woningen met een eigen plek, en werk naar vloeroppervlak. Bij een MSR telt daarna alleen wat aan het station hangt; het percentage is het gemiddelde van de buurten, gewogen naar auto's. Winkels, snelladers, depots en laadpleinen tellen niet mee. De cijfers staan in `buurtlab-data/outlook/<gemeentecode>.json`, gemaakt met `tools/outlook.py`. Gebruik met toestemming van ElaadNL.

In het buitengebied rekent de Outlook met weinig thuisladen. In 776 buurten met minder dan 1 woning per hectare heeft 80% van de woningen een eigen plek, maar komen er in 2050 maar 29 thuisladers per 100 woningen. De app past de cijfers van ElaadNL niet aan. Er verschijnt een melding als de Outlook in een buurt met minder dan 0,9 MWh per stekkerauto thuis en openbaar rekent, de helft van het gemiddelde.

### Tijdstip van laden

De losse sessies volgen de LIEV WP4-profielen (ElaadNL) voor thuis, publiek en werk. `tools/laadpatroon.py` zet die om naar lokale tijd en berekent per kwartier van een typische week de aankomstkans waarbij ongestuurd laden het profiel oplevert (`profielen/laadpatroon.json`). Bezoek bij winkels volgt het publieke profiel. Aantal sessies, energie, vermogen en verblijfsduur zijn aannames.

Het profiel voor thuis is grillig: de vijf werkdagen lijken weinig op elkaar (gemiddelde correlatie per uur 0,50, tegen 0,91 bij publiek). Dat wijst op een kleine groep auto's. De aankomstkansen voor thuis zijn daarom gemiddeld over de werkdagen en over de weekenddagen, en uitgesmeerd met een standaardafwijking van een half uur. Met die breedte voorspellen de andere dagen een werkdag of weekenddag het best (`breedte()`). Publiek en werk krijgen die stap niet.

Een openbare laadpaal heeft twee laadpunten op één aansluiting van 3x25 A. Samen leveren ze hooguit 17,25 kW (`PAAL_KW`), bij elke laadstrategie met losse sessies.

### Slim laden aan de thuislader

Met de schuif *Thuisladers die slim laden* (`state.ths`, 0 tot en met 100%) laadt een deel van de eigen laadpunten bij woningen slim, volgens `state.thst`: `netbewust`, `dynamisch`, `e_netbewust` of `e_v2g`. Zonder keuze is dat 50%, dynamisch op buurtbelasting. Daarmee past de piek beter bij metingen dan zonder slim laden (zie *Gelijktijdigheid naast metingen*). Op 0% volgen alle thuisladers de gewone laadstrategie. De andere laadpunten volgen de gewone laadstrategie (`state.strat`). `slimDeel` in `app.js` kiest de laadpunten in een vaste volgorde: bij een hoger aandeel komen er laadpunten bij en blijven de andere wat ze waren. Bij dynamisch laden kiezen de thuisladers hun uren nadat al het andere laden is opgeteld.

In het Nationaal Laadonderzoek 2026 gebruikt [90% van de thuisladers](https://www.rvo.nl/nieuws/onderzoek-enthousiasme-voor-elektrisch-rijden-groeit-door-benzineprijzen) een vorm van slim laden. Daar horen ook laden op stroomprijs en op eigen zonnestroom bij. Die twee zitten niet in het model.

Verwachte piek in kW voor 100 rijwoningen met cv-ketel en elk een thuislader, naar het deel dat slim laadt (gemiddelde van 40 trekkingen). Zonder auto's is de piek 83 kW.

| Zo laden de slimme thuisladers | 0% | 25% | 50% | 75% | 100% |
|---|---|---|---|---|---|
| Netbewust | 289 | 267 | 270 | 306 | 339 |
| Dynamisch | 289 | 244 | 205 | 159 | 137 |
| ElaadNL-profiel netbewust | 289 | 254 | 224 | 193 | 175 |
| ElaadNL-profiel V2G | 289 | 224 | 189 | 196 | 226 |

Netbewust laden verlaagt de piek alleen als hooguit ongeveer de helft meedoet: de slimme laders beginnen om 21 uur allemaal tegelijk. Dynamisch laden is een bovengrens. De ElaadNL-profielen zijn gemiddelden zonder toeval: volgen alle thuisladers het ongestuurde ElaadNL-profiel, dan is de piek al 192 kW in plaats van 289 kW.

## Verwachte piek en planningspiek

De profielen zijn gemiddelden van veel aansluitingen. Bij weinig aansluitingen valt de echte piek hoger uit. V is het jaarverbruik van een trafo in kWh, zonder laden.
- **Verwachte piek** = (kwartierreeks + max(0; 0,055·√V − 0,0000318·V)) × 1,02. De toeslag vult aan tot de gemeten piek van groepen huishoudens (kwartiermetingen van 64 huishoudens, Zonnedael, Liander 2013). De 2% is het geschatte verlies in kabels en trafo bij de piek.
- **Planningspiek** = kwartierreeks + 0,04·√V, en nooit lager dan de verwachte piek. De 0,04 is geijkt op de pieken van Liander voor 29.272 stations in 141 gemeenten. De som van alle stations is dan 0,98 maal die van Liander, bij 0,035 0,96 en bij 0,045 0,99; de gemiddelde afwijking per station verschilt dan ongeveer 1 kW.

De piek in de open data van Liander is geen meting, maar een waarde die Liander uit de aansluitingen berekent, volgens de beschrijving van de dataset met "de methodiek die gebruikt wordt voor netinpassing". Hij ligt ongeveer 15% boven wat gemeten huishoudprofielen geven. Vergelijk hem daarom met de planningspiek. De uitkomst per gebied staat onder *Gemeenten*. Per trafo blijft de onzekerheid groot. De grootste restfouten zijn grote klanten en stations waar het net anders openstaat dan geschat.

### Rekenwaarde (toeval en een koude week)

De verwachte piek en de planningspiek gaan uit van het jaar 2025 met een vaste toeslag. De rekenwaarde (knop *Rekenwaarde* onder de kaart) beantwoordt een andere vraag: wat moet het net aankunnen? Gebouwen, jaarverbruik en profielen zijn gelijk; er komen twee dingen bij.

- **Toeval tussen klanten,** naar ANDES van Alliander en Gaia van Phase to Phase. `tools/spreiding.py` bewaart per functie en per kwartier hoe sterk klanten van elkaar verschillen (`profielen/spreiding.bin`, wordt pas geladen als je de rekenwaarde aanzet). Woningen: 64 gemeten huishoudens (Zonnedael, Liander 2013). Kleine bedrijven: [GLASS v1.1](https://huggingface.co/datasets/OpenSynth/tud-glass) van TU Delft en Alliander (CDLA-Permissive-2.0), nagemaakte kwartierprofielen, geleerd van meters van Liander-klanten met een aansluiting van 60 tot 160 kW. Het gemiddelde blijft het gewone profiel. Grote aansluitingen krijgen geen toeval, want hun verbruik per gebouw is een ruwe schatting.
- **Een week van −10 °C** (10 tot en met 16 februari, een van de koudste weken van 2025), dag en nacht. De warmtevraag is het warmteverlies bij 20 °C binnen, zonder nachtverlaging en zonder warmte van zon, mensen en apparaten. Alle warmtepompen draaien tegelijk. Dat is ook het uitgangspunt van Liander op het laagspanningsnet (Investeringsplan 2026, ISSO 51). Extra airco's die verwarmen, volgen hun gewone dagverloop bij −10 °C. Laden en zon veranderen niet, en een batterij reageert er niet op.

De rekenwaarde is de waarde waar de piek in een jaar met 95% kans onder blijft, plus 2% netverlies. De band in de grafiek is 5 tot 95% per kwartier (gammaverdeling). Vergeleken met echt klanten trekken: 0 tot 3% verschil bij 10 tot 250 woningen, hooguit 6% bij tien of meer kleine bedrijven.

| 100 rijwoningen, 110 m², 2.500 kWh | Reeks 2025 | Planning | Rekenwaarde |
|---|---|---|---|
| Met een cv-ketel | 61 kW | 83 kW | 80 kW |
| Met een lucht/water-warmtepomp, label A | 137 kW | 164 kW | 231 kW |

| 8.867 stations in 12 gemeenten | Reeks 2025 | Verwacht | Planning | Rekenwaarde zonder koude week | Rekenwaarde |
|---|---|---|---|---|---|
| Som, Liander = 1 | 0,77 | 0,90 | 0,93 | 0,91 | 0,93 |
| Meer dan 80% wonen | 0,80 | 0,93 | 0,96 | 0,95 | 0,96 |
| Gemengd | 0,75 | 0,87 | 0,91 | 0,89 | 0,92 |
| Minder dan 10% wonen | 0,77 | 0,92 | 0,95 | 0,90 | 0,90 |
| Gemiddelde afwijking | 66 kW | 60 kW | 60 kW | 61 kW | 62 kW |
| Binnen 25% | 43% | 50% | 50% | 48% | 47% |

De rekenwaarde is niet op Liander geijkt. Bij 140 Amsterdamse woonbuurten ligt hij zonder de koude week mediaan 8% boven de jaarpiek in de gebiedsprofielen. In die profielen zit geen toeval per buurt, dus dit bewijst niet dat de marge groot genoeg is. De belasting per trafo gebruikt de planningspiek, niet de rekenwaarde.

### Woonprofiel naast de gebiedsprofielen

`tools/woonprofiel.py` maakt het woonprofiel uit de standaardprofielen 2025 van NEDU (E1A, E1B en E1C, zonder teruglevering). LIEV WP4 heeft ook een woonprofiel; dat staat als `woon_liev` in de csv's en wordt niet gebruikt. Vergeleken met de Energiegebiedsprofielen van 140 Amsterdamse woonbuurten (oktober 2025 tot en met september 2026), bij hetzelfde jaarverbruik. Grote aansluitingen zijn daarin gemeten. Kleine aansluitingen zijn berekend: het jaarverbruik van elke aansluiting maal een profiel uit een steekproef van slimme meters in het netgebied. De tabel zet het woonprofiel dus naast slimme meters uit het hele netgebied, niet naast 140 losse metingen:

| | Gebiedsprofiel | NEDU 2025 | LIEV WP4 |
|---|---|---|---|
| Avond op een werkdag in januari, jaargemiddelde = 1 | 1,81 | 1,83 | 1,68 |
| Avond in het weekend, werkdag = 1 | 0,98 | 1,00 | 1,16 |
| Avond met Kerst, werkdag in januari = 1 | 0,92 | 1,00 | 1,25 |
| Nacht op een werkdag in januari, jaargemiddelde = 1 | 0,70 | 0,59 | 0,65 |
| Jaarpiek te hoog (mediaan) | | 2% | 14% |
| Buurten met een jaarpiek binnen 10% | | 90% | 26% |

### Gelijktijdigheid naast metingen

Achter een klein station vallen pieken vaker samen dan achter een groot station. Metingen van elders laten zien of het model dat goed doet.

| Jaarpiek in het model, meting = 1 | |
|---|---|
| 15 Duitse kabels zonder laadpunt | 1,02 |
| 41 Duitse kabels met laadpunten, niemand laadt slim | 1,21 |
| Dezelfde kabels, de helft laadt slim (standaard) | 1,11 |
| Zwitserse woningen met een warmtepomp, groepen van 10, 40 en 250 | 1,02, 1,10 en 1,09 |

- **Duitse kabels:** [FeederBW](https://zenodo.org/records/19550073) (Netze BW en KIT, CC BY 4.0), per minuut gemeten van april 2023 tot en met maart 2025. Hier tellen alleen laagspanningskabels met 10 tot 161 woningen, weinig elektrische verwarming en weinig bedrijven. Het model krijgt het gemeten jaarverbruik, en 2.835 kWh per laadpunt van 11 kW. Bekend is hoeveel vermogen er aan laadpunten staat, niet hoe vaak ze worden gebruikt.
- **Waarom het met laadpunten nog 11% te hoog is:** het model telt de toeslag voor toeval op bij de laadpiek, alsof die altijd samenvallen.
- **Vlaanderen:** volgens [VITO](https://arxiv.org/abs/2409.18105) (slimme meters, 2022) verhoogt een thuislader boven 6,5 kW de piek met 3,3 kW bij 10 aansluitingen, 2,0 kW bij 40 en 1,1 kW bij 250. In het model is dat met laders van 11 kW 3,8, 1,9 en 0,9 kW als de helft slim laadt, en 5,2, 2,9 en 1,8 kW als niemand dat doet.
- **Zwitserland:** [HEAPO](https://zenodo.org/records/15056919) (ETH Zürich, CC BY 4.0), 556 woningen met een warmtepomp, juli 2022 tot en met juni 2023. `tools/warmteritme.py` zet het model ernaast, met hetzelfde jaarverbruik en dezelfde temperatuur. De warmtepomp is goed voor ongeveer 53% van het verbruik; dat volgt uit 30 woningen waar hij een eigen meter heeft.
- **Nederland:** in de [Installatiemonitor](https://www.rvo.nl/sites/default/files/2025-02/Rapport-Netimpact-woningen-met-warmtepomp.pdf) (BDH voor RVO, Netbeheer Nederland en Techniek Nederland) vroegen 1.168 woningen met een volledig elektrische warmtepomp in een week van gemiddeld −1 °C 's nachts 2,1 kW, om 8 uur 2,7 kW en om 17 uur 2,9 kW (afgelezen uit de figuur). Het model geeft voor woningen van 180 m² bij die temperatuur 2,0, 2,5 en 2,2 kW. De nacht en de ochtend kloppen dus goed; het eind van de middag is te laag.
- **Niet gedaan:** warmtepompen en zonnepanelen krijgen geen eigen toeval. Ze volgen allemaal dezelfde temperatuur of dezelfde zon.

## Trafo per gebouw

`tools/koppel_trafos.py` koppelt elk pand aan een MSR, met open data van Liander:
- **Kabelmodel:** de goedkoopste route langs de laagspanningskabels, met 100 m toeslag per kast en een voorkeur voor grotere trafo's. Bekende laadpalen tellen mee als extra vertrekpunt.
- **Correctie met laadpalen:** hebben alle laadpalen op een kabelstuk (tussen kasten en stations) dezelfde trafo, en ligt de dichtstbijzijnde binnen 100 m, dan geldt die trafo.
- **Geen kabelroute** (ongeveer 6% van de adrespunten): het dichtstbijzijnde station.
- **Stations buiten de lijst:** de knelpuntenlijst van Liander is niet compleet. Een station op de kabelkaart zonder station uit de lijst binnen 15 m en met minstens 5 laagspanningskabels doet ook mee. In de 142 gemeenten voeden 2.670 van die stations samen ongeveer 346.000 woningen. Hun nummer volgt waar dat kan uit de laadpuntenlijst. Capaciteit en piek zijn niet bekend; in de netcapaciteit van een buurt tellen ze mee met 500 kW.

Score op 2.952 laadpalen in Amsterdam die niet waren meegenomen: 88% juist; bij stations die niet in de lijst staan 83%. Voor gebouwen zelf is er geen controle. De grootste foutbron zijn de open punten in het net; die staan niet op de kaart. Voor een buurt zonder bestand in `buurtlab-data/koppeling/` geldt het dichtstbijzijnde adrespunt uit SlimLaden.

Verversen, met de twee CSV's van de Liander-pagina *Netbewust publiek laden* (deze niet in de repo zetten):
```
pip install numpy pandas scipy shapely pyproj
python3 tools/koppel_trafos.py --knelpunt knelpunt.csv --laadpaal laadpaal.csv --pakketten ../buurtlab-data/pakketten
```
Met `--toets` geeft het script alleen de score.

## Trafo's en grote gebouwen

- Een pand krijgt automatisch een eigen klanttrafo als de grote aansluitingen samen een basispiek vanaf 100 kW hebben, of vanaf 50 kW als er binnen 10 m een middenspanningskabel eindigt (buiten een Liander-station). Kleine aansluitingen in hetzelfde pand blijven aan de buurttrafo; daarom kan een pand uit twee objecten bestaan. Klanten tellen niet mee in de buurtpiek en niet op de buurttrafo. De knop *Grote klanten* zet ze in de grafiek van de buurt erbij.
- Liggen er op een groot dak 200 kWp of meer aan getelde panelen, dan krijgt het pand ook een eigen klanttrafo: meer past niet op een laagspanningsaansluiting, die tot 3x250 A (173 kW) gaat. Eindigt er een middenspanningskabel bij het pand, dan is 100 kWp genoeg. Past een kleiner veld samen met de andere panelen niet op de capaciteit van de trafo (500 kW als die onbekend is), dan krijgt het ook een eigen trafo. De teruglevering van klanten staat apart onder *Op eigen klanttrafo* en in de tabel per trafo.
- Zonder registerbestand geldt de grens voor het grootste verblijfsobject, of voor het hele pand vanaf 200 kW (met middenspanningskabel vanaf 50 kW).
- De grens is instelbaar (0 = nooit; bij een eigen ontwerp staat hij uit) en per gebouw te overrulen.
- Nieuwbouw (bouwjaar vanaf 2025) staat apart onder "Nieuwbouw, trafo onbekend" als er samen minstens 50 nieuwe woningen op één station uitkomen. Het telt mee in de buurtpiek, niet op een bestaande trafo.
- Verwijzen twee MSR's uit SlimLaden naar hetzelfde Liander-station, dan voegt Energie Buurtlab ze samen tot één trafo.
- Beperking: `buurtlab-data/msr/` is gemaakt uit `LIEV_WP4_NL_data.xlsx`, dat per MSR hooguit 100 adrespunten bevat (de westelijkste). Deze lijst geldt alleen nog voor een buurt zonder bestand in `buurtlab-data/koppeling/`.

## Stroom in beeld

De knop *Stroom afspelen* staat bij de grafiek en in het 3D-beeld. De tijd loopt dan door de gekozen dag, week of maand. Per kabel zie je de richting (paars naar de gebouwen, oranje terug naar de trafo) en het vermogen (dikte: de wortel uit het aantal kW). Bij elke trafo staat het vermogen van dat moment.

- **Kabels:** `tools/kabelroutes.py` zoekt per station de goedkoopste route langs de laagspanningskabels van Liander (open data, CC BY 4.0) naar elk pand en elke laadpaal, met dezelfde kosten als `koppel_trafos.py`. Alle routes van een station samen vormen een boom. Bochten kleiner dan 0,7 m vervallen.
- **Stroom per kabel:** de som van de gebouwen achter dat punt, met dezelfde kwartierreeksen als de grafiek. De som bij het station is precies de nettolijn van die trafo in de grafiek, dus zonder toeslag voor toeval en zonder netverlies. Tussen twee kwartieren loopt de waarde in een rechte lijn. Een blok van meer panden is gelijk over zijn panden verdeeld.
- **Van kabel naar gebouw:** een rechte lijn, want huisaansluitingen staan niet op de kabelkaart.
- **Zonnepanelen:** getelde panelen op grote daken liggen op hun eigen pand, ook als dat een eigen trafo heeft. Van andere panelen is niet bekend op welk dak in een blok ze liggen. Die liggen op de grootste kansrijke daken, bij huizen eerst 4 kWp per woning, tot het vermogen van het blok op is. Het gekleurde vlak op het dak is het oppervlak dat bij het vermogen hoort (0,2 kWp per m²).
- **Route onbekend:** ligt een pand verder dan 100 m van de kabels van zijn trafo, dan staat het niet in beeld. Het telt wel mee bij de trafo. Dat is 4,6% van de panden in de 142 gemeenten: 0,8% in Amsterdam, en veel meer in het buitengebied, waar kleine stations in het model ontbreken.
- **Eigen ontwerp:** zonder kabelkaart loopt er een getekende hoofdkabel door de straten van het kavelgrid.

De kabel laat zien wat het model berekent, het is geen meting. Hoe het net geschakeld is, is niet openbaar. De app zegt niet of een kabel vol zit, want het type kabel staat niet in de open data.

## Echte kaart (3DBAG, BGT, bestemmingsplannen)

Met de optie "Echte kaart" bij het importeren gebruikt Energie Buurtlab een raster van 12 m op de echte ligging van de buurt:
- Gebouwvormen uit [3DBAG](https://3dbag.nl) (LoD2.2, TU Delft). Elk BAG-blok krijgt de vormen van zijn eigen panden; panden zonder verblijfsobject (schuren, garages) staan er grijs bij.
- Wegen, paden, water, groen en erven uit de BGT (PDOK OGC API).
- Bouwvlakken uit de bestemmingsplannen (PDOK, WMS `kadaster/plu`, laag `bouwvlak`). De binnenkant wordt bepaald met een flood fill op de getekende vlakken.

Nieuwbouw kan alleen op vrije grond: niet op wegen, paden, water, bestaande panden of buiten de buurt. Groen = vrij en binnen een bouwvlak, geel = vrij maar buiten een bouwvlak (vraagt een planwijziging). Een echt pand verwijderen is slopen: de grond komt vrij. De knop "Bouwruimte" toont het raster; bij een geselecteerd gebouw staat de bestemming (GetFeatureInfo op `enkelbestemming`).
Coördinaten: RD naar WGS84 met de benaderingsformules (ongeveer 0,3 m nauwkeurig).

## Online zetten

- GitHub Pages publiceert de hoofdmap van `main`.
- Railway draait `bouw.sh` (zie `railway.json`). Dat zet alleen de bestanden voor de browser in `dist/`. Instellingen van de service: *Website type* = Static site, *Output directory* = `dist`. Heeft de app een nieuw bestand nodig, voeg het dan toe aan `bouw.sh`.

## Bestanden

De app zelf staat in deze repo. Alles per buurt, MSR en gemeente staat in [buurtlab-data](https://github.com/rickwol/buurtlab-data); de app haalt het daar op. Omdat GitHub Pages ongeveer 1 GB per site toelaat, staan 107 gemeenten in `buurtlab-data-2`, `-3` en `-4`; `rep` in `profielen/liander.json` wijst per gemeente de repo aan. De scripts in `tools/` schrijven naar `../buurtlab-data`.

- `index.html`: opmaak
- `app.js`: model, 3D (Three.js via CDN), editor en import
- `geo.js`: kaartlagen (3DBAG, BGT, bouwvlakken) en het bouwraster
- `stroom.js`: de kabels in het 3D-beeld en de stroom die erdoor loopt
- `profielen/profielen_2025.csv`: kwartierprofielen (gemiddelde = 1), temperatuur en day-ahead-prijs op de kalender van 2025, gemaakt met `tools/jaarreeksen.py`. De app leest de binaire versie (`profielen/maak_bin.py`).
- `profielen/cbs_buurten.json`: startsituatie per buurt volgens het CBS (`tools/cbs_buurten.py`).
- `profielen/bron_2024.csv`: de bronreeksen op de kalender van 2024, in lokale tijd met zomertijd. De bronreeksen stonden op verschillende klokken; `profielen/naar_lokaal.py` beschrijft per reeks de omzetting. `woon` komt uit `tools/woonprofiel.py`. De kolommen `woon_liev`, `thuis_*`, `publiek_*` en `werk_*` gebruikt de app niet; de laatste drie zijn niet omgezet: `tools/laadpatroon.py` leest ze en corrigeert kalender en tijd
- `profielen/ev_msr.json`: per MSR uit SlimLaden `[lon, lat, adrespunten (max 100), EV's, personenauto's]`; alleen gebruikt waar `evAandeel` in `app.js` de Outlook niet gebruikt (minder dan 100 auto's of meer dan 2,5 auto per woning)
- `buurtlab-data/koppeling/<buurtcode>.json`: `t` = trafo's `[stationsnummer, lon·1e5, lat·1e5, capaciteit kW, NBL kW, jaarpiek kW, naam, aantal transformatoren]`, `p` = per pand het volgnummer in `t`; negatief (−1 = nummer 0) als de trafo uit laadpaaldata volgt, `k` = panden waar een middenspanningskabel eindigt, `n` = nieuwbouw zonder bekende trafo, `l` = openbare laadpalen `[volgnummer in t, lon·1e5, lat·1e5]`. Stations buiten de lijst hebben capaciteit, piek en aantal 0
- `buurtlab-data/kabels/<buurtcode>.json`: `o` = punt in de buurt `[lon·1e6, lat·1e6]`, `t` = per station `[x, y, tak, tak, …]` in stappen van 2e-6 graad vanaf `o`. Een tak is `[begin, dx, dy, dx, dy, …]`: `begin` is het nummer van het punt waar hij begint (0 = het station), en elk volgend punt krijgt het volgende nummer
- `buurtlab-data/verbruik/<buurtcode>.json`: `w` = kWh per woning per pand, `u` = per pand en functie `[kWh kleine aansluitingen, kWh grote aansluitingen, m² grote aansluitingen, kWh eigen zonnestroom kleine aansluitingen]` (het laatste getal alleen als het er is), `z` = kWp zonnepanelen per pand, `e` = kWh eigen zonnestroom per woning per pand, `f` = kWp per pand op grote daken zonder woning, geteld op luchtfoto's, `s` = soort gebruiker achter een grote aansluiting per pand en functie (codes in `SOORT` in `app.js`), `g` = alle grote aansluitingen in de buurt samen, gemeten: `k` kWh afname per jaar, `m` hoogste kwartier in kW en `p` verloop; `t`, `x` en `r` hetzelfde voor teruglevering. Een verloop is base64 van 12 maanden x 3 soorten dagen x 24 uur, een byte per uur. `o` = panden waar een auto op eigen grond past
- `buurtlab-data/msr/{lon*20}_{lat*20}.json`: MSR's per kaarttegel `[id, lon·1e5, lat·1e5, capaciteit kW, NBL kW, piek kW, naam, aantal transformatoren, adrespunten als offsets]`, uit SlimLaden gekoppeld aan het dichtstbijzijnde Liander-station (≤200 m); alleen nog gebruikt zonder koppelbestand
- `profielen/spreiding.bin` en `.json`: per functie hoe sterk klanten van elkaar verschillen, voor de rekenwaarde, uint16 per kwartier (`tools/spreiding.py`)
- `profielen/trafos_liander.json`: per buurtcode `[aantal trafo's, capaciteit kW, NBL kW, som van de pieken kW]`, geteld op ligging binnen de CBS-buurten 2025 (de buurtcodes in het Liander-bestand zijn deels verouderd)

## Lokaal draaien

De profielen worden met `fetch` geladen, dus open de app via een webserver: `python3 -m http.server` in deze map, en dan http://localhost:8000.

## Status

Dit is een prototype voor onderwijs en verkenning. Alle kentallen zijn indicatief; ze staan in de verantwoording (`verantwoording/verantwoording-buurtlab.pdf`), die je onderaan de app kunt downloaden. Bijwerken: pas `verantwoording/bron/` aan en draai daar `python3 figs.py && python3 render.py`. De gegevens van de laadfiguren komen uit de app zelf (`laden.py`).
