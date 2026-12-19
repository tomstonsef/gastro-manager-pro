const placeholder = "replace-with-a-long-random-secret-at-least-32-characters";
const devFallback = "development-only-secret-change-this-32";
const problems = [];
const warnings = [];

const secret = (process.env.AUTH_SECRET ?? "").trim();
if (secret.length < 32) {
  problems.push("AUTH_SECRET nije postavljen ili ima manje od 32 znaka.");
} else if (secret === placeholder || secret === devFallback) {
  problems.push("AUTH_SECRET je javni primjer. Generirajte novi: openssl rand -base64 32");
} else {
  console.log(`AUTH_SECRET: duljina ${secret.length} je u redu i nije poznati primjer.`);
}

function inspect(name, value, migration) {
  if (!value) {
    problems.push(`${name} nije postavljen.`);
    return;
  }
  let url;
  try {
    url = new URL(value);
  } catch {
    problems.push(`${name} nije ispravan URL. Posebne znakove u lozinci treba URL-enkodirati.`);
    return;
  }
  if (url.protocol !== "postgresql:" && url.protocol !== "postgres:") {
    problems.push(`${name} mora počinjati s postgresql://.`);
  }
  const port = url.port || "(default)";
  console.log(`${name}: host=${url.hostname} port=${port} user=${url.username || "(prazno)"} db=${url.pathname}`);
  if (url.password === "PASSWORD" || url.password === "") {
    problems.push(`${name} još ima praznu ili oglednu lozinku.`);
  }
  const localHost = url.hostname === "localhost" || url.hostname === "127.0.0.1" || url.hostname === "db";
  if (!localHost && !url.searchParams.get("sslmode")) warnings.push(`${name}: dodajte sslmode=require.`);
  if (url.port === "6543") {
    warnings.push(
      `${name}: port 6543 je transaction pooler. Faza 1 koristi interaktivnu transakciju pri setupu, zato DATABASE_URL treba session pooler na portu 5432.`,
    );
  }
  if (url.port === "5432" && url.searchParams.get("pgbouncer") === "true") {
    warnings.push(`${name}: maknite pgbouncer=true s porta 5432. Taj parametar je za transaction mode.`);
  }
  if (!localHost && !migration && url.port === "5432" && !url.searchParams.get("connection_limit")) {
    warnings.push(`${name}: za Vercel dodajte connection_limit=1.`);
  }
  if (url.hostname.includes("pooler.supabase.com") && !url.username.startsWith("postgres.")) {
    warnings.push(`${name}: korisnik poolera treba biti postgres.<project-ref>.`);
  }
}

inspect("DATABASE_URL", process.env.DATABASE_URL, false);
inspect("DIRECT_URL", process.env.DIRECT_URL, true);

const setup = (process.env.SETUP_TOKEN ?? "").trim();
if (!setup) {
  warnings.push("SETUP_TOKEN nije postavljen. Prvi posjet /setup može preuzeti tvrtku. Preporuka: openssl rand -base64 24");
} else if (setup.length < 16) {
  problems.push("SETUP_TOKEN ima manje od 16 znakova.");
} else {
  console.log(`SETUP_TOKEN: duljina ${setup.length} je u redu.`);
}

for (const warning of warnings) console.warn(`UPOZORENJE: ${warning}`);
for (const problem of problems) console.error(`GREŠKA: ${problem}`);
console.log(problems.length ? "Provjera okruženja nije prošla. Vrijednosti tajni nisu ispisane." : "Provjera okruženja je prošla. Vrijednosti tajni nisu ispisane.");
process.exit(problems.length ? 1 : 0);
