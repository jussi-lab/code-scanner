# Code Scanner

Henkilökohtainen PWA laitteen tunnisteiden lukemiseen, synkronointiin ja Excel-vientiin. Noudata [hyväksyttyä määrittelyä](docs/SPECIFICATION.md). Pyydä käyttäjän hyväksyntä toiminnallisen laajuuden olennaisiin muutoksiin.

- Säilytä Viten `/code-scanner/`-polku, rajattu Service Worker ja GitHub Pages -julkaisu.
- Käytä Supabase Authia, PostgreSQL:ää ja Realtimea. Pidä tekstitunnistus laitteella ja säilytä jonotetut koodimuutokset IndexedDB:ssä.
- Lisää tietokantamuutokset versionhallittuihin migraatioihin. Tarkista jokaiselle sovellustaululle RLS, omistajuus ja täsmälliset käyttöoikeudet.
- Käsittele koodit ja listojen nimet datana. Suojaa Excelin tekstisolut ja säilytä tunnisteet sekä alkuperäiset lukuajat.
- Pidä salaiset avaimet, salasanat ja todelliset käyttäjätiedot poissa repositoriosta ja lokitulosteista.
- Aja typecheck, lint, yksikkö-, PostgreSQL- ja selaintestit sekä tuotantobuildi. Kirjaa fyysisten laitteiden tulokset vasta todellisen testauksen jälkeen.
- Valmistele muutokset pull requestiksi. Käyttäjä hyväksyy yhdistämisen ja tuotantojulkaisun. Käsittele muiden projektien asetuksia erillisissä toimeksiannoissa.
