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

async function getIds(): Promise<{
  gwaleAreaId: string;
  faggeAreaId: string;
  bukCampusId: string;
  electricityAmenityId: string;
}> {
  const areas = await request(app).get("/areas").expect(200);
  const areaList = areas.body.data as { id: string; slug: string }[];
  const gwale = areaList.find((a) => a.slug === "gwale");
  const fagge = areaList.find((a) => a.slug === "fagge");
  if (!gwale || !fagge) throw new Error("areas not seeded");
  const campuses = await request(app).get("/campuses").expect(200);
  const buk = (campuses.body.data as { id: string; slug: string }[]).find(
    (c) => c.slug === "bayero-university-kano"
  );
  if (!buk) throw new Error("campus not seeded");
  const amenities = await request(app).get("/amenities").expect(200);
  const electricity = (amenities.body.data as { id: string; slug: string }[]).find(
    (a) => a.slug === "electricity"
  );
  if (!electricity) throw new Error("amenity not seeded");
  return {
    gwaleAreaId: gwale.id,
    faggeAreaId: fagge.id,
    bukCampusId: buk.id,
    electricityAmenityId: electricity.id
  };
}

interface SeedListingInput {
  token: string;
  userId: string;
  title: string;
  price: number;
  type: "HOUSE" | "APARTMENT" | "ROOM" | "SELF_CONTAIN";
  rentPeriod?: "MONTHLY" | "YEARLY";
  bedrooms: number;
  bathrooms?: number;
  studentFriendly?: boolean;
  negotiable?: boolean;
  flexibleMoveIn?: boolean;
  areaId: string;
  campusId?: string;
  amenityIds?: string[];
  status?: "PUBLISHED" | "DRAFT" | "PENDING_REVIEW" | "RENTED" | "REJECTED" | "EXPIRED";
  publishedAt?: Date;
  expiresAt?: Date;
}

async function seedListing(input: SeedListingInput): Promise<string> {
  const createRes = await request(app)
    .post("/landlord/listings")
    .set("Authorization", `Bearer ${input.token}`)
    .send({
      title: input.title,
      description:
        "A description of at least twenty characters in length for the listing.",
      type: input.type,
      price: input.price,
      rentPeriod: input.rentPeriod ?? "YEARLY",
      areaId: input.areaId,
      address: "Some address, Kano",
      bedrooms: input.bedrooms,
      bathrooms: input.bathrooms ?? 1,
      studentFriendly: input.studentFriendly ?? false,
      nearestCampusId: input.campusId,
      negotiable: input.negotiable ?? false,
      flexibleMoveIn: input.flexibleMoveIn ?? false,
      amenityIds: input.amenityIds ?? []
    })
    .expect(201);
  const id = createRes.body.data.id as string;

  // Add one image so the fixture is well-formed.
  await request(app)
    .post(`/landlord/listings/${id}/images`)
    .set("Authorization", `Bearer ${input.token}`)
    .send({
      url: `https://res.cloudinary.com/test-cloud/crest/listings/${input.userId}/img-${id}`,
      publicId: `crest/listings/${input.userId}/img-${id}`
    })
    .expect(201);

  const status = input.status ?? "PUBLISHED";
  const publishedAt = input.publishedAt ?? new Date();
  const expiresAt =
    input.expiresAt ?? new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);

  await prisma.property.update({
    where: { id },
    data: {
      status,
      publishedAt: status === "PUBLISHED" ? publishedAt : null,
      expiresAt: status === "PUBLISHED" ? expiresAt : null
    }
  });

  return id;
}

// ---- tests --------------------------------------------------------------

