# CODEX – Toteutustoimeksianto: Code Scanner v1.0

## 1. Tehtävä

Toteuta käyttövalmis, selainpohjainen ja puhelimeen asennettava PWA-sovellus nimeltä Code Scanner.

Sovellus on henkilökohtaiseen käyttöön tarkoitettu koodien lukemisen apuväline. Käyttäjä lukee laitteiden tunnistekoodeja puhelimen kameralla, seuraa lukemisen etenemistä reaaliaikaisesti tietokoneella ja tallentaa kerätyt tiedot Excel-tiedostoksi suoraan tietokoneelta.

Excel-tiedosto toimitetaan myöhemmin toiseen tietojärjestelmään.

Code Scanner ei ole varsinainen laitehallinta-, varasto- tai tiedonhallintajärjestelmä.

Toteuta toimiva sovellus, älä pelkästään suunnitelmaa tai käyttöliittymäprototyyppiä.

## 2. Kehitysperiaatteet

- Yksinkertaisuus.
- Luotettavuus.
- Nopea ja sujuva käytettävyys.
- Mobiilikäytön optimointi.
- Tietoturvallisuus.
- Mahdollisimman vähäinen ylläpitotarve.
- Ei tarpeetonta teknistä monimutkaisuutta.
- Ei maksullisia tekoälyrajapintoja.
- Pyritään maksuttomaan käyttöön.
- Älä laajenna hyväksyttyä toiminnallista määrittelyä ilman käyttäjän lupaa.

## 3. Valmiiksi määritelty kehitys- ja tuotantoympäristö

Seuraavat valmistelut on jo tehty. Älä luo uusia rinnakkaisia projekteja tai repositorioita.

### GitHub

- Omistaja: jussi-lab
- Repositorio: code-scanner
- Repositorion osoite: https://github.com/jussi-lab/code-scanner
- Päähaara: main
- Repositorio on julkinen.
- README.md ja Node .gitignore on luotu.
- GitHub Pages Source: GitHub Actions.
- Enforce HTTPS: käytössä.
- GitHub Pagesin käyttäjäkohtainen verkkotunnus: rahkama.fi.

Sovelluksen suunniteltu tuotanto-osoite:

https://rahkama.fi/code-scanner/

GitHub Pagesin oletusosoite:

https://jussi-lab.github.io/code-scanner/

Oletusosoite ohjautuu käyttäjän oman verkkotunnuksen alle.

Älä muuta olemassa olevaa rahkama.fi-verkkosivustoa, sen DNS-asetuksia tai jussi-lab.github.io-repositoriota.

### GitHub Actions Repository Variables

Seuraavat muuttujat on jo luotu:

- VITE_SUPABASE_URL
- VITE_SUPABASE_PUBLISHABLE_KEY

Käytä täsmälleen näitä muuttujanimiä.

Huomioi, etteivät GitHub Actions Repository Variables -muuttujat välttämättä ole automaattisesti käytettävissä Codexin pilviympäristössä.

### Supabase

- Organisaatio: jussi-lab
- Projekti: code-scanner
- Palvelutaso: Free
- Palvelinsijainti: West EU, Ireland
- Project URL: https://mqhlrxwmezbzlvfmlgks.supabase.co
- Data API: käytössä.
- Grant API access to new tables automatically: pois käytöstä.
- Enable RLS on new tables automatically: käytössä.
- Julkinen käyttäjärekisteröinti: estetty.
- Anonyymi kirjautuminen: estetty.
- Manual linking: estetty.
- Email authentication: käytössä.
- Confirm email: käytössä.

Site URL:

https://rahkama.fi/code-scanner/

Redirect URL:

https://rahkama.fi/code-scanner/

Käyttäjätunnus on luotu ja vahvistettu hallintapaneelissa. Käyttäjän salasanaa ei saa tallentaa repositorioon eikä pyytää lisäämään lähdekoodiin.

Tietokantatauluja ja migraatioita ei ole vielä luotu.

Koska automaattinen API-käyttöoikeuksien myöntäminen uusille tauluille on estetty, määrittele tarvittavat GRANT-oikeudet eksplisiittisesti migraatioissa. Älä luota pelkästään RLS-käytäntöihin.

### Codex

- Pilviympäristö: code-scanner
- Repositorio: jussi-lab/code-scanner
- Node.js ja npm ovat käytettävissä.
- Ympäristö on yksityinen.
- Verkkoyhteys on rajattu paketinhallintaohjelmiin.
- Ympäristöön ei ole lisätty salaisuuksia.

Älä oleta, että sinulla on oikeus tehdä suoraan muutoksia Supabase-tuotantotietokantaan.

