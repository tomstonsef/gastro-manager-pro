# ZAP Manager na Ubuntu Serveru

Ovaj vodič pokreće ZAP Manager na vlastitom Ubuntu poslužitelju, bez Vercela i bez Supabasea. Postojeći Vercel + Supabase deploy ostaje nepromijenjen: tamo i dalje vrijede `SUPABASE_URL` i `SUPABASE_SERVICE_ROLE_KEY`. `NEXT_STANDALONE=1` koristi samo Docker image.

Podržani sustavi: Ubuntu Server 24.04 LTS i 26.04 LTS. Zadane memorijske postavke su za stroj s 8 GB RAM-a. Predlošci za 16, 32 i 64 GB su u `.env.ubuntu.example`.

## Što se vrti na poslužitelju

- `db`: PostgreSQL 17 (`postgres:17-alpine`), podaci na `/srv/zap/postgres`
- `app`: Next.js standalone, dokumenti na `/srv/zap/documents`
- `caddy` (profil `caddy`): HTTPS s Let's Encrypt
- `cloudflared` (profil `tunnel`): Cloudflare Tunnel, bez otvaranja portova na routeru

Arhiva datoteka koristi `STORAGE_DRIVER=local`. Datoteke ostaju na disku poslužitelja.

Compose projekt se zove `zap`, pa su spremnici `zap-db-1` i `zap-app-1`.

## 1. Čista instalacija Ubuntu LTS-a

1. Instalirajte Ubuntu Server 24.04 LTS ili 26.04 LTS.
2. Uključite OpenSSH.
3. Ažurirajte sustav:

```bash
sudo apt-get update && sudo apt-get upgrade -y
```

4. Klonirajte ili kopirajte ovaj repozitorij, npr. u `/opt/zap`.

## 2. Priprema poslužitelja i administratori

```bash
cd /opt/zap
sudo bash deploy/ubuntu/setup-ubuntu.sh --admin ime.prezime
```

Skripta je idempotentna. Instalira Docker CE i Compose plugin, UFW, Fail2ban i unattended-upgrades te stvara:

- `/srv/zap/postgres` (UID 70, PostgreSQL)
- `/srv/zap/documents` (UID 1001, aplikacija)
- `/srv/zap/backups`

Ako Docker još nema APT paket za trenutno Ubuntu izdanje, skripta pada natrag na `noble`.

Dodatne opcije:

```bash
# Više administratora, svaki sa svojim računom
sudo bash deploy/ubuntu/setup-ubuntu.sh --admin ana.horvat --admin ivan.kovac

# Caddy treba 80/443
sudo bash deploy/ubuntu/setup-ubuntu.sh --admin ime.prezime --open-http

# Laptop koji mora ostati budan sa zatvorenim poklopcem
sudo bash deploy/ubuntu/setup-ubuntu.sh --admin ime.prezime --laptop
```

`--laptop` piše `/etc/systemd/logind.conf.d/server-lid.conf`. UFW po zadanome ostavlja otvoren samo `22/tcp`.

Odjavite se i prijavite kao `ime.prezime` nakon što dodate SSH ključ ili lozinku. Novi docker članovi vrijede tek nakon nove prijave.

## 3. Tajne

```bash
cp .env.ubuntu.example .env
```

U `.env` upišite jake vrijednosti. Hex lozinka ne lomi `DATABASE_URL`:

```bash
openssl rand -hex 24   # POSTGRES_PASSWORD
openssl rand -hex 32   # AUTH_SECRET
openssl rand -hex 24   # SETUP_TOKEN
```

Za 16 GB RAM ili više otkomentirajte odgovarajući predložak u `.env`.

Caddy i Cloudflare varijable smiju ostati prazne dok taj profil nije uključen. Compose v5 više ne ruši `up` zbog isključenih profila.

## 4. Pokretanje

Odaberite jedan način pristupa.

### Lokalni test, SSH tunel ili Tailscale

Aplikacija sluša samo na `127.0.0.1:3000`:

```bash
docker compose -f docker-compose.ubuntu.yml -f docker-compose.local.yml --env-file .env up -d --build
```

Provjera:

```bash
curl -fsS http://127.0.0.1:3000/api/health
```

