export class AppError extends Error {
  readonly code: string;
  readonly httpStatus: number;
  readonly details?: unknown;

  constructor(code: string, message: string, httpStatus: number, details?: unknown) {
    super(message);
    this.name = "AppError";
    this.code = code;
    this.httpStatus = httpStatus;
    this.details = details;
  }
}

export const NotFound = (message = "Resource not found"): AppError =>
  new AppError("NOT_FOUND", message, 404);

export const ValidationError = (message: string, details?: unknown): AppError =>
  new AppError("VALIDATION_ERROR", message, 400, details);

export const Unauthorized = (message = "Unauthorized"): AppError =>
  new AppError("UNAUTHORIZED", message, 401);

export const Forbidden = (message = "Forbidden"): AppError =>
  new AppError("FORBIDDEN", message, 403);

export const Conflict = (message: string): AppError =>
  new AppError("CONFLICT", message, 409);