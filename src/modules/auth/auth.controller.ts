import type { NextFunction, Request, Response } from "express";
import {
  loginSchema,
  logoutSchema,
  refreshSchema,
  registerSchema
} from "./auth.schema.js";
import * as authService from "./auth.service.js";
import { Unauthorized } from "../../lib/errors.js";

export async function register(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const input = registerSchema.parse(req.body);
    const result = await authService.register(input);
    res.status(201).json({ data: result });
  } catch (err) {
    next(err);
  }
}

export async function login(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const input = loginSchema.parse(req.body);
    const result = await authService.login(input);
    res.json({ data: result });
  } catch (err) {
    next(err);
  }
}

export async function refresh(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const input = refreshSchema.parse(req.body);
    const tokens = await authService.refresh(input.refreshToken);
    res.json({ data: tokens });
  } catch (err) {
    next(err);
  }
}

export async function logout(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const input = logoutSchema.parse(req.body);
    await authService.logout(input.refreshToken);
    res.status(204).end();
  } catch (err) {
    next(err);
  }
}

export async function me(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.user) return next(Unauthorized("Not authenticated"));
    const user = await authService.getMe(req.user.id);
    res.json({ data: user });
  } catch (err) {
    next(err);
  }
}