Jos tuotantotietokannan migraatioita ei voida suorittaa käytettävissä olevilla työkaluilla, toimita käyttäjälle täsmällinen SQL-migraatio ja vaiheittaiset ohjeet sen suorittamiseen Supabasen SQL Editorissa.

## 4. Tekninen arkkitehtuuri

Suositeltu tekninen kokonaisuus:

- TypeScript.
- Vite.
- Kevyt responsiivinen frontend.
- Progressive Web App.
- ZXing tai vastaava tarkoituksenmukainen QR- ja viivakoodikirjasto.
- Tesseract.js tai vastaava paikallinen OCR-ratkaisu.
- Supabase Auth.
- Supabase PostgreSQL.
- Supabase Realtime.
- IndexedDB.
- SheetJS tai vastaava Excel-kirjasto.
- GitHub Actions.
- GitHub Pages.

Tarkista kirjastojen yhteensopivuus, ylläpitotilanne, tietoturva ja lisenssit.

Valitse yksinkertaisin luotettava arkkitehtuuri.

Älä lisää erillistä backend-palvelinta, mikropalveluita tai tarpeettomia abstraktiokerroksia.

Huomioi Viten base path /code-scanner/, PWA-manifesti, Service Worker, resurssien lataaminen ja sovelluksen reititys.

## 5. Kirjautuminen

Sovellus on yhden henkilön henkilökohtaiseen käyttöön.

- Kirjautuminen sähköpostiosoitteella ja salasanalla.
- Supabase Auth.
- Ei julkista rekisteröitymistä.
- Samanaikainen kirjautuminen iPhonella ja Windows-tietokoneella.
- Pysyvä kirjautumisistunto palvelun sallimissa rajoissa.
- Turvallinen istunnon uusiminen.
- Uloskirjautuminen.
- Salasanan palautus.
- Salasanan palautuslinkin asianmukainen käsittely tuotanto-osoitteessa.
- Käyttäjän tietojen suojaaminen.

Julkinen frontend ei saa mahdollistaa pääsyä käyttäjän tietoihin ilman asianmukaista tunnistautumista.

## 6. Etusivu ja listojen hallinta

Etusivulla näytetään käyttäjän listat.

Toiminnot:

- Luo uusi lista.
- Avaa olemassa oleva lista.
- Nimeä lista uudelleen.
- Kopioi lista.
- Arkistoi lista.
- Avaa arkistoitu lista uudelleen.
- Poista lista.
- Avaa asetukset.

Näytä listan nimi, koodityyppi, lukutapa, koodien määrä, viimeisin muokkausaika ja Excel-viennin tilanne.

Aktiiviset ja arkistoidut listat erotetaan selkeästi.

Listan poistaminen edellyttää vahvistusta.

## 7. Uuden listan luominen

Käyttäjä määrittelee:

### Listan nimi

Vapaamuotoinen tekstikenttä.

### Koodityyppi

Valitaan yksi:

- IMEI
- Sarjanumero
- MAC
- Yleinen koodi

Yhdellä listalla voi olla vain yksi koodityyppi.

### Lukutapa

Valitaan yksi:

- QR-koodi
- Viivakoodi
- OCR-tekstintunnistus

Yhdellä listalla voi olla vain yksi kameralla käytettävä lukutapa. Lukutapaa ei tarvitse vaihtaa kesken listan.

Manuaalinen koodin syöttäminen on aina mahdollista.

Uusi lista näkyy automaattisesti kaikilla käyttäjän kirjautuneilla ja verkkoyhteydessä olevilla laitteilla.

## 8. Kamera

Puhelimen takakamera on oletusarvoinen kamera.

Vaatimukset:

- Jatkuva kamerakuva.
- Automaattitarkennus.
- Jatkuva automaattitarkennus laitteen tuen mukaan.
- Säädettävä zoomaus.
- Kameran vaihtaminen.
- Kameran valo laitteen tuen mukaan.
- Selkeä rajattu lukualue.
- Jatkuva koodien lukeminen.
- Automaattinen paluu lukutilaan tallennuksen jälkeen.
- Zoomausasetuksen säilyminen lukukerran ajan.

Tunnista kameraominaisuudet ajonaikaisesti.

Hyödynnä kameran natiivia zoomausta, jos mahdollista. Muussa tapauksessa hyödynnä digitaalista zoomausta ja kuvan rajaamista myös varsinaisessa tunnistuksessa.

Huomioi erityisesti iPhone Safari ja iPhoneen asennettu PWA.

Käsittele kameran käyttöoikeudet ja virhetilanteet ymmärrettävästi.

Vapauta kameraresurssit, kun käyttäjä poistuu lukutilasta.

## 9. QR- ja viivakoodien lukeminen

Onnistuneesti tunnistettu QR- tai viivakoodi tallennetaan automaattisesti, jos se läpäisee validoinnin eikä ole duplikaatti.

