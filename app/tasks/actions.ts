"use server";

import { redirect } from "next/navigation";
import type { TaskStatus } from "@prisma/client";
import { getCurrentUser } from "@/lib/auth";
import { createTask, OpsError, setTaskStatus } from "@/lib/ops";
import { parseDateOnly } from "@/lib/employee-input";

export async function createTaskAction(form: FormData) {
  const actor = await getCurrentUser();
  if (!actor) redirect("/login");
  try {
    await createTask(actor, {
      title: String(form.get("title") ?? ""),
      details: String(form.get("details") ?? ""),
      locationId: String(form.get("locationId") ?? ""),
      assigneeId: String(form.get("assigneeId") ?? ""),
      dueOn: parseDateOnly(String(form.get("dueOn") ?? "")),
    });
  } catch (error) {
    if (error instanceof OpsError) return { error: error.message };
    throw error;
  }
  redirect("/tasks");
}

export async function taskStatusAction(form: FormData) {
  const actor = await getCurrentUser();
  if (!actor) redirect("/login");
  const status = String(form.get("status") ?? "DONE") as TaskStatus;
  if (status !== "OPEN" && status !== "DONE" && status !== "CANCELLED") redirect("/tasks?error=Status%20nije%20ispravan.");
  try {
    await setTaskStatus(actor, String(form.get("taskId") ?? ""), status);
  } catch (error) {
    if (error instanceof OpsError) redirect(`/tasks?error=${encodeURIComponent(error.message)}`);
    throw error;
  }
  redirect("/tasks");
}
