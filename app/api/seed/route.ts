import { NextResponse } from "next/server";
import { createSeedAlerts } from "@/lib/corridor-data";
import { getDatabase } from "@/lib/mongodb";
import type { RescueDispatch, SosAlert } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function POST() {
  const { mode, db, mem } = await getDatabase();
  const seedAlerts = createSeedAlerts();

  if (mode === "mongodb" && db) {
    const sosCol = db.collection<SosAlert>("sos_alerts");
    const dispatchCol = db.collection<RescueDispatch>("rescue_dispatches");
    await Promise.all([sosCol.deleteMany({}), dispatchCol.deleteMany({})]);
    await sosCol.insertMany(seedAlerts);
  } else {
    mem.sos_alerts = seedAlerts;
    mem.rescue_dispatches = [];
    mem.seeded = true;
  }

  return NextResponse.json({
    ok: true,
    seededCount: seedAlerts.length,
    alerts: seedAlerts,
    storageMode: mode,
    updatedAt: new Date().toISOString(),
  });
}
