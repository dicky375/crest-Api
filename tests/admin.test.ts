import { describe, it, expect, beforeEach, afterAll } from "vitest";
import request from "supertest";
import bcrypt from "bcrypt";
import { normalisePhone } from "../src/lib/phone.js";
import { buildApp } from "../src/app.js";
import { prisma } from "../src/config/prisma.js";
import { expireListings } from "../src/jobs/expiry.js";

const app = buildApp();

async function resetAll(): Promise<void> {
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
  await resetAll();
});

afterAll(async () => {
  await resetAll();
  await prisma.$disconnect();
});

async function register(
  phone: string,
  role: "TENANT" | "LANDLORD" | "ADMIN"
): Promise<{ token: string; userId: string; refreshToken: string }> {
  if (role === "ADMIN") {
    // Registration never allows ADMIN — create directly.
    const passwordHash = await bcrypt.hash("password123", 12);
    const phoneNorm = normalisePhone(phone);
    const user = await prisma.user.create({
      data: {
        phone: phoneNorm,
        name: "Admin",
        passwordHash,
        role: "ADMIN",
        isActive: true,
        isVerified: true
      }
    });
    const login = await request(app)
      .post("/auth/login")
      .send({ phone, password: "password123" })
      .expect(200);
    return {
      token: login.body.data.tokens.accessToken as string,
      userId: user.id,
      refreshToken: login.body.data.tokens.refreshToken as string
    };
  }
  const res = await request(app)
    .post("/auth/register")
    .send({ name: role, phone, password: "password123", role })
    .expect(201);
  return {
    token: res.body.data.tokens.accessToken as string,
    userId: res.body.data.user.id as string,
    refreshToken: res.body.data.tokens.refreshToken as string
  };
}

async function getGwaleAreaId(): Promise<string> {
  const res = await request(app).get("/areas").expect(200);
  const gwale = (res.body.data as { id: string; slug: string }[]).find(
    (a) => a.slug === "gwale"
  );
  if (!gwale) throw new Error("gwale area not seeded");
  return gwale.id;
}

async function seedListing(
  landlord: { token: string; userId: string },
  status: "DRAFT" | "PENDING_REVIEW" | "PUBLISHED" | "RENTED" | "REJECTED" | "EXPIRED",
  opts: { expiresAt?: Date } = {}
): Promise<string> {
  const areaId = await getGwaleAreaId();
  const createRes = await request(app)
    .post("/landlord/listings")
    .set("Authorization", `Bearer ${landlord.token}`)
    .send({
      title: "An admin tests listing",
      description:
        "A description of at least twenty characters in length for the listing.",
      type: "APARTMENT",
      price: 500000,
      rentPeriod: "YEARLY",
      areaId,
      address: "Some address, Kano",
      bedrooms: 2,
      bathrooms: 1,
      studentFriendly: true,
      negotiable: false,
      flexibleMoveIn: false,
      amenityIds: []
    })
    .expect(201);
  const id = createRes.body.data.id as string;
  await request(app)
    .post(`/landlord/listings/${id}/images`)
    .set("Authorization", `Bearer ${landlord.token}`)
    .send({
      url: `https://res.cloudinary.com/test-cloud/crest/listings/${landlord.userId}/img-${id}`,
      publicId: `crest/listings/${landlord.userId}/img-${id}`
    })
    .expect(201);
  await prisma.property.update({
    where: { id },
    data: {
      status,
      publishedAt: status === "PUBLISHED" ? new Date() : null,
      expiresAt:
        status === "PUBLISHED"
          ? opts.expiresAt ?? new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)
          : null
    }
  });
  return id;
}

// ---- tests --------------------------------------------------------------

describe("GET /admin/listings auth", () => {
  it("returns 403 for a TENANT and 401 without a token", async () => {
    const tenant = await register("08011110300", "TENANT");
    await request(app)
      .get("/admin/listings")
      .set("Authorization", `Bearer ${tenant.token}`)
      .expect(403);
    await request(app).get("/admin/listings").expect(401);
  });

  it("returns 200 with a paginated list for an ADMIN", async () => {
    const admin = await register("08099990001", "ADMIN");
    const res = await request(app)
      .get("/admin/listings?status=PENDING_REVIEW")
      .set("Authorization", `Bearer ${admin.token}`)
      .expect(200);
    expect(Array.isArray(res.body.data)).toBe(true);
    expect(res.body.meta).toEqual({ page: 1, limit: 20, total: 0, totalPages: 1 });
  });
});

