import type { NextFunction, Request, Response } from "express";
import * as service from "./verification.service.js";
import { submitVerificationSchema } from "./verification.schema.js";
import { Unauthorized } from "../../lib/errors.js";

function requireUser(req: Request): { id: string; role: string } {
  if (!req.user) throw Unauthorized("Not authenticated");
  return req.user;
}

export async function submit(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const user = requireUser(req);
    const input = submitVerificationSchema.parse(req.body);
    const verification = await service.submitVerification(user.id, input);
    res.status(201).json({ data: verification });
  } catch (err) {
    next(err);
  }
}
