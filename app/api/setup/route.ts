import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "@/lib/prisma";

const schema = z.object({
  companyName: z.string().trim().min(2).max(100),
  locationName: z.string().trim().min(2).max(100),
  ownerName: z.string().trim().min(2).max(100),
  email: z.string().trim().email().optional().or(z.literal("")),
  pin: z.string().regex(/^\d{6}$/, "PIN mora imati točno 6 znamenki.")
});

export async function POST(request: Request) {
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Provjerite unesene podatke." }, { status: 400 });
  try {
    const data = parsed.data;
    const result = await prisma.$transaction(async (tx) => {
      if (await tx.user.count() > 0) throw new Error("SETUP_CLOSED");
      const base = data.companyName.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
      const company = await tx.company.create({ data: { name: data.companyName, slug: base || "tvrtka" } });
      const location = await tx.location.create({ data: { companyId: company.id, name: data.locationName } });
      const user = await tx.user.create({
        data: {
          fullName: data.ownerName,
          email: data.email || null,
          pinHash: await bcrypt.hash(data.pin, 12),
          preferredLocale: "hr",
          memberships: { create: { companyId: company.id, locationId: location.id, role: "OWNER", status: "ACTIVE" } }
        }
      });
      return { companyId: company.id, locationId: location.id, userId: user.id };
    }, { isolationLevel: "Serializable" });
    return NextResponse.json({ success: true, ...result }, { status: 201 });
  } catch (error) {
    if (error instanceof Error && error.message === "SETUP_CLOSED") {
      return NextResponse.json({ error: "Početno postavljanje je već završeno." }, { status: 409 });
    }
    return NextResponse.json({ error: "Postavljanje nije uspjelo. Provjerite bazu i pokušajte ponovno." }, { status: 500 });
  }
}