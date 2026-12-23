import "dotenv/config";
import { PrismaClient } from "@prisma/client";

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

async function main(): Promise<void> {
  const dbUrl = process.env.DATABASE_URL ?? "";
  if (!dbUrl.includes("crest_test")) {
    throw new Error(
      "tests/global-setup.ts: DATABASE_URL must point at crest_test " +
        "(got: " + (dbUrl ? dbUrl.replace(/:[^:@/]+@/, ":***@") : "(unset)") + ")"
    );
  }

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
}

export default async function setup(): Promise<void> {
  await main();
  await prisma.$disconnect();
}
