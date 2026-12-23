import type { ReportStatus } from "@prisma/client";
import { prisma } from "../../config/prisma.js";
import { Conflict, NotFound } from "../../lib/errors.js";

export interface ReportDto {
  id: string;
  propertyId: string;
  reporterId: string;
  reason: string;
  status: ReportStatus;
  createdAt: Date;
}

export interface CreateReportInput {
  reason: string;
}

export async function createReport(
  reporterId: string,
  listingId: string,
  input: CreateReportInput
): Promise<ReportDto> {
  const listing = await prisma.property.findFirst({
    where: {
      id: listingId,
      status: "PUBLISHED",
      expiresAt: { gt: new Date() }
    },
    select: { id: true }
  });
  if (!listing) throw NotFound("Listing not found");

  const existing = await prisma.report.findFirst({
    where: {
      propertyId: listingId,
      reporterId,
      status: "OPEN"
    },
    select: { id: true }
  });
  if (existing) {
    throw Conflict("You already have an open report for this listing");
  }

  const created = await prisma.report.create({
    data: {
      propertyId: listingId,
      reporterId,
      reason: input.reason,
      status: "OPEN"
    }
  });

  return {
    id: created.id,
    propertyId: created.propertyId,
    reporterId: created.reporterId,
    reason: created.reason,
    status: created.status,
    createdAt: created.createdAt
  };
}
