# Kretskortsdoktorn

Webbplats för Kretskortsdoktorn – reparation av kretskort och styrelektronik på komponentnivå.
Drivs av Marin Service Gruppen Nordic AB, Sjöängsvägen 4, 804 29 Gävle.

Statisk webbplats: ren HTML, CSS och JavaScript utan byggsteg. Inlämningsformuläret tas emot av en liten
mottagare (`mottagare/`, Node) som mejlar ärendet med fotona bifogade.

## Filer

| Fil | Innehåll |
| --- | --- |
| `index.html` | Startsida med alla sektioner |
| `priser.html` | Priser, prio och akut |
| `lamna-in.html` | Inlämningsformulär och följesedel |
| `villkor.html` | Villkor och integritetspolicy (platshållartext) |
| `404.html` | Sida som visas när en länk är fel |
| `style.css` | All stil för alla sidor |
| `site.js` | Mobilmeny, formulär, följesedel |
| `img/` | Logga och ikoner (`logga-original.png` = full upplösning) |
| `CNAME`, `robots.txt`, `sitemap.xml` | Domän och sökmotorer |
| `mottagare/` | Tar emot `POST /api/inlamning`, mejlar via SMTP och skickar till MGX när det är påslaget (`npm test` kör testerna) |
| `deploy/` | `docker-compose.yml` (nginx + mottagaren), `nginx.conf`, `.env.example` |

Sidhuvud och sidfot finns i varje HTML-fil. Ändras något där, ändra i alla fem filerna.

## Drift

Sidan körs i CT 103 (MGX-Platform) på destiny, `/opt/kretskortsdoktorn`. nginx visar filerna på port 8090
och skickar `/api/inlamning` till mottagaren. Traefik (CT 101) tar `kretskortsdoktorn.se` och `www` dit.
DNS i Cloudflare: `@` och `www` → destiny, orange moln, SSL/TLS **Full**.

Första gången:

```bash
cd /opt/kretskortsdoktorn/deploy
cp .env.example .env && chmod 600 .env   # fyll i SMTP_PASS (lösenordet finns i Vaultwarden)
docker compose up -d --build
```

Uppdatera efter en push:

```bash
cd /opt/kretskortsdoktorn && git pull && cd deploy && docker compose up -d --build
```

Ändringar i HTML, CSS och JS syns direkt efter `git pull`; `--build` behövs bara när `mottagare/` ändrats.
Loggen över skickade inlämningar: `docker compose logs mottagare`.

### Till MGX (av från start)

Mottagaren kan också skicka varje inlämning till MGX ERP, så att den hamnar i både ERP och CRM. Mejlet
går alltid först, och skickningen sker efter att besökaren fått sitt svar – går den fel finns inlämningen
ändå i mejlet, och felet står i `docker compose logs mottagare` (`mgx fel: …`).

Så slås den på (i MGX ERP som administratör):

1. Lägg upp objektslaget **Elektronikenhet** (eller det namn som står i `MGX_ASSET_TYPE`).
2. Lägg upp ett intagsformulär med kund (typ, org.nr, telefon), objekt (namn, typ, modell), jobbet
   (beskrivning), bilder (minst 6) och övrigt (villkor).
3. Lägg upp en bokningstyp, t.ex. "Inlämning kretskort", med **Inlämning utan tid** ikryssad, formuläret
   och utfallet arbetsorder. Kopiera typens id.
4. Skapa en widgetnyckel för `kretskortsdoktorn.se` med vyn `boka`.
5. Fyll i `MGX_ERP_URL`, `MGX_WIDGET_KEY` och `MGX_TYPE_ID` i `deploy/.env` och kör `docker compose up -d --build`.

Stäng av genom att stänga av widgetnyckeln i MGX, eller ta bort raderna i `.env`.

När kopplingen fungerat bra ett tag kan mejlet stängas av med `MEJL=av` i `deploy/.env` (kräver MGX-raderna).
Då svarar mottagaren besökaren först när MGX tagit emot inlämningen, och ett fel blir ett felmeddelande i
formuläret i stället för ett mejl. Ta bort raden för att få tillbaka mejlet. Samma KD-nummer två
gånger blir samma inlämning i MGX. MGX kräver e-post – en inlämning utan e-post når bara mejlet.

### Besöksstatistik (Umami)

Sidan använder samma Umami som mgxtechnology.com (MGX-sajtens compose, panelen på port 3088). Inga cookies
och ingen data till tredje part, så ingen cookie-banner behövs. Besökarna hämtar skriptet från
`/stats/script.js` och skickar till `/stats/api/send`. nginx skickar båda vidare till Umami på
`UMAMI_URL` (standard `http://host.docker.internal:3088`, alltså samma maskin; ändra i `deploy/.env` annars).

Så slås den på:

1. Lägg till webbplatsen `www.kretskortsdoktorn.se` i Umami-panelen och kopiera dess id.
2. Klistra in id:t i `UMAMI_ID` överst i `site.js` och höj `?v=` på `site.js` i alla fem HTML-filerna.
3. Pusha, och på servern: `git pull && cd deploy && docker compose up -d` (första gången, för nya nginx-inställningen).

Händelser i Umami:

| Händelse | När | Data |
| --- | --- | --- |
| **Till inlämning** | Klick på en länk till `lamna-in.html` | – |
| **Inlämning påbörjad** | Första gången något fylls i formuläret | – |
| **Inlämning ofullständig** | Skicka med obligatoriska fält tomma | `falt` (första tomma fältet) |
| **Inlämning misslyckades** | Mottagaren eller nätet svarade med fel | `orsak` (server/nätverk) |
| **Inlämning** | Ärendet har skickats | `prioritet`, `leverans`, `enhetstyp`, `omrade`, `foton` |
| **Ringer** / **Mejlar** | Klick på telefonnummer / e-postadress | – |

Inga namn, telefonnummer eller annat som pekar ut en person skickas till Umami. En tratt i Umami
(*Funnels*): sidan `/lamna-in` → *Inlämning påbörjad* → *Inlämning*.

## Innan lansering

- [ ] Fyll i villkorssidan (alla gulmarkerade platshållare).
- [ ] Lägg in bilder på verkstaden och teknikern under *Om oss* (`index.html`).
- [ ] Lägg typsnitten (Inter, Archivo) på egen server i stället för Google Fonts, för GDPR.
- [ ] Ärendenumret skapas i webbläsaren (`KD-ååmmdd-nnnn`). På sikt: hämta nummer från MGX.

## Kontakt

026-12 66 66 · info@marinservice.se · [www.marinservice.se](https://www.marinservice.se)
