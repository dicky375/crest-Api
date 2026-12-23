import type { NextFunction, Request, Response } from "express";
import { z } from "zod";
import * as service from "./saved.service.js";
import { Unauthorized } from "../../lib/errors.js";

const listingIdParamSchema = z.object({ id: z.string().min(1) });

const listQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(50).default(20)
});

function requireUser(req: Request): { id: string; role: string } {
  if (!req.user) throw Unauthorized("Not authenticated");
  return req.user;
}

export async function save(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const user = requireUser(req);
    const { id } = listingIdParamSchema.parse(req.params);
    const item = await service.save(user.id, id);
    res.status(201).json({ data: item });
  } catch (err) {
    next(err);
  }
}

export async function unsave(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const user = requireUser(req);
    const { id } = listingIdParamSchema.parse(req.params);
    await service.unsave(user.id, id);
    res.status(204).end();
  } catch (err) {
    next(err);
  }
}

export async function list(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const user = requireUser(req);
    const query = listQuerySchema.parse(req.query);
    const result = await service.listSaved(user.id, query);
    res.json({ data: result.items, meta: result.meta });
  } catch (err) {
    next(err);
  }
}
