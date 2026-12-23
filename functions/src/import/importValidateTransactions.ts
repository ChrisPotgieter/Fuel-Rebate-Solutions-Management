import { onCall, HttpsError } from "firebase-functions/v2/https";
import * as admin from "firebase-admin";
import crypto from "crypto";
import { validateUserPermissions } from '../permissions/PermissionIntegration';

if (!admin.apps.length) {
  admin.initializeApp();
}

const db = admin.firestore();

type ImportType = "purchase" | "dispatch";

type IncomingRow = {
  type: ImportType;
  date: string;
  unitName: string;
  quantity: number;

  fuelType?: string;

  // Dispatch
  dispenseFrom?: "storage_unit" | "transfer_unit";
  purpose?: string;
  dispatchTo?: "usage_vehicle" | "transfer_unit";
  destination?: string;
  driver?: string;
  kmHrReading?: number;
  reason1Area?: string;
  reason2Description?: string;
  reason3Produce?: string;
  orderNumber?: string;

  // Purchase
  price?: number;
  invoiceNo?: string;
};

type ValidateRequest = {
  companyId: string;
  rows: IncomingRow[];
};

type ReadyPurchaseRow = {
  rowNumber: number;
  type: "purchase";
  dateIso: string;
  unitId: string;
  quantity: number;
  price: number;
  invoiceNo: string;
  orderNumber: string;
  importRowKey: string;
};

type ReadyDispatchRow = {
  rowNumber: number;
  type: "dispatch";
  dateIso: string;
  unitId: string;
  quantity: number;
  dispenseFrom: "storage_unit" | "transfer_unit";
  purpose: "private" | "business";
  dispatchTo: "usage_vehicle" | "transfer_unit";
  destinationId: string;
  driverId?: string;
  kmHrReading: number;
  reason1AreaId: string;
  reason2WorkDescriptionId: string;
  reason3ProduceId: string;
  orderNumber: string;
  importRowKey: string;
};

type BlockedRow = {
  rowNumber: number;
  message: string;
};

type ErrorRow = {
  rowNumber: number;
  message: string;
};

type ValidateResponse = {
  validationId: string;
  readyRows: Array<ReadyPurchaseRow | ReadyDispatchRow>;
  blockedRows: BlockedRow[];
  errorRows: ErrorRow[];
  missing: {
    missingUnits: string[];
    missingVehicles: string[];
    missingTransferUnits: string[];
    missingDrivers: string[];
    ambiguousDrivers: string[];
    missingAreas: string[];
    missingWorkDescriptions: string[];
    missingProductTypes: string[];
  };
};

const sha256 = (input: string) =>
  crypto.createHash("sha256").update(input).digest("hex");

const stableRowSignature = (row: IncomingRow) => {
  const dateIso = toIso(row.date);
  const signature = [
    row.type,
    dateIso,
    String((row.unitName || "").trim()),
    String(Number(row.quantity || 0)),
    String(Number(row.price || 0)),
    String((row.invoiceNo || "").trim()),
    String((row.orderNumber || "").trim()),
    String((row.dispenseFrom || "").trim()),
    String((row.dispatchTo || "").trim()),
    String((row.destination || "").trim()),
    String((row.driver || "").trim()),
    String(Number(row.kmHrReading || 0)),
    String((row.purpose || "").trim().toLowerCase()),
    String((row.reason1Area || "").trim()),
    String((row.reason2Description || "").trim()),
    String((row.reason3Produce || "").trim()),
  ].join("|");

  return sha256(signature);
};

const computeRowsHash = (rows: IncomingRow[]) => {
  const lineHashes = rows.map((r) => stableRowSignature(r));
  return sha256(lineHashes.join("\n"));
};

const requireString = (value: unknown, field: string): string => {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new HttpsError("invalid-argument", `Missing or invalid ${field}`);
  }
  return value;
};

const requireRows = (rows: unknown): IncomingRow[] => {
  if (!Array.isArray(rows) || rows.length === 0) {
    throw new HttpsError("invalid-argument", "No rows provided");
  }
  return rows as IncomingRow[];
};

const toIso = (dateInput: string) => {
  const d = new Date(dateInput);
  if (Number.isNaN(d.getTime())) {
    throw new HttpsError("invalid-argument", `Invalid date: ${dateInput}`);
  }
  return d.toISOString();
};

