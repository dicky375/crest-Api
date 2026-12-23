import { z } from "zod";

export const listListingsQueueSchema = z.object({
  status: z
    .enum(["DRAFT", "PENDING_REVIEW", "PUBLISHED", "RENTED", "REJECTED", "EXPIRED"])
    .default("PENDING_REVIEW"),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(50).default(20)
});
export type ListListingsQueueQuery = z.infer<typeof listListingsQueueSchema>;

export const listingIdParamSchema = z.object({ id: z.string().min(1) });

export const rejectListingSchema = z.object({
  reason: z.string().trim().min(1).max(500)
});
export type RejectListingInput = z.infer<typeof rejectListingSchema>;

export const listVerificationsSchema = z.object({
  status: z.enum(["PENDING", "APPROVED", "REJECTED"]).default("PENDING"),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(50).default(20)
});
export type ListVerificationsQuery = z.infer<typeof listVerificationsSchema>;

export const verificationIdParamSchema = z.object({ id: z.string().min(1) });

export const rejectVerificationSchema = z.object({
  note: z.string().trim().min(1).max(500)
});
export type RejectVerificationInput = z.infer<typeof rejectVerificationSchema>;

export const listReportsSchema = z.object({
  status: z.enum(["OPEN", "RESOLVED", "DISMISSED"]).default("OPEN"),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(50).default(20)
});
export type ListReportsQuery = z.infer<typeof listReportsSchema>;

export const reportIdParamSchema = z.object({ id: z.string().min(1) });

export const updateReportStatusSchema = z.object({
  status: z.enum(["RESOLVED", "DISMISSED"])
});
export type UpdateReportStatusInput = z.infer<typeof updateReportStatusSchema>;

export const userIdParamSchema = z.object({ id: z.string().min(1) });

export const setUserActiveSchema = z.object({
  isActive: z.boolean()
});
export type SetUserActiveInput = z.infer<typeof setUserActiveSchema>;
