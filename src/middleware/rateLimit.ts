import rateLimit from "express-rate-limit";
import { env } from "../config/env.js";

export function createRateLimit(opts: { windowMs: number; limit: number }) {
  const limiter = rateLimit({
    windowMs: opts.windowMs,
    limit: opts.limit,
    standardHeaders: "draft-7",
    legacyHeaders: false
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