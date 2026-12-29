import { NextResponse } from "next/server";
import { ObjectId, type Filter } from "mongodb";
import { availableBeds, loadFacilities, releaseReservation, saveFacilities } from "@/lib/facilities";
import { getDatabase } from "@/lib/mongodb";
import { snapConnectorOsrm } from "@/lib/osrm-snap";
import { computeRescueDispatch, type PreferredDispatchMode } from "@/lib/routing";
import type { RescueDispatch, SosAlert } from "@/lib/types";

export const dynamic = "force-dynamic";

type SosAlertDoc = Omit<SosAlert, "_id"> & { _id: string | ObjectId };

function buildIdFilter(id: string): Filter<SosAlertDoc> {
  if (ObjectId.isValid(id) && /^[a-f\d]{24}$/i.test(id)) {
    return { $or: [{ _id: id }, { _id: new ObjectId(id) }] };
  }
  return { _id: id };
}

function normalizeAlert(doc: SosAlertDoc): SosAlert {
  return { ...doc, _id: String(doc._id) };
}

function normalizeDispatch(doc: RescueDispatch): RescueDispatch {
  return { ...doc, _id: String(doc._id) };
}

export async function GET() {
  const { mode, db, mem } = await getDatabase();
  let dispatches: RescueDispatch[] = [];

  if (mode === "mongodb" && db) {
    const docs = await db
      .collection<RescueDispatch>("rescue_dispatches")
      .find({})
      .sort({ createdAt: -1 })
      .limit(25)
      .toArray();
    dispatches = docs.map(normalizeDispatch);
  } else {
    dispatches = [...mem.rescue_dispatches]
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, 25);
  }

  return NextResponse.json(
    {
      dispatches,
      storageMode: mode,
      updatedAt: new Date().toISOString(),
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}

interface DispatchPostBody {
  alertId?: unknown;
  floodLevelM?: unknown;
  preferredMode?: unknown;
}

export async function POST(req: Request) {
  let body: DispatchPostBody;
  try {
    body = (await req.json()) as DispatchPostBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const alertId = typeof body.alertId === "string" ? body.alertId.trim() : "";
  if (!alertId) {
    return NextResponse.json({ error: "alertId is required" }, { status: 400 });
  }

  const rawFlood = Number(body.floodLevelM);
  if (!Number.isFinite(rawFlood) || rawFlood < 0 || rawFlood > 10) {
    return NextResponse.json(
      { error: "floodLevelM must be a finite number between 0 and 10" },
      { status: 400 }
    );
  }

  const preferredMode: PreferredDispatchMode =
    body.preferredMode === "ROAD" || body.preferredMode === "BOAT"
      ? body.preferredMode
      : "AUTO";

  const dbResult = await getDatabase();
  const { mode, db, mem } = dbResult;
  let alert: SosAlert | null = null;

  if (mode === "mongodb" && db) {
    const doc = await db.collection<SosAlertDoc>("sos_alerts").findOne(buildIdFilter(alertId));
    if (doc) {
      alert = normalizeAlert(doc);
    }
  } else {
    alert = mem.sos_alerts.find((a) => a._id === alertId) ?? null;
  }

  if (!alert) {
    return NextResponse.json({ error: "SOS alert not found" }, { status: 404 });
  }

  const facilities = await loadFacilities(dbResult);

  // Release any prior active reservation for this alert first, so
  // recalculating never double-counts beds or drains the fleet.
  let priorDispatch: RescueDispatch | null = null;
  if (mode === "mongodb" && db) {
    priorDispatch = await db
      .collection<RescueDispatch>("rescue_dispatches")
      .find({ alertId })
      .sort({ createdAt: -1 })
      .limit(1)
      .next();
  } else {
    priorDispatch =
      [...mem.rescue_dispatches]
        .filter((d) => d.alertId === alertId)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0] ?? null;
  }
  if (priorDispatch && !priorDispatch.shelterArrived) {
    releaseReservation(facilities, priorDispatch);
  }

  const dispatch = computeRescueDispatch({
    alert,
    floodLevelM: rawFlood,
    preferredMode,
    facilities,
  });

  // Optional live OSRM snap of the short pin connector legs (ROAD only).
  // A* corridor, capacity, and fleet decisions above are untouched; any
  // OSRM failure silently keeps the baked local connector.
  if (dispatch.vehicleMode === "ROAD") {
    const alertCoord = alert.location.coordinates;
    const inbound = dispatch.inboundRoute;
    const outbound = dispatch.outboundRoute;
    if (inbound.length >= 2) {
      const anchor = inbound[inbound.length - 2];
      const snapped = await snapConnectorOsrm(anchor, alertCoord);
      if (snapped) {
        dispatch.inboundRoute = [...inbound.slice(0, -2), ...snapped];
        dispatch.geometrySource = "osrm-live";
      }
    }
    if (outbound.length >= 2) {
      const anchor = outbound[1];
      const snapped = await snapConnectorOsrm(alertCoord, anchor);
      if (snapped) {
        dispatch.outboundRoute = [...snapped, ...outbound.slice(2)];
        dispatch.geometrySource = "osrm-live";
      }
    }
    if (dispatch.geometrySource !== "osrm-live") {
      dispatch.geometrySource = "osm-baked";
    }
  }

  // Apply the new reservation exactly once.
  const depotFacility = facilities.depots.find((d) => d.id === dispatch.depotId);
  const shelterFacility = facilities.shelters.find((sh) => sh.id === dispatch.shelterId);
  dispatch.vehicleType = dispatch.vehicleMode;
  dispatch.vehicleReserved = false;
  dispatch.reservedHeadcount = 0;
  if (depotFacility && !dispatch.fleetExhausted) {
    if (dispatch.vehicleMode === "BOAT" && depotFacility.boatsAvailable > 0) {
      depotFacility.boatsAvailable -= 1;
      dispatch.vehicleReserved = true;
    } else if (dispatch.vehicleMode === "ROAD" && depotFacility.trucksAvailable > 0) {
      depotFacility.trucksAvailable -= 1;
      dispatch.vehicleReserved = true;
    }
  }
  if (shelterFacility) {
    const reserve = Math.min(alert.headcount, availableBeds(shelterFacility));
    shelterFacility.reserved += reserve;
    dispatch.reservedHeadcount = reserve;
  }
  const savedFacilities = await saveFacilities(dbResult, facilities);

  let updatedAlert: SosAlert = { ...alert, status: "DISPATCHED" };

  if (mode === "mongodb" && db) {
    await db.collection<RescueDispatch>("rescue_dispatches").insertOne(dispatch);
    const updatedDoc = await db
      .collection<SosAlertDoc>("sos_alerts")
      .findOneAndUpdate(
        buildIdFilter(alertId),
        { $set: { status: "DISPATCHED" } },
        { returnDocument: "after" }
      );
    if (updatedDoc) {
      updatedAlert = normalizeAlert(updatedDoc);
    }
  } else {
    mem.rescue_dispatches.unshift(dispatch);
    const idx = mem.sos_alerts.findIndex((a) => a._id === alertId);
    if (idx !== -1) {
      mem.sos_alerts[idx] = { ...mem.sos_alerts[idx], status: "DISPATCHED" };
      updatedAlert = mem.sos_alerts[idx];
    }
  }

  return NextResponse.json(
    {
      dispatch,
      alert: updatedAlert,
      facilities: savedFacilities,
      depotFleetSnapshot: savedFacilities.depots.find((d) => d.id === dispatch.depotId) ?? null,
      shelterCapacitySnapshot:
        savedFacilities.shelters.find((sh) => sh.id === dispatch.shelterId) ?? null,
      storageMode: mode,
    },
    { status: 201 }
  );
}
