import type { NextFunction, Request, Response } from "express";
import { Prisma } from "@prisma/client";
import { ZodError } from "zod";
import { AppError } from "../lib/errors.js";
import { logger } from "../lib/logger.js";

interface ErrorBody {
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}

export function notFoundHandler(_req: Request, res: Response): void {
  const body: ErrorBody = {
    error: { code: "NOT_FOUND", message: "Route not found" }
  };
  res.status(404).json(body);
}

export function errorHandler(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction
): void {
  if (err instanceof ZodError) {
    const body: ErrorBody = {
      error: {
        code: "VALIDATION_ERROR",
        message: "Invalid input",
        details: err.issues.map((i) => ({
          path: i.path.join("."),
          message: i.message
        }))
      }
    };
    res.status(400).json(body);
    return;
  }

  if (err instanceof AppError) {
    const body: ErrorBody = {
      error: {
        code: err.code,
        message: err.message,
        ...(err.details !== undefined ? { details: err.details } : {})
      }
    };
    res.status(err.httpStatus).json(body);
    return;
  }

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === "P2002") {
      const body: ErrorBody = {
        error: { code: "CONFLICT", message: "Resource already exists" }
      };
      res.status(409).json(body);
      return;
    }
    if (err.code === "P2025") {
      const body: ErrorBody = {
        error: { code: "NOT_FOUND", message: "Resource not found" }
      };
      res.status(404).json(body);
      return;
    }
  }

  logger.error(
    { err, requestId: req.id, method: req.method, url: req.originalUrl },
    "Unhandled error"
  );
  const body: ErrorBody = {
    error: { code: "INTERNAL_ERROR", message: "Something went wrong" }
  };
  res.status(500).json(body);
}