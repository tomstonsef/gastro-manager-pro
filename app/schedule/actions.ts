"use server";

import { redirect } from "next/navigation";
import type { ShiftKind } from "@prisma/client";
import { getCurrentUser } from "@/lib/auth";
import { OpsError, createShift, decideSwap, deleteShift, requestSwap } from "@/lib/ops";
import { combineDateAndTime } from "@/lib/ops-rules";

const kinds = new Set<ShiftKind>(["WORK", "DAY_OFF", "ANNUAL_LEAVE", "SICK", "UNPAID_LEAVE"]);

export async function createShiftAction(form: FormData) {
  const actor = await getCurrentUser();
  if (!actor) redirect("/login");
  const kind = String(form.get("kind") ?? "WORK") as ShiftKind;
  const startsAt = combineDateAndTime(String(form.get("date") ?? ""), String(form.get("start") ?? ""));
  const endsAt = combineDateAndTime(String(form.get("date") ?? ""), String(form.get("end") ?? ""));
  if (!kinds.has(kind) || !startsAt || !endsAt) return { error: "Provjerite datum i vrijeme smjene." };
  try {
    await createShift(actor, {
      locationId: String(form.get("locationId") ?? ""),
      userId: String(form.get("userId") ?? ""),
      startsAt,
      endsAt,
      kind,
      notes: String(form.get("notes") ?? ""),
    });
  } catch (error) {
    if (error instanceof OpsError) return { error: error.message };
    throw error;
  }
  redirect(`/schedule?week=${String(form.get("date") ?? "")}`);
}

export async function deleteShiftAction(form: FormData) {
  const actor = await getCurrentUser();
  if (!actor) redirect("/login");
  try {
    await deleteShift(actor, String(form.get("shiftId") ?? ""));
  } catch (error) {
    if (error instanceof OpsError) redirect(`/schedule?error=${encodeURIComponent(error.message)}`);
    throw error;
  }
  redirect("/schedule");
}

export async function requestSwapAction(form: FormData) {
  const actor = await getCurrentUser();
  if (!actor) redirect("/login");
  try {
    await requestSwap(actor, String(form.get("shiftId") ?? ""), String(form.get("targetUserId") ?? ""));
  } catch (error) {
    if (error instanceof OpsError) return { error: error.message };
    throw error;
  }
  redirect("/schedule");
}

export async function decideSwapAction(form: FormData) {
  const actor = await getCurrentUser();
  if (!actor) redirect("/login");
  try {
    await decideSwap(actor, String(form.get("swapId") ?? ""), form.get("accept") === "1");
  } catch (error) {
    if (error instanceof OpsError) redirect(`/schedule?error=${encodeURIComponent(error.message)}`);
    throw error;
  }
  redirect("/schedule");
}
