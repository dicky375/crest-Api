import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import type { Role } from "@prisma/client";
import { env } from "../config/env.js";
import { prisma } from "../config/prisma.js";

interface AccessTokenPayload {
  sub: string;
  role: Role;
}

/**
 * Optional auth: if a valid Bearer token is present and the user exists
 * and is active, attach req.user. Otherwise silently continue as anonymous.
 * Never returns 401/403 — this is for endpoints where auth is optional.
 */
export async function optionalAuth(
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const header = req.headers.authorization;
    if (!header || !header.startsWith("Bearer ")) {
      return next();
    }
    const token = header.slice("Bearer ".length).trim();
    if (!token) return next();

    let payload: AccessTokenPayload;
    try {
      payload = jwt.verify(token, env.JWT_ACCESS_SECRET) as AccessTokenPayload;
    } catch {
      return next();
    }

    if (!payload.sub || !payload.role) return next();

    const user = await prisma.user.findUnique({
      where: { id: payload.sub },
      select: { id: true, role: true, isActive: true }
    });
    if (!user || !user.isActive) return next();

    req.user = { id: user.id, role: user.role };
    next();
  } catch (err) {
    next(err);
  }
}
