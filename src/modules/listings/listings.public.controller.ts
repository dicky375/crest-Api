import type { NextFunction, Request, Response } from "express";
import * as service from "./listings.public.service.js";
import { listingIdParamSchema, searchQuerySchema } from "./listings.public.schema.js";

export async function search(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const query = searchQuerySchema.parse(req.query);
    const result = await service.searchListings(query);
    res.json({ data: result.items, meta: result.meta });
  } catch (err) {
    next(err);
  }
}

export async function getOne(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { id } = listingIdParamSchema.parse(req.params);
    const viewer = req.user ? { id: req.user.id } : null;
    const listing = await service.getListingById(id, viewer);
    res.json({ data: listing });
  } catch (err) {
    next(err);
  }
}
