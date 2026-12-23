import { z } from "zod";

export const createInquirySchema = z.object({
  message: z.string().trim().min(10).max(1000),
  phone: z.string().trim().min(1).optional()
});
export type CreateInquiryInput = z.infer<typeof createInquirySchema>;

export const listingIdParamSchema = z.object({
  id: z.string().min(1)
});

export const inquiryIdParamSchema = z.object({
  id: z.string().min(1)
});

export const listMyInquiriesQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(50).default(20)
});
export type ListMyInquiriesQuery = z.infer<typeof listMyInquiriesQuerySchema>;

export const listLandlordInquiriesQuerySchema = z.object({
  status: z.enum(["NEW", "CONTACTED", "CLOSED"]).optional(),
  propertyId: z.string().min(1).optional(),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(50).default(20)
});
export type ListLandlordInquiriesQuery = z.infer<typeof listLandlordInquiriesQuerySchema>;

export const updateInquiryStatusSchema = z.object({
  status: z.enum(["NEW", "CONTACTED", "CLOSED"])
});
export type UpdateInquiryStatusInput = z.infer<typeof updateInquiryStatusSchema>;
