import { NextResponse } from "next/server";
import { loadFacilities, saveFacilities } from "@/lib/facilities";
import { getDatabase } from "@/lib/mongodb";

export const dynamic = "force-dynamic";

const NO_STORE = { headers: { "Cache-Control": "no-store" } };

export async function GET() {
  const dbResult = await getDatabase();
  const facilities = await loadFacilities(dbResult);
  return NextResponse.json(
    { ...facilities, storageMode: dbResult.mode },
    NO_STORE
  );
}

interface PatchBody {
  type?: unknown;
  id?: unknown;
  action?: unknown;
  value?: unknown;
}

export async function PATCH(req: Request) {
  let body: PatchBody;
  try {
    body = (await req.json()) as PatchBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const id = typeof body.id === "string" ? body.id : "";
  const action = typeof body.action === "string" ? body.action : "";
  const value = Number(body.value);

  const dbResult = await getDatabase();
  const facilities = await loadFacilities(dbResult);

  if (body.type === "shelter") {
    const shelter = facilities.shelters.find((s) => s.id === id);
    if (!shelter) return NextResponse.json({ error: "Shelter not found" }, { status: 404 });
    if (action === "set_full") {
      shelter.occupied = Math.max(0, shelter.capacity - shelter.reserved);
    } else if (action === "set_open") {
      shelter.occupied = Math.max(
        0,
        Math.min(Math.round(shelter.capacity * 0.5), shelter.capacity - shelter.reserved)
      );
    } else if (action === "adjust_occupied" && Number.isFinite(value)) {
      shelter.occupied = Math.max(
        0,
        Math.min(shelter.capacity - shelter.reserved, shelter.occupied + Math.round(value))
      );
    } else if (action === "set_occupied" && Number.isFinite(value)) {
      shelter.occupied = Math.max(
        0,
        Math.min(shelter.capacity - shelter.reserved, Math.round(value))
      );
    } else {
      return NextResponse.json({ error: "Unknown shelter action" }, { status: 400 });
    }
  } else if (body.type === "depot") {
    const depot = facilities.depots.find((d) => d.id === id);
    if (!depot) return NextResponse.json({ error: "Depot not found" }, { status: 404 });
    if (!Number.isFinite(value)) {
      return NextResponse.json({ error: "value is required" }, { status: 400 });
    }
    if (action === "adjust_boats") {
      depot.boatsAvailable = Math.max(0, Math.min(depot.boatsTotal, depot.boatsAvailable + Math.round(value)));
    } else if (action === "adjust_trucks") {
      depot.trucksAvailable = Math.max(0, Math.min(depot.trucksTotal, depot.trucksAvailable + Math.round(value)));
    } else {
      return NextResponse.json({ error: "Unknown depot action" }, { status: 400 });
    }
  } else {
    return NextResponse.json({ error: "type must be shelter or depot" }, { status: 400 });
  }

  const saved = await saveFacilities(dbResult, facilities);
  return NextResponse.json({ ...saved, storageMode: dbResult.mode }, NO_STORE);
}
