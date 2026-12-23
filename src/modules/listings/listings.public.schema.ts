import { z } from "zod";

export const searchQuerySchema = z.object({
  area: z.string().min(1).optional(),
  campus: z.string().min(1).optional(),
  type: z.enum(["HOUSE", "APARTMENT", "ROOM", "SELF_CONTAIN"]).optional(),
  minPrice: z.coerce.number().int().nonnegative().optional(),
  maxPrice: z.coerce.number().int().nonnegative().optional(),
  bedrooms: z.coerce.number().int().min(0).max(20).optional(),
  studentFriendly: z
    .enum(["true", "false"])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === "true")),
  rentPeriod: z.enum(["MONTHLY", "YEARLY"]).optional(),
  sort: z.enum(["newest", "price_asc", "price_desc"]).default("newest"),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(50).default(20)
});
export type SearchQuery = z.infer<typeof searchQuerySchema>;

export const listingIdParamSchema = z.object({
  id: z.string().min(1)
});
export type ListingIdParam = z.infer<typeof listingIdParamSchema>;
