# Gastro Manager Pro 2.0

Višelokacijski sustav za ugostiteljstvo. Primarni jezik sučelja je hrvatski.

Faza 1 pokriva stabilizaciju: prijavu PIN-om, sesiju, jednokratni setup, Prisma shemu i deploy konfiguraciju. Evidencija radnih sati je modul na `/hours`. Dokumentacija, skladište, financije i operativa još nisu moduli.

## Što aplikacija već radi

- Jednokratni setup tvrtke, prve lokacije i vlasnika
- PIN prijava (4–6 znamenki) uz odabir zaposlenika unutar tvrtke
- bcrypt sažetak PIN-a, JWT u HTTP-only kolačiću i opoziv sesije u bazi
- Zaključavanje nakon 5 pogrešnih PIN-ova (15 minuta) i ograničenje pokušaja po adresi
- Odjava, isteka sesije nakon 7 dana i nakon 8 sati neaktivnosti
- Uloge `OWNER`, `ADMIN`, `MANAGER`, `EMPLOYEE` i izolacija popisa za prijavu po tvrtki
- Zajednička evidencija radnih sati (`/hours`) s brisanjem, dvotjednim i mjesečnim prikazom

## Lokalno pokretanje

Treba Node.js 22 (podržan je i 20.9+).

1. `npm install`
2. Kopirajte `.env.example` u `.env` i popunite vrijednosti. Ne committajte `.env`.
3. `npm run check:env` — ispisuje samo oblik URL-a, nikad lozinku.
4. `npx prisma migrate deploy`
5. `npm run dev`

Otvorite `/setup` dok nema nijednog korisnika. Nakon toga prijava je na `/login`.

## AUTH_SECRET

Provjera živi u `lib/auth-secret.ts` i zove se tek kad se sesija potpisuje ili provjerava. Ranije je bila na vrhu `lib/auth.ts`, pa se izvršavala čim se modul učita. Vercel build pokreće `next build` s `NODE_ENV=production`. Ako `AUTH_SECRET` tada nedostaje, kraći je od 32 znaka ili je zalijepljen primjer iz repozitorija, build ili hladni start funkcije puca s porukom `AUTH_SECRET must contain at least 32 characters.`

Build više ne ovisi o toj varijabli. Prijava i dalje neće raditi dok je ne postavite.

Generiranje:

```bash
openssl rand -base64 32
```

