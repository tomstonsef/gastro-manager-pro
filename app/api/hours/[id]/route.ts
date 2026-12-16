import { parseWorkLogFields } from "@/lib/hours-calendar";
import { beginHoursWrite, hoursFailure, hoursJson, isCurrentUser } from "@/lib/hours-http";
import { updateWorkLogSchema, workLogIdSchema } from "@/lib/hours-schema";
import { deleteWorkLog, saveWorkLog } from "@/lib/hours";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const actor = await beginHoursWrite(request);
  if (!isCurrentUser(actor)) return actor;
  const id = await readId(context.params);
  if (id instanceof Response) return id;
  try {
    const parsed = updateWorkLogSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return hoursJson({ error: "Provjerite unesene podatke." }, 400);
    const fields = parseWorkLogFields(parsed.data);
    if (!fields.ok) return hoursJson({ error: fields.error }, 400);
    const saved = await saveWorkLog(actor, { id, fields: fields.value });
    return hoursJson({ log: saved.log });
  } catch (error) {
    return hoursFailure(error);
  }
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  const actor = await beginHoursWrite(request);
  if (!isCurrentUser(actor)) return actor;
  const id = await readId(context.params);
  if (id instanceof Response) return id;
  try {
    await deleteWorkLog(actor, id);
    return hoursJson({ ok: true });
  } catch (error) {
    return hoursFailure(error);
  }
}

async function readId(params: Promise<{ id: string }>) {
  const { id } = await params;
  const parsed = workLogIdSchema.safeParse(id);
  if (!parsed.success) return hoursJson({ error: "Evidencija nije pronađena." }, 404);
  return parsed.data;
}
