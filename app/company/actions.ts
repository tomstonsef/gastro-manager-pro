"use server";

import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { saveCompanyName, StaffError } from "@/lib/staff";

export async function saveCompanyAction(form: FormData) {
  const actor = await getCurrentUser();
  if (!actor) redirect("/login");
  try {
    await saveCompanyName(actor, String(form.get("name") ?? ""));
  } catch (error) {
    if (error instanceof StaffError) return { error: error.message };
    throw error;
  }
  redirect("/company?saved=1");
}
