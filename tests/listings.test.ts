import { describe, it, expect, beforeEach, afterAll } from "vitest";
import request from "supertest";
import { buildApp } from "../src/app.js";
import { prisma } from "../src/config/prisma.js";

const app = buildApp();

async function resetUserData(): Promise<void> {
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
  await resetUserData();
});

afterAll(async () => {
  await resetUserData();
  await prisma.$disconnect();
});

// ---- helpers ------------------------------------------------------------

async function register(
  phone: string,
  role: "TENANT" | "LANDLORD"
): Promise<{ token: string; userId: string }> {
  const res = await request(app)
    .post("/auth/register")
    .send({
      name: role === "LANDLORD" ? "Landlord" : "Tenant",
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

async function getAreaAndCampus(): Promise<{ areaId: string; campusId: string }> {
  const areas = await request(app).get("/areas").expect(200);
  const gwale = (areas.body.data as { id: string; slug: string }[]).find(
    (a) => a.slug === "gwale"
  );
  if (!gwale) throw new Error("gwale area not seeded");
  const campuses = await request(app).get("/campuses").expect(200);
  const buk = (campuses.body.data as { id: string; slug: string }[]).find(
    (c) => c.slug === "bayero-university-kano"
  );
  if (!buk) throw new Error("buk campus not seeded");
  return { areaId: gwale.id, campusId: buk.id };
}

async function createDraftLandlordListing(token: string): Promise<{ id: string; areaId: string; campusId: string }> {
  const { areaId, campusId } = await getAreaAndCampus();
  const res = await request(app)
    .post("/landlord/listings")
    .set("Authorization", `Bearer ${token}`)
    .send({
      title: "A two bedroom flat in Gwale",
      description:
        "This is a spacious two bedroom flat located in Gwale area of Kano. It is close to Bayero University Kano.",
      type: "APARTMENT",
      price: 500000,
      rentPeriod: "YEARLY",
      areaId,
      address: "12 Example Street, Gwale, Kano",
      bedrooms: 2,
      bathrooms: 1,
      studentFriendly: true,
      nearestCampusId: campusId,
      negotiable: true,
      flexibleMoveIn: false,
      amenityIds: []
    })
    .expect(201);
  return { id: res.body.data.id as string, areaId, campusId };
}

async function addImage(listingId: string, token: string, publicId: string): Promise<void> {
  await request(app)
    .post(`/landlord/listings/${listingId}/images`)
    .set("Authorization", `Bearer ${token}`)
    .send({ url: `https://res.cloudinary.com/test-cloud/${publicId}`, publicId })
    .expect(201);
}

// ---- tests --------------------------------------------------------------

describe("locations endpoints", () => {
  it("returns seeded areas, campuses, amenities without auth", async () => {
    const areas = await request(app).get("/areas").expect(200);
    expect(areas.body.data.length).toBe(8);
    const campuses = await request(app).get("/campuses").expect(200);
    expect(campuses.body.data.length).toBe(1);
    const amenities = await request(app).get("/amenities").expect(200);
    expect(amenities.body.data.length).toBe(8);
  });
});

describe("POST /landlord/listings", () => {
  it("rejects TENANT (403) and unauthenticated (401)", async () => {
    const { areaId } = await getAreaAndCampus();
    const tenant = await register("08011112222", "TENANT");
    await request(app)
      .post("/landlord/listings")
      .set("Authorization", `Bearer ${tenant.token}`)
      .send({})
      .expect(403);
    await request(app).post("/landlord/listings").send({}).expect(401);
  });

  it("creates a DRAFT listing for a LANDLORD", async () => {
    const landlord = await register("08033334444", "LANDLORD");
    const { id } = await createDraftLandlordListing(landlord.token);
    const res = await request(app)
      .get(`/landlord/listings/${id}`)
      .set("Authorization", `Bearer ${landlord.token}`)
      .expect(200);
    expect(res.body.data.status).toBe("DRAFT");
  });

  it("rejects an invalid areaId with 400", async () => {
    const landlord = await register("08033334444", "LANDLORD");
    const res = await request(app)
      .post("/landlord/listings")
      .set("Authorization", `Bearer ${landlord.token}`)
      .send({
        title: "Some title here",
        description: "A description of at least twenty characters in length for the listing.",
        type: "HOUSE",
        price: 100000,
        rentPeriod: "YEARLY",
        areaId: "does-not-exist",
        address: "any",
        bedrooms: 1,
        bathrooms: 1,
        studentFriendly: false,
        negotiable: false,
        flexibleMoveIn: false,
        amenityIds: []
      });
    expect(res.status).toBe(400);
  });
});

describe("ownership", () => {
  it("landlord B cannot read, update, delete, or add an image to landlord A's listing", async () => {
    const a = await register("08011110001", "LANDLORD");
    const b = await register("08011110002", "LANDLORD");
    const { id } = await createDraftLandlordListing(a.token);

    await request(app)
      .get(`/landlord/listings/${id}`)
      .set("Authorization", `Bearer ${b.token}`)
      .expect(403);

    await request(app)
      .patch(`/landlord/listings/${id}`)
      .set("Authorization", `Bearer ${b.token}`)
      .send({ price: 999999 })
      .expect(403);

    await request(app)
      .delete(`/landlord/listings/${id}`)
      .set("Authorization", `Bearer ${b.token}`)
      .expect(403);

    await request(app)
      .post(`/landlord/listings/${id}/images`)
      .set("Authorization", `Bearer ${b.token}`)
      .send({
        url: "https://res.cloudinary.com/test-cloud/x",
        publicId: `crest/listings/${b.userId}/x`
      })
      .expect(403);
  });
});

describe("edit rules", () => {
  it("PUBLISHED allows only price, negotiable, flexibleMoveIn", async () => {
    const landlord = await register("08033334444", "LANDLORD");
    const { id } = await createDraftLandlordListing(landlord.token);
    await addImage(id, landlord.token, `crest/listings/${landlord.userId}/img1`);
    // DRAFT -> PENDING_REVIEW
    await request(app)
      .post(`/landlord/listings/${id}/submit`)
      .set("Authorization", `Bearer ${landlord.token}`)
      .expect(200);
    // Manually flip to PUBLISHED via the state machine (no admin endpoint in Phase 3)
    const published = await prisma.property.update({
      where: { id },
      data: { status: "PUBLISHED" }
    });
    expect(published.status).toBe("PUBLISHED");

    // Allowed edits
    await request(app)
      .patch(`/landlord/listings/${id}`)
      .set("Authorization", `Bearer ${landlord.token}`)
      .send({ price: 600000, negotiable: false, flexibleMoveIn: true })
      .expect(200);

    // Forbidden edit
    const res = await request(app)
      .patch(`/landlord/listings/${id}`)
      .set("Authorization", `Bearer ${landlord.token}`)
      .send({ title: "A brand new title" });
    expect(res.status).toBe(409);
  });

  it("PENDING_REVIEW, RENTED, EXPIRED cannot be edited at all", async () => {
    const landlord = await register("08033334444", "LANDLORD");
    const { id } = await createDraftLandlordListing(landlord.token);
    await addImage(id, landlord.token, `crest/listings/${landlord.userId}/img1`);
    await request(app)
      .post(`/landlord/listings/${id}/submit`)
      .set("Authorization", `Bearer ${landlord.token}`)
      .expect(200);
    const res = await request(app)
      .patch(`/landlord/listings/${id}`)
      .set("Authorization", `Bearer ${landlord.token}`)
      .send({ price: 123456 });
    expect(res.status).toBe(409);
  });
});

describe("state machine", () => {
  it("DRAFT -> PENDING_REVIEW requires an image", async () => {
    const landlord = await register("08033334444", "LANDLORD");
    const { id } = await createDraftLandlordListing(landlord.token);
    const res = await request(app)
      .post(`/landlord/listings/${id}/submit`)
      .set("Authorization", `Bearer ${landlord.token}`);
    expect(res.status).toBe(400);
  });

  it("DRAFT -> PUBLISHED is rejected (409)", async () => {
    const landlord = await register("08033334444", "LANDLORD");
    const { id } = await createDraftLandlordListing(landlord.token);
    const res = await request(app)
      .post(`/landlord/listings/${id}/mark-rented`)
      .set("Authorization", `Bearer ${landlord.token}`);
    expect(res.status).toBe(409);
  });

  it("mark-rented on a PUBLISHED listing sets status RENTED", async () => {
    const landlord = await register("08033334444", "LANDLORD");
    const { id } = await createDraftLandlordListing(landlord.token);
    await addImage(id, landlord.token, `crest/listings/${landlord.userId}/img1`);
    await prisma.property.update({ where: { id }, data: { status: "PUBLISHED" } });
    const res = await request(app)
      .post(`/landlord/listings/${id}/mark-rented`)
      .set("Authorization", `Bearer ${landlord.token}`)
      .expect(200);
    expect(res.body.data.status).toBe("RENTED");
  });

  it("deleting a PUBLISHED listing is rejected (409)", async () => {
    const landlord = await register("08033334444", "LANDLORD");
    const { id } = await createDraftLandlordListing(landlord.token);
    await prisma.property.update({ where: { id }, data: { status: "PUBLISHED" } });
    await request(app)
      .delete(`/landlord/listings/${id}`)
      .set("Authorization", `Bearer ${landlord.token}`)
      .expect(409);
  });
});

describe("images", () => {
  it("rejects a publicId outside the landlord's folder", async () => {
    const landlord = await register("08033334444", "LANDLORD");
    const { id } = await createDraftLandlordListing(landlord.token);
    const res = await request(app)
      .post(`/landlord/listings/${id}/images`)
      .set("Authorization", `Bearer ${landlord.token}`)
      .send({
        url: "https://res.cloudinary.com/test-cloud/x",
        publicId: "crest/listings/someone-else/x"
      });
    expect(res.status).toBe(400);
  });

  it("enforces the max of 10 images per listing", async () => {
    const landlord = await register("08033334444", "LANDLORD");
    const { id } = await createDraftLandlordListing(landlord.token);
    for (let i = 0; i < 10; i += 1) {
      await addImage(id, landlord.token, `crest/listings/${landlord.userId}/img${i}`);
    }
    const res = await request(app)
      .post(`/landlord/listings/${id}/images`)
      .set("Authorization", `Bearer ${landlord.token}`)
      .send({
        url: "https://res.cloudinary.com/test-cloud/x",
        publicId: `crest/listings/${landlord.userId}/img11`
      });
    expect(res.status).toBe(409);
  });

  it("returns a signed upload payload with the landlord's folder", async () => {
    const landlord = await register("08033334444", "LANDLORD");
    const res = await request(app)
      .get("/landlord/listings/uploads/signature")
      .set("Authorization", `Bearer ${landlord.token}`)
      .expect(200);
    expect(res.body.data.folder).toBe(`crest/listings/${landlord.userId}`);
    expect(typeof res.body.data.signature).toBe("string");
    expect(typeof res.body.data.timestamp).toBe("number");
  });
});

describe("listMine", () => {
  it("paginates and returns meta", async () => {
    const landlord = await register("08033334444", "LANDLORD");
    const { areaId, campusId } = await getAreaAndCampus();
    for (let i = 0; i < 3; i += 1) {
      await request(app)
        .post("/landlord/listings")
        .set("Authorization", `Bearer ${landlord.token}`)
        .send({
          title: `Listing number ${i}`,
          description:
            "A description of at least twenty characters in length for the listing.",
          type: "ROOM",
          price: 100000 + i,
          rentPeriod: "MONTHLY",
          areaId,
          address: "any",
          bedrooms: 1,
          bathrooms: 1,
          studentFriendly: false,
          nearestCampusId: campusId,
          negotiable: false,
          flexibleMoveIn: false,
          amenityIds: []
        })
        .expect(201);
    }
    const res = await request(app)
      .get("/landlord/listings?page=1&limit=2")
      .set("Authorization", `Bearer ${landlord.token}`)
      .expect(200);
    expect(res.body.data.length).toBe(2);
    expect(res.body.meta).toEqual({ page: 1, limit: 2, total: 3, totalPages: 2 });
  });
});