Tue yleisimpiä tunnistetarroissa käytettäviä formaatteja:

- QR
- Code 128
- Code 39
- EAN-13
- EAN-8
- UPC-A
- UPC-E
- ITF

QR-lukutilassa tunnistetaan QR-koodit. Viivakoodilukutilassa tunnistetaan tuetut lineaariset viivakoodit.

Sama kameran edessä paikallaan oleva koodi ei saa aiheuttaa jatkuvia tallennusyrityksiä, ilmoituksia tai tietokantakyselyitä.

Älä hidasta tarpeettomasti seuraavan eri koodin lukemista.

## 10. OCR-tekstintunnistus

OCR toteutetaan paikallisesti käyttäjän laitteella.

Tunnistettavia tietoja:

- IMEI-numerot.
- MAC-osoitteet.
- Sarjanumerot.
- Muut kirjain- ja numerosarjat.

Toimintamalli:

1. Tunnista teksti kamerakuvasta.
2. Näytä tunnistettu koodi käyttäjälle.
3. Anna mahdollisuus korjata koodia.
4. Käyttäjä hyväksyy koodin.
5. Suorita validointi ja duplikaattien tarkistus.
6. Tallenna koodi.
7. Palaa lukutilaan.

OCR-tulosta ei tallenneta ilman käyttäjän vahvistusta.

Huomioi tyypilliset OCR-virheet, kuten O/0, I/1, S/5 ja B/8.

Älä tee epävarmoja merkkikorjauksia huomaamattomasti.

OCR:n tulee toimia offline-tilassa tarvittavien resurssien lataamisen jälkeen.

## 11. Koodien validointi

### IMEI

- Oletusarvoisesti 15 numeroa.
- Luhn-tarkistus.
- Etunollat säilytetään.
- Virheellinen pituus tai tarkistusnumero aiheuttaa varoituksen.

### MAC

Hyväksy yleisimmät esitysmuodot:

- 7C:D9:F4:0A:46:56
- 7C-D9-F4-0A-46-56
- 7CD9F40A4656
- 7cd9.f40a.4656

Normalisoi validit MAC-osoitteet muotoon:

7C:D9:F4:0A:46:56

Tarkista 12 heksadesimaalimerkkiä.

### Sarjanumero

- Kirjaimet, numerot ja tarvittavat erikoismerkit.
- Ei kiinteää pituusvaatimusta.
- Säilytä kirjainkoko.
- Poista tahattomat alku- ja loppuvälilyönnit.

### Yleinen koodi

- Ei tarpeettomia sisältörajoituksia.
- Säilytä alkuperäinen sisältö ja kirjainkoko.
- Älä muuta sisäisiä välilyöntejä.
- Tyhjää koodia ei voi tallentaa.

### Validointivirheet

Näytä varoitus ja anna käyttäjän korjata tai tietoisesti hyväksyä virheellinen koodi.

Validointivirheen ohittaminen ei saa ohittaa duplikaattien estoa.

## 12. Duplikaattien esto

Samaa koodia ei voi tallentaa samalle listalle useammin kuin kerran.

Eri listoilla sama koodi saa esiintyä.

Toteuta tarkistus:

- Käyttöliittymässä.
- IndexedDB-tallennuksessa.
- Synkronointilogiikassa.
- PostgreSQL-tietokannassa.

Käytä tietokantatasolla yksilöllisyysrajoitetta:

UNIQUE (list_id, normalized_code)

Huomioi samanaikaiset tallennukset usealta laitteelta.

Duplikaatin yhteydessä:

- Näytä keltainen ilmoitusteksti: Koodi on jo listalla.
- Älä luo uutta riviä.
- Älä muuta alkuperäistä lukuaikaa.
- Lukeminen jatkuu.

MAC-osoitteiden eri kirjoitusmuodot tunnistetaan samaksi osoitteeksi.

Sarjanumeroiden ja yleisten koodien normalisointi ei saa yhdistää keskenään eri tunnisteita.

## 13. Lukupalaute

### Onnistunut tallennus

- Vihreä ilmoitus.
- Lyhyt merkkiääni.
- Värinä laitteen tuen mukaan.
- Kokonaismäärän päivittyminen.
- Viimeisimmän tallennetun koodin näyttäminen.
- Automaattinen paluu lukutilaan.

### Duplikaatti

- Keltainen ilmoitusteksti.
- Ei uutta tallennusta.

### Virheellinen koodi

- Punainen varoitus.
- Mahdollisuus korjata tai hyväksyä koodi.

Ääni ja värinä voidaan kytkeä pois asetuksista.

Lukupalaute ei saa perustua yksinomaan väreihin.

