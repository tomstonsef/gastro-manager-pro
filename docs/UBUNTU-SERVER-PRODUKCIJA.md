# ZAP Manager na Ubuntu Serveru 24.04 LTS

Ovaj vodič pokreće cijelu ZAP aplikaciju na vlastitom poslužitelju PONGRAC d.o.o. (64 GB RAM, 2 TB) bez Vercela i bez Supabasea. Postojeći Vercel + Supabase deploy ostaje nepromijenjen: tamo i dalje vrijede `SUPABASE_URL` i `SUPABASE_SERVICE_ROLE_KEY`.

## Što se vrti na poslužitelju

- `db`: PostgreSQL 16, podaci na `/srv/zap/postgres`
- `app`: Next.js standalone, dokumenti na `/srv/zap/documents`
- `caddy` (profil `caddy`): HTTPS s Let's Encrypt
- `cloudflared` (profil `tunnel`): Cloudflare Tunnel, bez otvaranja portova na routeru

Arhiva datoteka koristi `STORAGE_DRIVER=local`. Datoteke ostaju na disku poslužitelja.

## 1. Priprema Ubuntu poslužitelja

Kopirajte repozitorij na poslužitelj, zatim:

```bash
sudo bash deploy/ubuntu/setup-ubuntu.sh
```

Skripta je idempotentna. Instalira Docker CE i Compose plugin, UFW, Fail2ban i unattended-upgrades te stvara:

- `/srv/zap/postgres`
- `/srv/zap/documents`
- `/srv/zap/backups`

UFW ostavlja otvoren samo SSH. Za Caddy kasnije otvorite 80 i 443. Cloudflare Tunnel te portove ne treba.

## 2. Tajne i pokretanje

```bash
cp deploy/ubuntu/.env.ubuntu.example .env
```

U `.env` upišite jake vrijednosti:

```bash
openssl rand -base64 24   # POSTGRES_PASSWORD
openssl rand -base64 32   # AUTH_SECRET
openssl rand -base64 24   # SETUP_TOKEN
```

Pokretanje samo aplikacije i baze (korisno za lokalnu provjeru prije javnog ulaza):

```bash
docker compose -f docker-compose.ubuntu.yml --env-file .env up -d --build
```

Provjera zdravlja iz containera:

```bash
docker compose -f docker-compose.ubuntu.yml exec app \
  node -e "fetch('http://127.0.0.1:3000/api/health').then(r=>r.json()).then(console.log)"
```

Očekivano: `{ status: "ok", db: "ok", storage: "local" }`.

Prvi put otvorite `/setup` i unesite `SETUP_TOKEN`.

## 3. Cloudflare Tunnel ili Caddy

Odaberite jedan javni ulaz.

### Cloudflare Tunnel (preporuka ako nema javne IP ili ne želite otvarati router)

1. U Cloudflare Zero Trust stvorite tunel i kopirajte token.
2. U `.env` postavite `CLOUDFLARE_TUNNEL_TOKEN`.
3. Javni hostname tunela usmjerite na `http://app:3000`.
4. Pokrenite:

```bash
docker compose -f docker-compose.ubuntu.yml --env-file .env --profile tunnel up -d --build
```

### Caddy (Let's Encrypt na vlastitoj domeni)

1. DNS A/AAAA zapis domene mora pokazivati na poslužitelj.
2. U `.env` postavite `ZAP_DOMAIN` i `CADDY_EMAIL`.
3. Otvorite portove:

```bash
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
```

4. Pokrenite:

```bash
docker compose -f docker-compose.ubuntu.yml --env-file .env --profile caddy up -d --build
```

Caddy automatski izdaje certifikat i šalje HSTS te sigurnosna zaglavlja.

## 4. Migracija sa Supabasea

1. Na postojećoj produkciji napravite dump baze:

```bash
pg_dump "$DIRECT_URL" -Fc -f zap-supabase.dump
```

2. Iz Supabase Storage preuzmite bucket `documents` (npr. rclone ili Supabase CLI) i kopirajte sadržaj u `/srv/zap/documents`. Putanje moraju ostati iste: `{companyId}/{documentId}/{fileName}`.

3. Na Ubuntu poslužitelju pokrenite stack, zatim vratite bazu:

```bash
docker compose -f docker-compose.ubuntu.yml --env-file .env up -d db
docker compose -f docker-compose.ubuntu.yml --env-file .env exec -T db \
  pg_restore -U zap -d zap --clean --if-exists --no-owner < zap-supabase.dump
docker compose -f docker-compose.ubuntu.yml --env-file .env up -d --build
```

4. Provjerite prijavu, preuzimanje dokumenta (uključujući OIB zaštitu za zaposlenike) i ZIP evidencije rada.

`prisma migrate deploy` se izvršava pri svakom startu containera, pa shema ostaje usklađena.

## 5. Backup i restore

Dnevni backup:

```bash
sudo bash deploy/ubuntu/backup.sh
```

Skripta radi `pg_dump` u custom formatu, tar direktorija dokumenata, opcionalno GPG šifriranje (`BACKUP_GPG_PASSPHRASE`), briše lokalne kopije starije od 30 dana i, ako je postavljen `BACKUP_RCLONE_REMOTE`, šalje arhivu off-site.

Primjer crona (02:15):

```cron
15 2 * * * root cd /opt/zap && /usr/bin/env bash deploy/ubuntu/backup.sh >> /var/log/zap-backup.log 2>&1
```

Restore:

```bash
sudo bash deploy/ubuntu/restore.sh /srv/zap/backups/zap-YYYYMMDD-HHMMSS.tar.gz
```

Za šifrirani backup postavite `BACKUP_GPG_PASSPHRASE` prije restorea. Nakon restorea provjerite `/api/health` i jedno preuzimanje dokumenta.

## 6. Što ostaje na Vercelu

Ako i dalje koristite Vercel + Supabase, ne postavljajte `STORAGE_DRIVER=local`. Zadani driver ostaje Supabase čim postoje `SUPABASE_URL` i `SUPABASE_SERVICE_ROLE_KEY`. `NEXT_STANDALONE=1` koristi samo Docker image; Vercel build se ne mijenja.
