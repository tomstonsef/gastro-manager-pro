# Gastro Manager Pro 2.0

Višelokacijski sustav za ugostiteljstvo. Primarni jezik sučelja je hrvatski.

Faza 1 pokriva stabilizaciju: prijavu PIN-om, sesiju, jednokratni setup, Prisma shemu i deploy konfiguraciju. Rasporedi, dokumentacija, skladište, financije i operativa još nisu moduli — dashboard ih ne prikazuje kao gotove brojke.

## Što aplikacija već radi

- Jednokratni setup tvrtke, prve lokacije i vlasnika
- PIN prijava (4–6 znamenki) e-mailom ili imenom i prezimenom unutar tvrtke, bez javnog popisa zaposlenika
- bcrypt sažetak PIN-a, JWT u HTTP-only kolačiću i opoziv sesije u bazi
- Zaključavanje nakon 5 pogrešnih PIN-ova (15 minuta) i ograničenje pokušaja po adresi
- Odjava, isteka sesije nakon 7 dana i nakon 8 sati neaktivnosti
- Uloge `OWNER`, `ADMIN`, `MANAGER`, `EMPLOYEE` i prijava bez izlaganja internog popisa korisnika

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

Migracija `prisma/migrations/20261215233000_init` je početna shema, uključujući zaključavanje PIN-a i evidenciju prijava. `20261216204300_enable_rls` uključuje RLS na svim tablicama u `public`, uključujući `_prisma_migrations`, bez policyja i bez FORCE. `20261216210000_phase2_employees` dodaje podatke zaposlenika, povijest i evidenciju promjena te uključuje RLS na novim tablicama. `20261216220000_phase3_operations` dodaje raspored, sate, zadatke, dokumente i obavijesti. Ručni SQL za Supabase je `prisma/manual/20261216220000_phase3_operations.sql`. `20261216230000_phase4_inventory` dodaje dobavljače, artikle, promet i inventure te uključuje RLS na tim tablicama. Ručni SQL, idempotentan i siguran prije deploya, je `prisma/manual/20261216230000_phase4_inventory.sql`. `20261216233000_phase5_finance` dodaje knjigu prihoda i troškova te polja dokumenata (dobavljač, broj, datumi, bilješka, datoteka nije obavezna) i uključuje RLS na `FinanceEntry`. Ručni SQL je `prisma/manual/20261216233000_phase5_finance.sql`. `20261216235000_wolt_module` dodaje virtualne Wolt brendove i dnevne unose prometa te uključuje RLS na `WoltBrand` i `WoltEntry`, bez policyja i bez FORCE. Ručni SQL je `prisma/manual/20261216235000_wolt_module.sql`. Ne upisuje brendove ni promet. `20261219130000_employee_multi_locations` dodaje `MembershipLocation` da zaposlenik može biti na više objekata, zadržava `Membership.locationId` kao primarnu lokaciju i prepisuje postojeće dodjele. Ručni SQL je `prisma/manual/20261219130000_employee_multi_locations.sql`. `20261219133000_documents_xlsx_restricted` dodaje kategoriju `EVIDENCIJA_RADA` i stupac `restrictedToOwnerManager`. Ručni SQL je `prisma/manual/20261219133000_documents_xlsx_restricted.sql`. `20261219153000_primke_module` dodaje primke (`GoodsReceipt`, `GoodsReceiptItem`) s odobrenjem vlasnika ili voditelja prije unosa na skladište i uključuje RLS na novim tablicama. Ručni SQL je `prisma/manual/20261219153000_primke_module.sql`. `20261219160000_user_oib_employee_docs` dodaje neobavezni `User.oib` za lozinku pri preuzimanju dokumenata zaposlenika. Ručni SQL je `prisma/manual/20261219160000_user_oib_employee_docs.sql`. Ne upisuje OIB vrijednosti. `20261219180000_retail_receipts` dodaje račune izvan e-Računa (`RetailReceipt`) s praćenjem nacrta u Remarisu. Ručni SQL je `prisma/manual/20261219180000_retail_receipts.sql`. `20261219220000_haccp_compliance` dodaje HACCP dnevnik, check-liste smjene i registar zakonskih rokova lokala te uključuje RLS na novim tablicama. Ručni SQL je `prisma/manual/20261219220000_haccp_compliance.sql`. `20261219230000_leave_accounting` dodaje zahtjeve za godišnji, slobodne dane i bolovanja, stanje godišnjeg odmora i sinkronizaciju s rasporedom te uključuje RLS na novim tablicama. Ručni SQL je `prisma/manual/20261219230000_leave_accounting.sql`. `20261221140000_remaris_supplier_spend` dodaje mjesečnu potrošnju dobavljača iz Remarisa (`RemarisSupplierSpend`) s pojedinačnim primkama i mjesečnim zbrojevima te uključuje RLS na novoj tablici. Ručni SQL je `prisma/manual/20261221140000_remaris_supplier_spend.sql`. `20261229150000_wolt_finance` dodaje Wolt obračunska razdoblja, stavke računa, ispravke, narudžbe, obavijesti o proviziji i rupe u obračunima te uključuje RLS na novim tablicama. Ručni SQL je `prisma/manual/20261229150000_wolt_finance.sql`. Ne upisuje obračune; uvoz ide nakon deploya preko `POST /api/wolt/finance/import`. `20261229160000_weekly_result` dodaje dnevni Remaris promet, fiksne troškove, ručni mjesečni trošak plaća i zastavicu da je Wolt prodaja već u Remarisu. Ručni SQL je `prisma/manual/20261229160000_weekly_result.sql`. Za datoteke treba privatni bucket `documents` te `SUPABASE_URL` i `SUPABASE_SERVICE_ROLE_KEY` (Supabase → Project Settings → API). Bez njih ostali moduli rade, a arhiva pokazuje uputu. `npx prisma migrate deploy` primjenjuje sve neriješene migracije. Ako se faza 2 mora zalijepiti u Supabase SQL Editor, datoteka je `prisma/manual/20261216210000_phase2_employees.sql`: ista je shema, idempotentna je i sama upisuje redak u `_prisma_migrations` ako ga još nema. Na praznoj bazi:

