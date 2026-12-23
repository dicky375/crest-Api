import express, { type Express } from "express";
import helmet from "helmet";
import cors from "cors";
import rateLimit from "express-rate-limit";
import * as pinoHttpNs from "pino-http";
import type { Options, HttpLogger } from "pino-http";
import { createRequire } from "node:module";
import { randomUUID } from "node:crypto";
import { corsOrigins, env } from "./config/env.js";
import { logger } from "./lib/logger.js";
import { errorHandler, notFoundHandler } from "./middleware/errorHandler.js";
import { healthRouter } from "./routes/health.routes.js";
import { authRouter } from "./modules/auth/auth.routes.js";
import { locationsRouter } from "./modules/locations/locations.routes.js";
import { landlordListingsRouter } from "./modules/listings/listings.routes.js";
import { listingsPublicRouter } from "./modules/listings/listings.public.routes.js";
import { inquiriesRouter } from "./modules/inquiries/inquiries.routes.js";
import { savedRouter } from "./modules/saved/saved.routes.js";
import { reportsRouter } from "./modules/reports/reports.routes.js";
import { adminRouter } from "./modules/admin/admin.routes.js";
import { verificationRouter } from "./modules/verification/verification.routes.js";

// pino-http is a CJS module with `export =`. Under "type": "module" +
// NodeNext, `import * as ns` gives the namespace, not the function; the
// callable is the raw module.exports. createRequire gets it directly,
// no interop. Fallback to the namespace's .default if require returns a
// wrapper on some Node version.
const require = createRequire(import.meta.url);
const pinoHttp =
  (require("pino-http") as (opts?: Options) => HttpLogger) ??
  (pinoHttpNs as unknown as { default: (opts?: Options) => HttpLogger }).default;

export function buildApp(): Express {
  const app = express();

  app.disable("x-powered-by");
  app.use(helmet());

  app.use(
    pinoHttp({
      logger,
      genReqId: (req, res) => {
        const existing = req.headers["x-request-id"];
        const id = typeof existing === "string" && existing.length > 0 ? existing : randomUUID();
        res.setHeader("x-request-id", id);
        return id;
      }
    })
  );

  app.use(
    cors({
      origin: (origin, cb) => {
        if (!origin) return cb(null, true);
        if (corsOrigins.includes(origin)) return cb(null, true);
        return cb(null, false);
      },
      credentials: true
    })
  );

  // NOTE: webhook route (Phase 7) must be mounted here, before the JSON parser.
  app.use(express.json({ limit: "1mb" }));

  const globalLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 300,
    standardHeaders: "draft-7",
    legacyHeaders: false
  });
  if (env.NODE_ENV !== "test") {
    app.use(globalLimiter);
  }

  app.use(healthRouter);
  app.use("/auth", authRouter);
  app.use(locationsRouter);
  app.use("/landlord/listings", landlordListingsRouter);
  app.use("/listings", listingsPublicRouter);
  app.use(inquiriesRouter);
  app.use(savedRouter);
  app.use(reportsRouter);
  app.use("/admin", adminRouter);
  app.use("/landlord", verificationRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
