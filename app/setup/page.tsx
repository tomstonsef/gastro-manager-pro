import { StatusCard } from "@/components/StatusCard";
import { isAuthSecretError, isDatabaseUnavailable, logDatabaseError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { setupTokenStatus } from "@/lib/setup-token";
import SetupForm from "./SetupForm";

export const dynamic = "force-dynamic";

export default async function SetupPage() {
  if (setupTokenStatus() === "invalid") {
    return (
      <StatusCard
        eyebrow="KONFIGURACIJA"
        title="SETUP_TOKEN je prekratak."
        body="Ako je SETUP_TOKEN postavljen, mora imati najmanje 16 znakova. Dulji nasumični token zatvara obrazac dok ga ne unese vlasnik."
      />
    );
  }

  try {
    const users = await prisma.user.count();
    if (users > 0) {
      return (
        <StatusCard
          eyebrow="POČETNO POSTAVLJANJE"
          title="Postavljanje je zatvoreno."
          body="Tvrtka i prvi korisnik već postoje. Daljnji računi dodaju se iz sustava, a prijava ide osobnim PIN-om."
          href="/login"
          action="Idi na prijavu"
        />
      );
    }
  } catch (error) {
    if (isDatabaseUnavailable(error)) {
      logDatabaseError("setup", error);
      return (
        <StatusCard
          eyebrow="BAZA PODATAKA"
          title="Baza nije dostupna."
          body="Provjerite DATABASE_URL i je li pokrenuta migracija. Lozinka baze ne ide u repozitorij."
        />
      );
    }
    if (isAuthSecretError(error)) {
      return (
        <StatusCard
          eyebrow="KONFIGURACIJA"
          title="AUTH_SECRET nije ispravan."
          body="Tajna mora imati najmanje 32 nasumična znaka i ne smije biti primjer iz repozitorija."
        />
      );
    }
    throw error;
  }

  return <SetupForm requireToken={setupTokenStatus() === "on"} />;
}