```bash
npx prisma migrate deploy
```

Ako su tablice već nastale starim `prisma db push`, ne pokrećite init ponovno preko postojećih tablica. Uskladite shemu s `npx prisma db push`, zatim označite migraciju kao primijenjenu:

```bash
npx prisma migrate resolve --applied 20261215233000_init
```

`migrate dev` traži shadow bazu i nije naredba za produkciju.

## Znak i Wolt brendovi

Fizičke lokacije su u tablici `Location`. Vlasnik može imati i drugu lokaciju, na primjer Pogon, uz Zap Kitchen and Bar. Virtualni Wolt brendovi nisu lokacije: žive u `WoltBrand` i svaki je vezan uz jednu fizičku lokaciju. Tri stvarna brenda su Zap Kitchen and Bar, Zap Street Food i Zapalačinke. Znakovi su u `public/brand/` (`zap-kitchen-bar`, `zap-kitchen`, `zap-pancakes`, `zap-street-food`). Modul `/wolt` ih može stvoriti jednim klikom dok još nema nijednog brenda, bez prometa i bez narudžbi. Lokacija i dalje može odabrati jedan od tih znakova i naglasnu boju.

## Tjedni rezultat

Stranica `/weekly-result` prikazuje tjednu dobit i gubitak po ISO tjednima (ponedjeljak–nedjelja, Europe/Zagreb) za 2026. i ostale godine. Vlasnik, administrator i voditelj vide pregled. Uvoz Remaris prometa radi `POST /api/remaris/daily-sales/import` samo za vlasnika i administratora. Wolt narudžbe su već u Remaris kasi, pa je zastavica „Wolt prodaja je već u Remaris prometu” zadano uključena: Wolt prodaja se ne zbraja ponovno, a udio Wolta čita se iz načina plaćanja Wolt. Remaris lokali `ZAP Kitchen & Bar` i `ZAP Gripe` mapiraju se na objekte u postavkama. Nabava iz izvještaja Ulazi po brojevima ide postojećim `POST /api/supplier-spending/import` po dokumentu i datumu. Ručni SQL je `prisma/manual/20261229160000_weekly_result.sql`. Zadani prikaz je neto, bez PDV-a. Ručni SQL za neto osnovu je `prisma/manual/20261229170000_weekly_result_net_basis.sql`.

