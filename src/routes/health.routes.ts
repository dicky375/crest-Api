import { Router, type Request, type Response, type NextFunction } from "express";
import { prisma } from "../config/prisma.js";

export const healthRouter: Router = Router();

healthRouter.get("/health", async (_req: Request, res: Response, next: NextFunction) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({ data: { status: "ok" } });
  } catch (err) {
    next(err);
  }
});