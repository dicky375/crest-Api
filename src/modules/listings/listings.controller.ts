import type { NextFunction, Request, Response } from "express";
import { z } from "zod";
import * as listingsService from "./listings.service.js";
import {
  createListingSchema,
  listingIdParamSchema,
  listMineQuerySchema,
  updateListingSchema
} from "./listings.schema.js";
import { Unauthorized, ValidationError } from "../../lib/errors.js";
import { signUpload, destroyImage } from "../../lib/cloudinary.js";

function requireUser(req: Request): { id: string; role: string } {
  if (!req.user) throw Unauthorized("Not authenticated");
  return req.user;
}

// ---- CRUD ---------------------------------------------------------------

export async function create(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const user = requireUser(req);
    const input = createListingSchema.parse(req.body);
    const listing = await listingsService.createListing(user.id, input);
    res.status(201).json({ data: listing });
  } catch (err) {
    next(err);
  }
}

export async function listMine(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const user = requireUser(req);
    const query = listMineQuerySchema.parse(req.query);
    const result = await listingsService.listMyListings(user.id, query);
    res.json({ data: result.items, meta: result.meta });
  } catch (err) {
    next(err);
  }
}

export async function getOne(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const user = requireUser(req);
    const { id } = listingIdParamSchema.parse(req.params);
    const listing = await listingsService.getMyListing(user.id, id);
    res.json({ data: listing });
  } catch (err) {
    next(err);
  }
}

export async function update(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const user = requireUser(req);
    const { id } = listingIdParamSchema.parse(req.params);
    const patch = updateListingSchema.parse(req.body);
    const listing = await listingsService.updateListing(user.id, id, patch);
    res.json({ data: listing });
  } catch (err) {
    next(err);
  }
}

export async function remove(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const user = requireUser(req);
    const { id } = listingIdParamSchema.parse(req.params);
    const { deletedImagePublicIds } = await listingsService.deleteListing(user.id, id);
    // Best-effort Cloudinary cleanup — if it fails we still report success;
    // the DB row is gone and an orphan image is harmless.
    for (const publicId of deletedImagePublicIds) {
      try {
        await destroyImage(publicId);
      } catch {
        // swallow — see comment above
      }
    }
    res.status(204).end();
  } catch (err) {
    next(err);
  }
}

// ---- Images -------------------------------------------------------------

const addImageSchema = z.object({
  url: z.string().url(),
  publicId: z.string().min(1)
});

const imageIdParamSchema = z.object({
  id: z.string().min(1),
  imageId: z.string().min(1)
});

const reorderSchema = z.object({
  imageIds: z.array(z.string().min(1)).min(1)
});

export async function addImage(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const user = requireUser(req);
    const { id } = listingIdParamSchema.parse(req.params);
    const body = addImageSchema.parse(req.body);
    const image = await listingsService.addImage(user.id, id, body.url, body.publicId);
    res.status(201).json({ data: image });
  } catch (err) {
    next(err);
  }
}

export async function removeImage(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const user = requireUser(req);
    const { id, imageId } = imageIdParamSchema.parse(req.params);
    const { publicId } = await listingsService.removeImage(user.id, id, imageId);
    try {
      await destroyImage(publicId);
    } catch {
      // swallow — DB row is already gone
    }
    res.status(204).end();
  } catch (err) {
    next(err);
  }
}

export async function reorderImages(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const user = requireUser(req);
    const { id } = listingIdParamSchema.parse(req.params);
    const { imageIds } = reorderSchema.parse(req.body);
    const images = await listingsService.reorderImages(user.id, id, imageIds);
    res.json({ data: images });
  } catch (err) {
    next(err);
  }
}

// ---- Signature for direct upload ---------------------------------------

export async function uploadSignature(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const user = requireUser(req);
    const folder = `crest/listings/${user.id}`;
    const signed = signUpload(folder);
    res.json({ data: signed });
  } catch (err) {
    next(err);
  }
}

// ---- Submit / mark-rented ----------------------------------------------

export async function submit(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const user = requireUser(req);
    const { id } = listingIdParamSchema.parse(req.params);
    const listing = await listingsService.submitListing(user.id, id);
    res.json({ data: listing });
  } catch (err) {
    next(err);
  }
}

export async function markRented(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const user = requireUser(req);
    const { id } = listingIdParamSchema.parse(req.params);
    const listing = await listingsService.markRented(user.id, id);
    res.json({ data: listing });
  } catch (err) {
    next(err);
  }
}