describe("GET /listings visibility", () => {
  it("returns an empty list when there are no published listings", async () => {
    const res = await request(app).get("/listings").expect(200);
    expect(res.body.data).toEqual([]);
    expect(res.body.meta).toEqual({ page: 1, limit: 20, total: 0, totalPages: 1 });
  });

  it("hides DRAFT, PENDING_REVIEW, RENTED, REJECTED and EXPIRED listings", async () => {
    const landlord = await register("08033330001", "LANDLORD");
    const { gwaleAreaId } = await getIds();

    await seedListing({
      token: landlord.token,
      userId: landlord.userId,
      title: "A PUBLISHED listing one",
      price: 500000,
      type: "APARTMENT",
      bedrooms: 2,
      areaId: gwaleAreaId,
      status: "PUBLISHED"
    });
    await seedListing({
      token: landlord.token,
      userId: landlord.userId,
      title: "A DRAFT listing here",
      price: 500000,
      type: "APARTMENT",
      bedrooms: 2,
      areaId: gwaleAreaId,
      status: "DRAFT"
    });
    await seedListing({
      token: landlord.token,
      userId: landlord.userId,
      title: "A PENDING listing here",
      price: 500000,
      type: "APARTMENT",
      bedrooms: 2,
      areaId: gwaleAreaId,
      status: "PENDING_REVIEW"
    });
    await seedListing({
      token: landlord.token,
      userId: landlord.userId,
      title: "A RENTED listing here",
      price: 500000,
      type: "APARTMENT",
      bedrooms: 2,
      areaId: gwaleAreaId,
      status: "RENTED"
    });
    await seedListing({
      token: landlord.token,
      userId: landlord.userId,
      title: "A REJECTED listing x",
      price: 500000,
      type: "APARTMENT",
      bedrooms: 2,
      areaId: gwaleAreaId,
      status: "REJECTED"
    });
    await seedListing({
      token: landlord.token,
      userId: landlord.userId,
      title: "An EXPIRED listing x",
      price: 500000,
      type: "APARTMENT",
      bedrooms: 2,
      areaId: gwaleAreaId,
      status: "EXPIRED"
    });

    const res = await request(app).get("/listings").expect(200);
    expect(res.body.meta.total).toBe(1);
    expect(res.body.data[0].title).toBe("A PUBLISHED listing one");
  });

  it("hides a PUBLISHED listing whose expiresAt is in the past", async () => {
    const landlord = await register("08033330001", "LANDLORD");
    const { gwaleAreaId } = await getIds();

    await seedListing({
      token: landlord.token,
      userId: landlord.userId,
      title: "An expired-by-time listing",
      price: 500000,
      type: "APARTMENT",
      bedrooms: 2,
      areaId: gwaleAreaId,
      status: "PUBLISHED",
      expiresAt: new Date(Date.now() - 60_000)
    });

    const res = await request(app).get("/listings").expect(200);
    expect(res.body.data).toEqual([]);
    expect(res.body.meta.total).toBe(0);
  });
});

