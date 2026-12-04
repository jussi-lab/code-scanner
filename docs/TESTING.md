# Testaus

## Automaattiset tarkistukset

```sh
npm ci
npm run typecheck
npm run lint
npm test
npm run test:postgres
npx playwright install chromium
npm run test:e2e
npm run build
```

PostgreSQL-testille tarvitaan tyhjä paikallinen `scanner_test`-tietokanta erillisessä testiklusterissa. Aseta tarvittaessa `SCANNER_TEST_DATABASE_URL` paikalliselle osoitteelle. GitHub Actions käynnistää tyhjän PostgreSQL 18 -palvelun. Testi ajaa versionhallinnan migraation oikealla PostgreSQL:llä ja testaa rinnakkaiset transaktiot kahdella yhteydellä. Supabasen Auth- ja Realtime-skeemat korvataan pienillä testivastineilla.

Playwright rakentaa ja avaa tuotantotyyppisen testiversion. Se simuloi Supabasen HTTP- ja WebSocket-rajapintoja sekä kameran kuvaa. Synteettinen QR- ja Code 128 -syöte kulkee selaimessa oikean kamerarajauksen ja ZXing-dekooderin läpi. Testit eivät tarvitse Supabase-tuotantotunnuksia. Selaindokumentin tuotantobuild tarvitsee oikeat julkiset asetukset. Valmiin Chromiumin polun voi antaa `SCANNER_CHROMIUM`-muuttujalla.

## Hyväksymistestaus fyysisillä laitteilla

Merkitse jokaisesta testistä päivämäärä, käyttöjärjestelmä- ja selainversio ja tulos. Kaikki alla olevat fyysisten laitteiden testit odottavat suoritusta.

| Ympäristö | Testaa | Hyväksy, kun |
|---|---|---|
| iPhone Safari | Kirjautuminen, kameran takakamera, kameraoikeuksien epääminen ja palautus, kameran vaihto | Kamera toimii HTTPS:llä, kielto antaa ymmärrettävän ohjeen ja poistuminen sammuttaa kameran |
| iPhone Safari | QR, Code 128, Code 39, EAN-13, EAN-8, UPC-A, UPC-E, ITF ja useita etikettejä peräkkäin | Jokainen tuettu etiketti luetaan omassa lukutilassaan, paikallaan pysyvä koodi aiheuttaa yhden yrityksen ja eri koodi tallentuu ilman tarpeetonta odotusta |
| iPhone Safari ja asennettu PWA | Aiemmin OCR-menetelmällä luotu lista | Lista näkyy manuaalisena listana. Koodeja voi lisätä käsin, muokata ja viedä Exceliin |
| iPhone Safari ja asennettu PWA | Zoomaus, valo, pysty- ja vaakasuunta | Lukualuerajaus vastaa kuvaa, zoomaus säilyy lukukerran ajan ja valopainike näkyy kameran tuen mukaan |
| Asennettu iPhone PWA | Safarin **Jaa → Lisää Koti-valikkoon**, käynnistys, lentotila ja sulkeminen | Sovellus käynnistyy kotinäytöltä. Aiemmin ladattu lista ja QR- tai viivakoodiluku toimivat offline. Koodi jää jonoon sulkemisen jälkeen ja siirtyy tietokoneelle yhteyden palauduttua |
| Windows Chrome | Sama tunnus, lista, asetukset, koodin muokkaus ja poisto rinnakkain iPhonen kanssa | Tieto päivittyy molempiin ilman sivun päivitystä. Saman koodin samanaikainen syöttö jättää yhden rivin ja alkuperäisen ajan |
| Windows Edge | Vie Exceliin, valitse tiedosto, muuta listaa ja päivitä sama tiedosto | Sovellus näyttää erikseen latauksen ja vahvistetun tallennuksen. Tiedoston aiempi versio ilmoitetaan vanhentuneeksi |
| Microsoft Excel Windowsissa | Avaa tiedosto, jossa on etunollia, pitkiä lukuja, alku `=` ja MAC-osoitteita | Nimi on A1:ssä, rivi 2 tyhjä, otsikot rivillä 3 ja vain neljä saraketta. Koodit ovat tekstiä ja kellonaika on Helsinki-ajassa |
| iPhone ja Windows | Korjaa yksi ja peru toinen lähettämätön lisäys offline, arkistoi lista tietokoneella ja palaa verkkoon | Korjattu koodi ilmestyy arkistoon alkuperäisellä lukuajalla. Peruttu koodi ei ilmesty. Aktiivinen lukutila sulkeutuu, kun tieto arkistoinnista saapuu. |
| iPhone ja Windows | Muokkaa koodia offline ja poista samalla lista toisella laitteella | Listaa ei luoda uudestaan. Paikallinen tunniste näkyy ristiriitana paluun jälkeen |
| Windows Chrome / Edge | Pyydä ja avaa salasanan palautuslinkki | Linkki avaa tuotannon Code Scannerin salasananvaihdon ja uusi salasana toimii |


## Katselmointikorjausten tarkistustulos 4.12.2026

| Tarkistus | Tulos |
|---|---|
| TypeScript ja ESLint | Läpäisty |
| Vitest | 10/10. Jonon korjaus ja peruminen, lukittu lähetys sekä täsmällinen Excelin solukartta ja tekstimuoto |
| PostgreSQL 18.7 | 1/1 integraatiosarja, mukaan lukien omistajuus, GRANT ja RLS, kaksi samanaikaista tallentajaa, PostgreSQL-revisiot, arkistoinnin jälkeinen koodisynkronointi ja kadonneen vastauksen uudelleenyritys |
| Playwright Chromium 156 | 9/9. Lisäksi offline-jonon korjaus ja peruminen, arkistointi lukutilassa, Excel-ilmoituksen kohdistus, natiivin ja digitaalisen zoomauksen valinta sekä Service Workerin scope ja naapurisovelluksen välimuisti |
| Paikalliset Realtime 2.76.5 ja PostgREST 14.8 | Läpäisty PostgreSQL 18.7:llä ja paikallisesti allekirjoitetuilla testitunnuksilla. App-migraatio ajettiin `postgres`-roolilla. Testattiin yksityinen Broadcast, Presence, vieraan käyttäjän kanavakielto, REST-oikeudet, arkistoidun listan RPC ja uusintayritys. |
| Tuotantomoodin build | Läpäisty testikonfiguraatiolla |
| npm audit | 0 tunnettua haavoittuvuutta käytetyllä lukitustiedostolla |

Testissä odotettiin, että Realtime-palvelun Broadcast-replikointi oli käynnistynyt. Sovelluksen säännöllinen tilannekuvahaku kattaa käynnistyksessä tai yhteyskatkossa väliin jääneet ilmoitukset.

Tuotannon Supabase Auth -kirjautuminen, projektin Realtime-asetukset, Pages-julkaisu, fyysiset kamerat, iPhonen kotinäyttöasennus, Microsoft Excel ja selaimen suora tiedostoonkirjoitus odottavat hyväksymistestausta.

## Versio 1.0.2

Selainkoe kattaa aiemmin luodun OCR-listan avaamisen, nimen ja koodin muokkaamisen, manuaalisen lisäyksen ja Excel-viennin. QR- ja viivakoodiluku testataan edelleen kameravideon testisyötteillä. Service Worker -testi varmistaa vanhan sovellusvälimuistin ja oman kielidata-avaimen poistumisen sekä muiden sovellusten tallennusten säilymisen.
