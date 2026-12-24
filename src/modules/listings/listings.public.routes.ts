import { Router } from "express";
import type { Request } from "express";
import * as controller from "./listings.public.controller.js";
import { optionalAuth } from "../../middleware/optionalAuth.js";
import { createRateLimit } from "../../middleware/rateLimit.js";

export const listingsPublicRouter: Router = Router();

// Per-IP limiter on the public listing endpoints (F6): 60 requests per minute
// per IP. Slows bulk scraping without blocking normal browsing (the frontend
// paginates at 20 per page; a real user doesn't exceed ~10 requests/minute).
// The global 300/15min limiter still applies on top.
const publicListingsLimiter = createRateLimit({
  windowMs: 60_000,
  limit: 60,
  keyGenerator: (req: Request): string => req.ip ?? "unknown"
});

listingsPublicRouter.get("/", publicListingsLimiter, controller.search);
listingsPublicRouter.get("/:id", publicListingsLimiter, optionalAuth, controller.getOne);