describe("GET /listings filters", () => {
  it("filters by area slug", async () => {
    const landlord = await register("08033330001", "LANDLORD");
    const { gwaleAreaId, faggeAreaId } = await getIds();

    await seedListing({
      token: landlord.token, userId: landlord.userId,
      title: "A Gwale listing one",
      price: 500000, type: "APARTMENT", bedrooms: 2, areaId: gwaleAreaId
    });
    await seedListing({
      token: landlord.token, userId: landlord.userId,
      title: "A Fagge listing one",
      price: 500000, type: "APARTMENT", bedrooms: 2, areaId: faggeAreaId
    });

    const res = await request(app).get("/listings?area=gwale").expect(200);
    expect(res.body.data.length).toBe(1);
    expect(res.body.data[0].title).toBe("A Gwale listing one");
  });

  it("filters by campus slug (nearestCampus)", async () => {
    const landlord = await register("08033330001", "LANDLORD");
    const { gwaleAreaId, bukCampusId } = await getIds();

    await seedListing({
      token: landlord.token, userId: landlord.userId,
      title: "A BUK listing one",
      price: 500000, type: "APARTMENT", bedrooms: 2, areaId: gwaleAreaId,
      campusId: bukCampusId
    });
    await seedListing({
      token: landlord.token, userId: landlord.userId,
      title: "A non-BUK listing one",
      price: 500000, type: "APARTMENT", bedrooms: 2, areaId: gwaleAreaId
    });

    const res = await request(app).get("/listings?campus=bayero-university-kano").expect(200);
    expect(res.body.data.length).toBe(1);
    expect(res.body.data[0].title).toBe("A BUK listing one");
  });

  it("filters by type, price range, bedrooms (minimum), studentFriendly, rentPeriod", async () => {
    const landlord = await register("08033330001", "LANDLORD");
    const { gwaleAreaId } = await getIds();

    await seedListing({
      token: landlord.token, userId: landlord.userId,
      title: "An APARTMENT listing here",
      price: 500000, type: "APARTMENT", bedrooms: 2, areaId: gwaleAreaId,
      studentFriendly: true, rentPeriod: "YEARLY"
    });
    await seedListing({
      token: landlord.token, userId: landlord.userId,
      title: "A ROOM listing here",
      price: 150000, type: "ROOM", bedrooms: 1, areaId: gwaleAreaId,
      studentFriendly: false, rentPeriod: "MONTHLY"
    });
    await seedListing({
      token: landlord.token, userId: landlord.userId,
      title: "A HOUSE listing here",
      price: 1500000, type: "HOUSE", bedrooms: 4, areaId: gwaleAreaId,
      studentFriendly: false, rentPeriod: "YEARLY"
    });

    // type
    {
      const res = await request(app).get("/listings?type=ROOM").expect(200);
      expect(res.body.data.length).toBe(1);
      expect(res.body.data[0].title).toBe("A ROOM listing here");
    }
    // price range
    {
      const res = await request(app).get("/listings?minPrice=100000&maxPrice=600000").expect(200);
      expect(res.body.data.length).toBe(2);
    }
    // bedrooms minimum
    {
      const res = await request(app).get("/listings?bedrooms=2").expect(200);
      expect(res.body.data.length).toBe(2);
    }
    // studentFriendly
    {
      const res = await request(app).get("/listings?studentFriendly=true").expect(200);
      expect(res.body.data.length).toBe(1);
      expect(res.body.data[0].title).toBe("An APARTMENT listing here");
    }
    // rentPeriod
    {
      const res = await request(app).get("/listings?rentPeriod=MONTHLY").expect(200);
      expect(res.body.data.length).toBe(1);
      expect(res.body.data[0].title).toBe("A ROOM listing here");
    }
  });

  it("returns 400 for invalid query values", async () => {
    await request(app).get("/listings?type=CASTLE").expect(400);
    await request(app).get("/listings?sort=random").expect(400);
    await request(app).get("/listings?page=0").expect(400);
    await request(app).get("/listings?studentFriendly=maybe").expect(400);
  });
});

describe("GET /listings sort and pagination", () => {
  it("sorts by newest, price_asc, price_desc", async () => {
    const landlord = await register("08033330001", "LANDLORD");
    const { gwaleAreaId } = await getIds();

    await seedListing({
      token: landlord.token, userId: landlord.userId,
      title: "A first listing here",
      price: 300000, type: "APARTMENT", bedrooms: 2, areaId: gwaleAreaId,
      publishedAt: new Date(Date.now() - 3000)
    });
    await seedListing({
      token: landlord.token, userId: landlord.userId,
      title: "A second listing here",
      price: 100000, type: "APARTMENT", bedrooms: 2, areaId: gwaleAreaId,
      publishedAt: new Date(Date.now() - 2000)
    });
    await seedListing({
      token: landlord.token, userId: landlord.userId,
      title: "A third listing here",
      price: 500000, type: "APARTMENT", bedrooms: 2, areaId: gwaleAreaId,
      publishedAt: new Date(Date.now() - 1000)
    });

    const newest = await request(app).get("/listings?sort=newest").expect(200);
    expect(newest.body.data.map((r: { price: number }) => r.price)).toEqual([500000, 100000, 300000]);

    const asc = await request(app).get("/listings?sort=price_asc").expect(200);
    expect(asc.body.data.map((r: { price: number }) => r.price)).toEqual([100000, 300000, 500000]);

    const desc = await request(app).get("/listings?sort=price_desc").expect(200);
    expect(desc.body.data.map((r: { price: number }) => r.price)).toEqual([500000, 300000, 100000]);
  });

  it("paginates with meta", async () => {
    const landlord = await register("08033330001", "LANDLORD");
    const { gwaleAreaId } = await getIds();

    for (let i = 0; i < 5; i += 1) {
      await seedListing({
        token: landlord.token, userId: landlord.userId,
        title: `A listing number ${i}`,
        price: 100000 + i, type: "ROOM", bedrooms: 1, areaId: gwaleAreaId,
        publishedAt: new Date(Date.now() - (5000 - i * 100))
      });
    }

    const page1 = await request(app).get("/listings?page=1&limit=2").expect(200);
    expect(page1.body.data.length).toBe(2);
    expect(page1.body.meta).toEqual({ page: 1, limit: 2, total: 5, totalPages: 3 });

    const page3 = await request(app).get("/listings?page=3&limit=2").expect(200);
    expect(page3.body.data.length).toBe(1);
  });
});