const getUserPermissionDoc = async (companyId: string, userId: string) => {
  const ref = db.collection("companies").doc(companyId).collection("userPermissions").doc(userId);
  const snap = await ref.get();
  return snap;
};

const resolveUnitByName = async (
  companyId: string,
  unitName: string,
  unitType?: "storage" | "transfer",
) => {
  let q: admin.firestore.Query = db
    .collection("units")
    .where("companyId", "==", companyId)
    .where("name", "==", unitName.trim());

  if (unitType) {
    q = q.where("type", "==", unitType);
  }

  const snap = await q.limit(1).get();
  return snap.docs[0] || null;
};

const resolveVehicleByRegistration = async (companyId: string, registration: string) => {
  const snap = await db
    .collection("vehicles")
    .where("companyId", "==", companyId)
    .where("vehicleNumber", "==", registration.trim())
    .limit(1)
    .get();
  return snap.docs[0] || null;
};

const resolveTransferUnitByName = async (companyId: string, unitName: string) => {
  const snap = await db
    .collection("units")
    .where("companyId", "==", companyId)
    .where("name", "==", unitName.trim())
    .where("type", "==", "transfer")
    .limit(1)
    .get();
  return snap.docs[0] || null;
};

const resolveDriverByName = async (companyId: string, driverName: string) => {
  const snap = await db
    .collection("drivers")
    .where("companyId", "==", companyId)
    .where("name", "==", driverName.trim())
    .get();

  if (snap.docs.length > 1) {
    return { status: "ambiguous" as const, doc: null };
  }

  return { status: "ok" as const, doc: snap.docs[0] || null };
};

const resolveByField = async (
  collectionName: string,
  field: string,
  value: string,
  companyScoped: boolean,
  companyId: string,
) => {
  let q: admin.firestore.Query = db.collection(collectionName).where(field, "==", value.trim());
  if (companyScoped) {
    q = q.where("companyId", "==", companyId);
  }
  const snap = await q.limit(1).get();
  return snap.docs[0] || null;
};

const normalizePurpose = (purpose?: string): "private" | "business" => {
  return purpose?.trim().toLowerCase() === "private" ? "private" : "business";
};

const buildPurchaseImportRowKey = (dateIso: string, unitId: string, row: IncomingRow) => {
  const rowKeyInput = [
    "purchase",
    dateIso,
    unitId,
    String(row.quantity),
    String(row.price || 0),
    String((row.invoiceNo || "").trim()),
    String((row.orderNumber || "").trim()),
  ].join("|");
  return sha256(rowKeyInput);
};

const buildDispatchImportRowKey = (
  dateIso: string,
  unitId: string,
  destinationId: string,
  driverId: string,
  row: IncomingRow,
  reasonIds: { r1: string; r2: string; r3: string },
) => {
  const rowKeyInput = [
    "dispatch",
    dateIso,
    unitId,
    String(row.quantity),
    String(destinationId),
    String(driverId || ""),
    String(row.kmHrReading || 0),
    String(normalizePurpose(row.purpose)),
    String(reasonIds.r1),
    String(reasonIds.r2),
    String(reasonIds.r3),
    String((row.orderNumber || "").trim()),
  ].join("|");
  return sha256(rowKeyInput);
};

const validateBaseAuth = async (companyId: string, userId: string) => {
  const membership = await getUserPermissionDoc(companyId, userId);
  if (!membership.exists) {
    throw new HttpsError("permission-denied", "Not a member of this company");
  }
  const data = membership.data() as any;
  if (data?.isActive === false) {
    throw new HttpsError("permission-denied", "User is inactive for this company");
  }

  const hasPermission = await validateUserPermissions(userId, companyId, "canManageTransactions");
  if (!hasPermission) {
    throw new HttpsError("permission-denied", "Missing permission: canManageTransactions");
  }
};

