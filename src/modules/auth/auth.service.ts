import { createHash, randomBytes } from "node:crypto";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import type { Prisma, Role, User } from "@prisma/client";
import { prisma } from "../../config/prisma.js";
import { env } from "../../config/env.js";
import { Conflict, Unauthorized } from "../../lib/errors.js";
import { normalisePhone } from "../../lib/phone.js";
import type { LoginInput, RegisterInput } from "./auth.schema.js";

const BCRYPT_COST = 12;
const REFRESH_TOKEN_BYTES = 64;
const MAX_FAILED_ATTEMPTS = 10;
const LOCKOUT_MINUTES = 15;

// A precomputed bcrypt hash of an arbitrary string. Used to burn the same
// amount of CPU on the "unknown phone" login path as on the "wrong password"
// path, so response timing doesn't reveal whether a phone exists.
// Generated once with bcrypt.hash("timing-equalizer-4f9a", 12).
const DUMMY_HASH = "$2b$12$xnu3fGtPwdg6HLS5c6nr2.6ScO.3qnRWysi/KYs3E/h.Wqaz.X3WG";

export interface PublicUser {
  id: string;
  name: string;
  phone: string;
  email: string | null;
  role: Role;
  isVerified: boolean;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
}

function toPublicUser(user: User): PublicUser {
  const { passwordHash: _passwordHash, ...rest } = user;
  return rest;
}

function hashRefreshToken(raw: string): string {
  return createHash("sha256").update(raw).digest("hex");
}

function signAccessToken(user: { id: string; role: Role }): string {
  return jwt.sign({ sub: user.id, role: user.role }, env.JWT_ACCESS_SECRET, {
    expiresIn: env.ACCESS_TOKEN_TTL as unknown as NonNullable<jwt.SignOptions["expiresIn"]>
  });
}

async function issueRefreshToken(
  tx: Prisma.TransactionClient | typeof prisma,
  userId: string
): Promise<string> {
  const raw = randomBytes(REFRESH_TOKEN_BYTES).toString("hex");
  const tokenHash = hashRefreshToken(raw);
  const expiresAt = new Date(
    Date.now() + env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000
  );
  await tx.refreshToken.create({ data: { userId, tokenHash, expiresAt } });
  return raw;
}

function isUniqueConstraintError(err: unknown): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    "code" in err &&
    (err as { code?: string }).code === "P2002"
  );
}

export async function register(input: RegisterInput): Promise<{
  user: PublicUser;
  tokens: AuthTokens;
}> {
  const phone = normalisePhone(input.phone);
  const passwordHash = await bcrypt.hash(input.password, BCRYPT_COST);

  try {
    const result = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          name: input.name,
          phone,
          email: input.email ?? null,
          passwordHash,
          role: input.role
        }
      });
      const refreshToken = await issueRefreshToken(tx, user.id);
      const accessToken = signAccessToken(user);
      return { user, accessToken, refreshToken };
    });
    return {
      user: toPublicUser(result.user),
      tokens: { accessToken: result.accessToken, refreshToken: result.refreshToken }
    };
  } catch (err) {
    if (isUniqueConstraintError(err)) {
      throw Conflict("An account with that phone or email already exists");
    }
    throw err;
  }
}

export async function login(input: LoginInput): Promise<{
  user: PublicUser;
  tokens: AuthTokens;
}> {
  let phone: string;
  try {
    phone = normalisePhone(input.phone);
  } catch {
    throw Unauthorized("Invalid phone or password");
  }

  const user = await prisma.user.findUnique({ where: { phone } });

  if (!user) {
    // Timing-equalizer: burn bcrypt CPU so the response time doesn't
    // distinguish "unknown phone" from "wrong password".
    await bcrypt.compare(input.password, DUMMY_HASH);
    throw Unauthorized("Invalid phone or password");
  }

  if (!user.isActive) {
    throw Unauthorized("Invalid phone or password");
  }

  if (user.lockedUntil && user.lockedUntil.getTime() > Date.now()) {
    throw Unauthorized("Invalid phone or password");
  }

  const ok = await bcrypt.compare(input.password, user.passwordHash);

  if (!ok) {
    // Increment the failure counter; lock the account at the threshold.
    const nextAttempts = user.failedLoginAttempts + 1;
    if (nextAttempts >= MAX_FAILED_ATTEMPTS) {
      await prisma.user.update({
        where: { id: user.id },
        data: {
          failedLoginAttempts: 0,
          lockedUntil: new Date(Date.now() + LOCKOUT_MINUTES * 60 * 1000)
        }
      });
    } else {
      await prisma.user.update({
        where: { id: user.id },
        data: { failedLoginAttempts: nextAttempts }
      });
    }
    throw Unauthorized("Invalid phone or password");
  }

  // Success: reset the counters.
  if (user.failedLoginAttempts !== 0 || user.lockedUntil !== null) {
    await prisma.user.update({
      where: { id: user.id },
      data: { failedLoginAttempts: 0, lockedUntil: null }
    });
  }

  const refreshToken = await issueRefreshToken(prisma, user.id);
  const accessToken = signAccessToken(user);
  return {
    user: toPublicUser(user),
    tokens: { accessToken, refreshToken }
  };
}

export async function refresh(rawRefreshToken: string): Promise<AuthTokens> {
  const tokenHash = hashRefreshToken(rawRefreshToken);
  const stored = await prisma.refreshToken.findUnique({
    where: { tokenHash },
    include: { user: true }
  });

  if (!stored) throw Unauthorized("Invalid refresh token");

  if (stored.revokedAt) {
    await prisma.refreshToken.updateMany({
      where: { userId: stored.userId, revokedAt: null },
      data: { revokedAt: new Date() }
    });
    throw Unauthorized("Refresh token has been revoked");
  }

  if (stored.expiresAt.getTime() <= Date.now()) {
    throw Unauthorized("Refresh token has expired");
  }
  if (!stored.user.isActive) {
    throw Unauthorized("Account is deactivated");
  }

  return prisma.$transaction(async (tx) => {
    const revoked = await tx.refreshToken.updateMany({
      where: { id: stored.id, revokedAt: null },
      data: { revokedAt: new Date() }
    });
    if (revoked.count === 0) {
      await tx.refreshToken.updateMany({
        where: { userId: stored.userId, revokedAt: null },
        data: { revokedAt: new Date() }
      });
      throw Unauthorized("Refresh token has been revoked");
    }

    const newRefresh = await issueRefreshToken(tx, stored.userId);
    const newAccess = signAccessToken(stored.user);
    return { accessToken: newAccess, refreshToken: newRefresh };
  });
}

export async function logout(rawRefreshToken: string): Promise<void> {
  const tokenHash = hashRefreshToken(rawRefreshToken);
  await prisma.refreshToken.updateMany({
    where: { tokenHash, revokedAt: null },
    data: { revokedAt: new Date() }
  });
}

export async function getMe(userId: string): Promise<PublicUser> {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw Unauthorized("Account no longer exists");
  return toPublicUser(user);
}