import { z } from "zod";

export const pinSchema = z.object({
  identifier: z.string().trim().min(1).max(120),
  companyId: z.string().trim().min(1).max(64).regex(/^[a-z0-9]+$/i),
  pin: z.string().max(6).regex(/^\d{4,6}$/),
});

export const setupSchema = z.object({
  companyName: z.string().trim().min(2).max(100),
  locationName: z.string().trim().min(2).max(100),
  ownerName: z.string().trim().min(2).max(100),
  email: z.union([z.literal(""), z.string().trim().email()]),
  pin: z.string().max(6).regex(/^\d{4,6}$/),
  setupToken: z.string().max(200).optional(),
});

export type PinInput = z.infer<typeof pinSchema>;
export type SetupInput = z.infer<typeof setupSchema>;
