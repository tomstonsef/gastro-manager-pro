"use server";

import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { saveLocation, StaffError } from "@/lib/staff";

export async function saveLocationAction(form: FormData) {
  const actor = await getCurrentUser();
  if (!actor) redirect("/login");
  const id = String(form.get("id") ?? "").trim();
  try {
    await saveLocation(actor, {
      id: id || undefined,
      name: String(form.get("name") ?? ""),
      address: String(form.get("address") ?? ""),
      isActive: form.get("isActive") === "on" || !id,
      logoKey: String(form.get("logoKey") ?? ""),
      accentColor: String(form.get("accentColor") ?? ""),
    });
  } catch (error) {
    if (error instanceof StaffError) return { error: error.message };
    throw error;
  }
  redirect("/locations?saved=1");
}