## 14. Manuaalinen syöttö

Manuaalinen syöttö toimii sekä puhelimella että tietokoneella.

- Koodityyppi määräytyy listan perusteella.
- Samat validointisäännöt.
- Sama duplikaattien tarkistus.
- Sama Excel-tallennusmuoto.

Jos manuaalinen syöttö avataan kameran lukutilasta, palataan syöttämisen jälkeen automaattisesti lukutilaan.

## 15. Koodien muokkaaminen ja poistaminen

Käyttäjä voi muokata ja poistaa yksittäisiä koodeja sekä puhelimella että tietokoneella.

Muokkaamisen yhteydessä suoritetaan validointi ja duplikaattien tarkistus uudelleen.

Korjaaminen ei muuta alkuperäistä lukuaikaa.

Muokkaukset ja poistot synkronoituvat kaikille yhdistetyille laitteille.

Excelin rivinumerot muodostetaan juoksevasti.

## 16. Reaaliaikainen synkronointi

Reaaliaikainen synkronointi on pakollinen ominaisuus ensimmäisessä julkaisuversiossa.

Keskeinen käyttötapaus:

1. Käyttäjä avaa sovelluksen tietokoneella.
2. Käyttäjä luo listan.
3. Käyttäjä avaa sovelluksen iPhonella.
4. Käyttäjä valitsee saman listan.
5. Käyttäjä lukee puhelimella koodeja.
6. Koodit ilmestyvät tietokoneen näytölle automaattisesti.
7. Käyttäjä tallentaa Excel-tiedoston suoraan tietokoneelta.

Sivua ei tarvitse päivittää manuaalisesti.

Synkronointi toimii kaksisuuntaisesti.

Synkronoi listojen luominen, muokkaaminen, kopioiminen, arkistointi, uudelleenavaaminen ja poistaminen sekä koodien lisäykset, muokkaukset ja poistot.

Synkronoi myös käyttäjäkohtaiset asetukset.

Käytä Supabase Realtimea.

Määrittele tarvittavat Realtime-julkaisuasetukset migraatioissa.

Huolehdi tietojen uudelleenlataamisesta yhteyskatkoksen jälkeen. Älä oleta, että kaikki Realtime-tapahtumat saapuvat katkoksen aikana.

## 17. Offline-käyttö

Olemassa olevan paikallisesti ladatun listan käyttäminen jatkuu verkkoyhteyden katkettua.

- Kamera toimii.
- Koodien lukeminen toimii.
- Aiemmin ladatut OCR-resurssit toimivat.
- Koodit tallentuvat IndexedDB-tietokantaan.
- Paikallinen duplikaattien tarkistus toimii.
- Synkronoimattomat tapahtumat säilyvät sovelluksen sulkemisen jälkeen.
- Synkronoimattomien koodien määrä näkyy käyttäjälle.

Yhteyden palauduttua:

- Synkronointi käynnistyy automaattisesti.
- Duplikaatit tarkistetaan tietokantatasolla.
- Onnistuneet tapahtumat poistetaan synkronointijonosta.
- Epäonnistuneita tapahtumia ei kadoteta.
- Synkronointivirheet näytetään käyttäjälle.

Toteuta idempotentti synkronointi.

Määrittele yksinkertainen ja turvallinen toimintamalli samanaikaisille muokkauksille ja poistamisille.

Jos lista on poistettu toisella laitteella offline-jakson aikana, älä luo sitä huomaamattomasti uudelleen. Säilytä synkronoimattomat tiedot paikallisesti ja ilmoita ristiriidasta.

Älä rakenna ratkaisua pelkästään selaimen taustasynkronoinnin varaan.

Offline-toiminnallisuus edellyttää, että sovellus ja tarvittavat resurssit on ladattu aikaisemmin.

Erota eri käyttäjien paikalliset tiedot toisistaan. Älä näytä edellisen käyttäjän tietoja uloskirjautumisen jälkeen.

## 18. Synkronointitila

Näytä käyttäjälle selkeä tilatieto:

- Yhdistetty.
- Kaikki paikalliset koodit synkronoitu.
- Ei verkkoyhteyttä.
- Synkronoimattomien koodien määrä.
- Synkronoidaan.
- Synkronointivirhe.

Tietokoneella näytetään mahdollisuuksien mukaan, onko puhelimen aktiivinen lukuyhteys käytettävissä.

Jos puhelimen synkronoinnin ajantasaisuutta ei voida vahvistaa, näytä Excel-viennin yhteydessä varoitus:

Listalta saattaa puuttua puhelimella viimeksi luettuja koodeja.

Älä väitä kaikkien laitteiden olevan ajan tasalla, jos niiden tilaa ei voida vahvistaa.

## 19. Excel-tiedosto