const validateAndResolve = async (
  companyId: string,
  rows: IncomingRow[],
  expectedType: ImportType,
): Promise<ValidateResponse> => {
  const validationId = db
    .collection("companies")
    .doc(companyId)
    .collection("importValidations")
    .doc().id;

  const readyRows: Array<ReadyPurchaseRow | ReadyDispatchRow> = [];
  const blockedRows: BlockedRow[] = [];
  const errorRows: ErrorRow[] = [];

  const missingUnits = new Set<string>();
  const missingVehicles = new Set<string>();
  const missingTransferUnits = new Set<string>();
  const missingDrivers = new Set<string>();
  const ambiguousDrivers = new Set<string>();
  const missingAreas = new Set<string>();
  const missingWorkDescriptions = new Set<string>();
  const missingProductTypes = new Set<string>();

  const unitCache = new Map<string, admin.firestore.QueryDocumentSnapshot | null>();
  const vehicleCache = new Map<string, admin.firestore.QueryDocumentSnapshot | null>();
  const transferUnitCache = new Map<string, admin.firestore.QueryDocumentSnapshot | null>();
  const driverCache = new Map<
    string,
    { status: "ok" | "ambiguous"; doc: admin.firestore.QueryDocumentSnapshot | null }
  >();
  const areaCache = new Map<string, admin.firestore.QueryDocumentSnapshot | null>();
  const workDescCache = new Map<string, admin.firestore.QueryDocumentSnapshot | null>();
  const productTypeCache = new Map<string, admin.firestore.QueryDocumentSnapshot | null>();

  const getUnitCached = async (unitName: string, unitType?: "storage" | "transfer") => {
    const key = `${unitType || ""}|${unitName.trim()}`;
    if (!unitCache.has(key)) {
      unitCache.set(key, await resolveUnitByName(companyId, unitName, unitType));
    }
    return unitCache.get(key) || null;
  };

  const getVehicleCached = async (registration: string) => {
    const key = registration.trim();
    if (!vehicleCache.has(key)) {
      vehicleCache.set(key, await resolveVehicleByRegistration(companyId, registration));
    }
    return vehicleCache.get(key) || null;
  };

  const getTransferUnitCached = async (unitName: string) => {
    const key = unitName.trim();
    if (!transferUnitCache.has(key)) {
      transferUnitCache.set(key, await resolveTransferUnitByName(companyId, unitName));
    }
    return transferUnitCache.get(key) || null;
  };

  const getDriverCached = async (driverName: string) => {
    const key = driverName.trim();
    if (!driverCache.has(key)) {
      driverCache.set(key, await resolveDriverByName(companyId, driverName));
    }
    return driverCache.get(key)!;
  };

  const getAreaCached = async (name: string) => {
    const key = name.trim();
    if (!areaCache.has(key)) {
      areaCache.set(key, await resolveByField("areas", "name", name, true, companyId));
    }
    return areaCache.get(key) || null;
  };

  const getWorkDescCached = async (name: string) => {
    const key = name.trim();
    if (!workDescCache.has(key)) {
      workDescCache.set(key, await resolveByField("workDescriptions", "name", name, false, companyId));
    }
    return workDescCache.get(key) || null;
  };

  const getProductTypeCached = async (name: string) => {
    const key = name.trim();
    if (!productTypeCache.has(key)) {
      productTypeCache.set(key, await resolveByField("productTypes", "name", name, false, companyId));
    }
    return productTypeCache.get(key) || null;
  };

  for (const [index, row] of rows.entries()) {
    const rowNumber = index + 2;

    const rowErrors: string[] = [];
    const rowBlockers: string[] = [];

    try {
      if (row.type !== expectedType) {
        rowErrors.push(`Wrong import type (${row.type})`);
      }

      const unitName = (row.unitName || "").trim();
      if (!unitName) {
        rowErrors.push("Missing unit");
      }

      const qty = Number(row.quantity);
      if (!qty || qty <= 0) {
        rowErrors.push("Invalid quantity");
      }

      let dateIso: string | null = null;
      try {
        dateIso = toIso(row.date);
      } catch (e: any) {
        rowErrors.push(e?.message || "Invalid date");
      }

      if (expectedType === "purchase") {
        const price = Number(row.price || 0);
        const invoiceNo = (row.invoiceNo || "").trim();

        if (!price || price <= 0) {
          rowErrors.push("Invalid price");
        }
        if (!invoiceNo) {
          rowErrors.push("Missing invoice number");
        }

        let unitDoc: admin.firestore.QueryDocumentSnapshot | null = null;
        if (unitName) {
          unitDoc = await getUnitCached(unitName);
          if (!unitDoc) {
            missingUnits.add(unitName);
            rowBlockers.push(`Missing unit: ${unitName}`);
          }
        }

        if (rowErrors.length === 0 && rowBlockers.length === 0 && dateIso && unitDoc) {
          const importRowKey = buildPurchaseImportRowKey(dateIso, unitDoc.id, row);
          readyRows.push({
            rowNumber,
            type: "purchase",
            dateIso,
            unitId: unitDoc.id,
            quantity: qty,
            price,
            invoiceNo,
            orderNumber: (row.orderNumber || "").trim(),
            importRowKey,
          });
        }
      } else {
        if (!row.dispenseFrom) {
          rowErrors.push("Missing dispenseFrom");
        }
        if (!row.dispatchTo) {
          rowErrors.push("Missing dispatchTo");
        }

        const destinationName = (row.destination || "").trim();
        if (!destinationName) {
          if (row.dispatchTo === "usage_vehicle") {
            rowErrors.push("Missing vehicle registration");
          } else if (row.dispatchTo === "transfer_unit") {
            rowErrors.push("Missing transfer unit");
          } else {
            rowErrors.push("Missing destination (vehicle registration or transfer unit)");
          }
        }
        if (!row.purpose || row.purpose.trim().length === 0) {
          rowErrors.push("Missing purpose");
        }
        const km = Number(row.kmHrReading || 0);
        if (row.kmHrReading === undefined || Number.isNaN(km)) {
          rowErrors.push("Invalid kmHrReading");
        }

        if (!row.reason1Area || row.reason1Area.trim().length === 0) {
          rowErrors.push("Missing reason1Area");
        }
        if (!row.reason2Description || row.reason2Description.trim().length === 0) {
          rowErrors.push("Missing reason2Description");
        }
        if (!row.reason3Produce || row.reason3Produce.trim().length === 0) {
          rowErrors.push("Missing reason3Produce");
        }

        if (row.dispenseFrom === "transfer_unit" && row.dispatchTo === "transfer_unit") {
          rowBlockers.push("Invalid combination (transfer_unit -> transfer_unit)");
        }

        let unitDoc: admin.firestore.QueryDocumentSnapshot | null = null;
        if (unitName && row.dispenseFrom) {
          const unitType = row.dispenseFrom === "transfer_unit" ? "transfer" : "storage";
          unitDoc = await getUnitCached(unitName, unitType);
          if (!unitDoc) {
            missingUnits.add(unitName);
            rowBlockers.push(`Missing unit: ${unitName}`);
          }
        }

        let destinationId = "";
        if (destinationName && row.dispatchTo) {
          if (row.dispatchTo === "usage_vehicle") {
            const vehicleDoc = await getVehicleCached(destinationName);
            if (!vehicleDoc) {
              missingVehicles.add(destinationName);
              rowBlockers.push(`Vehicle not found: ${destinationName}`);
            } else {
              destinationId = vehicleDoc.id;
            }
          } else {
            const transferDoc = await getTransferUnitCached(destinationName);
            if (!transferDoc) {
              missingTransferUnits.add(destinationName);
              rowBlockers.push(`Transfer unit not found: ${destinationName}`);
            } else {
              destinationId = transferDoc.id;
            }
          }
        }

        let driverId = "";
        if (row.driver && row.driver.trim().length > 0) {
          const driverName = row.driver.trim();
          const driverResult = await getDriverCached(driverName);
          if (driverResult.status === "ambiguous") {
            ambiguousDrivers.add(driverName);
            rowBlockers.push(`Ambiguous driver: ${driverName}`);
          } else if (!driverResult.doc) {
            missingDrivers.add(driverName);
            rowBlockers.push(`Missing driver: ${driverName}`);
          } else {
            driverId = driverResult.doc.id;
          }
        }

        let areaDoc: admin.firestore.QueryDocumentSnapshot | null = null;
        if (row.reason1Area && row.reason1Area.trim().length > 0) {
          const areaName = row.reason1Area.trim();
          areaDoc = await getAreaCached(areaName);
          if (!areaDoc) {
            missingAreas.add(areaName);
            rowBlockers.push(`Missing area: ${areaName}`);
          }
        }

        let workDescDoc: admin.firestore.QueryDocumentSnapshot | null = null;
        if (row.reason2Description && row.reason2Description.trim().length > 0) {
          const workDescName = row.reason2Description.trim();
          workDescDoc = await getWorkDescCached(workDescName);
          if (!workDescDoc) {
            missingWorkDescriptions.add(workDescName);
            rowBlockers.push(`Missing work description: ${workDescName}`);
          }
        }

        let productTypeDoc: admin.firestore.QueryDocumentSnapshot | null = null;
        if (row.reason3Produce && row.reason3Produce.trim().length > 0) {
          const productTypeName = row.reason3Produce.trim();
          productTypeDoc = await getProductTypeCached(productTypeName);
          if (!productTypeDoc) {
            missingProductTypes.add(productTypeName);
            rowBlockers.push(`Missing product type: ${productTypeName}`);
          }
        }

        const dispenseFrom = row.dispenseFrom;
        const dispatchTo = row.dispatchTo;

        if (
          rowErrors.length === 0 &&
          rowBlockers.length === 0 &&
          dateIso &&
          unitDoc &&
          destinationId &&
          dispenseFrom &&
          dispatchTo &&
          areaDoc &&
          workDescDoc &&
          productTypeDoc
        ) {
          const importRowKey = buildDispatchImportRowKey(
            dateIso,
            unitDoc.id,
            destinationId,
            driverId,
            row,
            { r1: areaDoc.id, r2: workDescDoc.id, r3: productTypeDoc.id },
          );

          readyRows.push({
            rowNumber,
            type: "dispatch",
            dateIso,
            unitId: unitDoc.id,
            quantity: qty,
            dispenseFrom,
            purpose: normalizePurpose(row.purpose),
            dispatchTo,
            destinationId,
            driverId: driverId || undefined,
            kmHrReading: km,
            reason1AreaId: areaDoc.id,
            reason2WorkDescriptionId: workDescDoc.id,
            reason3ProduceId: productTypeDoc.id,
            orderNumber: (row.orderNumber || "").trim(),
            importRowKey,
          });
        }
      }
    } catch (e: any) {
      rowErrors.push(e?.message || "Row validation error");
    }

    for (const m of rowErrors) {
      errorRows.push({ rowNumber, message: m });
    }
    for (const m of rowBlockers) {
      blockedRows.push({ rowNumber, message: m });
    }
  }

  const missing = {
    missingUnits: Array.from(missingUnits),
    missingVehicles: Array.from(missingVehicles),
    missingTransferUnits: Array.from(missingTransferUnits),
    missingDrivers: Array.from(missingDrivers),
    ambiguousDrivers: Array.from(ambiguousDrivers),
    missingAreas: Array.from(missingAreas),
    missingWorkDescriptions: Array.from(missingWorkDescriptions),
    missingProductTypes: Array.from(missingProductTypes),
  };

  const hasMissing = Object.values(missing).some((arr) => arr.length > 0);
  const isReady = !hasMissing && blockedRows.length === 0 && errorRows.length === 0;

  const rowsHash = computeRowsHash(rows);

  await db
    .collection("companies")
    .doc(companyId)
    .collection("importValidations")
    .doc(validationId)
    .set({
      validationId,
      companyId,
      importType: expectedType,
      rowsTotal: rows.length,
      rowsHash,
      isReady,
      blockedRowsCount: blockedRows.length,
      errorRowsCount: errorRows.length,
      missingCounts: Object.fromEntries(
        Object.entries(missing).map(([k, v]) => [k, (v as string[]).length]),
      ),
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
    });

  return {
    validationId,
    readyRows,
    blockedRows,
    errorRows,
    missing,
  };
};

