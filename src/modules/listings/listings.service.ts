import type { ListingStatus, Prisma, PropertyType, RentPeriod } from "@prisma/client";
import { prisma } from "../../config/prisma.js";
import { env } from "../../config/env.js";
import { Conflict, Forbidden, NotFound, ValidationError } from "../../lib/errors.js";
import { buildMeta, skipTake, type Pagination, type PaginationMeta } from "../../lib/pagination.js";
import type {
  CreateListingInput,
  ListMineQuery,
  UpdateListingInput
} from "./listings.schema.js";

// ---- State machine ------------------------------------------------------

type TransitionMap = Record<ListingStatus, ListingStatus[]>;

const TRANSITIONS: TransitionMap = {
  DRAFT: ["PENDING_REVIEW"],
  PENDING_REVIEW: ["PUBLISHED", "REJECTED"],
  REJECTED: ["PENDING_REVIEW"],
  PUBLISHED: ["RENTED", "EXPIRED", "DRAFT"],
  RENTED: [],
  EXPIRED: []
};

export function canTransition(from: ListingStatus, to: ListingStatus): boolean {
  return TRANSITIONS[from].includes(to);
}

function assertTransition(from: ListingStatus, to: ListingStatus): void {
  if (!canTransition(from, to)) {
    throw Conflict(`Cannot transition listing from ${from} to ${to}`);
  }
}

const PUBLISHED_EDITABLE = new Set<keyof UpdateListingInput>([
  "price",
  "negotiable",
  "flexibleMoveIn"
]);

function assertEditable(status: ListingStatus, patch: UpdateListingInput): void {
  const keys = Object.keys(patch) as (keyof UpdateListingInput)[];
  if (keys.length === 0) return;

  if (status === "DRAFT" || status === "REJECTED") return;

  if (status === "PUBLISHED") {
    const illegal = keys.filter((k) => !PUBLISHED_EDITABLE.has(k));
    if (illegal.length > 0) {
      throw Conflict(
        `Published listings can only change price, negotiable, flexibleMoveIn. Rejected fields: ${illegal.join(", ")}`
      );
    }
    return;
  }

  if (status === "PENDING_REVIEW" || status === "RENTED" || status === "EXPIRED") {
    throw Conflict(`Listings in ${status} cannot be edited`);
  }
}

async function findOwnedListing(
  listingId: string,
  landlordId: string
): Promise<{
  id: string;
  landlordId: string;
  status: ListingStatus;
  _count: { images: number };
}> {
  const listing = await prisma.property.findUnique({
    where: { id: listingId },
    select: {
      id: true,
      landlordId: true,
      status: true,
      _count: { select: { images: true } }
    }
  });
  if (!listing) throw NotFound("Listing not found");
  if (listing.landlordId !== landlordId) throw Forbidden("Not your listing");
  return listing;
}

export interface ListingDto {
  id: string;
  landlordId: string;
  title: string;
  description: string;
  type: PropertyType;
  price: number;
  rentPeriod: RentPeriod;
  areaId: string;
  address: string;
  lat: number | null;
  lng: number | null;
  bedrooms: number;
  bathrooms: number;
  studentFriendly: boolean;
  nearestCampusId: string | null;
  negotiable: boolean;
  flexibleMoveIn: boolean;
  status: ListingStatus;
  rejectionReason: string | null;
  publishedAt: Date | null;
  expiresAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  images: { id: string; url: string; publicId: string; position: number }[];
  amenityIds: string[];
}

function toDto(p: {
  id: string;
  landlordId: string;
  title: string;
  description: string;
  type: PropertyType;
  price: number;
  rentPeriod: RentPeriod;
  areaId: string;
  address: string;
  lat: number | null;
  lng: number | null;
  bedrooms: number;
  bathrooms: number;
  studentFriendly: boolean;
  nearestCampusId: string | null;
  negotiable: boolean;
  flexibleMoveIn: boolean;
  status: ListingStatus;
  rejectionReason: string | null;
  publishedAt: Date | null;
  expiresAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  images: { id: string; url: string; publicId: string; position: number }[];
  amenities: { id: string }[];
}): ListingDto {
  return {
    id: p.id,
    landlordId: p.landlordId,
    title: p.title,
    description: p.description,
    type: p.type,
    price: p.price,
    rentPeriod: p.rentPeriod,
    areaId: p.areaId,
    address: p.address,
    lat: p.lat,
    lng: p.lng,
    bedrooms: p.bedrooms,
    bathrooms: p.bathrooms,
    studentFriendly: p.studentFriendly,
    nearestCampusId: p.nearestCampusId,
    negotiable: p.negotiable,
    flexibleMoveIn: p.flexibleMoveIn,
    status: p.status,
    rejectionReason: p.rejectionReason,
    publishedAt: p.publishedAt,
    expiresAt: p.expiresAt,
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
    images: p.images,
    amenityIds: p.amenities.map((a) => a.id)
  };
}

