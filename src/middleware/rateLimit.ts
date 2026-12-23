import rateLimit from "express-rate-limit";
import type { Request } from "express";
import { env } from "../config/env.js";

interface Options {
  windowMs: number;
  limit: number;
  keyGenerator?: (req: Request) => string;
}

export function createRateLimit(opts: Options) {
  const limiter = rateLimit({
    windowMs: opts.windowMs,
    limit: opts.limit,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    ...(opts.keyGenerator ? { keyGenerator: opts.keyGenerator } : {})
  });

  return (
    req: Parameters<typeof limiter>[0],
    res: Parameters<typeof limiter>[1],
    next: Parameters<typeof limiter>[2]
  ): void => {
    if (env.NODE_ENV === "test") return next();
    return limiter(req, res, next);
  };
}
