import type { ListingStatus, Prisma, ReportStatus, VerificationStatus } from "@prisma/client";
import { prisma } from "../../config/prisma.js";
import { Conflict, NotFound } from "../../lib/errors.js";
import { buildMeta, skipTake, type Pagination, type PaginationMeta } from "../../lib/pagination.js";
import { transitionStatus, type ListingDto } from "../listings/listings.service.js";
import type {
  ListListingsQueueQuery,
  ListReportsQuery,
  ListVerificationsQuery,
  RejectListingInput,
  RejectVerificationInput,
  SetUserActiveInput,
  UpdateReportStatusInput
} from "./admin.schema.js";

// ---- Listings queue -----------------------------------------------------

export interface AdminListingItem {
  id: string;
  title: string;
  type: string;
  price: number;
  rentPeriod: string;
  area: { name: string; slug: string };
  landlord: { id: string; name: string; phone: string; isVerified: boolean };
  status: ListingStatus;
  rejectionReason: string | null;
  publishedAt: Date | null;
  expiresAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  imageCount: number;
}

export async function listListingsQueue(
  query: ListListingsQueueQuery
): Promise<{ items: AdminListingItem[]; meta: PaginationMeta }> {
  const where: Prisma.PropertyWhereInput = { status: query.status };
  const pagination: Pagination = { page: query.page, limit: query.limit };
  const { skip, take } = skipTake(pagination);

  const [total, rows] = await prisma.$transaction([
    prisma.property.count({ where }),
    prisma.property.findMany({
      where,
      orderBy: { createdAt: "asc" },
      skip,
      take,
      select: {
        id: true,
        title: true,
        type: true,
        price: true,
        rentPeriod: true,
        status: true,
        rejectionReason: true,
        publishedAt: true,
        expiresAt: true,
        createdAt: true,
        updatedAt: true,
        area: { select: { name: true, slug: true } },
        landlord: { select: { id: true, name: true, phone: true, isVerified: true } },
        _count: { select: { images: true } }
      }
    })
  ]);

  const items: AdminListingItem[] = rows.map((r) => ({
    id: r.id,
    title: r.title,
    type: r.type,
    price: r.price,
    rentPeriod: r.rentPeriod,
    area: r.area,
    landlord: r.landlord,
    status: r.status,
    rejectionReason: r.rejectionReason,
    publishedAt: r.publishedAt,
    expiresAt: r.expiresAt,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
    imageCount: r._count.images
  }));

  return { items, meta: buildMeta(pagination, total) };
}

export async function approveListing(listingId: string): Promise<ListingDto> {
  // transitionStatus enforces PENDING_REVIEW -> PUBLISHED and sets
  // publishedAt/expiresAt (using env.LISTING_DURATION_DAYS).
  return transitionStatus(listingId, "PUBLISHED");
}

export async function rejectListing(
  listingId: string,
  input: RejectListingInput
): Promise<ListingDto> {
  return transitionStatus(listingId, "REJECTED", { reason: input.reason });
}

// ---- Verifications ------------------------------------------------------

export interface VerificationItem {
  id: string;
  landlordId: string;
  landlord: { id: string; name: string; phone: string; isVerified: boolean };
  documents: unknown;
  status: VerificationStatus;
  reviewedBy: string | null;
  note: string | null;
  createdAt: Date;
}

export async function listVerifications(
  query: ListVerificationsQuery
): Promise<{ items: VerificationItem[]; meta: PaginationMeta }> {
  const where = { status: query.status };
  const pagination: Pagination = { page: query.page, limit: query.limit };
  const { skip, take } = skipTake(pagination);

  const [total, rows] = await prisma.$transaction([
    prisma.verificationRequest.count({ where }),
    prisma.verificationRequest.findMany({
      where,
      orderBy: { createdAt: "asc" },
      skip,
      take,
      select: {
        id: true,
        landlordId: true,
        documents: true,
        status: true,
        reviewedBy: true,
        note: true,
        createdAt: true,
        landlord: { select: { id: true, name: true, phone: true, isVerified: true } }
      }
    })
  ]);

  return { items: rows, meta: buildMeta(pagination, total) };
}