Muodosta aito .xlsx-tiedosto.

Tarkka rakenne:

- A1: listan nimi.
- Rivi 2: tyhjä.
- Rivi 3: sarakeotsikot.
- Riviltä 4 alkaen: tallennetut koodit.

Esimerkki:

Wilderness Safaris Saariselkä Oy

| # | Tyyppi | Koodi | Aika |
|---|---|---|---|
| 1 | MAC | 7C:D9:F4:0A:46:56 | 16.7.2026 klo 13.00.33 |
| 2 | MAC | 7C:D9:F4:0A:45:FD | 16.7.2026 klo 13.00.39 |
| 3 | MAC | 7C:D9:F4:0A:46:44 | 16.7.2026 klo 13.00.44 |

Vain neljä saraketta:

- A: #
- B: Tyyppi
- C: Koodi
- D: Aika

Koodityyppi esitetään ymmärrettävässä muodossa.

Aikaleiman muoto:

16.7.2026 klo 13.00.33

Tietokannassa käytetään UTC-aikaleimoja. Excelissä oletusaikavyöhyke on Europe/Helsinki kesä- ja talviaika huomioiden.

Säilytä alkuperäinen lukuaika myös offline-tilassa.

Koodit tallennetaan Exceliin tekstimuotoisina soluina.

Varmista:

- Etunollien säilyminen.
- Pitkien numerosarjojen säilyminen.
- Ei tieteellistä esitysmuotoa.
- Ei automaattista päivämäärämuunnosta.
- Ei koodien tulkitsemista Excel-kaavoiksi.
- Selkeät ja riittävän leveät sarakkeet.
- Ei ylimääräisiä sarakkeita.
- Ei ylimääräisiä välilehtiä.

Tiedoston oletusnimi on listan nimi ja .xlsx-pääte.

Käsittele käyttöjärjestelmän kieltämät tiedostonimimerkit turvallisesti muuttamatta listan varsinaista nimeä.

## 20. Excel-tallennus

Excelin voi tallentaa puhelimelta tai tietokoneelta.

Tietokonekäyttö on ensisijainen.

Toteuta selaimen tuen mukaan:

- Tallenna nimellä.
- Päivitä aiemmin tallennettu tiedosto.
- Tallenna uutena tiedostona.

Hyödynnä File System Access API -rajapintaa, mikäli tuettu.

Muissa selaimissa käytetään tavallista tiedostolatausta.

Näytä listan tallennustilanne:

- Ei vielä viety Exceliin.
- Excel muodostettu tai tallennettu.
- Listaa muutettu viimeisimmän Excel-viennin jälkeen.

Erota vahvistettu tiedostoon kirjoittaminen tavallisen tiedostolatauksen käynnistämisestä.

Excel-vienti ei poista tai arkistoi listaa automaattisesti.

## 21. Listojen kopioiminen

### Kopioi asetukset

Luo uusi tyhjä lista, jossa on sama koodityyppi ja lukutapa kuin alkuperäisessä listassa.

### Kopioi koko lista

Luo uusi lista, joka sisältää:

- Koodityypin.
- Lukutavan.
- Kaikki alkuperäiset koodit.
- Alkuperäiset lukuajat.

Käyttäjä antaa uudelle listalle nimen.

Kopioitu lista on itsenäinen. Alkuperäisen listan myöhemmät muutokset eivät vaikuta kopioon.

## 22. Käyttöliittymä

Moderni, selkeä, minimalistinen ja responsiivinen.

### Puhelimella

Korosta:

- Kamerakuvaa.
- Lukualuetta.
- Luettujen koodien määrää.
- Viimeisintä koodia.
- Lukupalautetta.
- Zoomaussäätöä.
- Manuaalista syöttöä.
- Synkronointitilaa.

Painikkeet ovat riittävän suuria myös yhdellä kädellä käytettäviksi.

Huomioi iPhonen näytön turva-alueet sekä pysty- ja vaakasuuntainen käyttö.

### Tietokoneella

Korosta:

- Listojen hallintaa.
- Kooditaulukkoa.
- Reaaliaikaista päivittymistä.
- Koodien muokkaamista ja poistamista.
- Excel-tallennusta.
- Synkronointitilaa.

Molemmilla laitteilla kaikki tarkoituksenmukaiset toiminnot ovat käytettävissä laitteen ominaisuuksien sallimissa rajoissa.

Ei mainoksia, tarpeettomia animaatioita, ylimääräisiä tilastoja tai monimutkaisia valikkorakenteita.

## 23. Kieli ja asetukset

- Oletuskieli: suomi.
- Vaihtoehtoinen kieli: englanti.
- Vaalea teema.
- Tumma teema.
- Automaattinen teema laitteen asetusten mukaan.
- Merkkiäänen asetus.
- Värinän asetus.