const includeImagesAndAmenities = {
  images: { orderBy: { position: "asc" as const } },
  amenities: { select: { id: true } }
};

export async function createListing(
  landlordId: string,
  input: CreateListingInput
): Promise<ListingDto> {
  const [area, campus, amenities] = await Promise.all([
    prisma.area.findUnique({ where: { id: input.areaId }, select: { id: true } }),
    input.nearestCampusId
      ? prisma.campus.findUnique({ where: { id: input.nearestCampusId }, select: { id: true } })
      : Promise.resolve(null),
    input.amenityIds.length > 0
      ? prisma.amenity.findMany({ where: { id: { in: input.amenityIds } }, select: { id: true } })
      : Promise.resolve([])
  ]);

  if (!area) throw ValidationError("Invalid areaId");
  if (input.nearestCampusId && !campus) throw ValidationError("Invalid nearestCampusId");
  if (amenities.length !== input.amenityIds.length) {
    throw ValidationError("One or more amenityIds are invalid");
  }

  const created = await prisma.property.create({
    data: {
      landlordId,
      title: input.title,
      description: input.description,
      type: input.type,
      price: input.price,
      rentPeriod: input.rentPeriod,
      areaId: input.areaId,
      address: input.address,
      lat: input.lat ?? null,
      lng: input.lng ?? null,
      bedrooms: input.bedrooms,
      bathrooms: input.bathrooms,
      studentFriendly: input.studentFriendly,
      nearestCampusId: input.nearestCampusId ?? null,
      negotiable: input.negotiable,
      flexibleMoveIn: input.flexibleMoveIn,
      status: "DRAFT",
      amenities: { connect: input.amenityIds.map((id) => ({ id })) }
    },
    include: includeImagesAndAmenities
  });
  return toDto(created);
}

export async function listMyListings(
  landlordId: string,
  query: ListMineQuery
): Promise<{ items: ListingDto[]; meta: PaginationMeta }> {
  const where: Prisma.PropertyWhereInput = {
    landlordId,
    ...(query.status ? { status: query.status } : {})
  };

  const pagination: Pagination = { page: query.page, limit: query.limit };
  const { skip, take } = skipTake(pagination);

  const [total, rows] = await prisma.$transaction([
    prisma.property.count({ where }),
    prisma.property.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip,
      take,
      include: includeImagesAndAmenities
    })
  ]);

  return { items: rows.map(toDto), meta: buildMeta(pagination, total) };
}

export async function getMyListing(
  landlordId: string,
  listingId: string
): Promise<ListingDto> {
  await findOwnedListing(listingId, landlordId);
  const row = await prisma.property.findUniqueOrThrow({
    where: { id: listingId },
    include: includeImagesAndAmenities
  });
  return toDto(row);
}

