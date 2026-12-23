import type { InquiryStatus } from "@prisma/client";
import { prisma } from "../../config/prisma.js";
import { Conflict, Forbidden, NotFound, ValidationError } from "../../lib/errors.js";
import { normalisePhone } from "../../lib/phone.js";
import { buildMeta, skipTake, type Pagination, type PaginationMeta } from "../../lib/pagination.js";
import type {
  CreateInquiryInput,
  ListLandlordInquiriesQuery,
  ListMyInquiriesQuery,
  UpdateInquiryStatusInput
} from "./inquiries.schema.js";

export interface InquiryDto {
  id: string;
  propertyId: string;
  tenantId: string;
  message: string;
  phone: string;
  status: InquiryStatus;
  createdAt: Date;
}

function toDto(i: {
  id: string;
  propertyId: string;
  tenantId: string;
  message: string;
  phone: string;
  status: InquiryStatus;
  createdAt: Date;
}): InquiryDto {
  return {
    id: i.id,
    propertyId: i.propertyId,
    tenantId: i.tenantId,
    message: i.message,
    phone: i.phone,
    status: i.status,
    createdAt: i.createdAt
  };
}

// ---- Create -------------------------------------------------------------

export async function createInquiry(
  tenantId: string,
  listingId: string,
  input: CreateInquiryInput
): Promise<InquiryDto> {
  // Listing must be PUBLISHED and not expired. A non-published listing gets
  // 404 (not 403/409) so we don't leak the existence of drafts.
  const listing = await prisma.property.findFirst({
    where: {
      id: listingId,
      status: "PUBLISHED",
      expiresAt: { gt: new Date() }
    },
    select: { id: true, landlordId: true }
  });
  if (!listing) throw NotFound("Listing not found");

  // A tenant cannot have more than one NEW inquiry on the same listing.
  const existingNew = await prisma.inquiry.findFirst({
    where: {
      propertyId: listingId,
      tenantId,
      status: "NEW"
    },
    select: { id: true }
  });
  if (existingNew) {
    throw Conflict("You already have an open inquiry for this listing");
  }

  // Phone: use the provided one if given, else the tenant's stored phone.
  let phone: string;
  if (input.phone !== undefined) {
    try {
      phone = normalisePhone(input.phone);
    } catch {
      throw ValidationError("Invalid phone number");
    }
  } else {
    const tenant = await prisma.user.findUnique({
      where: { id: tenantId },
      select: { phone: true }
    });
    if (!tenant) throw NotFound("Tenant account not found");
    phone = tenant.phone;
  }

  const created = await prisma.inquiry.create({
    data: {
      propertyId: listingId,
      tenantId,
      message: input.message,
      phone,
      status: "NEW"
    }
  });
  return toDto(created);
}

// ---- List (tenant) ------------------------------------------------------

export async function listMyInquiries(
  tenantId: string,
  query: ListMyInquiriesQuery
): Promise<{ items: InquiryDto[]; meta: PaginationMeta }> {
  const pagination: Pagination = { page: query.page, limit: query.limit };
  const { skip, take } = skipTake(pagination);

  const [total, rows] = await prisma.$transaction([
    prisma.inquiry.count({ where: { tenantId } }),
    prisma.inquiry.findMany({
      where: { tenantId },
      orderBy: { createdAt: "desc" },
      skip,
      take
    })
  ]);

  return { items: rows.map(toDto), meta: buildMeta(pagination, total) };
}

// ---- List (landlord) ----------------------------------------------------

export async function listLandlordInquiries(
  landlordId: string,
  query: ListLandlordInquiriesQuery
): Promise<{ items: InquiryDto[]; meta: PaginationMeta }> {
  const where: {
    property: { landlordId: string };
    status?: InquiryStatus;
    propertyId?: string;
  } = {
    property: { landlordId }
  };
  if (query.status !== undefined) where.status = query.status;
  if (query.propertyId !== undefined) where.propertyId = query.propertyId;

  const pagination: Pagination = { page: query.page, limit: query.limit };
  const { skip, take } = skipTake(pagination);

  const [total, rows] = await prisma.$transaction([
    prisma.inquiry.count({ where }),
    prisma.inquiry.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip,
      take
    })
  ]);

  return { items: rows.map(toDto), meta: buildMeta(pagination, total) };
}

// ---- Update status (landlord) ------------------------------------------

export async function updateInquiryStatus(
  landlordId: string,
  inquiryId: string,
  input: UpdateInquiryStatusInput
): Promise<InquiryDto> {
  const inquiry = await prisma.inquiry.findUnique({
    where: { id: inquiryId },
    select: {
      id: true,
      status: true,
      property: { select: { landlordId: true } }
    }
  });
  if (!inquiry) throw NotFound("Inquiry not found");
  if (inquiry.property.landlordId !== landlordId) {
    throw Forbidden("Not your inquiry");
  }

  const updated = await prisma.inquiry.update({
    where: { id: inquiryId },
    data: { status: input.status }
  });
  return toDto(updated);
}
