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
      title: "A saved tests listing",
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

describe("saved listings", () => {
  it("POST save is idempotent — saving twice returns success both times with one row", async () => {
    const landlord = await register("08033330020", "LANDLORD");
    const tenant = await register("08011110120", "TENANT");
    const listingId = await seedPublishedListing(landlord);

    const first = await request(app)
      .post(`/listings/${listingId}/save`)
      .set("Authorization", `Bearer ${tenant.token}`)
      .expect(201);
    expect(first.body.data.propertyId).toBe(listingId);

    const second = await request(app)
      .post(`/listings/${listingId}/save`)
      .set("Authorization", `Bearer ${tenant.token}`)
      .expect(201);
    expect(second.body.data.id).toBe(first.body.data.id);

    const count = await prisma.savedProperty.count({
      where: { tenantId: tenant.userId }
    });
    expect(count).toBe(1);
  });

  it("GET /me/saved lists the tenant's saved listings, paginated", async () => {
    const landlord = await register("08033330020", "LANDLORD");
    const tenant = await register("08011110120", "TENANT");
    const listingId = await seedPublishedListing(landlord);

    await request(app)
      .post(`/listings/${listingId}/save`)
      .set("Authorization", `Bearer ${tenant.token}`)
      .expect(201);

    const res = await request(app)
      .get("/me/saved")
      .set("Authorization", `Bearer ${tenant.token}`)
      .expect(200);
    expect(res.body.data.length).toBe(1);
    expect(res.body.data[0].propertyId).toBe(listingId);
    expect(res.body.data[0].property.status).toBe("PUBLISHED");
    expect(res.body.meta).toEqual({ page: 1, limit: 20, total: 1, totalPages: 1 });
  });

  it("DELETE /listings/:id/save removes the saved item", async () => {
    const landlord = await register("08033330020", "LANDLORD");
    const tenant = await register("08011110120", "TENANT");
    const listingId = await seedPublishedListing(landlord);

    await request(app)
      .post(`/listings/${listingId}/save`)
      .set("Authorization", `Bearer ${tenant.token}`)
      .expect(201);

    await request(app)
      .delete(`/listings/${listingId}/save`)
      .set("Authorization", `Bearer ${tenant.token}`)
      .expect(204);

    const res = await request(app)
      .get("/me/saved")
      .set("Authorization", `Bearer ${tenant.token}`)
      .expect(200);
    expect(res.body.data.length).toBe(0);
  });

  it("saving a non-PUBLISHED listing returns 404", async () => {
    const landlord = await register("08033330020", "LANDLORD");
    const tenant = await register("08011110120", "TENANT");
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
      .post(`/listings/${createRes.body.data.id}/save`)
      .set("Authorization", `Bearer ${tenant.token}`)
      .expect(404);
  });

  it("only TENANT can save (LANDLORD gets 403, unauth gets 401)", async () => {
    const landlord = await register("08033330020", "LANDLORD");
    const listingId = await seedPublishedListing(landlord);

    await request(app)
      .post(`/listings/${listingId}/save`)
      .set("Authorization", `Bearer ${landlord.token}`)
      .expect(403);

    await request(app)
      .post(`/listings/${listingId}/save`)
      .expect(401);
  });
});