export async function updateListing(
  landlordId: string,
  listingId: string,
  patch: UpdateListingInput
): Promise<ListingDto> {
  const owned = await findOwnedListing(listingId, landlordId);
  assertEditable(owned.status, patch);

  if (patch.areaId !== undefined) {
    const area = await prisma.area.findUnique({ where: { id: patch.areaId }, select: { id: true } });
    if (!area) throw ValidationError("Invalid areaId");
  }
  if (patch.nearestCampusId !== undefined && patch.nearestCampusId !== null) {
    const campus = await prisma.campus.findUnique({ where: { id: patch.nearestCampusId }, select: { id: true } });
    if (!campus) throw ValidationError("Invalid nearestCampusId");
  }
  if (patch.amenityIds !== undefined) {
    const amenities = await prisma.amenity.findMany({
      where: { id: { in: patch.amenityIds } },
      select: { id: true }
    });
    if (amenities.length !== patch.amenityIds.length) {
      throw ValidationError("One or more amenityIds are invalid");
    }
  }

  const { amenityIds, ...scalarPatch } = patch;

  // Build a Prisma update input that contains only the keys the client
  // actually provided. Under exactOptionalPropertyTypes, { key: undefined }
  // is not assignable to Prisma's optional fields.
  const data: Prisma.PropertyUpdateInput = {};
  if (scalarPatch.title !== undefined) data.title = scalarPatch.title;
  if (scalarPatch.description !== undefined) data.description = scalarPatch.description;
  if (scalarPatch.type !== undefined) data.type = scalarPatch.type;
  if (scalarPatch.price !== undefined) data.price = scalarPatch.price;
  if (scalarPatch.rentPeriod !== undefined) data.rentPeriod = scalarPatch.rentPeriod;
  if (scalarPatch.areaId !== undefined) data.area = { connect: { id: scalarPatch.areaId } };
  if (scalarPatch.address !== undefined) data.address = scalarPatch.address;
  if (scalarPatch.lat !== undefined) data.lat = scalarPatch.lat;
  if (scalarPatch.lng !== undefined) data.lng = scalarPatch.lng;
  if (scalarPatch.bedrooms !== undefined) data.bedrooms = scalarPatch.bedrooms;
  if (scalarPatch.bathrooms !== undefined) data.bathrooms = scalarPatch.bathrooms;
  if (scalarPatch.studentFriendly !== undefined) data.studentFriendly = scalarPatch.studentFriendly;
  if (scalarPatch.nearestCampusId !== undefined) {
    data.nearestCampus = { connect: { id: scalarPatch.nearestCampusId } };
  }
  if (scalarPatch.negotiable !== undefined) data.negotiable = scalarPatch.negotiable;
  if (scalarPatch.flexibleMoveIn !== undefined) data.flexibleMoveIn = scalarPatch.flexibleMoveIn;

  const updated = await prisma.$transaction(async (tx) => {
    if (amenityIds !== undefined) {
      await tx.property.update({
        where: { id: listingId },
        data: { amenities: { set: amenityIds.map((id) => ({ id })) } }
      });
    }
    return tx.property.update({
      where: { id: listingId },
      data,
      include: includeImagesAndAmenities
    });
  });

  return toDto(updated);
}

export async function deleteListing(
  landlordId: string,
  listingId: string
): Promise<{ deletedImagePublicIds: string[] }> {
  const owned = await findOwnedListing(listingId, landlordId);
  if (owned.status !== "DRAFT" && owned.status !== "REJECTED") {
    throw Conflict("Only DRAFT or REJECTED listings can be deleted");
  }
  const images = await prisma.propertyImage.findMany({
    where: { propertyId: listingId },
    select: { publicId: true }
  });
  await prisma.property.delete({ where: { id: listingId } });
  return { deletedImagePublicIds: images.map((i) => i.publicId) };
}

export async function transitionStatus(
  listingId: string,
  to: ListingStatus,
  opts: { reason?: string } = {}
): Promise<ListingDto> {
  return prisma.$transaction(async (tx) => {
    const listing = await tx.property.findUnique({
      where: { id: listingId },
      select: { status: true }
    });
    if (!listing) throw NotFound("Listing not found");
    assertTransition(listing.status, to);

    const data: Prisma.PropertyUpdateInput = { status: to };
    if (to === "REJECTED") {
      data.rejectionReason = opts.reason ?? null;
    }
    if (to === "PUBLISHED") {
      data.publishedAt = new Date();
      data.expiresAt = new Date(Date.now() + env.LISTING_DURATION_DAYS * 24 * 60 * 60 * 1000);
    }
    if (to === "PENDING_REVIEW") {
      data.rejectionReason = null;
    }

    const updated = await tx.property.update({
      where: { id: listingId },
      data,
      include: includeImagesAndAmenities
    });
    return toDto(updated);
  });
}

// ---- Images -------------------------------------------------------------

const MAX_IMAGES_PER_LISTING = 10;

export interface PropertyImageDto {
  id: string;
  propertyId: string;
  url: string;
  publicId: string;
  position: number;
}

function expectedFolderPrefix(landlordId: string): string {
  return `crest/listings/${landlordId}/`;
}