Käyttäjäkohtaiset asetukset synkronoidaan laitteiden välillä.

Laitekohtaiset kamera-asetukset säilytetään paikallisesti.

## 24. PWA

Toteuta:

- PWA-manifesti.
- Sovelluskuvakkeet.
- Service Worker.
- Offline-resurssien välimuisti.
- Hallittu välimuistin versionvaihto.
- Asennettavuus iPhonen kotinäytölle.
- Turvallinen sovelluspäivitys.

Päivitys ei saa hävittää synkronoimattomia koodeja.

Rajaa Service Workerin scope ja välimuistit Code Scanner -sovellukseen.

Älä häiritse rahkama.fi-verkkotunnuksen muita sivuja tai sovelluksia.

## 25. Tietomalli

Pidä tietomalli yksinkertaisena.

Lähtökohtaiset taulut:

### lists

- id
- user_id
- name
- code_type
- scan_method
- created_at
- updated_at
- archived_at
- revision
- last_exported_at
- last_exported_revision

### codes

- id
- list_id
- code
- normalized_code
- scanned_at
- created_at
- updated_at

### user_settings

- user_id
- language
- theme
- sound_enabled
- vibration_enabled
- updated_at

Käytä UUID-tunnisteita.

Määrittele viiteavaimet, indeksit, yksilöllisyysrajoitteet ja omistajuus.

Listan revision päivittyy luotettavasti listan sisällön muuttuessa.

Huomioi Excel-viennin ja samanaikaisten tietomuutosten mahdolliset kilpailutilanteet.

Tietomallia saa teknisesti tarkentaa, mutta älä laajenna sovelluksen toiminnallista laajuutta.

## 26. Tietoturva

Toteuta RLS kaikkiin käyttäjätietoja sisältäviin tauluihin.

Määrittele tarvittavat API GRANT -oikeudet erikseen.

Varmista:

- Tunnistautumaton käyttäjä ei pääse sovelluksen tietoihin.
- Käyttäjä voi lukea, lisätä, muokata ja poistaa vain omia tietojaan.
- Omistajuus tarkistetaan tietokantatasolla.
- Realtime noudattaa käyttöoikeuksia.
- Tietokantafunktiot eivät ohita omistajuustarkistuksia perusteettomasti.
- Käyttäjän syötteet käsitellään datana, ei suoritettavana sisältönä.
- Kamerakuvia ei lähetetä ulkopuolisille palveluille.
- Salasanoja ei tallenneta repositorioon.
- Salaisia API-avaimia ei tallenneta repositorioon.
- service_role- tai sb_secret-avaimia ei käytetä frontendissä.
- Autentikointitunnisteita tai koodeja ei kirjoiteta tarpeettomasti lokitietoihin.

Frontendissä käytetään ainoastaan Supabasen publishable-avainta.

Älä tallenna varsinaisia käyttäjän listoja tai koodeja GitHubiin.

Toteuta tietokantamigraatiot versionhallintaan.

## 27. Ominaisuudet, joita ei toteuteta

- Julkinen rekisteröityminen.
- Monen käyttäjän hallintajärjestelmä.
- Käyttäjäroolien hallintapaneeli.
- Excel-tiedostojen tuonti.
- Tavoitemäärien asettaminen.
- Useita koodityyppejä samalle listalle.
- Kameran lukutavan vaihtaminen kesken listan.
- Erillinen varmuuskopiointijärjestelmä.
- JSON-varmuuskopiointi ja palauttaminen.
- Roskakori.
- Analytiikkajärjestelmä.
- Ulkoiset tekoälyrajapinnat.
- Automaattiset integraatiot muihin tietojärjestelmiin.
- Maksujärjestelmät.
- Mainokset.
- Tarpeettomat raportit.

Listat säilyvät tietokannassa, kunnes käyttäjä poistaa ne.

## 28. Automaattinen testaus

Toteuta tarkoituksenmukaiset yksikkö-, integraatio- ja käyttöliittymätestit.

Testaa vähintään:

- IMEI-validointi ja Luhn-tarkistus.
- MAC-normalisointi.
- Sarjanumeroiden ja yleisten koodien käsittely.
- Duplikaattien tunnistaminen.
- Samanaikainen duplikaatin tallentaminen.
- Aikaleimojen muotoilu.
- Excel-tiedoston rakenne.
- Etunollien säilyminen.
- Excel-kaavojen estäminen.
- Tiedostonimen käsittely.
- Kirjautuminen.
- Käyttöoikeudet ja RLS.
- Listojen hallinta.
- Koodien lisääminen, muokkaaminen ja poistaminen.
- Reaaliaikainen synkronointi.
- Offline-tallennus.
- Synkronointi yhteyden palauduttua.
- Synkronoimattomien tietojen säilyminen.
- Excel-viennin ajantasaisuus.
- Mobiili- ja työpöytänäkymät.