describe("POST /admin/listings/:id/approve", () => {
  it("approves a PENDING_REVIEW listing and sets publishedAt + expiresAt", async () => {
    const admin = await register("08099990001", "ADMIN");
    const landlord = await register("08033330400", "LANDLORD");
    const id = await seedListing(landlord, "PENDING_REVIEW");

    const before = Date.now();
    const res = await request(app)
      .post(`/admin/listings/${id}/approve`)
      .set("Authorization", `Bearer ${admin.token}`)
      .expect(200);

    expect(res.body.data.status).toBe("PUBLISHED");
    expect(res.body.data.publishedAt).toBeTruthy();
    expect(res.body.data.expiresAt).toBeTruthy();

    const publishedAt = new Date(res.body.data.publishedAt).getTime();
    const expiresAt = new Date(res.body.data.expiresAt).getTime();
    expect(publishedAt).toBeGreaterThanOrEqual(before - 1000);
    // ~30 days from now
    const thirtyDays = 30 * 24 * 60 * 60 * 1000;
    expect(Math.abs(expiresAt - publishedAt - thirtyDays)).toBeLessThan(5000);
  });

  it("rejects approving a DRAFT listing with 409", async () => {
    const admin = await register("08099990001", "ADMIN");
    const landlord = await register("08033330400", "LANDLORD");
    const id = await seedListing(landlord, "DRAFT");

    await request(app)
      .post(`/admin/listings/${id}/approve`)
      .set("Authorization", `Bearer ${admin.token}`)
      .expect(409);
  });
});

describe("POST /admin/listings/:id/reject", () => {
  it("requires a reason (400 without it)", async () => {
    const admin = await register("08099990001", "ADMIN");
    const landlord = await register("08033330400", "LANDLORD");
    const id = await seedListing(landlord, "PENDING_REVIEW");

    await request(app)
      .post(`/admin/listings/${id}/reject`)
      .set("Authorization", `Bearer ${admin.token}`)
      .send({})
      .expect(400);
  });

  it("rejects with a reason and stores the reason", async () => {
    const admin = await register("08099990001", "ADMIN");
    const landlord = await register("08033330400", "LANDLORD");
    const id = await seedListing(landlord, "PENDING_REVIEW");

    const res = await request(app)
      .post(`/admin/listings/${id}/reject`)
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ reason: "Photos do not match the address" })
      .expect(200);
    expect(res.body.data.status).toBe("REJECTED");
    expect(res.body.data.rejectionReason).toBe("Photos do not match the address");
  });
});

describe("verification flow", () => {
  it("LANDLORD submits, admin approves, User.isVerified becomes true", async () => {
    const admin = await register("08099990001", "ADMIN");
    const landlord = await register("08033330400", "LANDLORD");

    const submitRes = await request(app)
      .post("/landlord/verification")
      .set("Authorization", `Bearer ${landlord.token}`)
      .send({
        documents: [
          {
            url: "https://res.cloudinary.com/test-cloud/crest/verifications/doc1.pdf",
            publicId: `crest/verifications/${landlord.userId}/doc1`,
            label: "Certificate of ownership"
          }
        ]
      })
      .expect(201);
    const verificationId = submitRes.body.data.id as string;

    // Second submission while PENDING → 409
    await request(app)
      .post("/landlord/verification")
      .set("Authorization", `Bearer ${landlord.token}`)
      .send({
        documents: [
          {
            url: "https://res.cloudinary.com/test-cloud/crest/verifications/doc2.pdf",
            publicId: `crest/verifications/${landlord.userId}/doc2`,
            label: "Second attempt"
          }
        ]
      })
      .expect(409);

    await request(app)
      .post(`/admin/verifications/${verificationId}/approve`)
      .set("Authorization", `Bearer ${admin.token}`)
      .expect(200);

    const user = await prisma.user.findUniqueOrThrow({
      where: { id: landlord.userId },
      select: { isVerified: true }
    });
    expect(user.isVerified).toBe(true);
  });

  it("admin reject sets the note and leaves isVerified false", async () => {
    const admin = await register("08099990001", "ADMIN");
    const landlord = await register("08033330400", "LANDLORD");

    const submitRes = await request(app)
      .post("/landlord/verification")
      .set("Authorization", `Bearer ${landlord.token}`)
      .send({
        documents: [
          {
            url: "https://res.cloudinary.com/test-cloud/crest/verifications/doc1.pdf",
            publicId: `crest/verifications/${landlord.userId}/doc1`,
            label: "Certificate of ownership"
          }
        ]
      })
      .expect(201);
    const verificationId = submitRes.body.data.id as string;

    const rejRes = await request(app)
      .post(`/admin/verifications/${verificationId}/reject`)
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ note: "Document is unreadable" })
      .expect(200);
    expect(rejRes.body.data.status).toBe("REJECTED");
    expect(rejRes.body.data.note).toBe("Document is unreadable");

    const user = await prisma.user.findUniqueOrThrow({
      where: { id: landlord.userId },
      select: { isVerified: true }
    });
    expect(user.isVerified).toBe(false);
  });
});

