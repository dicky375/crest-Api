import type { NextFunction, Request, Response } from "express";
import { z } from "zod";
import * as service from "./reports.service.js";
import { Unauthorized } from "../../lib/errors.js";

const listingIdParamSchema = z.object({ id: z.string().min(1) });

const createReportSchema = z.object({
  reason: z.string().trim().min(10).max(500)
});

function requireUser(req: Request): { id: string; role: string } {
  if (!req.user) throw Unauthorized("Not authenticated");
  return req.user;
}

export async function create(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const user = requireUser(req);
    const { id } = listingIdParamSchema.parse(req.params);
    const input = createReportSchema.parse(req.body);
    const report = await service.createReport(user.id, id, input);
    res.status(201).json({ data: report });
  } catch (err) {
    next(err);
  }
}
