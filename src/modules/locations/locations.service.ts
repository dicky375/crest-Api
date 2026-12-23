import { prisma } from "../../config/prisma.js";

export interface AreaDto {
  id: string;
  name: string;
  slug: string;
  lat: number | null;
  lng: number | null;
}

export interface CampusDto {
  id: string;
  name: string;
  slug: string;
  areaId: string;
  area: { id: string; name: string; slug: string };
  lat: number | null;
  lng: number | null;
}

export interface AmenityDto {
  id: string;
  name: string;
  slug: string;
}

export async function listAreas(): Promise<AreaDto[]> {
  return prisma.area.findMany({
    orderBy: { name: "asc" },
    select: { id: true, name: true, slug: true, lat: true, lng: true }
  });
}

export async function listCampuses(): Promise<CampusDto[]> {
  return prisma.campus.findMany({
    orderBy: { name: "asc" },
    select: {
      id: true,
      name: true,
      slug: true,
      areaId: true,
      lat: true,
      lng: true,
      area: { select: { id: true, name: true, slug: true } }
    }
  });
}

export async function listAmenities(): Promise<AmenityDto[]> {
  return prisma.amenity.findMany({
    orderBy: { name: "asc" },
    select: { id: true, name: true, slug: true }
  });
}