describe("admin reports queue", () => {
  it("lists OPEN reports, resolves them, and rejects re-resolving", async () => {
    const admin = await register("08099990001", "ADMIN");
    const landlord = await register("08033330400", "LANDLORD");
    const tenant = await register("08011110300", "TENANT");
    const listingId = await seedListing(landlord, "PUBLISHED");

    await request(app)
      .post(`/listings/${listingId}/report`)
      .set("Authorization", `Bearer ${tenant.token}`)
      .send({ reason: "The listing looks like a scam, please check it." })
      .expect(201);

    const queue = await request(app)
      .get("/admin/reports?status=OPEN")
      .set("Authorization", `Bearer ${admin.token}`)
      .expect(200);
    expect(queue.body.data.length).toBe(1);
    const reportId = queue.body.data[0].id as string;

    const resolved = await request(app)
      .patch(`/admin/reports/${reportId}`)
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ status: "RESOLVED" })
      .expect(200);
    expect(resolved.body.data.status).toBe("RESOLVED");

    // Re-resolving → 409
    await request(app)
      .patch(`/admin/reports/${reportId}`)
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ status: "DISMISSED" })
      .expect(409);
  });
});

describe("PATCH /admin/users/:id/active", () => {
  it("deactivating a user revokes their refresh tokens and blocks login", async () => {
    const admin = await register("08099990001", "ADMIN");
    const tenant = await register("08011110300", "TENANT");

    const res = await request(app)
      .patch(`/admin/users/${tenant.userId}/active`)
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ isActive: false })
      .expect(200);
    expect(res.body.data.isActive).toBe(false);

    const activeTokens = await prisma.refreshToken.count({
      where: { userId: tenant.userId, revokedAt: null }
    });
    expect(activeTokens).toBe(0);

    await request(app)
      .post("/auth/login")
      .send({ phone: "08011110300", password: "password123" })
      .expect(401);
  });

  it("an admin cannot deactivate their own account (409)", async () => {
    const admin = await register("08099990001", "ADMIN");
    const res = await request(app)
      .patch(`/admin/users/${admin.userId}/active`)
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ isActive: false });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("CONFLICT");
  });

  it("re-activating a user allows login again", async () => {
    const admin = await register("08099990001", "ADMIN");
    const tenant = await register("08011110300", "TENANT");

    await request(app)
      .patch(`/admin/users/${tenant.userId}/active`)
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ isActive: false })
      .expect(200);
    await request(app)
      .patch(`/admin/users/${tenant.userId}/active`)
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ isActive: true })
      .expect(200);

    await request(app)
      .post("/auth/login")
      .send({ phone: "08011110300", password: "password123" })
      .expect(200);
  });
});

describe("expireListings()", () => {
  it("flips PUBLISHED listings with expiresAt in the past to EXPIRED, leaves others", async () => {
    const landlord = await register("08033330400", "LANDLORD");
    const expiredId = await seedListing(landlord, "PUBLISHED", {
      expiresAt: new Date(Date.now() - 60_000)
    });
    const activeId = await seedListing(landlord, "PUBLISHED", {
      expiresAt: new Date(Date.now() + 60_000 * 60 * 24)
    });
    const draftId = await seedListing(landlord, "DRAFT");

    const count = await expireListings();
    expect(count).toBe(1);

    const expired = await prisma.property.findUniqueOrThrow({
      where: { id: expiredId },
      select: { status: true }
    });
    expect(expired.status).toBe("EXPIRED");

    const active = await prisma.property.findUniqueOrThrow({
      where: { id: activeId },
      select: { status: true }
    });
    expect(active.status).toBe("PUBLISHED");

    const draft = await prisma.property.findUniqueOrThrow({
      where: { id: draftId },
      select: { status: true }
    });
    expect(draft.status).toBe("DRAFT");
  });
});
