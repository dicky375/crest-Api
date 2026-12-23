import { z } from "zod";

const baseFields = {
  title: z.string().trim().min(5).max(120),
  description: z.string().trim().min(20).max(5000),
  type: z.enum(["HOUSE", "APARTMENT", "ROOM", "SELF_CONTAIN"]),
  price: z.number().int().positive(),
  rentPeriod: z.enum(["MONTHLY", "YEARLY"]),
  areaId: z.string().min(1),
  address: z.string().trim().min(1).max(500),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
  bedrooms: z.number().int().min(0).max(20),
  bathrooms: z.number().int().min(0).max(20),
  studentFriendly: z.boolean(),
  nearestCampusId: z.string().min(1).optional(),
  negotiable: z.boolean(),
  flexibleMoveIn: z.boolean(),
  amenityIds: z.array(z.string().min(1)).max(50)
};

export const createListingSchema = z.object(baseFields).strict();
export type CreateListingInput = z.infer<typeof createListingSchema>;

export const updateListingSchema = z
  .object({
    ...baseFields,
    title: baseFields.title.optional(),
    description: baseFields.description.optional(),
    type: baseFields.type.optional(),
    price: baseFields.price.optional(),
    rentPeriod: baseFields.rentPeriod.optional(),
    areaId: baseFields.areaId.optional(),
    address: baseFields.address.optional(),
    bedrooms: baseFields.bedrooms.optional(),
    bathrooms: baseFields.bathrooms.optional(),
    studentFriendly: baseFields.studentFriendly.optional(),
    nearestCampusId: baseFields.nearestCampusId,
    negotiable: baseFields.negotiable.optional(),
    flexibleMoveIn: baseFields.flexibleMoveIn.optional(),
    amenityIds: baseFields.amenityIds.optional()
  })
  .strict();
export type UpdateListingInput = z.infer<typeof updateListingSchema>;

export const listMineQuerySchema = z.object({
  status: z
    .enum(["DRAFT", "PENDING_REVIEW", "PUBLISHED", "RENTED", "REJECTED", "EXPIRED"])
    .optional(),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(50).default(20)
});
export type ListMineQuery = z.infer<typeof listMineQuerySchema>;

export const listingIdParamSchema = z.object({
  id: z.string().min(1)
});
