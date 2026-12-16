import { z } from "zod";
import { SHIFT_CODES, WORK_LOG_STATUSES } from "./hours-calendar";

const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const timeSchema = z.union([clock, z.literal(""), z.null()]);

const fields = {
  startTime: timeSchema.optional(),
  endTime: timeSchema.optional(),
  breakMinutes: z.number().int().min(0).max(720).optional(),
  note: z.string().max(500).nullable().optional(),
  shiftCode: z.union([z.enum(SHIFT_CODES), z.literal(""), z.null()]).optional(),
  status: z.enum(WORK_LOG_STATUSES).optional(),
};

export const updateWorkLogSchema = z.object(fields);

export const createWorkLogSchema = z.object({
  userId: z.string().trim().min(1).max(64).regex(/^[a-z0-9]+$/i).optional(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  ...fields,
});

export const workLogIdSchema = z.string().trim().min(1).max(64).regex(/^[a-z0-9]+$/i);