describe("GET /listings/:id detail and phone visibility", () => {
  async function createPublished(): Promise<{
    id: string;
    landlordPhone: string;
    tenantToken: string;
  }> {
    const landlord = await register("08033330001", "LANDLORD");
    const tenant = await register("08011110001", "TENANT");
    const { gwaleAreaId, bukCampusId, electricityAmenityId } = await getIds();

    const id = await seedListing({
      token: landlord.token, userId: landlord.userId,
      title: "A detailed listing here",
      price: 750000, type: "APARTMENT", bedrooms: 3, bathrooms: 2,
      areaId: gwaleAreaId, campusId: bukCampusId,
      amenityIds: [electricityAmenityId],
      studentFriendly: true, negotiable: true, flexibleMoveIn: true
    });

    return {
      id,
      landlordPhone: "+2348033330001",
      tenantToken: tenant.token
    };
  }

  it("returns the full detail to anonymous callers with phone = null", async () => {
    const { id } = await createPublished();
    const res = await request(app).get(`/listings/${id}`).expect(200);
    expect(res.body.data.id).toBe(id);
    expect(res.body.data.title).toBe("A detailed listing here");
    expect(res.body.data.description.length).toBeGreaterThan(20);
    expect(res.body.data.images.length).toBe(1);
    expect(res.body.data.amenities.length).toBe(1);
    expect(res.body.data.area.slug).toBe("gwale");
    expect(res.body.data.nearestCampus.slug).toBe("bayero-university-kano");
    expect(res.body.data.landlord.name).toBe("Landlord");
    expect(res.body.data.landlord.isVerified).toBe(false);
    expect(res.body.data.landlord.phone).toBeNull();
  });

  it("includes the landlord phone when a valid access token is presented", async () => {
    const { id, landlordPhone, tenantToken } = await createPublished();
    const res = await request(app)
      .get(`/listings/${id}`)
      .set("Authorization", `Bearer ${tenantToken}`)
      .expect(200);
    expect(res.body.data.landlord.phone).toBe(landlordPhone);
  });

  it("treats an invalid token as anonymous (no 401)", async () => {
    const { id } = await createPublished();
    const res = await request(app)
      .get(`/listings/${id}`)
      .set("Authorization", "Bearer not-a-real-token")
      .expect(200);
    expect(res.body.data.landlord.phone).toBeNull();
  });

  it("returns 404 for a non-PUBLISHED listing", async () => {
    const landlord = await register("08033330001", "LANDLORD");
    const { gwaleAreaId } = await getIds();

    const id = await seedListing({
      token: landlord.token, userId: landlord.userId,
      title: "A DRAFT listing only",
      price: 500000, type: "APARTMENT", bedrooms: 2, areaId: gwaleAreaId,
      status: "DRAFT"
    });

    await request(app).get(`/listings/${id}`).expect(404);
  });

  it("returns 404 for an expired listing", async () => {
    const landlord = await register("08033330001", "LANDLORD");
    const { gwaleAreaId } = await getIds();

    const id = await seedListing({
      token: landlord.token, userId: landlord.userId,
      title: "An expired listing here",
      price: 500000, type: "APARTMENT", bedrooms: 2, areaId: gwaleAreaId,
      status: "PUBLISHED",
      expiresAt: new Date(Date.now() - 60_000)
    });

    await request(app).get(`/listings/${id}`).expect(404);
  });
});