export async function addImage(
  landlordId: string,
  listingId: string,
  url: string,
  publicId: string
): Promise<PropertyImageDto> {
  const owned = await findOwnedListing(listingId, landlordId);

  if (owned.status !== "DRAFT" && owned.status !== "REJECTED") {
    throw Conflict(`Images can only be added when listing is DRAFT or REJECTED`);
  }

  if (!publicId.startsWith(expectedFolderPrefix(landlordId))) {
    throw ValidationError(
      `publicId must start with ${expectedFolderPrefix(landlordId)}`
    );
  }

  if (owned._count.images >= MAX_IMAGES_PER_LISTING) {
    throw Conflict(`A listing can have at most ${MAX_IMAGES_PER_LISTING} images`);
  }

  const last = await prisma.propertyImage.findFirst({
    where: { propertyId: listingId },
    orderBy: { position: "desc" },
    select: { position: true }
  });
  const nextPosition = (last?.position ?? -1) + 1;

  const image = await prisma.propertyImage.create({
    data: { propertyId: listingId, url, publicId, position: nextPosition }
  });
  return image;
}

export async function removeImage(
  landlordId: string,
  listingId: string,
  imageId: string
): Promise<{ publicId: string }> {
  const owned = await findOwnedListing(listingId, landlordId);

  if (owned.status !== "DRAFT" && owned.status !== "REJECTED") {
    throw Conflict(`Images can only be removed when listing is DRAFT or REJECTED`);
  }

  const image = await prisma.propertyImage.findUnique({
    where: { id: imageId },
    select: { id: true, propertyId: true, publicId: true }
  });
  if (!image || image.propertyId !== listingId) {
    throw NotFound("Image not found");
  }

  await prisma.propertyImage.delete({ where: { id: imageId } });
  return { publicId: image.publicId };
}

export async function reorderImages(
  landlordId: string,
  listingId: string,
  imageIds: string[]
): Promise<PropertyImageDto[]> {
  const owned = await findOwnedListing(listingId, landlordId);

  if (owned.status !== "DRAFT" && owned.status !== "REJECTED") {
    throw Conflict(`Images can only be reordered when listing is DRAFT or REJECTED`);
  }

  const existing = await prisma.propertyImage.findMany({
    where: { propertyId: listingId },
    select: { id: true }
  });
  const existingIds = new Set(existing.map((i) => i.id));
  const providedIds = new Set(imageIds);

  if (providedIds.size !== imageIds.length) {
    throw ValidationError("imageIds contains duplicates");
  }
  if (existingIds.size !== imageIds.length) {
    throw ValidationError(
      "imageIds must include exactly the current images of the listing"
    );
  }
  for (const id of imageIds) {
    if (!existingIds.has(id)) {
      throw ValidationError(`Image ${id} does not belong to this listing`);
    }
  }

  const updated = await prisma.$transaction(async (tx) => {
    // Two-phase to avoid unique-position issues on databases that enforce it;
    // we don't have a unique constraint on position, so a plain update works.
    for (let i = 0; i < imageIds.length; i += 1) {
      const id = imageIds[i];
      if (id === undefined) continue;
      await tx.propertyImage.update({
        where: { id },
        data: { position: i }
      });
    }
    return tx.propertyImage.findMany({
      where: { propertyId: listingId },
      orderBy: { position: "asc" }
    });
  });

  return updated;
}

// ---- Submit / mark-rented ----------------------------------------------

export async function submitListing(
  landlordId: string,
  listingId: string
): Promise<ListingDto> {
  const owned = await findOwnedListing(listingId, landlordId);

  if (owned.status !== "DRAFT" && owned.status !== "REJECTED") {
    throw Conflict(`Only DRAFT or REJECTED listings can be submitted`);
  }

  const row = await prisma.property.findUniqueOrThrow({
    where: { id: listingId },
    include: includeImagesAndAmenities
  });

  if (row.images.length < 1) {
    throw ValidationError("At least one image is required before submitting");
  }

  // Billing check is a no-op while BILLING_ENFORCED=false (Phase 3).
  // When BILLING_ENFORCED=true (Phase 7), the entitlement-consumption logic
  // will live here, inside the same transaction as the status transition.
  if (env.BILLING_ENFORCED) {
    throw Conflict(
      "Billing enforcement is enabled but the Phase 7 entitlement check is not yet implemented"
    );
  }

  return transitionStatus(listingId, "PENDING_REVIEW");
}

export async function markRented(
  landlordId: string,
  listingId: string
): Promise<ListingDto> {
  const owned = await findOwnedListing(listingId, landlordId);

  if (owned.status !== "PUBLISHED") {
    throw Conflict("Only PUBLISHED listings can be marked as rented");
  }

  return transitionStatus(listingId, "RENTED");
}