Očekivano: `{"status":"ok","db":"ok","storage":"local"}`.

SSH tunel s drugog računala:

```bash
ssh -L 3000:127.0.0.1:3000 ime.prezime@posluzitelj
```

Zatim otvorite `http://127.0.0.1:3000`.

Tailscale, nakon što je `tailscale` prijavljen na poslužitelju:

```bash
sudo tailscale serve --bg 3000
```

Prvi put otvorite `/setup` i unesite `SETUP_TOKEN`.

### Cloudflare Tunnel

1. U Cloudflare Zero Trust stvorite tunel i kopirajte token.
2. U `.env` postavite `CLOUDFLARE_TUNNEL_TOKEN`.
3. Javni hostname tunela usmjerite na `http://app:3000`.
4. Pokrenite:

```bash
docker compose -f docker-compose.ubuntu.yml --env-file .env --profile tunnel up -d --build
```

Portovi 80/443 na routeru nisu potrebni.

### Caddy (Let's Encrypt)

1. DNS A/AAAA zapis domene mora pokazivati na poslužitelj.
2. U `.env` postavite `ZAP_DOMAIN` i `CADDY_EMAIL`.
3. Otvorite portove ako setup nije pokrenut s `--open-http`:

```bash
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
```

4. Pokrenite:

```bash
docker compose -f docker-compose.ubuntu.yml --env-file .env --profile caddy up -d --build
```

Caddy izdaje certifikat i šalje HSTS te ista CSP zaglavlja kao aplikacija.

## 5. Migracija sa Supabasea

Skripta samo čita Supabase. Lokalna baza se prepisuje u jednoj transakciji.

1. Pokrenite Ubuntu stack barem jednom da Prisma stvori v2 shemu.
2. Pokrenite:

```bash
sudo bash deploy/ubuntu/migrate-from-supabase.sh
```

3. Kad skripta zatraži, zalijepite `DIRECT_URL` ili `DATABASE_URL`. Unos je skriven i ne ispisuje se.

Skripta sama:

- prepisuje `db.<ref>.supabase.co` i port `6543` na IPv4 session pooler, port `5432`
- radi `pg_dump` 17 samo za podatke sheme `public`, bez `_prisma_migrations`
- preskače legacy v1 lowercase tablice kojih nema u Prisma v2
- uvozi u `zap-db-1` uz `ON_ERROR_STOP=1`
- briše privremeni dump
- ispisuje broj redaka, uključujući `Document`

4. Iz Supabase Storage preuzmite bucket `documents` i kopirajte sadržaj u `/srv/zap/documents`. Putanje moraju ostati iste: `{companyId}/{documentId}/{fileName}`.

```bash
sudo chown -R 1001:1001 /srv/zap/documents
```

5. Provjerite prijavu, preuzimanje dokumenta (uključujući OIB zaštitu) i ZIP evidencije rada.

`prisma migrate deploy` se izvršava pri svakom startu containera.

## 6. Backup i restore

Dnevni backup:

```bash
sudo bash deploy/ubuntu/backup.sh
```

Skripta radi `pg_dump` 17 u custom formatu, tar dokumenata, opcionalno GPG šifriranje (`BACKUP_GPG_PASSPHRASE`), briše lokalne kopije starije od 30 dana i, ako je postavljen `BACKUP_RCLONE_REMOTE`, šalje arhivu off-site.

Primjer crona (02:15):

```cron
15 2 * * * root cd /opt/zap && /usr/bin/env bash deploy/ubuntu/backup.sh >> /var/log/zap-backup.log 2>&1
```

Restore:

```bash
sudo bash deploy/ubuntu/restore.sh /srv/zap/backups/zap-YYYYMMDD-HHMMSS.tar.gz
```

Za šifrirani backup postavite `BACKUP_GPG_PASSPHRASE` prije restorea. Nakon restorea provjerite `/api/health` i jedno preuzimanje dokumenta.

## 7. Što ostaje na Vercelu

Ako i dalje koristite Vercel + Supabase, ne postavljajte `STORAGE_DRIVER=local`. Zadani driver ostaje Supabase čim postoje `SUPABASE_URL` i `SUPABASE_SERVICE_ROLE_KEY`. Docker, Compose i Ubuntu skripte ne ulaze u Vercel build.