Käytä esimerkiksi Vitestiä ja Playwrightia tai vastaavia tarkoituksenmukaisia työkaluja.

Hyödynnä paikallista Supabase-testiympäristöä, mikäli mahdollista.

Älä tee testien vuoksi tarpeettomia muutoksia tuotantotietokantaan.

## 29. Fyysisten laitteiden hyväksymistestaus

Laadi testausohje seuraaville ympäristöille:

- iPhone Safari.
- iPhoneen asennettu PWA.
- Windows Chrome.
- Windows Edge.

Testattavat ominaisuudet:

- Todellisten QR-koodien lukeminen.
- Todellisten viivakoodien lukeminen.
- OCR.
- Automaattitarkennus.
- Zoomaus.
- Kameran valo.
- Jatkuva nopea lukeminen.
- Duplikaattien esto.
- Puhelimen ja tietokoneen samanaikainen käyttö.
- Excelin avaaminen Microsoft Excelissä.
- Offline-käyttö.
- Synkronointi yhteyden palauduttua.

Älä merkitse fyysisillä laitteilla tehtäviä testejä suoritetuiksi, ellei niitä ole oikeasti tehty.

## 30. Dokumentaatio

Luo seuraavat tiedostot:

### README.md

- Sovelluksen tarkoitus.
- Ominaisuudet.
- Käyttöohje.
- Kehitysympäristö.
- Ympäristömuuttujat.
- Supabase.
- GitHub Pages.
- Tunnetut selainrajoitukset.

### AGENTS.md

- Kehitysperiaatteet.
- Sovelluksen tarkoitus.
- Arkkitehtuurin rajaukset.
- Testausvaatimukset.
- Tietoturva.
- Ohjeet tuleville kehittäville agenteille.
- Kielto laajentaa määrittelyä perusteettomasti.

### docs/SPECIFICATION.md

Hyväksytty toiminnallinen määrittely ja rajaukset.

### docs/ARCHITECTURE.md

Tekninen arkkitehtuuri, tietomalli, synkronointi ja offline-toimintamalli.

### docs/SETUP.md

Täsmälliset käyttöönotto-ohjeet. Erota jo tehdyt asetukset vielä tekemättömistä.

### docs/TESTING.md

Testausohjeet, hyväksymiskriteerit, todelliset testitulokset ja suorittamattomat testit.

### .env.example

Tarvittavat ympäristömuuttujat ilman salaisia arvoja.

Pidä dokumentaatio tiiviinä. Älä luo tarpeettomia dokumentteja.

## 31. GitHub Actions ja julkaiseminen

Toteuta GitHub Actions -työnkulku.

- Asenna riippuvuudet lukitiedoston perusteella.
- Suorita TypeScript-tarkistus.
- Suorita lint-tarkistus.
- Suorita automaattiset testit.
- Rakenna tuotantoversio.
- Hyödynnä olemassa olevia GitHub Repository Variables -muuttujia.
- Julkaise hyväksytty tuotantoversio GitHub Pagesiin.

Käytä build-vaiheessa:

- vars.VITE_SUPABASE_URL
- vars.VITE_SUPABASE_PUBLISHABLE_KEY

Varmista, että puuttuva tuotantokonfiguraatio aiheuttaa selkeän virheilmoituksen.

Epäonnistunut tarkistus tai testi estää tuotantojulkaisun.

Huomioi GitHub Pagesin tarvitsemat workflow-oikeudet ja deployment environment.

Julkaisu tapahtuu Code Scanner -projektin alle. Älä muuta rahkama.fi-verkkotunnuksen muita projekteja.

Älä tee automaattista tuotantojulkaisua ennen kuin tarvittavat tietokantamigraatiot ja tietoturvakäytännöt ovat käytössä.

## 32. Toteutusjärjestys

### Vaihe 1 – Projektin perustaminen

- Tarkista repositorion tila.
- Tarkista kehitysympäristö.
- Valitse tekninen toteutus.
- Luo projektirakenne.
- Tallenna määrittely.
- Luo AGENTS.md.

### Vaihe 2 – Tietokanta ja kirjautuminen

- Tietomalli.
- Migraatiot.
- GRANT-oikeudet.
- RLS.
- Realtime.
- Kirjautuminen.
- Käyttöoikeustestit.

### Vaihe 3 – Listat

- Listojen luominen.
- Listojen hallinta.
- Kooditaulukko.
- Kopiointi.
- Arkistointi.
- Muokkaaminen.
- Poistaminen.

### Vaihe 4 – Koodien lukeminen

