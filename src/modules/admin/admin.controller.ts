import type { NextFunction, Request, Response } from "express";
import * as service from "./admin.service.js";
import {
  listListingsQueueSchema,
  listingIdParamSchema,
  rejectListingSchema,
  listVerificationsSchema,
  verificationIdParamSchema,
  rejectVerificationSchema,
  listReportsSchema,
  reportIdParamSchema,
  updateReportStatusSchema,
  userIdParamSchema,
  setUserActiveSchema
} from "./admin.schema.js";
import { Unauthorized } from "../../lib/errors.js";

function requireAdmin(req: Request): { id: string; role: string } {
  if (!req.user) throw Unauthorized("Not authenticated");
  return req.user;
}

// ---- Listings -----------------------------------------------------------

export async function listListings(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    requireAdmin(req);
    const query = listListingsQueueSchema.parse(req.query);
    const result = await service.listListingsQueue(query);
    res.json({ data: result.items, meta: result.meta });
  } catch (err) {
    next(err);
  }
}

export async function approveListing(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    requireAdmin(req);
    const { id } = listingIdParamSchema.parse(req.params);
    const listing = await service.approveListing(id);
    res.json({ data: listing });
  } catch (err) {
    next(err);
  }
}

export async function rejectListing(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    requireAdmin(req);
    const { id } = listingIdParamSchema.parse(req.params);
    const input = rejectListingSchema.parse(req.body);
    const listing = await service.rejectListing(id, input);
    res.json({ data: listing });
  } catch (err) {
    next(err);
  }
}

// ---- Verifications ------------------------------------------------------

export async function listVerifications(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    requireAdmin(req);
    const query = listVerificationsSchema.parse(req.query);
    const result = await service.listVerifications(query);
    res.json({ data: result.items, meta: result.meta });
  } catch (err) {
    next(err);
  }
}

export async function approveVerification(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const admin = requireAdmin(req);
    const { id } = verificationIdParamSchema.parse(req.params);
    const verification = await service.approveVerification(admin.id, id);
    res.json({ data: verification });
  } catch (err) {
    next(err);
  }
}

export async function rejectVerification(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const admin = requireAdmin(req);
    const { id } = verificationIdParamSchema.parse(req.params);
    const input = rejectVerificationSchema.parse(req.body);
    const verification = await service.rejectVerification(admin.id, id, input);
    res.json({ data: verification });
  } catch (err) {
    next(err);
  }
}

// ---- Reports ------------------------------------------------------------

export async function listReports(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    requireAdmin(req);
    const query = listReportsSchema.parse(req.query);
    const result = await service.listReports(query);
    res.json({ data: result.items, meta: result.meta });
  } catch (err) {
    next(err);
  }
}

export async function updateReportStatus(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    requireAdmin(req);
    const { id } = reportIdParamSchema.parse(req.params);
    const input = updateReportStatusSchema.parse(req.body);
    const report = await service.updateReportStatus(id, input);
    res.json({ data: report });
  } catch (err) {
    next(err);
  }
}

// ---- Users --------------------------------------------------------------

export async function setUserActive(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const admin = requireAdmin(req);
    const { id } = userIdParamSchema.parse(req.params);
    const input = setUserActiveSchema.parse(req.body);
    const user = await service.setUserActive(admin.id, id, input);
    res.json({ data: user });
  } catch (err) {
    next(err);
  }
}
