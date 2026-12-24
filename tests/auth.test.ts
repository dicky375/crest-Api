import { describe, it, expect, beforeEach, afterAll } from "vitest";
import request from "supertest";
import type { NextFunction, Request, Response } from "express";
import { buildApp } from "../src/app.js";
import { prisma } from "../src/config/prisma.js";
import { requireRole } from "../src/middleware/requireRole.js";

const app = buildApp();

async function resetDb(): Promise<void> {
  // Delete in FK-safe order. Auth tests don't create properties themselves,
  // but listings.test.ts may have — and those rows reference User.landlordId
  // with RESTRICT. Deleting property rows first lets user.deleteMany run.
  await prisma.report.deleteMany();
  await prisma.savedProperty.deleteMany();
  await prisma.inquiry.deleteMany();
  await prisma.propertyImage.deleteMany();
  await prisma.property.deleteMany();
  await prisma.verificationRequest.deleteMany();
  await prisma.refreshToken.deleteMany();
  await prisma.user.deleteMany();
}

beforeEach(async () => {
  await resetDb();
});

afterAll(async () => {
  await resetDb();
  await prisma.$disconnect();
});

const TENANT = {
  name: "Test Tenant",
  phone: "08011112222",
  password: "password123",
  role: "TENANT" as const
};

const LANDLORD = {
  name: "Test Landlord",
  phone: "08033334444",
  password: "password123",
  role: "LANDLORD" as const
};

