import { z } from "zod";

export const registerSchema = z.object({
  name: z.string().trim().min(1).max(120),
  phone: z.string().trim().min(1),
  password: z.string().min(8).max(200),
  role: z.enum(["TENANT", "LANDLORD"]),
  email: z.string().email().optional()
});
export type RegisterInput = z.infer<typeof registerSchema>;

export const loginSchema = z.object({
  phone: z.string().trim().min(1),
  password: z.string().min(1)
});
export type LoginInput = z.infer<typeof loginSchema>;

export const refreshSchema = z.object({
  refreshToken: z.string().min(1)
});
export type RefreshInput = z.infer<typeof refreshSchema>;

export const logoutSchema = z.object({
  refreshToken: z.string().min(1)
});
export type LogoutInput = z.infer<typeof logoutSchema>;