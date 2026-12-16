"use server";

import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { readEmployeeForm } from "@/lib/employee-input";
import { saveEmployee, StaffError } from "@/lib/staff";

export async function saveEmployeeAction(form: FormData) {
  const actor = await getCurrentUser();
  if (!actor) redirect("/login");
  const parsed = readEmployeeForm(form);
  if (!parsed.success) return { error: "Provjerite unesene podatke." };
  const userId = String(form.get("userId") ?? "").trim();
  let id = "";
  try {
    id = await saveEmployee(actor, userId || null, parsed.data);
  } catch (error) {
    if (error instanceof StaffError) return { error: error.message };
    throw error;
  }
  redirect(`/employees/${id}?saved=1`);
}
