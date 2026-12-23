import type { NextFunction, Request, Response } from "express";
import * as locationsService from "./locations.service.js";

export async function areas(
  _req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const data = await locationsService.listAreas();
    res.json({ data });
  } catch (err) {
    next(err);
  }
}

export async function campuses(
  _req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const data = await locationsService.listCampuses();
    res.json({ data });
  } catch (err) {
    next(err);
  }
}

export async function amenities(
  _req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const data = await locationsService.listAmenities();
    res.json({ data });
  } catch (err) {
    next(err);
  }
}
