import type { ListingStatus, PropertyType, RentPeriod } from "@prisma/client";
import { prisma } from "../../config/prisma.js";
import { NotFound } from "../../lib/errors.js";
import { buildMeta, skipTake, type Pagination, type PaginationMeta } from "../../lib/pagination.js";

export interface SavedItemDto {
  id: string;
  propertyId: string;
  savedAt: Date;
  property: {
    id: string;
    title: string;
    price: number;
    rentPeriod: RentPeriod;
    type: PropertyType;
    status: ListingStatus;
    area: { name: string; slug: string };
    firstImage: { id: string; url: string } | null;
  };
}

export interface ListSavedQuery {
  page: number;
  limit: number;
}

export async function save(
  tenantId: string,
  listingId: string
): Promise<SavedItemDto> {
  // Only PUBLISHED, non-expired listings can be saved.
  const listing = await prisma.property.findFirst({
    where: {
      id: listingId,
      status: "PUBLISHED",
      expiresAt: { gt: new Date() }
    },
    select: { id: true }
  });
  if (!listing) throw NotFound("Listing not found");

  // Idempotent: if a row already exists, return it.
  const existing = await prisma.savedProperty.findUnique({
    where: { tenantId_propertyId: { tenantId, propertyId: listingId } },
    include: {
      property: {
        select: {
          id: true,
          title: true,
          price: true,
          rentPeriod: true,
          type: true,
          status: true,
          area: { select: { name: true, slug: true } },
          images: { orderBy: { position: "asc" }, take: 1, select: { id: true, url: true } }
        }
      }
    }
  });
  if (existing) {
    return toItem(existing);
  }

  const created = await prisma.savedProperty.create({
    data: { tenantId, propertyId: listingId },
    include: {
      property: {
        select: {
          id: true,
          title: true,
          price: true,
          rentPeriod: true,
          type: true,
          status: true,
          area: { select: { name: true, slug: true } },
          images: { orderBy: { position: "asc" }, take: 1, select: { id: true, url: true } }
        }
      }
    }
  });
  return toItem(created);
}

export async function unsave(
  tenantId: string,
  listingId: string
): Promise<void> {
  await prisma.savedProperty.deleteMany({
    where: { tenantId, propertyId: listingId }
  });
}

export async function listSaved(
  tenantId: string,
  query: ListSavedQuery
): Promise<{ items: SavedItemDto[]; meta: PaginationMeta }> {
  const pagination: Pagination = { page: query.page, limit: query.limit };
  const { skip, take } = skipTake(pagination);

  const [total, rows] = await prisma.$transaction([
    prisma.savedProperty.count({ where: { tenantId } }),
    prisma.savedProperty.findMany({
      where: { tenantId },
      orderBy: { createdAt: "desc" },
      skip,
      take,
      include: {
        property: {
          select: {
            id: true,
            title: true,
            price: true,
            rentPeriod: true,
            type: true,
            status: true,
            area: { select: { name: true, slug: true } },
            images: { orderBy: { position: "asc" }, take: 1, select: { id: true, url: true } }
          }
        }
      }
    })
  ]);

  return { items: rows.map(toItem), meta: buildMeta(pagination, total) };
}

function toItem(row: {
  id: string;
  propertyId: string;
  createdAt: Date;
  property: {
    id: string;
    title: string;
    price: number;
    rentPeriod: RentPeriod;
    type: PropertyType;
    status: ListingStatus;
    area: { name: string; slug: string };
    images: { id: string; url: string }[];
  };
}): SavedItemDto {
  const first = row.property.images[0];
  return {
    id: row.id,
    propertyId: row.propertyId,
    savedAt: row.createdAt,
    property: {
      id: row.property.id,
      title: row.property.title,
      price: row.property.price,
      rentPeriod: row.property.rentPeriod,
      type: row.property.type,
      status: row.property.status,
      area: row.property.area,
      firstImage: first ? { id: first.id, url: first.url } : null
    }
  };
}
