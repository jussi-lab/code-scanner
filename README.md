# Code Scanner

Code Scanner on henkilökohtainen PWA laitteiden tunnisteiden keräämiseen. Lue QR- ja viivakoodeja tai tunnista tekstiä puhelimen kameralla, seuraa listaa tietokoneella ja vie tiedot Exceliin.

1. Kirjaudu samalla Supabase-tunnuksella puhelimesta ja tietokoneelta.
2. Luo lista ja valitse koodityyppi ja lukutapa. Avaa sama lista puhelimella.
3. Valitse **Avaa kamera** tai **Syötä käsin**. Tarkista ja hyväksy OCR-tulos. Zoomaus, kameran vaihto ja mahdollinen kameravalo ovat lukutilassa.
4. Odota tietokoneella synkronointia ja avaa **Excel-vienti**. Chrome ja Edge voivat tallentaa nimellä ja päivittää aiemmin valitun tiedoston. Tavallinen lataus on käytettävissä selaimen tiedostotuesta riippumatta.
5. Lisää sovellus iPhonen kotinäyttöön Safarin jakovalikosta. Avaa käytettävä lista ja kokeile OCR:ää kerran verkkoyhteydessä, jos tarvitset niitä offline.

Listoja voi nimetä uudelleen, kopioida, arkistoida, avata uudelleen ja poistaa. Koodien lukeminen, muokkaaminen ja poistaminen toimii myös paikallisesti ladatulla listalla ilman verkkoyhteyttä. Koodit ja muutokset jonotetaan laitteella ja synkronoidaan yhteyden palauduttua. Uuden listan luonti, listan toiminnot ja käyttäjäasetusten tallennus edellyttävät yhteyttä.

## Kehitys

Node.js 22.12+ (CI käyttää versiota 24).

```sh
npm ci
cp .env.example .env.local
npm run dev
```

Paikallinen polku on `/code-scanner/`. Aseta `VITE_SUPABASE_URL` ja `VITE_SUPABASE_PUBLISHABLE_KEY` yhteyttä ja tuotantobuildia varten. Vite sisällyttää arvot julkiseen frontend-bundleen. Supabase-migraatio ja GitHub Pages -julkaisu tehdään [käyttöönotto-ohjeella](docs/SETUP.md).

Kamera edellyttää HTTPS:ää tai localhostia. iOS voi rajoittaa zoomia, kameravaloa, värinää ja äänen toistoa. Pysyvä offline-käyttö riippuu selaimen tallennustilasta.

- [Toiminnallinen määrittely](docs/SPECIFICATION.md)
- [Arkkitehtuuri](docs/ARCHITECTURE.md)
- [Testit ja hyväksyntä](docs/TESTING.md)
- [Repo GitHubissa](https://github.com/jussi-lab/code-scanner)
