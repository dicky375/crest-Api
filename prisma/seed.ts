import "dotenv/config";
import bcrypt from "bcrypt";
import { PrismaClient, Role } from "@prisma/client";
import { normalisePhone } from "../src/lib/phone.js";

const prisma = new PrismaClient();

const AREAS: { name: string; slug: string }[] = [
  { name: "Nasarawa", slug: "nasarawa" },
  { name: "Sabon Gari", slug: "sabon-gari" },
  { name: "Gwale", slug: "gwale" },
  { name: "Fagge", slug: "fagge" },
  { name: "Tarauni", slug: "tarauni" },
  { name: "Dala", slug: "dala" },
  { name: "Kumbotso", slug: "kumbotso" },
  { name: "Ungogo", slug: "ungogo" }
];

const CAMPUSES: { name: string; slug: string; areaSlug: string }[] = [
  { name: "Bayero University Kano", slug: "bayero-university-kano", areaSlug: "gwale" }
];

const AMENITIES: { name: string; slug: string }[] = [
  { name: "Running water", slug: "running-water" },
  { name: "Electricity", slug: "electricity" },
  { name: "Security", slug: "security" },
  { name: "Fence", slug: "fence" },
  { name: "Parking", slug: "parking" },
  { name: "Borehole", slug: "borehole" },
  { name: "Tiled floor", slug: "tiled-floor" },
  { name: "Kitchen", slug: "kitchen" }
];

async function seedAdmin(): Promise<void> {
  const rawPhone = process.env.SEED_ADMIN_PHONE;
  const password = process.env.SEED_ADMIN_PASSWORD;

  if (!rawPhone || !password) {
    throw new Error(
      "SEED_ADMIN_PHONE and SEED_ADMIN_PASSWORD must be set to seed the admin user"
    );
  }
  if (password.length < 8) {
    throw new Error("SEED_ADMIN_PASSWORD must be at least 8 characters");
  }

  const phone = normalisePhone(rawPhone);
  const passwordHash = await bcrypt.hash(password, 12);

  const admin = await prisma.user.upsert({
    where: { phone },
    update: { role: Role.ADMIN, isActive: true },
    create: {
      phone,
      name: "Administrator",
      passwordHash,
      role: Role.ADMIN,
      isActive: true,
      isVerified: true
    }
  });

  console.log(`Seeded admin user ${admin.id} (${admin.phone})`);
}

async function seedLocations(): Promise<void> {
  for (const a of AREAS) {
    await prisma.area.upsert({
      where: { slug: a.slug },
      update: { name: a.name },
      create: { name: a.name, slug: a.slug }
    });
  }

  for (const c of CAMPUSES) {
    const area = await prisma.area.findUniqueOrThrow({ where: { slug: c.areaSlug } });
    await prisma.campus.upsert({
      where: { slug: c.slug },
      update: { name: c.name, areaId: area.id },
      create: { name: c.name, slug: c.slug, areaId: area.id }
    });
  }

  for (const am of AMENITIES) {
    await prisma.amenity.upsert({
      where: { slug: am.slug },
      update: { name: am.name },
      create: { name: am.name, slug: am.slug }
    });
  }

  console.log(
    `Seeded ${AREAS.length} areas, ${CAMPUSES.length} campuses, ${AMENITIES.length} amenities`
  );
}

async function main(): Promise<void> {
  await seedAdmin();
  await seedLocations();
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
