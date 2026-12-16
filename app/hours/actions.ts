"use server";

import { redirect } from "next/navigation";
import type { TimeEntryKind } from "@prisma/client";
import { getCurrentUser } from "@/lib/auth";
import { addTimeEntry, clockIn, clockOut, OpsError } from "@/lib/ops";
import { combineDateAndTime } from "@/lib/ops-rules";

export async function clockAction(form: FormData) {
  const actor = await getCurrentUser();
  if (!actor) redirect("/login");
  try {
    if (form.get("mode") === "out") await clockOut(actor);
    else await clockIn(actor, String(form.get("locationId") ?? ""));
  } catch (error) {
    if (error instanceof OpsError) return { error: error.message };
    throw error;
  }
  redirect("/hours");
}

export async function addTimeAction(form: FormData) {
  const actor = await getCurrentUser();
  if (!actor) redirect("/login");
  const date = String(form.get("date") ?? "");
  const startedAt = combineDateAndTime(date, String(form.get("start") ?? ""));
  const endedAt = combineDateAndTime(date, String(form.get("end") ?? ""));
  const kind = String(form.get("kind") ?? "CLOCK") as TimeEntryKind;
  if (!startedAt || !endedAt || (kind !== "CLOCK" && kind !== "OVERTIME")) return { error: "Provjerite vrijeme." };
  try {
    await addTimeEntry(actor, {
      userId: String(form.get("userId") ?? ""),
      locationId: String(form.get("locationId") ?? ""),
      kind,
      startedAt,
      endedAt,
      note: String(form.get("note") ?? ""),
    });
  } catch (error) {
    if (error instanceof OpsError) return { error: error.message };
    throw error;
  }
  redirect("/hours");
}
