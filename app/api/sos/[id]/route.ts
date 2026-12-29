import { NextResponse } from "next/server";
import { ObjectId, type Filter } from "mongodb";
import { loadFacilities, releaseReservation, saveFacilities } from "@/lib/facilities";
import { getDatabase } from "@/lib/mongodb";
import type { AlertStatus, RescueDispatch, SosAlert } from "@/lib/types";

export const dynamic = "force-dynamic";

const VALID_STATUSES = new Set<AlertStatus>(["OPEN", "DISPATCHED", "RESCUED"]);

type SosAlertDoc = Omit<SosAlert, "_id"> & { _id: string | ObjectId };

function buildIdFilter(id: string): Filter<SosAlertDoc> {
  if (ObjectId.isValid(id) && /^[a-f\d]{24}$/i.test(id)) {
    return { $or: [{ _id: id }, { _id: new ObjectId(id) }] };
  }
  return { _id: id };
}

async function latestDispatch(
  dbResult: Awaited<ReturnType<typeof getDatabase>>,
  alertId: string
): Promise<RescueDispatch | null> {
  const { mode, db, mem } = dbResult;
  if (mode === "mongodb" && db) {
    return db
      .collection<RescueDispatch>("rescue_dispatches")
      .find({ alertId })
      .sort({ createdAt: -1 })
      .limit(1)
      .next();
  }
  return (
    [...mem.rescue_dispatches]
      .filter((d) => d.alertId === alertId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0] ?? null
  );
}

async function persistDispatch(
  dbResult: Awaited<ReturnType<typeof getDatabase>>,
  dispatch: RescueDispatch
): Promise<void> {
  const { mode, db, mem } = dbResult;
  dispatch.updatedAt = new Date().toISOString();
  if (mode === "mongodb" && db) {
    await db
      .collection<RescueDispatch>("rescue_dispatches")
      .replaceOne({ _id: dispatch._id }, dispatch);
  } else {
    const idx = mem.rescue_dispatches.findIndex((d) => d._id === dispatch._id);
    if (idx !== -1) mem.rescue_dispatches[idx] = dispatch;
  }
}

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  if (!id || !id.trim()) {
    return NextResponse.json({ error: "Alert ID is required" }, { status: 400 });
  }
  const dbResult = await getDatabase();
  const { mode, db, mem } = dbResult;
  let alert: SosAlert | null = null;
  if (mode === "mongodb" && db) {
    const doc = await db.collection<SosAlertDoc>("sos_alerts").findOne(buildIdFilter(id));
    if (doc) alert = { ...doc, _id: String(doc._id) };
  } else {
    alert = mem.sos_alerts.find((a) => a._id === id) ?? null;
  }
  if (!alert) {
    return NextResponse.json(
      { error: "Alert not found" },
      { status: 404, headers: { "Cache-Control": "no-store" } }
    );
  }
  const dispatch = await latestDispatch(dbResult, id);
  const activeDispatch = dispatch
    ? {
        id: dispatch._id,
        mode: dispatch.vehicleMode,
        status: alert.status,
        depotName: dispatch.depotName,
        shelterName: dispatch.shelterName,
        distanceKm: dispatch.distanceKm,
        etaMinutes: dispatch.etaMinutes,
        rerouted: dispatch.rerouted,
        routeReason: dispatch.routeReason,
        shelterRerouted: dispatch.shelterRerouted ?? false,
        skippedShelterName: dispatch.skippedShelterName,
        allSheltersFull: dispatch.allSheltersFull ?? false,
        fleetExhausted: dispatch.fleetExhausted ?? false,
        updatedAt: dispatch.updatedAt ?? dispatch.createdAt,
      }
    : null;
  return NextResponse.json(
    { alert, activeDispatch, serverTime: new Date().toISOString(), storageMode: mode },
    { headers: { "Cache-Control": "no-store" } }
  );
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

  const dbResult = await getDatabase();
  const { mode, db, mem } = dbResult;

  if (nextStatus === "RESCUED") {
    const dispatch = await latestDispatch(dbResult, id);
    if (dispatch && !dispatch.shelterArrived) {
      const facilities = await loadFacilities(dbResult);
      const alertForCount =
        mode === "mongodb" && db
          ? await db.collection<SosAlertDoc>("sos_alerts").findOne(buildIdFilter(id))
          : mem.sos_alerts.find((a) => a._id === id);
      const headcount = alertForCount?.headcount ?? dispatch.reservedHeadcount ?? 0;
      releaseReservation(facilities, dispatch);
      const shelter = facilities.shelters.find((sh) => sh.id === dispatch.shelterId);
      if (shelter) {
        shelter.occupied = Math.min(shelter.capacity, shelter.occupied + headcount);
      }
      dispatch.vehicleReserved = false;
      dispatch.reservedHeadcount = 0;
      dispatch.shelterArrived = true;
      await saveFacilities(dbResult, facilities);
      await persistDispatch(dbResult, dispatch);
    }
  }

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

  const dbResult = await getDatabase();
  const { mode, db, mem } = dbResult;

  const dispatch = await latestDispatch(dbResult, id);
  if (dispatch && !dispatch.shelterArrived) {
    const facilities = await loadFacilities(dbResult);
    releaseReservation(facilities, dispatch);
    dispatch.vehicleReserved = false;
    dispatch.reservedHeadcount = 0;
    await saveFacilities(dbResult, facilities);
    await persistDispatch(dbResult, dispatch);
  }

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
