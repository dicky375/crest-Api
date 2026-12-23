import type { ListingStatus, Prisma, PropertyType, RentPeriod } from "@prisma/client";
import { prisma } from "../../config/prisma.js";
import { NotFound } from "../../lib/errors.js";
import { buildMeta, skipTake, type Pagination, type PaginationMeta } from "../../lib/pagination.js";
import type { SearchQuery } from "./listings.public.schema.js";

export interface PublicListImage {
  id: string;
  url: string;
  position: number;
}

export interface PublicListItem {
  id: string;
  title: string;
  price: number;
  rentPeriod: RentPeriod;
  type: PropertyType;
  bedrooms: number;
  bathrooms: number;
  area: { name: string; slug: string };
  firstImage: { id: string; url: string } | null;
  studentFriendly: boolean;
  negotiable: boolean;
  flexibleMoveIn: boolean;
  landlordIsVerified: boolean;
}

export interface PublicListDetail {
  id: string;
  title: string;
  description: string;
  type: PropertyType;
  price: number;
  rentPeriod: RentPeriod;
  address: string;
  lat: number | null;
  lng: number | null;
  bedrooms: number;
  bathrooms: number;
  studentFriendly: boolean;
  negotiable: boolean;
  flexibleMoveIn: boolean;
  area: { id: string; name: string; slug: string };
  nearestCampus: { id: string; name: string; slug: string } | null;
  images: PublicListImage[];
  amenities: { id: string; name: string; slug: string }[];
  landlord: {
    id: string;
    name: string;
    isVerified: boolean;
    phone: string | null;
  };
  publishedAt: Date | null;
  expiresAt: Date | null;
}

const PUBLIC_STATUS: ListingStatus = "PUBLISHED";

function nowFilter(): { gt: Date } {
  return { gt: new Date() };
}

export async function searchListings(
  query: SearchQuery
): Promise<{ items: PublicListItem[]; meta: PaginationMeta }> {
  const where: Prisma.PropertyWhereInput = {
    status: PUBLIC_STATUS,
    expiresAt: nowFilter()
  };

  if (query.area !== undefined) {
    where.area = { slug: query.area };
  }
  if (query.campus !== undefined) {
    where.nearestCampus = { slug: query.campus };
  }
  if (query.type !== undefined) {
    where.type = query.type;
  }
  if (query.minPrice !== undefined || query.maxPrice !== undefined) {
    where.price = {
      ...(query.minPrice !== undefined ? { gte: query.minPrice } : {}),
      ...(query.maxPrice !== undefined ? { lte: query.maxPrice } : {})
    };
  }
  if (query.bedrooms !== undefined) {
    where.bedrooms = { gte: query.bedrooms };
  }
  if (query.studentFriendly !== undefined) {
    where.studentFriendly = query.studentFriendly;
  }
  if (query.rentPeriod !== undefined) {
    where.rentPeriod = query.rentPeriod;
  }

  const orderBy: Prisma.PropertyOrderByWithRelationInput =
    query.sort === "price_asc"
      ? { price: "asc" }
      : query.sort === "price_desc"
        ? { price: "desc" }
        : { publishedAt: "desc" };

  const pagination: Pagination = { page: query.page, limit: query.limit };
  const { skip, take } = skipTake(pagination);

  const [total, rows] = await prisma.$transaction([
    prisma.property.count({ where }),
    prisma.property.findMany({
      where,
      orderBy,
      skip,
      take,
      select: {
        id: true,
        title: true,
        price: true,
        rentPeriod: true,
        type: true,
        bedrooms: true,
        bathrooms: true,
        studentFriendly: true,
        negotiable: true,
        flexibleMoveIn: true,
        area: { select: { name: true, slug: true } },
        images: { orderBy: { position: "asc" }, take: 1, select: { id: true, url: true, position: true } },
        landlord: { select: { isVerified: true } }
      }
    })
  ]);

  const items: PublicListItem[] = rows.map((r) => {
    const first = r.images[0];
    return {
      id: r.id,
      title: r.title,
      price: r.price,
      rentPeriod: r.rentPeriod,
      type: r.type,
      bedrooms: r.bedrooms,
      bathrooms: r.bathrooms,
      area: r.area,
      firstImage: first ? { id: first.id, url: first.url } : null,
      studentFriendly: r.studentFriendly,
      negotiable: r.negotiable,
      flexibleMoveIn: r.flexibleMoveIn,
      landlordIsVerified: r.landlord.isVerified
    };
  });

  return { items, meta: buildMeta(pagination, total) };
}

export async function getListingById(
  listingId: string,
  viewer: { id: string } | null
): Promise<PublicListDetail> {
  const row = await prisma.property.findFirst({
    where: {
      id: listingId,
      status: PUBLIC_STATUS,
      expiresAt: nowFilter()
    },
    select: {
      id: true,
      title: true,
      description: true,
      type: true,
      price: true,
      rentPeriod: true,
      address: true,
      lat: true,
      lng: true,
      bedrooms: true,
      bathrooms: true,
      studentFriendly: true,
      negotiable: true,
      flexibleMoveIn: true,
      publishedAt: true,
      expiresAt: true,
      area: { select: { id: true, name: true, slug: true } },
      nearestCampus: { select: { id: true, name: true, slug: true } },
      images: { orderBy: { position: "asc" }, select: { id: true, url: true, position: true } },
      amenities: { select: { id: true, name: true, slug: true } },
      landlord: { select: { id: true, name: true, isVerified: true, phone: true } }
    }
  });

  if (!row) {
    throw NotFound("Listing not found");
  }

  return {
    id: row.id,
    title: row.title,
    description: row.description,
    type: row.type,
    price: row.price,
    rentPeriod: row.rentPeriod,
    address: row.address,
    lat: row.lat,
    lng: row.lng,
    bedrooms: row.bedrooms,
    bathrooms: row.bathrooms,
    studentFriendly: row.studentFriendly,
    negotiable: row.negotiable,
    flexibleMoveIn: row.flexibleMoveIn,
    area: row.area,
    nearestCampus: row.nearestCampus,
    images: row.images,
    amenities: row.amenities,
    landlord: {
      id: row.landlord.id,
      name: row.landlord.name,
      isVerified: row.landlord.isVerified,
      phone: viewer ? row.landlord.phone : null
    },
    publishedAt: row.publishedAt,
    expiresAt: row.expiresAt
  };
}
