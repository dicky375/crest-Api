import type { NextFunction, Request, Response } from "express";
import * as service from "./inquiries.service.js";
import {
  createInquirySchema,
  inquiryIdParamSchema,
  listingIdParamSchema,
  listLandlordInquiriesQuerySchema,
  listMyInquiriesQuerySchema,
  updateInquiryStatusSchema
} from "./inquiries.schema.js";
import { Unauthorized } from "../../lib/errors.js";

function requireUser(req: Request): { id: string; role: string } {
  if (!req.user) throw Unauthorized("Not authenticated");
  return req.user;
}

export async function create(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const user = requireUser(req);
    const { id } = listingIdParamSchema.parse(req.params);
    const input = createInquirySchema.parse(req.body);
    const inquiry = await service.createInquiry(user.id, id, input);
    res.status(201).json({ data: inquiry });
  } catch (err) {
    next(err);
  }
}

export async function listMine(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const user = requireUser(req);
    const query = listMyInquiriesQuerySchema.parse(req.query);
    const result = await service.listMyInquiries(user.id, query);
    res.json({ data: result.items, meta: result.meta });
  } catch (err) {
    next(err);
  }
}

export async function listLandlord(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const user = requireUser(req);
    const query = listLandlordInquiriesQuerySchema.parse(req.query);
    const result = await service.listLandlordInquiries(user.id, query);
    res.json({ data: result.items, meta: result.meta });
  } catch (err) {
    next(err);
  }
}

export async function updateStatus(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const user = requireUser(req);
    const { id } = inquiryIdParamSchema.parse(req.params);
    const input = updateInquiryStatusSchema.parse(req.body);
    const inquiry = await service.updateInquiryStatus(user.id, id, input);
    res.json({ data: inquiry });
  } catch (err) {
    next(err);
  }
}
