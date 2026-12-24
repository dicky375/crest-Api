import { Router } from "express";
import type { Request } from "express";
import * as controller from "./reports.controller.js";
import { authenticate } from "../../middleware/authenticate.js";
import { createRateLimit } from "../../middleware/rateLimit.js";

export const reportsRouter: Router = Router();

// 20 reports per hour per user (F4). Keyed by user id — authenticate runs
// before this, so req.user is always present.
const reportCreateLimiter = createRateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 20,
  keyGenerator: (req: Request): string => req.user?.id ?? req.ip ?? "unknown"
});

// Any authenticated user (TENANT, LANDLORD, or ADMIN) can report a listing.
reportsRouter.post(
  "/listings/:id/report",
  authenticate,
  reportCreateLimiter,
  controller.create
);
