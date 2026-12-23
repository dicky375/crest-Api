import { z } from "zod";

export const verificationDocumentSchema = z.object({
  url: z.string().url(),
  publicId: z.string().min(1),
  label: z.string().trim().min(1).max(100)
});
export type VerificationDocument = z.infer<typeof verificationDocumentSchema>;

export const submitVerificationSchema = z.object({
  documents: z.array(verificationDocumentSchema).min(1).max(10)
});
export type SubmitVerificationInput = z.infer<typeof submitVerificationSchema>;
