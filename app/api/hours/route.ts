import { parseApiRange, parseWorkLogFields, zagrebToday } from "@/lib/hours-calendar";
import { beginHoursWrite, hoursActor, hoursFailure, hoursJson, isCurrentUser } from "@/lib/hours-http";
import { createWorkLogSchema } from "@/lib/hours-schema";
import { loadHours, saveWorkLog } from "@/lib/hours";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const actor = await hoursActor();
  if (!isCurrentUser(actor)) return actor;
  try {
    const url = new URL(request.url);
    const range = parseApiRange(url.searchParams.get("from"), url.searchParams.get("to"), zagrebToday());
    if (!range.ok) return hoursJson({ error: range.error }, 400);
    return hoursJson(await loadHours(actor, range.from, range.to));
  } catch (error) {
    return hoursFailure(error);
  }
}

export async function POST(request: Request) {
  const actor = await beginHoursWrite(request);
  if (!isCurrentUser(actor)) return actor;
  try {
    const parsed = createWorkLogSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return hoursJson({ error: "Provjerite unesene podatke." }, 400);
    const fields = parseWorkLogFields(parsed.data);
    if (!fields.ok) return hoursJson({ error: fields.error }, 400);
    const saved = await saveWorkLog(actor, {
      userId: parsed.data.userId,
      date: parsed.data.date,
      fields: fields.value,
    });
    return hoursJson({ log: saved.log }, saved.created ? 201 : 200);
  } catch (error) {
    return hoursFailure(error);
  }
}