## Faza 2: prognoza, raspored, narudžbe, otpad i Wolt zarada

Faza 2 dodaje `/forecast`, `/roster-plan`, `/orders`, `/waste` i `/wolt/profit`. Iznosi su neto, bez PDV-a. Prognoza koristi ponderirani prosjek istih dana u tjednu, mjesečni indeks, hrvatske praznike i splitsku sezonu te uspoređuje prognozu sa stvarnim prometom (MAPE). Plan rada uspoređuje planirane sate i trošak rada s prognozom, uz cilj 30 %. Raspored samo upozorava na Zakon o radu i ne blokira unos. Evidencija ostaje po Pravilniku NN 55/24. Narudžbenice imaju nacrt, odobrenje i PDF. Sustav ih nikad ne šalje dobavljaču sam. Ručni SQL je `prisma/manual/20261229200000_phase2_ops.sql`. Dok SQL nije primijenjen, novi moduli pokazuju uputu, a ostatak aplikacije radi.

## Faza 3: menu engineering, alergeni, inventura, eRačun i tjedna upozorenja

Faza 3 dodaje `/menu-engineering`, `/allergens`, `/eracun`, `/inventura`, `/clock` i `/weekly-alerts`. Iznosi su neto, bez PDV-a. Menu engineering slaže jela po prodanoj količini i marži doprinosa u kvadrante Zvijezde, Radni konji, Zagonetke i Psi te izvozi Excel. Alergeni prate 14 oznaka iz Uredbe EU 1169/2011 na namirnici; jelo ih nasljeđuje i iz podreceptura. Ispis je na `/allergens/print`, a izvoz za Wolt jelovnik na `/api/allergens/export?format=wolt`. Mobilna inventura koristi postojeće inventure i sprema količinu po artiklu. Prijava smjene je dobrovoljna pomoć evidenciji rada: nema biometrije ni praćenja lokacije uređaja, a izmjene voditelja ostaju u revizijskom tragu. Uvoz eRačuna prima UBL 2.1 / EN 16931 XML, čita OIB, broj, datume, stavke, neto i PDV po stopi, uspoređuje s potrošnjom i primkama te puni stavke nabave za cijene dobavljača. Nema slanja ni fiskalizacije. Tjedni sažetak za ponedjeljak je `GET /api/weekly-alerts` (prijava i uloga financija): neto rezultat prošlog tjedna te iznimke za food cost, udio rada, poskupljenja, Wolt proviziju i otpad. Ručni SQL je `prisma/manual/20261229210000_phase3_ops.sql`, nakon SQL-a faze 2. Aplikacija ne uvozi produkcijske datoteke sama.

## Kiosk prijava smjene

Kiosk tablet na lokaciji otvara `/kiosk` nakon aktivacije. Vlasnik ili voditelj na `/clock` bira lokaciju i dobiva jednokratnu poveznicu `/kiosk/activate?token=...`. Tablet sprema dugovječni token u HTTP-only kolačić i ne koristi običnu prijavu. QR kod vrijedi 30 sekundi, potpisan je i jednokratan. Radnik skenira kod (`/clock/scan`) ili upisuje PIN na kiosku i vidi samo potvrdu. Pregled prijava, kašnjenja, sati i Zakona o radu imaju samo korisnici s ovlasti `ClockOverviewGrant`; vlasnik tu ovlast dodjeljuje na `/clock`. Ispravci stvaraju novu verziju zapisa. PDF evidencija po zaposleniku i mjesecu je `/api/clock/pdf`. Ključ `CLOCK_ENCRYPTION_KEY` generira se s `openssl rand -base64 32` i dodaje u Vercel. Ručni SQL je `prisma/manual/20261229220000_kiosk_clock.sql`.

