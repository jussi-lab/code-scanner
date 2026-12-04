# Käyttöönotto

## Lähtötilanne

Toimeksiannossa GitHub-repositorio `jussi-lab/code-scanner`, Pagesin GitHub Actions -lähde, HTTPS, `rahkama.fi`-domain ja Actions-muuttujat on ilmoitettu valmiiksi. Supabase-projekti `code-scanner`, vahvistettu henkilökohtainen käyttäjä sekä Site URL ja Redirect URL on ilmoitettu valmiiksi. Tarkista käyttöönotossa, että ne edelleen vastaavat alla olevaa kokoonpanoa.

- Project URL: `https://mqhlrxwmezbzlvfmlgks.supabase.co`
- Site URL ja Redirect URL: `https://rahkama.fi/code-scanner/`
- Supabase Authissa sähköposti ja salasana on käytössä. Julkinen rekisteröityminen, anonyymi kirjautuminen ja manual linking ovat poissa käytöstä.
- GitHubin **Settings → Secrets and variables → Actions → Variables** sisältää `VITE_SUPABASE_URL`- ja `VITE_SUPABASE_PUBLISHABLE_KEY`-muuttujat. Avaimen muoto alkaa `sb_publishable_`.

## 1. Ota tietokanta käyttöön

1. Avaa Supabase Dashboardista olemassa oleva projekti `jussi-lab / code-scanner`. Tarkista, että projektiviite on `mqhlrxwmezbzlvfmlgks`.
2. Valitse **SQL Editor → New query**. Avaa koko [migraatiotiedosto](../supabase/migrations/202612040001_initial.sql) ja kopioi sen sisältö editoriin.
3. Paina **Run** kerran. Migraatio suoritetaan yhtenä transaktiona. Tarkista onnistunut tulos ja että **Table Editor** näyttää taulut `lists`, `codes`, `user_settings` ja `code_operations`. Jos jokin nimistä on jo käytössä tai SQL ilmoittaa virheestä, tarkista tilanne ennen uutta ajoa.
4. Varmista SQL Editorissa seuraavalla kyselyllä, että jokaisella rivillä RLS on päällä ja anonyymiroolin SELECT-, INSERT-, UPDATE- ja DELETE-oikeudet ovat pois päältä.

   ```sql
   select relname, relrowsecurity,
     has_table_privilege('anon', oid, 'SELECT') as anon_select,
     has_table_privilege('anon', oid, 'INSERT') as anon_insert,
     has_table_privilege('anon', oid, 'UPDATE') as anon_update,
     has_table_privilege('anon', oid, 'DELETE') as anon_delete
   from pg_class
   where relnamespace = 'public'::regnamespace
     and relname in ('lists', 'codes', 'user_settings', 'code_operations')
   order by relname;
   ```

5. Tarkista **Authentication → URL Configuration** ja varmista, että palautuslinkit osoittavat yllä olevaan tuotanto-osoitteeseen. Tarkista **Realtime → Settings**, että Realtime on käytössä. Yksityisen Broadcastin politiikat, triggerit ja API GRANT -oikeudet tulevat SQL-migraatiossa. **Database → Publications** -kohdassa sovellustauluja ei tarvitse kytkeä Postgres Changes -julkaisuun.

### Realtime-varmennus

Broadcast käyttää Supabasen omaa `realtime.send(jsonb,text,text,boolean)` -funktiota ja `realtime.messages`-taulua. Tarkista SQL Editorissa ennen migraatiota, että `select to_regprocedure('realtime.send(jsonb,text,text,boolean)')` palauttaa funktion ja että `realtime.messages`-taulun RLS on päällä. Tietokantatriggeri lähettää yksityisen Broadcastin. Kaksi kirjautunutta istuntoa samalla tunnuksella voi lukea omistajan aiheen Broadcastia ja Presenceä. Presence-kirjoitusoikeus rajataan oman aiheen `presence`-viesteihin. Sovellus käyttää Realtime-palvelun omia schema- ja tauluoikeuksia. Julkisten kanavien salliminen on projektitason asetus. Code Scanner valitsee yksityisen kanavan jokaisessa tilauksessa.

Tarkista migraation jälkeen kahdella istunnolla, että aktiivinen kamera näkyy vain saman käyttäjän istunnossa ja tallennettu koodi ilmestyy toiselle laitteelle. Eri käyttäjällä ja ilman kirjautumista samoihin riveihin tai yksityiseen kanavaan ei saa päästä. Tarkemmat käyttöoikeudet löytyvät migraation `GRANT`-, `REVOKE`- ja `CREATE POLICY` -lauseista. [Supabase Realtime Authorization](https://supabase.com/docs/guides/realtime/authorization) · [Supabase Broadcast](https://supabase.com/docs/guides/realtime/broadcast)

## 2. Hyväksy ja julkaise

1. Katselmoi pull request ja yhdistä se GitHubissa `main`-haaraan, kun tarkistukset ovat kunnossa.
2. Valitse **Actions → Check and publish Code Scanner → Run workflow**, haaraksi `main`. Merkitse migraatiovahvistus `migrations_applied` vasta vaiheen 1 jälkeen ja käynnistä työnkulku.
3. Varmista, että sekä `check`- että `deploy`-työt onnistuivat. Avaa `https://rahkama.fi/code-scanner/` ja varmista kirjautuminen ja synkronointi.
4. Suorita [fyysisten laitteiden hyväksymistestaus](TESTING.md). Tavalliset push- ja pull request -ajot tekevät tarkistukset. Tuotantojulkaisu vaatii yllä olevan manuaalisen ajon.

## 3. Paikallinen kehitys

Kopioi `.env.example` tiedostoksi `.env.local` ja täytä julkinen avain kehityksessä käytettävälle Supabase-projektille. Asenna riippuvuudet komennolla `npm ci` ja käynnistä `npm run dev`. Tuotantotyyppinen paikallinen ajo käyttää komentoja `npm run build` ja `npm run preview`. Paikallinen kirjautuminen todelliseen Supabase-projektiin käyttää kyseisen projektin tietoja. Palautuslinkin kehitystestaus vaatii testiprojektin sallitun paikallisen redirect-osoitteen.