Ili:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
```

Na Vercelu: projekt → **Settings** → **Environment Variables**.

- Key: `AUTH_SECRET`
- Value: izlaz naredbe iznad, bez navodnika
- Uključite **Production**, **Preview** i **Development**

Isto ponovite za `DATABASE_URL`, `DIRECT_URL` i, preporučeno, `SETUP_TOKEN` (`openssl rand -base64 24`). Spremanje varijable ne mijenja već pokrenuti deployment: **Deployments → Redeploy**.

Nemojte koristiti vrijednost iz `.env.example`. Ona je javna i produkcija je odbija.

## Supabase i Prisma

Projekt: `wbvyiftywyodhearzmae`. Pooler je u `aws-1-eu-west-1`. Vercel funkcije su u `dub1` (`vercel.json`) da budu blizu te regije.

Faza 1 drži oba URL-a na **session pooleru, port 5432**:

- korisnik je `postgres.wbvyiftywyodhearzmae`, ne `postgres`
- nema `pgbouncer=true` (to gasi prepared statements i namijenjeno je transaction pooleru na portu 6543)
- `DATABASE_URL` ima `sslmode=require&connection_limit=1`
- `DIRECT_URL` ima samo `sslmode=require` (migracije)

Setup koristi interaktivnu transakciju. Transaction pooler na portu 6543 tu transakciju prekida, zato ga Faza 1 ne koristi. Port 6543 ima smisla kasnije, kad se takve transakcije uklone.

Izravni host `db.wbvyiftywyodhearzmae.supabase.co` često je samo IPv6. Session pooler je IPv4 i pouzdaniji je izbor za `DIRECT_URL`.

Posebne znakove u lozinci treba URL-enkodirati.

Migracija `prisma/migrations/20261215233000_init` je početna shema, uključujući zaključavanje PIN-a i evidenciju prijava. `20261216204300_enable_rls` uključuje RLS na svim tablicama u `public`, uključujući `_prisma_migrations`, bez policyja i bez FORCE. `20261216210000_phase2_employees` dodaje podatke zaposlenika, povijest i evidenciju promjena te uključuje RLS na novim tablicama. `20261216230000_work_logs` dodaje tablicu `WorkLog` za radne sate i uključuje RLS na njoj. `npx prisma migrate deploy` primjenjuje sve neriješene migracije. Ako se faza 2 mora zalijepiti u Supabase SQL Editor, datoteka je `prisma/manual/20261216210000_phase2_employees.sql`. Za radne sate datoteka je `prisma/manual/20261216230000_work_logs.sql`. Obje su idempotentne i same upisuju redak u `_prisma_migrations` ako ga još nema. Na praznoj bazi:

```bash
npx prisma migrate deploy
```

Ako su tablice već nastale starim `prisma db push`, ne pokrećite init ponovno preko postojećih tablica. Uskladite shemu s `npx prisma db push`, zatim označite migraciju kao primijenjenu:

```bash
npx prisma migrate resolve --applied 20261215233000_init
```

`migrate dev` traži shadow bazu i nije naredba za produkciju.

## Radni sati

`/hours` prikazuje aktivne zaposlenike tvrtke. Zadani je dvotjedni prikaz: blokovi od 14 dana, ponedjeljak–nedjelja, s kontrolama „Prethodna 2 tjedna“, „Danas“ i „Sljedeća 2 tjedna“. Mjesečni prikaz pokazuje sve dane mjeseca i zbroj sati. Vikendi i hrvatski blagdani 2026. imaju posebno označene stupce.

Vlasnik, administrator i voditelj upisuju, mijenjaju i brišu evidenciju bilo kojeg zaposlenika svoje tvrtke. Zaposlenik to može samo za vlastite zapise koji nisu u statusu `APPROVED`. Brisanje u popisu i u prozoru ćelije traži potvrdu.

Jedan zaposlenik ima najviše jedan zapis po danu. Sati se računaju iz početka, kraja i pauze. Noćna smjena koja prijeđe ponoć je podržana. Oznake bez sati (`GO`, `BO`, `SD`, `BL`) vrijede 0 sati.

### Dnevni Excel sync

`GET /api/hours?from=YYYY-MM-DD&to=YYYY-MM-DD` traži prijavljenu sesiju i vraća samo tu tvrtku. Bez parametara vraća tekuća dva tjedna u vremenskoj zoni Europe/Zagreb. Raspon može imati najviše 93 dana.

```json
{
  "companyId": "…",
  "from": "2026-12-16",
  "to": "2026-12-16",
  "employees": [
    { "id": "…", "fullName": "Ana Horvat", "jobTitle": "Konobar", "locationName": "Centar", "role": "EMPLOYEE" }
  ],
  "logs": [
    {
      "id": "…",
      "userId": "…",
      "employeeName": "Ana Horvat",
      "date": "2026-12-16",
      "startTime": "08:00",
      "endTime": "16:00",
      "breakMinutes": 30,
      "hours": 7.5,
      "note": null,
      "shiftCode": "R",
      "status": "DRAFT",
      "locationId": "…"
    }
  ]
}
```

`hours` su izračunati sati nakon pauze. Oznake: `R` redovni rad, `GO` godišnji, `BO` bolovanje, `SD` slobodan dan, `BL` blagdan. Upis je `POST /api/hours`, izmjena `PATCH /api/hours/{id}`, brisanje `DELETE /api/hours/{id}`.

## Vercel

- Node: `22.x` (`package.json` `engines`)
- Build: `prisma generate && next build` (i u `package.json` i u `vercel.json`)
- `postinstall` također pokreće `prisma generate`, pa klijent postoji i ako se build naredba ikad vrati na goli `next build`
- Prisma engine za Vercel: `rhel-openssl-3.0.x`
- Obavezne varijable u svakom okruženju koje servirate: `DATABASE_URL`, `DIRECT_URL`, `AUTH_SECRET`
- `DIRECT_URL` treba samo alatu za migraciju, ne runtimeu. Ipak ga stavite u Vercel da ručni `migrate deploy` ima istu vrijednost.
- `SETUP_TOKEN` je opcionalan. Bez njega prva osoba koja otvori `/setup` postaje vlasnik.

Ovaj repozitorij ne može sam potvrditi produkcijski deploy: lozinka baze i `AUTH_SECRET` nisu i ne smiju biti u kodu.

## Provjere

```bash
npm test
npm run typecheck
npm run lint
npm run build
```

`npm run build` mora proći i bez `DATABASE_URL` / `AUTH_SECRET`. To je namjerno: build ne smije pasti zbog tajni koje se čitaju tek u zahtjevu.