## Recepture, food cost i cijene dobavljača

Faza 1 dodaje `/recipes`, `/item-sales`, `/food-cost` i `/supplier-prices`. Iznosi su neto, bez PDV-a. Vlasnik, administrator i voditelj vide module. Uvoz prodaje artikala radi `POST /api/remaris/item-sales/import` samo za vlasnika i administratora: JSON `rows` ili Excel list `Podaci o stavkama računa`. Stavke se zbrajaju po danu, lokalu, šifri i načinu plaćanja. Neto je `Ukupno neto`, bruto je `Ukupno`. `PDV`, `PNP` i `Ukupno račun` ponavljaju cijeli račun i ne zbrajaju se. Remaris lokal `ZAP Gripe` mapira se na Pogon. Uvoz stavki primki radi `POST /api/purchase-lines/import`. Ručni SQL je `prisma/manual/20261229180000_phase1_food_cost.sql`. Oznaka općeg/generičkog artikla je u `prisma/manual/20261229190000_generic_article_alerts.sql`. Upozorenja cijena uspoređuju zadnju cijenu s medijanom prethodnih 90 dana i zadano skrivaju generičke artikle. Aplikacija ne uvozi produkcijske datoteke sama.

## Wolt financije

Stranica `/wolt/financije` prikazuje uvezene petodnevne obračune: bruto prodaju s PDV-om, proviziju, ostale naknade, neto isplatu, dokumente i narudžbe. Vlasnik, administrator i voditelj vide pregled. Uvoz radi `POST /api/wolt/finance/import` samo za vlasnika i administratora, u serijama do 8 razdoblja (preporuka 5) i tijela manjeg od 4 MB. Ponovljeni uvoz istog brenda i razdoblja zamjenjuje stavke, ispravke i narudžbe.

## Vercel

- Node: `22.x` (`package.json` `engines`)
- Build: `prisma generate && next build` (i u `package.json` i u `vercel.json`)
- `postinstall` također pokreće `prisma generate`, pa klijent postoji i ako se build naredba ikad vrati na goli `next build`
- Prisma engine za Vercel: `rhel-openssl-3.0.x`
- Obavezne varijable u svakom okruženju koje servirate: `DATABASE_URL`, `DIRECT_URL`, `AUTH_SECRET`
- `DIRECT_URL` treba samo alatu za migraciju, ne runtimeu. Ipak ga stavite u Vercel da ručni `migrate deploy` ima istu vrijednost.
- `SETUP_TOKEN` je opcionalan. Bez njega prva osoba koja otvori `/setup` postaje vlasnik.

Ovaj repozitorij ne može sam potvrditi produkcijski deploy: lozinka baze i `AUTH_SECRET` nisu i ne smiju biti u kodu.

## Ubuntu Server

Za vlastiti poslužitelj bez Vercela i Supabasea pogledajte `docs/UBUNTU-SERVER-PRODUKCIJA.md`. Tamo su Ubuntu 24.04/26.04, Docker Compose, lokalni test, Tailscale, Caddy, Cloudflare Tunnel, migracija sa Supabasea te backup i restore. Primjer tajni je `.env.ubuntu.example`.

## Provjere

```bash
npm test
npm run typecheck
npm run lint
npm run build
```

`npm run build` mora proći i bez `DATABASE_URL` / `AUTH_SECRET`. To je namjerno: build ne smije pasti zbog tajni koje se čitaju tek u zahtjevu.
