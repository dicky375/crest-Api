import type { NextFunction, Request, Response } from "express";
import type { Role } from "@prisma/client";
import { Forbidden, Unauthorized } from "../lib/errors.js";

export function requireRole(...roles: Role[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) return next(Unauthorized("Not authenticated"));
    if (!roles.includes(req.user.role)) {
      return next(Forbidden("Insufficient role"));
    }
    next();
  };
}