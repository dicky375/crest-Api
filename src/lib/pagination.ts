import { z } from "zod";

export const paginationSchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(50).default(20)
});

export type Pagination = z.infer<typeof paginationSchema>;

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export function buildMeta(p: Pagination, total: number): PaginationMeta {
  return {
    page: p.page,
    limit: p.limit,
    total,
    totalPages: Math.max(1, Math.ceil(total / p.limit))
  };
}

export function skipTake(p: Pagination): { skip: number; take: number } {
  return { skip: (p.page - 1) * p.limit, take: p.limit };
}
