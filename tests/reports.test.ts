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
    .send({ name: role, phone, password: "password123", role })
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
      title: "A report tests listing",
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

describe("POST /listings/:id/report", () => {
  it("creates a report from any authenticated role", async () => {
    const landlord = await register("08033330030", "LANDLORD");
    const tenant = await register("08011110130", "TENANT");
    const listingId = await seedPublishedListing(landlord);

    const res = await request(app)
      .post(`/listings/${listingId}/report`)
      .set("Authorization", `Bearer ${tenant.token}`)
      .send({ reason: "The price looks suspicious and the photos are copied." })
      .expect(201);
    expect(res.body.data.status).toBe("OPEN");
    expect(res.body.data.propertyId).toBe(listingId);
    expect(res.body.data.reporterId).toBe(tenant.userId);
  });

  it("rejects a second OPEN report from the same user on the same listing (409)", async () => {
    const landlord = await register("08033330030", "LANDLORD");
    const tenant = await register("08011110130", "TENANT");
    const listingId = await seedPublishedListing(landlord);

    await request(app)
      .post(`/listings/${listingId}/report`)
      .set("Authorization", `Bearer ${tenant.token}`)
      .send({ reason: "The price looks suspicious and the photos are copied." })
      .expect(201);

    const res = await request(app)
      .post(`/listings/${listingId}/report`)
      .set("Authorization", `Bearer ${tenant.token}`)
      .send({ reason: "Reporting again with a slightly different reason." });
    expect(res.status).toBe(409);
  });

  it("rejects unauthenticated with 401", async () => {
    const landlord = await register("08033330030", "LANDLORD");
    const listingId = await seedPublishedListing(landlord);

    await request(app)
      .post(`/listings/${listingId}/report`)
      .send({ reason: "The price looks suspicious and the photos are copied." })
      .expect(401);
  });

  it("validates reason length (400 on too short)", async () => {
    const landlord = await register("08033330030", "LANDLORD");
    const tenant = await register("08011110130", "TENANT");
    const listingId = await seedPublishedListing(landlord);

    await request(app)
      .post(`/listings/${listingId}/report`)
      .set("Authorization", `Bearer ${tenant.token}`)
      .send({ reason: "short" })
      .expect(400);
  });

  it("returns 404 for a non-PUBLISHED listing", async () => {
    const landlord = await register("08033330030", "LANDLORD");
    const tenant = await register("08011110130", "TENANT");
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

    await request(app)
      .post(`/listings/${createRes.body.data.id}/report`)
      .set("Authorization", `Bearer ${tenant.token}`)
      .send({ reason: "The price looks suspicious and the photos are copied." })
      .expect(404);
  });
});
