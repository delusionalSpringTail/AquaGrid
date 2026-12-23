import { NextResponse } from "next/server";
import { ObjectId, type Filter } from "mongodb";
import { getDatabase } from "@/lib/mongodb";
import type { AlertStatus, SosAlert } from "@/lib/types";

export const dynamic = "force-dynamic";

const VALID_STATUSES = new Set<AlertStatus>(["OPEN", "DISPATCHED", "RESCUED"]);

type SosAlertDoc = Omit<SosAlert, "_id"> & { _id: string | ObjectId };

function buildIdFilter(id: string): Filter<SosAlertDoc> {
  if (ObjectId.isValid(id) && /^[a-f\d]{24}$/i.test(id)) {
    return { $or: [{ _id: id }, { _id: new ObjectId(id) }] };
  }
  return { _id: id };
}

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  if (!id || !id.trim()) {
    return NextResponse.json({ error: "Alert ID is required" }, { status: 400 });
  }

  let body: { status?: unknown };
  try {
    body = (await req.json()) as { status?: unknown };
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  if (typeof body.status !== "string" || !VALID_STATUSES.has(body.status as AlertStatus)) {
    return NextResponse.json(
      { error: "Status must be one of OPEN, DISPATCHED, or RESCUED" },
      { status: 400 }
    );
  }
  const nextStatus = body.status as AlertStatus;

  const { mode, db, mem } = await getDatabase();

  if (mode === "mongodb" && db) {
    const col = db.collection<SosAlertDoc>("sos_alerts");
    const filter = buildIdFilter(id);
    const result = await col.findOneAndUpdate(
      filter,
      { $set: { status: nextStatus } },
      { returnDocument: "after" }
    );
    if (!result) {
      return NextResponse.json({ error: "Alert not found" }, { status: 404 });
    }
    const alert: SosAlert = { ...result, _id: String(result._id) };
    return NextResponse.json({ alert, storageMode: mode });
  }

  const idx = mem.sos_alerts.findIndex((a) => a._id === id);
  if (idx === -1) {
    return NextResponse.json({ error: "Alert not found" }, { status: 404 });
  }
  mem.sos_alerts[idx] = { ...mem.sos_alerts[idx], status: nextStatus };
  return NextResponse.json({ alert: mem.sos_alerts[idx], storageMode: mode });
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  if (!id || !id.trim()) {
    return NextResponse.json({ error: "Alert ID is required" }, { status: 400 });
  }

  const { mode, db, mem } = await getDatabase();

  if (mode === "mongodb" && db) {
    const col = db.collection<SosAlertDoc>("sos_alerts");
    const result = await col.deleteOne(buildIdFilter(id));
    if (result.deletedCount === 0) {
      return NextResponse.json({ error: "Alert not found" }, { status: 404 });
    }
    return NextResponse.json({ ok: true, deletedId: id, storageMode: mode });
  }

  const before = mem.sos_alerts.length;
  mem.sos_alerts = mem.sos_alerts.filter((a) => a._id !== id);
  if (mem.sos_alerts.length === before) {
    return NextResponse.json({ error: "Alert not found" }, { status: 404 });
  }

  return NextResponse.json({ ok: true, deletedId: id, storageMode: mode });
}
