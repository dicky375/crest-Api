import type { VerificationStatus } from "@prisma/client";
import { prisma } from "../../config/prisma.js";
import { Conflict } from "../../lib/errors.js";
import type { SubmitVerificationInput } from "./verification.schema.js";

export interface VerificationSubmissionDto {
  id: string;
  landlordId: string;
  documents: unknown;
  status: VerificationStatus;
  reviewedBy: string | null;
  note: string | null;
  createdAt: Date;
}

export async function submitVerification(
  landlordId: string,
  input: SubmitVerificationInput
): Promise<VerificationSubmissionDto> {
  const existingPending = await prisma.verificationRequest.findFirst({
    where: { landlordId, status: "PENDING" },
    select: { id: true }
  });
  if (existingPending) {
    throw Conflict("You already have a pending verification request");
  }

  const created = await prisma.verificationRequest.create({
    data: {
      landlordId,
      documents: input.documents,
      status: "PENDING"
    },
    select: {
      id: true,
      landlordId: true,
      documents: true,
      status: true,
      reviewedBy: true,
      note: true,
      createdAt: true
    }
  });
  return created;
}
