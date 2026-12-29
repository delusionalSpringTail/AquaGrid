import { NextResponse } from "next/server";
import crypto from "node:crypto";
import { getDatabase } from "@/lib/mongodb";
import { triageSosMessage } from "@/lib/triage";
import type { AlertSource, SosAlert } from "@/lib/types";

export const dynamic = "force-dynamic";

const NO_STORE = { headers: { "Cache-Control": "no-store" } };
const FORMAT_EXAMPLE = 'SOS 24.88804,91.86764 5P ছাদে আটকে আছি';

export async function GET() {
  return NextResponse.json(
    {
      ok: true,
      endpoint: "/api/sos-sms",
      accepts: [
        { kind: "sms-text", example: { text: FORMAT_EXAMPLE, from: "+8801..." } },
        {
          kind: "structured-mesh",
          example: { lat: 24.88804, lng: 91.86764, headcount: 5, message: "Need boat", nodeId: "lora-04", source: "mesh" },
        },
      ],
      smsFormat: "SOS <lat>,<lng> <headcount>P <message>",
      auth: process.env.SMS_WEBHOOK_SECRET
        ? "x-webhook-secret header or Authorization: Bearer <secret> required"
        : "open (demo mode; set SMS_WEBHOOK_SECRET to require auth)",
    },
    NO_STORE
  );
}

function authorized(req: Request): boolean {
  const secret = process.env.SMS_WEBHOOK_SECRET;
  if (!secret) return true;
  const header = req.headers.get("x-webhook-secret");
  const bearer = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  return header === secret || bearer === secret;
}

function parseSmsText(text: string): { lat: number; lng: number; headcount: number; message: string } | null {
  const coordMatch = text.match(/(-?\d{1,3}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)/);
  if (!coordMatch) return null;
  const lat = Number(coordMatch[1]);
  const lng = Number(coordMatch[2]);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    return null;
  }
  const rest = text.slice((coordMatch.index ?? 0) + coordMatch[0].length).trim();
  const peopleMatch = rest.match(/^(\d{1,3})\s*[Pp]\b\s*/);
  const headcount = peopleMatch
    ? Math.max(1, Math.min(100, Number(peopleMatch[1])))
    : 1;
  const message = (peopleMatch ? rest.slice(peopleMatch[0].length) : rest).trim();
  if (!message) return null;
  return { lat, lng, headcount, message };
}

export async function POST(req: Request) {
  if (!authorized(req)) {
    return NextResponse.json({ error: "Unauthorized webhook" }, { status: 401 });
  }
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const textRaw = [body.text, body.message, body.body].find(
    (v): v is string => typeof v === "string" && v.trim().length > 0
  );
  const senderRaw = [body.from, body.sender, body.phone].find(
    (v): v is string => typeof v === "string" && v.trim().length > 0
  );
  const nodeId = typeof body.nodeId === "string" ? body.nodeId.slice(0, 40) : undefined;
  const clientRequestId =
    typeof body.clientRequestId === "string"
      ? body.clientRequestId.slice(0, 120)
      : typeof body.messageId === "string"
        ? body.messageId.slice(0, 120)
        : undefined;

  let lat = Number(body.lat);
  let lng = Number(body.lng);
  let headcount = Math.max(1, Math.min(100, Math.round(Number(body.headcount ?? 1)) || 1));
  let message = "";
  let parsedFrom: "sms-text" | "structured-mesh";

  if (Number.isFinite(lat) && Number.isFinite(lng) && typeof body.message === "string" && body.message.trim()) {
    parsedFrom = "structured-mesh";
    message = body.message.trim();
    if (lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      return NextResponse.json(
        { error: "Coordinates out of range", expectedFormat: FORMAT_EXAMPLE },
        { status: 400 }
      );
    }
  } else if (textRaw) {
    const parsed = parseSmsText(textRaw.trim());
    if (!parsed) {
      return NextResponse.json(
        { error: "Could not parse SOS coordinates/message", expectedFormat: FORMAT_EXAMPLE },
        { status: 400 }
      );
    }
    parsedFrom = "sms-text";
    ({ lat, lng, headcount, message } = parsed);
  } else {
    return NextResponse.json(
      { error: "Missing SOS text or structured lat/lng/message", expectedFormat: FORMAT_EXAMPLE },
      { status: 400 }
    );
  }

  const source: AlertSource =
    body.source === "mesh" || parsedFrom === "structured-mesh" ? "mesh" : "sms";
  const { mode, db, mem } = await getDatabase();

  if (clientRequestId) {
    let existing: SosAlert | null = null;
    if (mode === "mongodb" && db) {
      existing = await db.collection<SosAlert>("sos_alerts").findOne({ clientRequestId });
    } else {
      existing = mem.sos_alerts.find((a) => a.clientRequestId === clientRequestId) ?? null;
    }
    if (existing) {
      return NextResponse.json(
        { ok: true, id: existing._id, alert: existing, parsedFrom, deduplicated: true },
        NO_STORE
      );
    }
  }

  const triage = await triageSosMessage(message, headcount);
  const alert: SosAlert = {
    _id: `sos-${crypto.randomUUID()}`,
    name: nodeId ? `Mesh node ${nodeId}` : source === "sms" ? "SMS Citizen" : "Mesh Citizen",
    ...(senderRaw ? { phone: senderRaw.slice(0, 32) } : {}),
    message: message.slice(0, 1000),
    headcount,
    location: { type: "Point", coordinates: [Number(lng.toFixed(5)), Number(lat.toFixed(5))] },
    areaLabel: source === "sms" ? "SMS report" : "Mesh report",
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

  if (mode === "mongodb" && db) {
    await db.collection<SosAlert>("sos_alerts").insertOne(alert);
  } else {
    mem.sos_alerts.unshift(alert);
    mem.seeded = true;
  }

  return NextResponse.json(
    { ok: true, id: alert._id, alert, parsedFrom },
    { status: 201, headers: { "Cache-Control": "no-store" } }
  );
}
