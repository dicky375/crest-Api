import { describe, it, expect, beforeEach, afterAll } from "vitest";
import request from "supertest";
import { buildApp } from "../src/app.js";
import { prisma } from "../src/config/prisma.js";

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
  role: "TENANT" | "LANDLORD"
): Promise<{ token: string; userId: string }> {
  const res = await request(app)
    .post("/auth/register")
    .send({
      name: role,
      phone,
      password: "password123",
      role
    })
    .expect(201);
  return {
    token: res.body.data.tokens.accessToken as string,
    userId: res.body.data.user.id as string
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

async function seedPublishedListing(landlord: {
  token: string;
  userId: string;
}): Promise<string> {
  const areaId = await getGwaleAreaId();
  const createRes = await request(app)
    .post("/landlord/listings")
    .set("Authorization", `Bearer ${landlord.token}`)
    .send({
      title: "An inquiries test listing",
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
      status: "PUBLISHED",
      publishedAt: new Date(),
      expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)
    }
  });
  return id;
}

// ---- tests --------------------------------------------------------------

describe("POST /listings/:id/inquiries", () => {
  it("creates an inquiry for a PUBLISHED listing", async () => {
    const landlord = await register("08033330010", "LANDLORD");
    const tenant = await register("08011110110", "TENANT");
    const listingId = await seedPublishedListing(landlord);

    const res = await request(app)
      .post(`/listings/${listingId}/inquiries`)
      .set("Authorization", `Bearer ${tenant.token}`)
      .send({ message: "Hello I am interested in this apartment please." })
      .expect(201);
    expect(res.body.data.id).toBeTruthy();
    expect(res.body.data.status).toBe("NEW");
    expect(res.body.data.propertyId).toBe(listingId);
    expect(res.body.data.tenantId).toBe(tenant.userId);
    // phone defaults to the tenant's stored phone
    expect(res.body.data.phone).toBe("+2348011110110");
  });

  it("rejects a second NEW inquiry from the same tenant on the same listing (409)", async () => {
    const landlord = await register("08033330010", "LANDLORD");
    const tenant = await register("08011110110", "TENANT");
    const listingId = await seedPublishedListing(landlord);

    await request(app)
      .post(`/listings/${listingId}/inquiries`)
      .set("Authorization", `Bearer ${tenant.token}`)
      .send({ message: "First inquiry message here please." })
      .expect(201);

    const res = await request(app)
      .post(`/listings/${listingId}/inquiries`)
      .set("Authorization", `Bearer ${tenant.token}`)
      .send({ message: "Second inquiry message here please." });
    expect(res.status).toBe(409);
  });

  it("allows a new inquiry after the previous one is CONTACTED", async () => {
    const landlord = await register("08033330010", "LANDLORD");
    const tenant = await register("08011110110", "TENANT");
    const listingId = await seedPublishedListing(landlord);

    const first = await request(app)
      .post(`/listings/${listingId}/inquiries`)
      .set("Authorization", `Bearer ${tenant.token}`)
      .send({ message: "First inquiry message here please." })
      .expect(201);
    const inquiryId = first.body.data.id as string;

    await request(app)
      .patch(`/landlord/inquiries/${inquiryId}`)
      .set("Authorization", `Bearer ${landlord.token}`)
      .send({ status: "CONTACTED" })
      .expect(200);

    await request(app)
      .post(`/listings/${listingId}/inquiries`)
      .set("Authorization", `Bearer ${tenant.token}`)
      .send({ message: "A fresh inquiry message here please." })
      .expect(201);
  });

  it("rejects non-PUBLISHED listings with 404", async () => {
    const landlord = await register("08033330010", "LANDLORD");
    const tenant = await register("08011110110", "TENANT");
    const areaId = await getGwaleAreaId();
    const createRes = await request(app)
      .post("/landlord/listings")
      .set("Authorization", `Bearer ${landlord.token}`)
      .send({
        title: "A draft listing here",
        description:
          "A description of at least twenty characters in length for the listing.",
        type: "APARTMENT",
        price: 500000,
        rentPeriod: "YEARLY",
        areaId,
        address: "Some address, Kano",
        bedrooms: 2,
        bathrooms: 1,
        studentFriendly: false,
        negotiable: false,
        flexibleMoveIn: false,
        amenityIds: []
      })
      .expect(201);
    const draftId = createRes.body.data.id as string;

    await request(app)
      .post(`/listings/${draftId}/inquiries`)
      .set("Authorization", `Bearer ${tenant.token}`)
      .send({ message: "Hello I am interested in this apartment please." })
      .expect(404);
  });

  it("rejects LANDLORD (403) and unauthenticated (401)", async () => {
    const landlord = await register("08033330010", "LANDLORD");
    const tenant = await register("08011110110", "TENANT");
    const listingId = await seedPublishedListing(landlord);

    await request(app)
      .post(`/listings/${listingId}/inquiries`)
      .set("Authorization", `Bearer ${landlord.token}`)
      .send({ message: "Hello I am interested in this apartment please." })
      .expect(403);

    await request(app)
      .post(`/listings/${listingId}/inquiries`)
      .send({ message: "Hello I am interested in this apartment please." })
      .expect(401);
  });

  it("validates message length (400 on too short)", async () => {
    const landlord = await register("08033330010", "LANDLORD");
    const tenant = await register("08011110110", "TENANT");
    const listingId = await seedPublishedListing(landlord);

    await request(app)
      .post(`/listings/${listingId}/inquiries`)
      .set("Authorization", `Bearer ${tenant.token}`)
      .send({ message: "short" })
      .expect(400);
  });
});

