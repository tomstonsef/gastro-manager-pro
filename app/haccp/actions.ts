"use server";

import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import {
  deleteDelivery,
  deleteEquipment,
  deleteTempLog,
  HaccpError,
  saveChecklistRun,
  saveChecklistTemplate,
  saveDelivery,
  saveEquipment,
  saveTempLogs,
} from "@/lib/haccp";
import { HACCP_EQUIPMENT_PRESETS } from "@/lib/haccp-rules";

function fail(path: string, error: unknown): never {
  if (error instanceof HaccpError) redirect(`${path}?error=${encodeURIComponent(error.message)}`);
  throw error;
}

export async function saveEquipmentAction(form: FormData) {
  const actor = await getCurrentUser();
  if (!actor) redirect("/login");
  const locationId = String(form.get("locationId") ?? "");
  try {
    await saveEquipment(actor, {
      id: String(form.get("id") ?? "") || undefined,
      locationId,
      name: String(form.get("name") ?? ""),
      category: String(form.get("category") ?? ""),
      minTempC: String(form.get("minTempC") ?? ""),
      maxTempC: String(form.get("maxTempC") ?? ""),
      isActive: form.get("isActive") === "1" || form.get("isActive") === "on",
    });
  } catch (error) {
    fail(`/haccp?locationId=${encodeURIComponent(locationId)}&tab=uredaji`, error);
  }
  redirect(`/haccp?locationId=${encodeURIComponent(locationId)}&tab=uredaji&saved=1`);
}

export async function addPresetAction(form: FormData) {
  const actor = await getCurrentUser();
  if (!actor) redirect("/login");
  const locationId = String(form.get("locationId") ?? "");
  const preset = HACCP_EQUIPMENT_PRESETS.find((row) => row.key === String(form.get("preset") ?? ""));
  try {
    if (!preset) throw new HaccpError("Predložak uređaja nije pronađen.");
    await saveEquipment(actor, {
      locationId,
      name: preset.name,
      category: preset.category,
      minTempC: preset.minTempC,
      maxTempC: preset.maxTempC,
      isActive: true,
    });
  } catch (error) {
    fail(`/haccp?locationId=${encodeURIComponent(locationId)}&tab=uredaji`, error);
  }
  redirect(`/haccp?locationId=${encodeURIComponent(locationId)}&tab=uredaji&saved=1`);
}

export async function deleteEquipmentAction(form: FormData) {
  const actor = await getCurrentUser();
  if (!actor) redirect("/login");
  const locationId = String(form.get("locationId") ?? "");
  try {
    await deleteEquipment(actor, String(form.get("id") ?? ""));
  } catch (error) {
    fail(`/haccp?locationId=${encodeURIComponent(locationId)}&tab=uredaji`, error);
  }
  redirect(`/haccp?locationId=${encodeURIComponent(locationId)}&tab=uredaji`);
}

export async function saveTempsAction(form: FormData) {
  const actor = await getCurrentUser();
  if (!actor) redirect("/login");
  const locationId = String(form.get("locationId") ?? "");
  const logDate = String(form.get("logDate") ?? "");
  const slot = String(form.get("slot") ?? "");
  const ids = form.getAll("equipmentId").map(String);
  try {
    await saveTempLogs(actor, {
      locationId,
      logDate,
      slot,
      readings: ids.map((equipmentId) => ({
        equipmentId,
        temperatureC: String(form.get(`temp-${equipmentId}`) ?? ""),
        correctiveAction: String(form.get(`corrective-${equipmentId}`) ?? ""),
      })).filter((row) => String(row.temperatureC).trim() !== ""),
    });
  } catch (error) {
    fail(`/haccp?locationId=${encodeURIComponent(locationId)}&tab=temperature&date=${encodeURIComponent(logDate)}&slot=${encodeURIComponent(slot)}`, error);
  }
  redirect(`/haccp?locationId=${encodeURIComponent(locationId)}&tab=temperature&date=${encodeURIComponent(logDate)}&slot=${encodeURIComponent(slot)}&saved=1`);
}

