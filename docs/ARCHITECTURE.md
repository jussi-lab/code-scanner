# Arkkitehtuuri

Vite rakentaa TypeScript-sovelluksen GitHub Pagesiin polkuun `/code-scanner/`. Käyttöliittymä käyttää selaimen natiiveja elementtejä. ZXing lukee QR- ja viivakoodit rajatusta kamerakuvasta, ja Tesseract.js käsittelee OCR-kuvan paikallisessa Web Workerissa. Tesseractin kielidata ja WASM toimitetaan saman sivuston kautta. Ensimmäinen OCR-käyttö lataa resurssit välimuistiin. Service Worker tallentaa sovelluskuoren ja versionoidut JavaScript- ja CSS-resurssit. Vanhat sovellusvälimuistit poistetaan uuden workerin aktivoituessa avointen välilehtien sulkemisen jälkeen. IndexedDB-jono säilyy päivityksissä. Uuden sovellusversion ensimmäinen OCR-käyttö voi tarvita yhteyden.

## Tietomalli ja käyttöoikeudet

`lists` omistaa koonnit ja Excel-viennin revision. `codes` viittaa listaan ja säilyttää alkuperäisen UTC-lukuajan. `user_settings` sisältää kielen, teeman, äänen ja värinän. `code_operations` säilyttää onnistuneiden tapahtumien UUID:t idempotenssia varten. Tietokanta normalisoi samalla tavalla syötetyt MAC-osoitteet ja valvoo `UNIQUE (list_id, normalized_code)` -rajoitetta. Enintään 2 000 tavun avain sisältää kanonisen tunnisteen. Pidemmän tunnisteen avain käyttää SHA-256:ta PostgreSQL:n B-tree-rajan vuoksi. Varsinainen koodi säilyy kokonaisena, ja lisäyksessä mahdollinen hash-törmäys ilmoitetaan virheenä.

RLS rajaa taulut käyttäjän omistamiin riveihin. Anonyymiltä roolilta puuttuvat taulu- ja RPC-oikeudet. Kopiointi ja koodien muutokset ajavat tietokantafunktiot kutsujan oikeuksilla. Triggerit hoitavat revision ja lähettävät yksityisen Broadcast-ilmoituksen. Palvelin palauttaa sovellustiedot tunnistetulle omistajalle, eikä kuvia välitetä palvelimelle. Pages-build rajoittaa CSP:llä verkkoyhteydet Supabase-projektiin ja omaan sivustoon. Saman HTTPS-originin muut sovellukset jakavat selaimen luottamusrajan, vaikka Service Worker ja välimuistit on rajattu Code Scannerille.

## Synkronointi ja offline

1. Käyttäjäkohtainen IndexedDB säilyttää viimeisimmän palvelintilannekuvan ja paikallisen koodimuutosjonon. Tallennustransaktio hylkää paikallisen duplikaatin.
2. Luonti, muokkaus ja poisto jonotetaan UUID:lla, joka pysyy samana jopa HTTP-vastauksen katoamisen jälkeen. Onnistuneen tapahtuman kuittaus ja palvelintilannekuva tallennetaan samassa paikallisessa transaktiossa. Samanaikainen toiselta laitteelta tehty saman koodin luonti hyväksytään palvelimella kerran.
3. Yksityinen Realtime Broadcast kertoo muutoksesta lähettämättä listoja tai koodeja. PostgreSQL:n `realtime.send` julkaisee ilmoituksen omistajan kanavaan. Sovellustaulujen lisäystä `supabase_realtime`-julkaisuun käytetään Postgres Changes -tilassa. Broadcastin vaatimat triggerit ja Realtime-kanavan oikeudet kuuluvat migraatioon.
4. Tilannekuva haetaan uudelleen tilauksen avauduttua, verkkoyhteyden palatessa, ikkunan aktivoituessa ja 15 sekunnin välein. Selainkohtainen Web Locks sarjallistaa jonon lähettämisen, kun selain tarjoaa rajapinnan. PostgreSQL:n tapahtumakuittaukset ja rajoitteet suojaavat myös rinnakkaisissa selainistunnoissa.
5. Muokkaus ja poisto käyttävät palvelimelta luettua koodin päivitysaikaa. Vanhentunut muokkaus jää paikalliseksi ristiriidaksi. Poistetun listan jonotapahtumat säilyvät paikallisesti ja näkyvät ristiriitana. Käyttäjä voi ottaa talteen ruudulla näkyvän koodin ja hylätä paikallisen muutoksen erikseen. Palvelin on listojen ja asetusten auktoriteetti, ja niiden muokkaus vaatii yhteyden. Arkistoitu lista avataan uudelleen ennen uusien koodimuutosten tekoa.
6. Excel-vienti poimii näkyvän listan revision ja rivit samasta tilannekuvasta. Muutos hengissä olevan tiedostovalitsimen tai kirjoituksen aikana jättää viennin oikealle vanhalle revisiolle. Vanhalla viennillä ei voi alentaa palvelimelle jo merkittyä uudempaa revisiota. Viennin paikallinen tila erottaa tiedoston onnistuneen kirjoituksen latauksen käynnistyksestä. Paikallinen tai offline-vienti ei väitä palvelinta tai muita laitteita ajan tasalla oleviksi.

## Riippuvuudet

Supabase JS, `write-excel-file` ja Tesseractin kielidatan npm-paketti ovat MIT-lisensoituja. `idb` käyttää ISC-lisenssiä. ZXing ja Tesseract.js sekä Tesseractin WASM-ydin käyttävät Apache 2.0 -lisenssiä. npm-lukitustiedosto kiinnittää testatut versiot. Nykyisen lukitustiedoston `npm audit` -tulos on dokumentoitu testiohjeeseen.
