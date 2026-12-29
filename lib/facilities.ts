import { DEPOTS, SHELTERS } from "./corridor-data";
import type { DatabaseResult } from "./mongodb";
import type {
  DepotFacility,
  FacilitiesState,
  OccupancyState,
  RescueDispatch,
  ShelterFacility,
} from "./types";

/*
  Live shelter capacity + depot fleet state, persisted identically in
  MongoDB (single `facilities` doc) and the in-memory fallback.
  Demo-scale bed counts so one Fill click can show a shelter hitting
  FULL; coordinates are the exact verified corridor coordinates.
*/
const SHELTER_SEED: Record<string, { capacity: number; occupied: number; shortName: string }> = {
  "shelter-osmani": { capacity: 200, occupied: 120, shortName: "Osmani Hospital" },
  "shelter-mc-college": { capacity: 240, occupied: 140, shortName: "MC College Shelter" },
  "shelter-sylhet-rail": { capacity: 180, occupied: 90, shortName: "Sylhet Station Hub" },
  "shelter-chhatak-hs": { capacity: 180, occupied: 165, shortName: "Chhatak Shelter" },
  "shelter-sunamganj-town": { capacity: 200, occupied: 100, shortName: "Sunamganj Shelter" },
};

const DEPOT_SEED: Record<string, { boats: number; trucks: number; shortName: string }> = {
  "depot-sylhet": { boats: 3, trucks: 2, shortName: "Sylhet Depot" },
  "depot-chhatak": { boats: 3, trucks: 2, shortName: "Chhatak Depot" },
  "depot-sunamganj": { boats: 2, trucks: 2, shortName: "Sunamganj Depot" },
};

export function seedFacilities(): FacilitiesState {
  return {
    shelters: SHELTERS.map((s) => {
      const seed = SHELTER_SEED[s.id] ?? { capacity: 200, occupied: 100, shortName: s.name };
      return {
        id: s.id,
        name: s.name,
        shortName: seed.shortName,
        coords: s.coordinates,
        capacity: seed.capacity,
        occupied: seed.occupied,
        reserved: 0,
      };
    }),
    depots: DEPOTS.map((d) => {
      const seed = DEPOT_SEED[d.id] ?? { boats: 2, trucks: 2, shortName: d.name };
      return {
        id: d.id,
        name: d.name,
        shortName: seed.shortName,
        coords: d.coordinates,
        boatsTotal: seed.boats,
        boatsAvailable: seed.boats,
        trucksTotal: seed.trucks,
        trucksAvailable: seed.trucks,
      };
    }),
    updatedAt: new Date().toISOString(),
  };
}

export function availableBeds(s: ShelterFacility): number {
  return Math.max(0, s.capacity - s.occupied - s.reserved);
}

export function occupancyState(s: ShelterFacility): OccupancyState {
  const avail = availableBeds(s);
  if (avail === 0 || s.occupied >= s.capacity) return "FULL";
  if (s.capacity > 0 && avail / s.capacity <= 0.2) return "NEAR_FULL";
  return "OPEN";
}

interface FacilitiesDoc extends FacilitiesState {
  _id: string;
}

export async function loadFacilities(dbResult: DatabaseResult): Promise<FacilitiesState> {
  const { mode, db, mem } = dbResult;
  if (mode === "mongodb" && db) {
    const col = db.collection<FacilitiesDoc>("facilities");
    const doc = await col.findOne({ _id: "state" });
    if (doc && Array.isArray(doc.shelters) && Array.isArray(doc.depots)) {
      return { shelters: doc.shelters, depots: doc.depots, updatedAt: doc.updatedAt };
    }
    const seeded = seedFacilities();
    await col.replaceOne({ _id: "state" }, { ...seeded } as FacilitiesDoc, { upsert: true });
    return seeded;
  }
  if (!mem.facilities) mem.facilities = seedFacilities();
  return structuredClone(mem.facilities);
}

export async function saveFacilities(
  dbResult: DatabaseResult,
  state: FacilitiesState
): Promise<FacilitiesState> {
  const next: FacilitiesState = { ...state, updatedAt: new Date().toISOString() };
  const { mode, db, mem } = dbResult;
  if (mode === "mongodb" && db) {
    await db
      .collection<FacilitiesDoc>("facilities")
      .replaceOne({ _id: "state" }, { ...next } as FacilitiesDoc, { upsert: true });
  } else {
    mem.facilities = structuredClone(next);
  }
  return next;
}

export async function resetFacilities(dbResult: DatabaseResult): Promise<FacilitiesState> {
  return saveFacilities(dbResult, seedFacilities());
}

/*
  Release a dispatch's vehicle + bed reservation back into facilities.
  Mutates `state` in place; safe to call on already-released records
  because callers clear the flags on the dispatch they persist.
*/
export function releaseReservation(state: FacilitiesState, dispatch: RescueDispatch): void {
  if (dispatch.vehicleReserved) {
    const depot = state.depots.find((d) => d.id === dispatch.depotId);
    if (depot) {
      if ((dispatch.vehicleType ?? dispatch.vehicleMode) === "BOAT") {
        depot.boatsAvailable = Math.min(depot.boatsTotal, depot.boatsAvailable + 1);
      } else {
        depot.trucksAvailable = Math.min(depot.trucksTotal, depot.trucksAvailable + 1);
      }
    }
  }
  const reserved = dispatch.reservedHeadcount ?? 0;
  if (reserved > 0) {
    const shelter = state.shelters.find((s) => s.id === dispatch.shelterId);
    if (shelter) shelter.reserved = Math.max(0, shelter.reserved - reserved);
  }
}
