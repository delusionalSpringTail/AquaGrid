import { NextResponse } from "next/server";
import crypto from "node:crypto";
import { CORRIDOR_BOUNDS, createSeedAlerts } from "@/lib/corridor-data";
import { getDatabase } from "@/lib/mongodb";
import { triageSosMessage } from "@/lib/triage";
import type { AlertSource, SosAlert } from "@/lib/types";

export const dynamic = "force-dynamic";

function sortAlerts(alerts: SosAlert[]): SosAlert[] {
  return [...alerts].sort((a, b) => {
    if (b.urgencyScore !== a.urgencyScore) return b.urgencyScore - a.urgencyScore;
    return b.createdAt.localeCompare(a.createdAt);
  });
}

function normalizeAlert(doc: SosAlert): SosAlert {
  return {
    ...doc,
    _id: String(doc._id),
  };
}

export async function GET() {
  const { mode, db, mem } = await getDatabase();
  let alerts: SosAlert[] = [];

  if (mode === "mongodb" && db) {
    const col = db.collection<SosAlert>("sos_alerts");
    const count = await col.countDocuments();
    if (count === 0 && !mem.seeded) {
      const seedAlerts = createSeedAlerts();
      await col.insertMany(seedAlerts);
      mem.seeded = true;
      alerts = seedAlerts;
    } else {
      const docs = await col
        .find({})
        .sort({ urgencyScore: -1, createdAt: -1 })
        .toArray();
      alerts = docs.map(normalizeAlert);
    }
  } else {
    if (mem.sos_alerts.length === 0 && !mem.seeded) {
      mem.sos_alerts = createSeedAlerts();
      mem.seeded = true;
    }
    alerts = sortAlerts(mem.sos_alerts);
  }

  return NextResponse.json(
    {
      alerts,
      storageMode: mode,
      updatedAt: new Date().toISOString(),
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}

interface CreateSosBody {
  name?: unknown;
  phone?: unknown;
  message?: unknown;
  headcount?: unknown;
  lng?: unknown;
  lat?: unknown;
  location?: { type?: unknown; coordinates?: unknown };
  areaLabel?: unknown;
  source?: unknown;
  clientRequestId?: unknown;
}

export async function POST(req: Request) {
  let body: CreateSosBody;
  try {
    body = (await req.json()) as CreateSosBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const rawMessage = typeof body.message === "string" ? body.message.trim() : "";
  if (!rawMessage) {
    return NextResponse.json({ error: "Message is required" }, { status: 400 });
  }

  const headcountNum = Number(body.headcount ?? 1);
  if (!Number.isFinite(headcountNum) || headcountNum < 1 || headcountNum > 100) {
    return NextResponse.json(
      { error: "Headcount must be a number between 1 and 100" },
      { status: 400 }
    );
  }
  const headcount = Math.round(headcountNum);

  let lng = Number(body.lng);
  let lat = Number(body.lat);
  if ((!Number.isFinite(lng) || !Number.isFinite(lat)) && Array.isArray(body.location?.coordinates)) {
    lng = Number(body.location.coordinates[0]);
    lat = Number(body.location.coordinates[1]);
  }

  if (
    !Number.isFinite(lng) ||
    !Number.isFinite(lat) ||
    lng < -180 ||
    lng > 180 ||
    lat < -90 ||
    lat > 90
  ) {
    return NextResponse.json(
      { error: "Valid [lng, lat] coordinates are required" },
      { status: 400 }
    );
  }

  // Warn-safe corridor clamp check: reject clearly out-of-country garbage if wildly outside Bangladesh
  if (
    lng < CORRIDOR_BOUNDS.minLng - 3 ||
    lng > CORRIDOR_BOUNDS.maxLng + 3 ||
    lat < CORRIDOR_BOUNDS.minLat - 4 ||
    lat > CORRIDOR_BOUNDS.maxLat + 3
  ) {
    return NextResponse.json(
      { error: "Coordinates must be within the Bangladesh flood response region" },
      { status: 400 }
    );
  }

  const name =
    typeof body.name === "string" && body.name.trim().length > 0
      ? body.name.trim().slice(0, 80)
      : "Anonymous Citizen";
  const phone =
    typeof body.phone === "string" && body.phone.trim().length > 0
      ? body.phone.trim().slice(0, 32)
      : undefined;
  const areaLabel =
    typeof body.areaLabel === "string" && body.areaLabel.trim().length > 0
      ? body.areaLabel.trim().slice(0, 100)
      : "Surma River Corridor";
  const source: AlertSource =
    body.source === "aerial" || body.source === "seed" || body.source === "sms" || body.source === "mesh"
      ? body.source
      : "citizen";
  const clientRequestId =
    typeof body.clientRequestId === "string" && body.clientRequestId.trim()
      ? body.clientRequestId.trim().slice(0, 120)
      : undefined;

  // Idempotency: a retried offline-queue flush returns the original alert.
  if (clientRequestId) {
    const existingDb = await getDatabase();
    let existing: SosAlert | null = null;
    if (existingDb.mode === "mongodb" && existingDb.db) {
      existing = await existingDb.db
        .collection<SosAlert>("sos_alerts")
        .findOne({ clientRequestId });
    } else {
      existing =
        existingDb.mem.sos_alerts.find((a) => a.clientRequestId === clientRequestId) ?? null;
    }
    if (existing) {
      return NextResponse.json(
        { alert: existing, storageMode: existingDb.mode, deduplicated: true },
        { status: 200 }
      );
    }
  }

  const triage = await triageSosMessage(rawMessage, headcount);

  const alert: SosAlert = {
    _id: `sos-${crypto.randomUUID()}`,
    name,
    ...(phone ? { phone } : {}),
    message: rawMessage.slice(0, 1000),
    headcount,
    location: {
      type: "Point",
      coordinates: [Number(lng.toFixed(5)), Number(lat.toFixed(5))],
    },
    areaLabel,
    priority: triage.priority,
    urgencyScore: triage.urgencyScore,
    needs: triage.needs,
    summary: triage.summary,
    aiSource: triage.aiSource,
    source,
    ...(clientRequestId ? { clientRequestId } : {}),
    status: "OPEN",
    createdAt: new Date().toISOString(),
  };

  const { mode, db, mem } = await getDatabase();
  if (mode === "mongodb" && db) {
    await db.collection<SosAlert>("sos_alerts").insertOne(alert);
  } else {
    mem.sos_alerts.unshift(alert);
    mem.seeded = true;
  }

  return NextResponse.json({ alert, storageMode: mode }, { status: 201 });
}