export const importValidatePurchases = onCall(
  { region: "europe-west1", timeoutSeconds: 120, memory: "512MiB" },
  async (request): Promise<ValidateResponse> => {
    if (!request.auth?.uid) {
      throw new HttpsError("unauthenticated", "Authentication required");
    }

    const data = request.data as ValidateRequest;
    const companyId = requireString(data.companyId, "companyId");
    const rows = requireRows(data.rows);

    await validateBaseAuth(companyId, request.auth.uid);

    const result = await validateAndResolve(companyId, rows, "purchase");
    await db
      .collection("companies")
      .doc(companyId)
      .collection("importValidations")
      .doc(result.validationId)
      .update({
        createdBy: request.auth.uid,
      });
    return result;
  },
);

export const importValidateDispenses = onCall(
  { region: "europe-west1", timeoutSeconds: 120, memory: "512MiB" },
  async (request): Promise<ValidateResponse> => {
    if (!request.auth?.uid) {
      throw new HttpsError("unauthenticated", "Authentication required");
    }

    const data = request.data as ValidateRequest;
    const companyId = requireString(data.companyId, "companyId");
    const rows = requireRows(data.rows);

    await validateBaseAuth(companyId, request.auth.uid);

    const result = await validateAndResolve(companyId, rows, "dispatch");
    await db
      .collection("companies")
      .doc(companyId)
      .collection("importValidations")
      .doc(result.validationId)
      .update({
        createdBy: request.auth.uid,
      });
    return result;
  },
);