- Kamera.
- QR.
- Viivakoodit.
- OCR.
- Zoomaus.
- Tarkennus.
- Lukupalaute.
- Validointi.
- Manuaalinen syöttö.
- Duplikaattien esto.

### Vaihe 5 – Synkronointi

- Supabase Realtime.
- IndexedDB.
- Offline-jono.
- Uudelleenyritykset.
- Ristiriitojen käsittely.
- Synkronointitila.

### Vaihe 6 – Excel

- Excel-tiedoston muodostaminen.
- Tallennus.
- Tiedoston päivittäminen.
- Tallennustilanne.

### Vaihe 7 – Viimeistely

- PWA.
- Responsiivisuus.
- Kieliversiot.
- Teemat.
- Testit.
- Dokumentaatio.
- CI/CD.

Suorita testit jokaisen merkittävän toteutusvaiheen jälkeen.

Tee loogisesti rajattuja muutoksia ja selkeitä committeja.

## 33. Codexin toimintatapa

Toimi itsenäisenä ohjelmistokehittäjänä.

Älä jää pelkästään suunnittelemaan, vaan toteuta sovellus käytettävissä olevilla työkaluilla.

Älä muuta muita käyttäjän repositorioita.

Älä poista olemassa olevaa käyttäjän työtä perusteettomasti.

Jos ulkoisten palveluiden käyttöönotossa on esteitä:

- Toteuta kaikki mahdollinen ilman niitä.
- Luo tarvittavat migraatiot ja konfiguraatiot.
- Dokumentoi esteet.
- Anna käyttäjälle täsmälliset toimintaohjeet.
- Älä keksi puuttuvia tunnuksia tai avaimia.
- Älä väitä käyttöönottoa onnistuneeksi, ellei sitä ole oikeasti tehty.

Älä pyydä käyttäjää toimittamaan tietokannan salasanaa tai salaisia API-avaimia tähän keskusteluun.

Jos teknisessä toteutuksessa ilmenee pieni epäselvyys, tee mahdollisimman yksinkertainen perusteltu ratkaisu ja dokumentoi päätös.

Olennaiset toiminnalliset muutokset edellyttävät käyttäjän hyväksyntää.

## 34. Hyväksymiskriteerit

Sovellus on hyväksyttävissä, kun:

- Kirjautuminen toimii samalla tunnuksella molemmilla laitteilla.
- Listan voi luoda kummallakin laitteella.
- Lista näkyy toisella laitteella.
- QR- ja viivakoodien lukeminen toimii.
- OCR-koodin voi vahvistaa ja tallentaa.
- Luettu koodi näkyy tietokoneella automaattisesti.
- Duplikaatit estetään myös samanaikaisissa tallennuksissa.
- Offline-koodit säilyvät ja synkronoituvat.
- Koodien muokkaaminen ja poistaminen toimivat.
- Listojen kopiointi, arkistointi ja uudelleenavaaminen toimivat.
- Excel vastaa määriteltyä neljän sarakkeen rakennetta.
- Koodit säilyvät Excelissä muuttumattomina.
- Excelin voi tallentaa tietokoneelta.
- PWA on asennettavissa iPhonen kotinäytölle.
- Tietokannan tiedot eivät ole julkisia.
- Automaattiset testit läpäistään.
- Sovellus toimii suunnitellussa tuotanto-osoitteessa.

Laiteriippuvaiset kameraominaisuudet toteutetaan selaimen ja laitteen tarjoamien mahdollisuuksien mukaisesti.

## 35. Lopullinen raportointi ja pull request

Toimita toteutuksen päätteeksi:

1. Yhteenveto toteutetuista ominaisuuksista.
2. Mahdolliset toteuttamatta jääneet ominaisuudet.
3. Tekninen arkkitehtuuri.
4. Automaattisten testien todelliset tulokset.
5. Tietoturvan toteutus.
6. Tunnetut ongelmat ja selainrajoitukset.
7. Käyttäjän tehtäväksi jäävät Supabase-migraatiot ja muut käyttöönottovaiheet.
8. Fyysisillä laitteilla tehtävät testit.
9. Repositorion osoite.
10. Arvio hyväksymiskriteerien täyttymisestä.
11. Mahdollinen julkaisuosoite, jos julkaisu on oikeasti onnistunut.

Valmistele muutokset katselmoitavaksi pull requestiksi.

Älä yhdistä muutoksia main-haaraan automaattisesti ennen käyttäjän katselmointia ja hyväksyntää.

Älä ilmoita sovellusta täysin käyttövalmiiksi, jos olennaisia toimintoja, migraatioita tai hyväksymistestejä on suorittamatta.

Aloita toteutus nyt tämän määrittelyn perusteella.