export async function deleteTempAction(form: FormData) {
  const actor = await getCurrentUser();
  if (!actor) redirect("/login");
  const locationId = String(form.get("locationId") ?? "");
  try {
    await deleteTempLog(actor, String(form.get("id") ?? ""));
  } catch (error) {
    fail(`/haccp?locationId=${encodeURIComponent(locationId)}&tab=temperature`, error);
  }
  redirect(`/haccp?locationId=${encodeURIComponent(locationId)}&tab=temperature`);
}

export async function saveDeliveryAction(form: FormData) {
  const actor = await getCurrentUser();
  if (!actor) redirect("/login");
  const locationId = String(form.get("locationId") ?? "");
  try {
    await saveDelivery(actor, {
      locationId,
      supplierName: String(form.get("supplierName") ?? ""),
      foodCategory: String(form.get("foodCategory") ?? ""),
      receivedTempC: String(form.get("receivedTempC") ?? ""),
      packagingOk: form.get("packagingOk") === "1",
      vehicleHygieneOk: form.get("vehicleHygieneOk") === "1",
      expiryChecked: form.get("expiryChecked") === "1",
      decision: String(form.get("decision") ?? ""),
      correctiveAction: String(form.get("correctiveAction") ?? ""),
    });
  } catch (error) {
    fail(`/haccp?locationId=${encodeURIComponent(locationId)}&tab=prijem`, error);
  }
  redirect(`/haccp?locationId=${encodeURIComponent(locationId)}&tab=prijem&saved=1`);
}

export async function deleteDeliveryAction(form: FormData) {
  const actor = await getCurrentUser();
  if (!actor) redirect("/login");
  const locationId = String(form.get("locationId") ?? "");
  try {
    await deleteDelivery(actor, String(form.get("id") ?? ""));
  } catch (error) {
    fail(`/haccp?locationId=${encodeURIComponent(locationId)}&tab=prijem`, error);
  }
  redirect(`/haccp?locationId=${encodeURIComponent(locationId)}&tab=prijem`);
}

export async function saveChecklistTemplateAction(form: FormData) {
  const actor = await getCurrentUser();
  if (!actor) redirect("/login");
  const locationId = String(form.get("locationId") ?? "");
  try {
    await saveChecklistTemplate(actor, {
      locationId,
      kind: String(form.get("kind") ?? ""),
      title: String(form.get("title") ?? ""),
      items: String(form.get("items") ?? "").split("\n"),
    });
  } catch (error) {
    fail(`/haccp?locationId=${encodeURIComponent(locationId)}&tab=liste`, error);
  }
  redirect(`/haccp?locationId=${encodeURIComponent(locationId)}&tab=liste&saved=1`);
}

export async function saveChecklistRunAction(form: FormData) {
  const actor = await getCurrentUser();
  if (!actor) redirect("/login");
  const locationId = String(form.get("locationId") ?? "");
  const kind = String(form.get("kind") ?? "");
  const dateIso = String(form.get("dateIso") ?? "");
  const labels = form.getAll("itemLabel").map(String);
  const ids = form.getAll("itemId").map(String);
  try {
    await saveChecklistRun(actor, {
      locationId,
      kind,
      dateIso,
      notes: String(form.get("notes") ?? ""),
      items: labels.map((label, index) => ({
        itemId: ids[index],
        label,
        checked: form.get(`checked-${index}`) === "1",
        note: String(form.get(`note-${index}`) ?? ""),
      })),
    });
  } catch (error) {
    fail(`/haccp?locationId=${encodeURIComponent(locationId)}&tab=liste&kind=${encodeURIComponent(kind)}&date=${encodeURIComponent(dateIso)}`, error);
  }
  redirect(`/haccp?locationId=${encodeURIComponent(locationId)}&tab=liste&kind=${encodeURIComponent(kind)}&date=${encodeURIComponent(dateIso)}&saved=1`);
}
