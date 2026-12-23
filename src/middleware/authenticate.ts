import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import type { Role } from "@prisma/client";
import { env } from "../config/env.js";
import { Forbidden, Unauthorized } from "../lib/errors.js";
import { prisma } from "../config/prisma.js";

interface AccessTokenPayload {
  sub: string;
  role: Role;
}

declare module "express-serve-static-core" {
  interface Request {
    user?: { id: string; role: Role };
  }
}

export async function authenticate(
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const header = req.headers.authorization;
    if (!header || !header.startsWith("Bearer ")) {
      return next(Unauthorized("Missing access token"));
    }
    const token = header.slice("Bearer ".length).trim();
    if (!token) return next(Unauthorized("Missing access token"));

    let payload: AccessTokenPayload;
    try {
      payload = jwt.verify(token, env.JWT_ACCESS_SECRET) as AccessTokenPayload;
    } catch {
      return next(Unauthorized("Invalid or expired access token"));
    }

    if (!payload.sub || !payload.role) {
      return next(Unauthorized("Invalid access token"));
    }

    const user = await prisma.user.findUnique({
      where: { id: payload.sub },
      select: { id: true, role: true, isActive: true }
    });
    if (!user) return next(Unauthorized("Account no longer exists"));
    if (!user.isActive) return next(Forbidden("Account is deactivated"));

    req.user = { id: user.id, role: user.role };
    next();
  } catch (err) {
    next(err);
  }
}