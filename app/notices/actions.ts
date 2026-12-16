"use server";

import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { createNotice, OpsError } from "@/lib/ops";

export async function createNoticeAction(form: FormData) {
  const actor = await getCurrentUser();
  if (!actor) redirect("/login");
  try {
    await createNotice(actor, {
      title: String(form.get("title") ?? ""),
      body: String(form.get("body") ?? ""),
      locationId: String(form.get("locationId") ?? ""),
    });
  } catch (error) {
    if (error instanceof OpsError) return { error: error.message };
    throw error;
  }
  redirect("/notices");
}