export async function approveVerification(
  adminId: string,
  verificationId: string
): Promise<VerificationItem> {
  return prisma.$transaction(async (tx) => {
    const vr = await tx.verificationRequest.findUnique({
      where: { id: verificationId },
      select: { id: true, status: true, landlordId: true }
    });
    if (!vr) throw NotFound("Verification request not found");
    if (vr.status !== "PENDING") {
      throw Conflict(`Verification request is already ${vr.status}`);
    }

    await tx.verificationRequest.update({
      where: { id: verificationId },
      data: { status: "APPROVED", reviewedBy: adminId }
    });
    await tx.user.update({
      where: { id: vr.landlordId },
      data: { isVerified: true }
    });

    const updated = await tx.verificationRequest.findUniqueOrThrow({
      where: { id: verificationId },
      select: {
        id: true,
        landlordId: true,
        documents: true,
        status: true,
        reviewedBy: true,
        note: true,
        createdAt: true,
        landlord: { select: { id: true, name: true, phone: true, isVerified: true } }
      }
    });
    return updated;
  });
}

export async function rejectVerification(
  adminId: string,
  verificationId: string,
  input: RejectVerificationInput
): Promise<VerificationItem> {
  return prisma.$transaction(async (tx) => {
    const vr = await tx.verificationRequest.findUnique({
      where: { id: verificationId },
      select: { id: true, status: true }
    });
    if (!vr) throw NotFound("Verification request not found");
    if (vr.status !== "PENDING") {
      throw Conflict(`Verification request is already ${vr.status}`);
    }

    const updated = await tx.verificationRequest.update({
      where: { id: verificationId },
      data: { status: "REJECTED", reviewedBy: adminId, note: input.note },
      select: {
        id: true,
        landlordId: true,
        documents: true,
        status: true,
        reviewedBy: true,
        note: true,
        createdAt: true,
        landlord: { select: { id: true, name: true, phone: true, isVerified: true } }
      }
    });
    return updated;
  });
}

// ---- Reports ------------------------------------------------------------

export interface ReportItem {
  id: string;
  propertyId: string;
  reporterId: string;
  reason: string;
  status: ReportStatus;
  createdAt: Date;
  reporter: { id: string; name: string; phone: string };
  property: { id: string; title: string };
}

export async function listReports(
  query: ListReportsQuery
): Promise<{ items: ReportItem[]; meta: PaginationMeta }> {
  const where = { status: query.status };
  const pagination: Pagination = { page: query.page, limit: query.limit };
  const { skip, take } = skipTake(pagination);

  const [total, rows] = await prisma.$transaction([
    prisma.report.count({ where }),
    prisma.report.findMany({
      where,
      orderBy: { createdAt: "asc" },
      skip,
      take,
      select: {
        id: true,
        propertyId: true,
        reporterId: true,
        reason: true,
        status: true,
        createdAt: true,
        reporter: { select: { id: true, name: true, phone: true } },
        property: { select: { id: true, title: true } }
      }
    })
  ]);

  return { items: rows, meta: buildMeta(pagination, total) };
}

export async function updateReportStatus(
  reportId: string,
  input: UpdateReportStatusInput
): Promise<ReportItem> {
  const report = await prisma.report.findUnique({
    where: { id: reportId },
    select: { id: true, status: true }
  });
  if (!report) throw NotFound("Report not found");
  if (report.status !== "OPEN") {
    throw Conflict(`Report is already ${report.status}`);
  }

  const updated = await prisma.report.update({
    where: { id: reportId },
    data: { status: input.status },
    select: {
      id: true,
      propertyId: true,
      reporterId: true,
      reason: true,
      status: true,
      createdAt: true,
      reporter: { select: { id: true, name: true, phone: true } },
      property: { select: { id: true, title: true } }
    }
  });
  return updated;
}

// ---- User activation ----------------------------------------------------

export interface UserAdminDto {
  id: string;
  phone: string;
  email: string | null;
  name: string;
  role: string;
  isVerified: boolean;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export async function setUserActive(
  adminId: string,
  userId: string,
  input: SetUserActiveInput
): Promise<UserAdminDto> {
  if (adminId === userId && input.isActive === false) {
    throw Conflict("Admins cannot deactivate their own account");
  }

  return prisma.$transaction(async (tx) => {
    const user = await tx.user.findUnique({
      where: { id: userId },
      select: { id: true }
    });
    if (!user) throw NotFound("User not found");

    const updated = await tx.user.update({
      where: { id: userId },
      data: { isActive: input.isActive },
      select: {
        id: true,
        phone: true,
        email: true,
        name: true,
        role: true,
        isVerified: true,
        isActive: true,
        createdAt: true,
        updatedAt: true
      }
    });

    if (!input.isActive) {
      // Deactivating also revokes all active refresh tokens.
      await tx.refreshToken.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: new Date() }
      });
    }

    return updated;
  });
}