describe("POST /auth/register", () => {
  it("registers a TENANT and returns tokens + user without passwordHash", async () => {
    const res = await request(app).post("/auth/register").send(TENANT);
    expect(res.status).toBe(201);
    expect(res.body.data.user.phone).toBe("+2348011112222");
    expect(res.body.data.user.role).toBe("TENANT");
    expect(res.body.data.user).not.toHaveProperty("passwordHash");
    expect(typeof res.body.data.tokens.accessToken).toBe("string");
    expect(typeof res.body.data.tokens.refreshToken).toBe("string");
  });

  it("rejects duplicate phone with 409", async () => {
    await request(app).post("/auth/register").send(TENANT).expect(201);
    const res = await request(app).post("/auth/register").send(TENANT);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("CONFLICT");
  });

  it("treats 0801... and +234801... as the same account", async () => {
    await request(app).post("/auth/register").send(TENANT).expect(201);
    const res = await request(app)
      .post("/auth/register")
      .send({ ...TENANT, phone: "+2348011112222" });
    expect(res.status).toBe(409);
  });

  it("rejects ADMIN role with 400 VALIDATION_ERROR", async () => {
    const res = await request(app)
      .post("/auth/register")
      .send({ ...TENANT, role: "ADMIN" });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("rejects a password shorter than 8 characters with 400", async () => {
    const res = await request(app)
      .post("/auth/register")
      .send({ ...TENANT, password: "short" });
    expect(res.status).toBe(400);
  });
});

describe("POST /auth/login", () => {
  beforeEach(async () => {
    await request(app).post("/auth/register").send(TENANT).expect(201);
  });

  it("logs in and returns tokens without passwordHash", async () => {
    const res = await request(app)
      .post("/auth/login")
      .send({ phone: "08011112222", password: "password123" });
    expect(res.status).toBe(200);
    expect(typeof res.body.data.tokens.accessToken).toBe("string");
    expect(typeof res.body.data.tokens.refreshToken).toBe("string");
    expect(res.body.data.user).not.toHaveProperty("passwordHash");
  });

  it("returns generic 401 for wrong password", async () => {
    const res = await request(app)
      .post("/auth/login")
      .send({ phone: TENANT.phone, password: "wrong-password" });
    expect(res.status).toBe(401);
    expect(res.body.error.message).toBe("Invalid phone or password");
  });

  it("returns generic 401 for unknown phone", async () => {
    const res = await request(app)
      .post("/auth/login")
      .send({ phone: "08099998888", password: "password123" });
    expect(res.status).toBe(401);
    expect(res.body.error.message).toBe("Invalid phone or password");
  });

  it("returns generic 401 for deactivated user", async () => {
    await prisma.user.updateMany({ data: { isActive: false } });
    const res = await request(app)
      .post("/auth/login")
      .send({ phone: TENANT.phone, password: TENANT.password });
    expect(res.status).toBe(401);
    expect(res.body.error.message).toBe("Invalid phone or password");
  });

  it("locks the account after 10 failed logins", async () => {
    for (let i = 0; i < 10; i += 1) {
      const res = await request(app)
        .post("/auth/login")
        .send({ phone: TENANT.phone, password: "wrong-password" });
      expect(res.status).toBe(401);
    }
    const locked = await request(app)
      .post("/auth/login")
      .send({ phone: TENANT.phone, password: TENANT.password });
    expect(locked.status).toBe(401);
    expect(locked.body.error.message).toBe("Invalid phone or password");

    const row = await prisma.user.findFirstOrThrow({ where: { phone: "+2348011112222" } });
    expect(row.lockedUntil).not.toBeNull();
    expect(row.lockedUntil!.getTime()).toBeGreaterThan(Date.now());
    expect(row.failedLoginAttempts).toBe(0);
  });

  it("allows login again after the lockout expires", async () => {
    await prisma.user.updateMany({
      data: { lockedUntil: new Date(Date.now() - 1000), failedLoginAttempts: 0 }
    });
    const res = await request(app)
      .post("/auth/login")
      .send({ phone: TENANT.phone, password: TENANT.password });
    expect(res.status).toBe(200);
    expect(typeof res.body.data.tokens.accessToken).toBe("string");
  });

  it("successful login resets the failed-attempt counter", async () => {
    await request(app)
      .post("/auth/login")
      .send({ phone: TENANT.phone, password: "wrong-password" })
      .expect(401);
    await request(app)
      .post("/auth/login")
      .send({ phone: TENANT.phone, password: TENANT.password })
      .expect(200);
    const row = await prisma.user.findFirstOrThrow({ where: { phone: "+2348011112222" } });
    expect(row.failedLoginAttempts).toBe(0);
    expect(row.lockedUntil).toBeNull();
  });
});

describe("POST /auth/refresh", () => {
  it("rotates tokens and revokes the old refresh token", async () => {
    const reg = await request(app).post("/auth/register").send(TENANT).expect(201);
    const oldRefresh = reg.body.data.tokens.refreshToken as string;

    const ref = await request(app).post("/auth/refresh").send({ refreshToken: oldRefresh });
    expect(ref.status).toBe(200);
    const newRefresh = ref.body.data.refreshToken as string;
    expect(newRefresh).not.toBe(oldRefresh);

    const reuse = await request(app).post("/auth/refresh").send({ refreshToken: oldRefresh });
    expect(reuse.status).toBe(401);

    const afterReuse = await request(app).post("/auth/refresh").send({ refreshToken: newRefresh });
    expect(afterReuse.status).toBe(401);
  });
});

describe("POST /auth/logout", () => {
  it("revokes the supplied refresh token; refresh then fails", async () => {
    const reg = await request(app).post("/auth/register").send(TENANT).expect(201);
    const refreshToken = reg.body.data.tokens.refreshToken as string;

    const out = await request(app).post("/auth/logout").send({ refreshToken });
    expect(out.status).toBe(204);

    const ref = await request(app).post("/auth/refresh").send({ refreshToken });
    expect(ref.status).toBe(401);
  });
});

describe("GET /auth/me", () => {
  it("returns the current user with a valid access token", async () => {
    const reg = await request(app).post("/auth/register").send(TENANT).expect(201);
    const accessToken = reg.body.data.tokens.accessToken as string;

    const me = await request(app)
      .get("/auth/me")
      .set("Authorization", `Bearer ${accessToken}`);
    expect(me.status).toBe(200);
    expect(me.body.data.phone).toBe("+2348011112222");
    expect(me.body.data).not.toHaveProperty("passwordHash");
  });

  it("returns 401 without an Authorization header", async () => {
    const res = await request(app).get("/auth/me");
    expect(res.status).toBe(401);
  });

  it("returns 401 with a malformed token", async () => {
    const res = await request(app)
      .get("/auth/me")
      .set("Authorization", "Bearer not-a-real-token");
    expect(res.status).toBe(401);
  });
});

describe("requireRole middleware", () => {
  function runGuard(
    role: "TENANT" | "LANDLORD" | "ADMIN" | undefined,
    allowed: ("TENANT" | "LANDLORD" | "ADMIN")[]
  ): { called: "next" | "error"; error?: unknown } {
    const guard = requireRole(...allowed);
    const req = { user: role ? { id: "u1", role } : undefined } as unknown as Request;
    const res = {} as Response;
    let outcome: { called: "next" | "error"; error?: unknown } | undefined;
    const next: NextFunction = (err?: unknown) => {
      outcome = err ? { called: "error", error: err } : { called: "next" };
    };
    guard(req, res, next);
    if (!outcome) throw new Error("guard did not call next");
    return outcome;
  }

  it("allows a matching role", () => {
    expect(runGuard("LANDLORD", ["LANDLORD"]).called).toBe("next");
  });

  it("rejects a non-matching role with 403", () => {
    const out = runGuard("TENANT", ["LANDLORD"]);
    expect(out.called).toBe("error");
    const err = out.error as { httpStatus?: number; code?: string };
    expect(err.httpStatus).toBe(403);
    expect(err.code).toBe("FORBIDDEN");
  });

  it("rejects an unauthenticated request with 401", () => {
    const out = runGuard(undefined, ["LANDLORD"]);
    expect(out.called).toBe("error");
    const err = out.error as { httpStatus?: number; code?: string };
    expect(err.httpStatus).toBe(401);
    expect(err.code).toBe("UNAUTHORIZED");
  });
});