describe("GET /me/inquiries", () => {
  it("returns only the caller's inquiries, paginated", async () => {
    const landlord = await register("08033330010", "LANDLORD");
    const tenant1 = await register("08011110110", "TENANT");
    const tenant2 = await register("08011110111", "TENANT");
    const listingId = await seedPublishedListing(landlord);

    await request(app)
      .post(`/listings/${listingId}/inquiries`)
      .set("Authorization", `Bearer ${tenant1.token}`)
      .send({ message: "Tenant one inquiry message here please." })
      .expect(201);
    await request(app)
      .post(`/listings/${listingId}/inquiries`)
      .set("Authorization", `Bearer ${tenant2.token}`)
      .send({ message: "Tenant two inquiry message here please." })
      .expect(201);

    const res = await request(app)
      .get("/me/inquiries")
      .set("Authorization", `Bearer ${tenant1.token}`)
      .expect(200);
    expect(res.body.data.length).toBe(1);
    expect(res.body.data[0].tenantId).toBe(tenant1.userId);
    expect(res.body.meta).toEqual({ page: 1, limit: 20, total: 1, totalPages: 1 });
  });
});

describe("GET /landlord/inquiries", () => {
  it("returns inquiries on the caller's listings only", async () => {
    const landlordA = await register("08033330010", "LANDLORD");
    const landlordB = await register("08033330011", "LANDLORD");
    const tenant = await register("08011110110", "TENANT");

    const listingA = await seedPublishedListing(landlordA);
    const listingB = await seedPublishedListing(landlordB);

    await request(app)
      .post(`/listings/${listingA}/inquiries`)
      .set("Authorization", `Bearer ${tenant.token}`)
      .send({ message: "Hello landlord A about listing A here." })
      .expect(201);
    await request(app)
      .post(`/listings/${listingB}/inquiries`)
      .set("Authorization", `Bearer ${tenant.token}`)
      .send({ message: "Hello landlord B about listing B here." })
      .expect(201);

    const res = await request(app)
      .get("/landlord/inquiries")
      .set("Authorization", `Bearer ${landlordA.token}`)
      .expect(200);
    expect(res.body.data.length).toBe(1);
    expect(res.body.data[0].propertyId).toBe(listingA);
  });

  it("filters by status and propertyId", async () => {
    const landlord = await register("08033330010", "LANDLORD");
    const tenant = await register("08011110110", "TENANT");
    const listingId = await seedPublishedListing(landlord);

    const first = await request(app)
      .post(`/listings/${listingId}/inquiries`)
      .set("Authorization", `Bearer ${tenant.token}`)
      .send({ message: "First inquiry message here please." })
      .expect(201);
    await request(app)
      .patch(`/landlord/inquiries/${first.body.data.id}`)
      .set("Authorization", `Bearer ${landlord.token}`)
      .send({ status: "CONTACTED" })
      .expect(200);

    const byStatus = await request(app)
      .get("/landlord/inquiries?status=CONTACTED")
      .set("Authorization", `Bearer ${landlord.token}`)
      .expect(200);
    expect(byStatus.body.data.length).toBe(1);
    expect(byStatus.body.data[0].status).toBe("CONTACTED");

    const byStatusNew = await request(app)
      .get("/landlord/inquiries?status=NEW")
      .set("Authorization", `Bearer ${landlord.token}`)
      .expect(200);
    expect(byStatusNew.body.data.length).toBe(0);

    const byProperty = await request(app)
      .get(`/landlord/inquiries?propertyId=${listingId}`)
      .set("Authorization", `Bearer ${landlord.token}`)
      .expect(200);
    expect(byProperty.body.data.length).toBe(1);
  });
});

describe("PATCH /landlord/inquiries/:id", () => {
  it("landlord B cannot update an inquiry on landlord A's listing (403)", async () => {
    const landlordA = await register("08033330010", "LANDLORD");
    const landlordB = await register("08033330011", "LANDLORD");
    const tenant = await register("08011110110", "TENANT");
    const listingId = await seedPublishedListing(landlordA);

    const inquiry = await request(app)
      .post(`/listings/${listingId}/inquiries`)
      .set("Authorization", `Bearer ${tenant.token}`)
      .send({ message: "Hello I am interested in this apartment please." })
      .expect(201);

    await request(app)
      .patch(`/landlord/inquiries/${inquiry.body.data.id}`)
      .set("Authorization", `Bearer ${landlordB.token}`)
      .send({ status: "CONTACTED" })
      .expect(403);
  });

  it("owner landlord can update status", async () => {
    const landlord = await register("08033330010", "LANDLORD");
    const tenant = await register("08011110110", "TENANT");
    const listingId = await seedPublishedListing(landlord);

    const inquiry = await request(app)
      .post(`/listings/${listingId}/inquiries`)
      .set("Authorization", `Bearer ${tenant.token}`)
      .send({ message: "Hello I am interested in this apartment please." })
      .expect(201);

    const res = await request(app)
      .patch(`/landlord/inquiries/${inquiry.body.data.id}`)
      .set("Authorization", `Bearer ${landlord.token}`)
      .send({ status: "CLOSED" })
      .expect(200);
    expect(res.body.data.status).toBe("CLOSED");
  });
});
