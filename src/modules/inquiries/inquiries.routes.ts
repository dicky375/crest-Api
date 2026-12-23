import { Router } from "express";
import type { Request } from "express";
import * as controller from "./inquiries.controller.js";
import { authenticate } from "../../middleware/authenticate.js";
import { requireRole } from "../../middleware/requireRole.js";
import { createRateLimit } from "../../middleware/rateLimit.js";

export const inquiriesRouter: Router = Router();

// 20 inquiries per hour per user on create. Keyed by user id (falls back to
// IP if req.user is somehow missing, but authenticate runs before this).
const inquiryCreateLimiter = createRateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 20,
  keyGenerator: (req: Request): string => req.user?.id ?? req.ip ?? "unknown"
});

// POST /listings/:id/inquiries — TENANT only
inquiriesRouter.post(
  "/listings/:id/inquiries",
  authenticate,
  requireRole("TENANT"),
  inquiryCreateLimiter,
  controller.create
);

// GET /me/inquiries — TENANT only (their sent inquiries)
inquiriesRouter.get(
  "/me/inquiries",
  authenticate,
  requireRole("TENANT"),
  controller.listMine
);

// GET /landlord/inquiries — LANDLORD only (on their listings)
inquiriesRouter.get(
  "/landlord/inquiries",
  authenticate,
  requireRole("LANDLORD"),
  controller.listLandlord
);

// PATCH /landlord/inquiries/:id — LANDLORD only, own listings
inquiriesRouter.patch(
  "/landlord/inquiries/:id",
  authenticate,
  requireRole("LANDLORD"),
  controller.updateStatus
);
