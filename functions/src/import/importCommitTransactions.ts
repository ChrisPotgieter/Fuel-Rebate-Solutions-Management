import { onCall, HttpsError } from "firebase-functions/v2/https";
import * as admin from "firebase-admin";
import { FieldValue } from "firebase-admin/firestore";
import crypto from "crypto";
import { validateUserPermissions } from '../permissions/PermissionIntegration';

if (!admin.apps.length) {
  admin.initializeApp();
}

const db = admin.firestore();

type ImportType = "purchase" | "dispatch";

type IncomingRow = {
  type: ImportType;
  date: string; // ISO string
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

  // Purchase
  price?: number;
  invoiceNo?: string;
  orderNumber?: string;
};

type CommitRequest = {
  companyId: string;
  importType: ImportType;
  fileName?: string | null;
  validationId: string;
  rows: IncomingRow[];
};

type CommitResponse = {
  importJobId: string;
  rowsTotal: number;
  rowsCreated: number;
  rowsSkippedDuplicates: number;
  rowsFailed: number;
};

type RowCommitResult =
  | { status: "created"; transactionIds: string[] }
  | { status: "duplicate" }
  | { status: "failed"; message: string };

type UnitDoc = {
  id: string;
  companyId: string;
  name: string;
  type: "storage" | "transfer";
  fuelType?: "diesel" | "petrol";
  currentBalance: number;
  tankSize: number;
  fuelBatches?: FuelBatch[];
};

type FuelBatch = {
  batchId: string;
  quantity: number;
  price: number;
  purchaseDate: admin.firestore.Timestamp;
  invoiceNo?: string;
  remainingQuantity: number;
};

type CalculationResult = {
  openingBalance: number;
  closingBalance: number;
  amount: number;
  priceUsed: number;
  fifoResult?: {
    updatedBatches: FuelBatch[];
    consumedBatches: Array<{ batchId: string; quantity: number; price: number }>;
    totalAmount: number;
  };
  purchaseResult?: {
    updatedBatches: FuelBatch[];
  };
  multipleTransactions?: Array<{
    quantity: number;
    price: number;
    amount: number;
    batchId: string;
    openingBalance: number;
    closingBalance: number;
  }>;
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

const toIso = (dateInput: string) => {
  const d = new Date(dateInput);
  if (Number.isNaN(d.getTime())) {
    throw new HttpsError("invalid-argument", `Invalid date: ${dateInput}`);
  }
  return d.toISOString();
};

const requireString = (value: unknown, field: string): string => {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new HttpsError("invalid-argument", `Missing or invalid ${field}`);
  }
  return value;
};

const stripUndefined = (obj: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined));

const addFuelBatch = (
  currentUnit: UnitDoc,
  quantity: number,
  price: number,
  invoiceNo?: string,
): { updatedBatches: FuelBatch[] } => {
  const newBatch: FuelBatch = {
    batchId: `batch_${Date.now()}_${Math.random().toString(36).slice(2, 11)}`,
    quantity,
    price,
    purchaseDate: admin.firestore.Timestamp.now(),
    invoiceNo,
    remainingQuantity: quantity,
  };

  const updatedBatches = [...(currentUnit.fuelBatches || []), newBatch];
  return { updatedBatches };
};

const consumeFuelFIFO = (
  currentUnit: UnitDoc,
  quantityToConsume: number,
): {
  updatedBatches: FuelBatch[];
  consumedBatches: Array<{ batchId: string; quantity: number; price: number }>;
  totalAmount: number;
} => {
  const updatedBatches = [...(currentUnit.fuelBatches || [])];
  const consumedBatches: Array<{ batchId: string; quantity: number; price: number }> = [];
  let remainingToConsume = quantityToConsume;
  let totalAmount = 0;

  for (let i = 0; i < updatedBatches.length && remainingToConsume > 0; i++) {
    const batch = updatedBatches[i];
    if (batch.remainingQuantity > 0) {
      const quantityFromThisBatch = Math.min(batch.remainingQuantity, remainingToConsume);
      consumedBatches.push({
        batchId: batch.batchId,
        quantity: quantityFromThisBatch,
        price: batch.price,
      });
      totalAmount += quantityFromThisBatch * batch.price;
      batch.remainingQuantity -= quantityFromThisBatch;
      remainingToConsume -= quantityFromThisBatch;
    }
  }

  if (remainingToConsume > 0) {
    throw new HttpsError(
      "failed-precondition",
      `Insufficient fuel batches for FIFO consumption. Missing ${remainingToConsume}L`,
    );
  }

  const filteredBatches = updatedBatches.filter((b) => b.remainingQuantity > 0);
  return { updatedBatches: filteredBatches, consumedBatches, totalAmount };
};

const calculateTransaction = (
  type: ImportType,
  unit: UnitDoc,
  quantity: number,
  purchasePrice?: number,
  invoiceNo?: string,
): CalculationResult => {
  const unitWithBatches: UnitDoc = {
    ...unit,
    fuelBatches: unit.fuelBatches || [],
  };

  const openingBalance = unitWithBatches.currentBalance || 0;
  let closingBalance = openingBalance;
  let priceUsed = 0;
  let amount = 0;

  let fifoResult: CalculationResult["fifoResult"];
  let purchaseResult: CalculationResult["purchaseResult"];
  let multipleTransactions: CalculationResult["multipleTransactions"];

  if (type === "purchase") {
    closingBalance = openingBalance + quantity;
    priceUsed = purchasePrice || 0;
    amount = quantity * priceUsed;

    purchaseResult = addFuelBatch(unitWithBatches, quantity, priceUsed, invoiceNo);
  } else {
    closingBalance = openingBalance - quantity;
    if (quantity > openingBalance) {
      throw new HttpsError(
        "failed-precondition",
        `Insufficient fuel. Available: ${openingBalance}L, Requested: ${quantity}L`,
      );
    }

    fifoResult = consumeFuelFIFO(unitWithBatches, quantity);
    amount = fifoResult.totalAmount;
    priceUsed = fifoResult.consumedBatches.length > 0 ? amount / quantity : 0;

    multipleTransactions = [];
    let runningBalance = openingBalance;
    fifoResult.consumedBatches.forEach((batch) => {
      const transactionClosingBalance = runningBalance - batch.quantity;
      multipleTransactions!.push({
        quantity: batch.quantity,
        price: batch.price,
        amount: batch.quantity * batch.price,
        batchId: batch.batchId,
        openingBalance: runningBalance,
        closingBalance: transactionClosingBalance,
      });
      runningBalance = transactionClosingBalance;
    });
  }

  return {
    openingBalance,
    closingBalance,
    amount,
    priceUsed,
    fifoResult,
    purchaseResult,
    multipleTransactions,
  };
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

const resolveDriverByNameUnique = async (companyId: string, driverName: string) => {
  const snap = await db
    .collection("drivers")
    .where("companyId", "==", companyId)
    .where("name", "==", driverName.trim())
    .get();

  if (snap.docs.length > 1) {
    throw new HttpsError(
      "failed-precondition",
      `Multiple drivers match name "${driverName.trim()}". Please ensure names are unique.`,
    );
  }

  return snap.docs[0] || null;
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

export const importCommitTransactions = onCall(
  {
    region: "europe-west1",
    timeoutSeconds: 540,
    memory: "1GiB",
  },
  async (request): Promise<CommitResponse> => {
    if (!request.auth?.uid) {
      throw new HttpsError("unauthenticated", "Authentication required");
    }

    const data = request.data as CommitRequest;

    const companyId = requireString(data.companyId, "companyId");
    const importType = requireString(data.importType, "importType") as ImportType;
    const validationId = requireString((data as any).validationId, "validationId");
    const rows = Array.isArray(data.rows) ? (data.rows as IncomingRow[]) : null;

    if (!rows || rows.length === 0) {
      throw new HttpsError("invalid-argument", "No rows provided");
    }

    const validationRef = db
      .collection("companies")
      .doc(companyId)
      .collection("importValidations")
      .doc(validationId);
    const validationSnap = await validationRef.get();
    if (!validationSnap.exists) {
      throw new HttpsError("failed-precondition", "Validation not found. Please validate the file again.");
    }

    const validation = validationSnap.data() as any;
    if (validation.companyId !== companyId) {
      throw new HttpsError("failed-precondition", "Validation does not belong to this company.");
    }
    if (validation.importType !== importType) {
      throw new HttpsError("failed-precondition", "Validation import type does not match.");
    }
    if (validation.isReady !== true) {
      throw new HttpsError(
        "failed-precondition",
        "Validation is not ready (blocked/error/missing master data). Please resolve issues and validate again.",
      );
    }
    if (typeof validation.rowsTotal === "number" && validation.rowsTotal !== rows.length) {
      throw new HttpsError("failed-precondition", "Validation rows count does not match current rows.");
    }

    const rowsHash = computeRowsHash(rows);
    if (validation.rowsHash !== rowsHash) {
      throw new HttpsError(
        "failed-precondition",
        "Rows have changed since validation. Please validate again before importing.",
      );
    }

    const hasPermission = await validateUserPermissions(
      request.auth.uid,
      companyId,
      "canManageTransactions",
    );
    if (!hasPermission) {
      throw new HttpsError("permission-denied", "You do not have permission to import transactions");
    }

    const importJobRef = await db
      .collection("companies")
      .doc(companyId)
      .collection("importJobs")
      .add({
        type: "transactions",
        importType,
        status: "running",
        fileName: data.fileName || null,
        rowsTotal: rows.length,
        rowsCreated: 0,
        rowsSkippedDuplicates: 0,
        rowsFailed: 0,
        createdAt: FieldValue.serverTimestamp(),
        createdBy: request.auth.uid,
        updatedAt: FieldValue.serverTimestamp(),
      });

    const importJobId = importJobRef.id;

    let rowsCreated = 0;
    let rowsSkippedDuplicates = 0;
    let rowsFailed = 0;

    const FLUSH_EVERY = 25;
    let pendingCreated = 0;
    let pendingSkipped = 0;
    let pendingFailed = 0;

    const flushJobProgress = async () => {
      if (pendingCreated === 0 && pendingSkipped === 0 && pendingFailed === 0) return;

      await importJobRef.update({
        rowsCreated: FieldValue.increment(pendingCreated),
        rowsSkippedDuplicates: FieldValue.increment(pendingSkipped),
        rowsFailed: FieldValue.increment(pendingFailed),
        updatedAt: FieldValue.serverTimestamp(),
      });

      pendingCreated = 0;
      pendingSkipped = 0;
      pendingFailed = 0;
    };

    try {
      for (const [index, row] of rows.entries()) {
        if (row.type !== importType) {
          throw new HttpsError(
            "invalid-argument",
            `Row ${index + 2}: wrong type (${row.type}), expected ${importType}`,
          );
        }

        const unitType =
          row.type === "dispatch"
            ? row.dispenseFrom === "transfer_unit"
              ? "transfer"
              : row.dispenseFrom === "storage_unit"
                ? "storage"
                : undefined
            : undefined;

        const unitDocSnap = await resolveUnitByName(companyId, row.unitName, unitType);
        if (!unitDocSnap) {
          throw new HttpsError("failed-precondition", `Row ${index + 2}: unit not found (${row.unitName})`);
        }

        const dateIso = toIso(row.date);

        if (row.type === "purchase") {
          const invoiceNo = (row.invoiceNo || "").trim();
          if (!invoiceNo) {
            throw new HttpsError("invalid-argument", `Row ${index + 2}: missing invoice number`);
          }

          const price = Number(row.price || 0);
          if (!price || price <= 0) {
            throw new HttpsError("invalid-argument", `Row ${index + 2}: invalid price`);
          }

          const rowKeyInput = [
            "purchase",
            dateIso,
            unitDocSnap.id,
            String(row.quantity),
            String(price),
            invoiceNo,
            String((row.orderNumber || "").trim()),
          ].join("|");
          const importRowKey = sha256(rowKeyInput);

          const importRowKeyRef = db
            .collection("companies")
            .doc(companyId)
            .collection("importRowKeys")
            .doc(importRowKey);

          const result = await db.runTransaction(async (tx): Promise<RowCommitResult> => {
            const existing = await tx.get(importRowKeyRef);
            if (existing.exists) {
              return { status: "duplicate" };
            }

            const unitSnap = await tx.get(unitDocSnap.ref);
            if (!unitSnap.exists) {
              return { status: "failed", message: "Unit not found" };
            }
            const unit = unitSnap.data() as UnitDoc;

            const calc = calculateTransaction("purchase", unit, row.quantity, price, invoiceNo);
            const updatedBatches = calc.purchaseResult!.updatedBatches;

            const transactionRef = db
              .collection("companies")
              .doc(companyId)
              .collection("transactions")
              .doc();
            const topLevelRef = db.collection("transactions").doc(transactionRef.id);

            const transactionData = stripUndefined({
              transactionId: transactionRef.id,
              companyId,
              type: "purchase",
              date: admin.firestore.Timestamp.fromDate(new Date(dateIso)),
              time: new Date().toTimeString().slice(0, 5),
              unitId: unitDocSnap.id,
              unitType: unit.type,
              unitName: unit.name,
              quantity: row.quantity,
              price: price,
              amount: calc.amount,
              invoiceNo,
              orderNumber: row.orderNumber || "",
              fuelType: unit.fuelType || "diesel",
              openingBalance: calc.openingBalance,
              closingBalance: calc.closingBalance,
              purpose: "purchase",
              stockPrice: price,
              createdAt: FieldValue.serverTimestamp(),
              createdBy: request.auth!.uid,
              updatedAt: FieldValue.serverTimestamp(),
              isActive: true,
              importJobId,
              importRowKey,
            });

            tx.set(transactionRef, transactionData);
            tx.set(topLevelRef, transactionData);

            tx.update(unitDocSnap.ref, {
              currentBalance: calc.closingBalance,
              fuelBatches: updatedBatches,
              updatedAt: FieldValue.serverTimestamp(),
            });

            const companyRef = db.collection("companies").doc(companyId);
            const yearMonth = dateIso.slice(0, 7);
            tx.update(companyRef, {
              [`currentBalances.${unitDocSnap.id}`]: {
                unitId: unitDocSnap.id,
                unitName: unit.name,
                unitType: unit.type,
                balance: calc.closingBalance,
                price: price,
                tankLevel: unit.tankSize ? (calc.closingBalance / unit.tankSize) * 100 : null,
                lastUpdated: FieldValue.serverTimestamp(),
              },
              [`monthlyAggregates.${yearMonth}`]: {
                yearMonth,
                totalPurchases: FieldValue.increment(calc.amount),
                totalDispenses: FieldValue.increment(0),
                totalAmount: FieldValue.increment(calc.amount),
                transactionCount: FieldValue.increment(1),
                averagePrice: price,
              },
              "transactionSummary.totalTransactions": FieldValue.increment(1),
              "transactionSummary.totalPurchases": FieldValue.increment(calc.amount),
              "transactionSummary.totalDispenses": FieldValue.increment(0),
              "transactionSummary.totalAmount": FieldValue.increment(calc.amount),
              "transactionSummary.lastTransactionAt": FieldValue.serverTimestamp(),
              "transactionSummary.averageFuelPrice": price,
              updatedAt: FieldValue.serverTimestamp(),
            });

            const auditRef = db
              .collection("companies")
              .doc(companyId)
              .collection("auditTrail")
              .doc();
            tx.set(auditRef, {
              action: "CREATE_TRANSACTION",
              entityType: "transaction",
              entityId: transactionRef.id,
              userId: request.auth!.uid,
              timestamp: FieldValue.serverTimestamp(),
              details: {
                transactionType: "purchase",
                unitId: unitDocSnap.id,
                amount: calc.amount,
                quantity: row.quantity,
              },
            });

            tx.set(importRowKeyRef, {
              companyId,
              importJobId,
              importRowKey,
              createdAt: FieldValue.serverTimestamp(),
              createdBy: request.auth!.uid,
              type: "purchase",
              unitId: unitDocSnap.id,
              date: admin.firestore.Timestamp.fromDate(new Date(dateIso)),
              transactionIds: [transactionRef.id],
            });

            return { status: "created", transactionIds: [transactionRef.id] };
          });

          if (result.status === "duplicate") {
            rowsSkippedDuplicates++;
            pendingSkipped++;
          } else if (result.status === "created") {
            rowsCreated++;
            pendingCreated++;
          } else {
            rowsFailed++;
            pendingFailed++;
            throw new HttpsError("internal", `Row ${index + 2}: ${result.message}`);
          }

          if (pendingCreated + pendingSkipped + pendingFailed >= FLUSH_EVERY) {
            await flushJobProgress();
          }

          continue;
        }

        // Dispatch
        const purpose = (row.purpose || "").toLowerCase() === "private" ? "private" : "business";

        const reason1Doc = await resolveByField("areas", "name", row.reason1Area || "", true, companyId);
        const reason2Doc = await resolveByField(
          "workDescriptions",
          "name",
          row.reason2Description || "",
          false,
          companyId,
        );
        const reason3Doc = await resolveByField(
          "productTypes",
          "name",
          row.reason3Produce || "",
          false,
          companyId,
        );

        if (!reason1Doc || !reason2Doc || !reason3Doc) {
          throw new HttpsError("failed-precondition", `Row ${index + 2}: missing reason master data`);
        }

        let vehicleId = "";
        let vehicleRegistration = "";
        let vehicleType = "";
        let isRealVehicle = false;

        if (row.dispatchTo === "usage_vehicle") {
          const vehicleDoc = await resolveVehicleByRegistration(companyId, row.destination || "");
          if (!vehicleDoc) {
            throw new HttpsError("failed-precondition", `Row ${index + 2}: vehicle not found (${row.destination})`);
          }
          const v = vehicleDoc.data() as any;
          vehicleId = vehicleDoc.id;
          vehicleRegistration = v.vehicleNumber;
          vehicleType = v.vehicleType;
          isRealVehicle = true;
        } else if (row.dispatchTo === "transfer_unit") {
          const transferUnitDoc = await resolveTransferUnitByName(companyId, row.destination || "");
          if (!transferUnitDoc) {
            throw new HttpsError(
              "failed-precondition",
              `Row ${index + 2}: transfer unit not found (${row.destination})`,
            );
          }
          const tu = transferUnitDoc.data() as any;
          vehicleId = transferUnitDoc.id;
          vehicleRegistration = tu.name;
          vehicleType = "Transfer Unit";
          isRealVehicle = false;
        } else {
          throw new HttpsError("invalid-argument", `Row ${index + 2}: missing dispatchTo`);
        }

        let driverId = "";
        let driverName = "";
        if (row.driver) {
          const driverDoc = await resolveDriverByNameUnique(companyId, row.driver);
          if (!driverDoc) {
            throw new HttpsError("failed-precondition", `Row ${index + 2}: driver not found (${row.driver})`);
          }
          const d = driverDoc.data() as any;
          driverId = driverDoc.id;
          driverName = d.name;
        }

        const km = Number(row.kmHrReading || 0);

        const rowKeyInput = [
          "dispatch",
          dateIso,
          unitDocSnap.id,
          String(row.quantity),
          String(vehicleId),
          String(driverId || ""),
          String(km),
          String(purpose),
          String(reason1Doc.id || ""),
          String(reason2Doc.id || ""),
          String(reason3Doc.id || ""),
          String((row.orderNumber || "").trim()),
        ].join("|");
        const importRowKey = sha256(rowKeyInput);

        const importRowKeyRef = db
          .collection("companies")
          .doc(companyId)
          .collection("importRowKeys")
          .doc(importRowKey);

        const result = await db.runTransaction(async (tx): Promise<RowCommitResult> => {
          const existing = await tx.get(importRowKeyRef);
          if (existing.exists) {
            return { status: "duplicate" };
          }

          const unitSnap = await tx.get(unitDocSnap.ref);
          if (!unitSnap.exists) {
            return { status: "failed", message: "Unit not found" };
          }
          const unit = unitSnap.data() as UnitDoc;

          const calc = calculateTransaction("dispatch", unit, row.quantity);
          const updatedBatches = calc.fifoResult!.updatedBatches;

          const transactionIds: string[] = [];

          const perBatch = calc.multipleTransactions && calc.multipleTransactions.length > 1;

          if (perBatch) {
            calc.multipleTransactions!.forEach((bt, batchIndex) => {
              const txRef = db.collection("companies").doc(companyId).collection("transactions").doc();
              const topLevelRef = db.collection("transactions").doc(txRef.id);

              const transactionData = stripUndefined({
                transactionId: txRef.id,
                companyId,
                type: "dispatch",
                date: admin.firestore.Timestamp.fromDate(new Date(dateIso)),
                time: new Date().toTimeString().slice(0, 5),
                unitId: unitDocSnap.id,
                unitType: unit.type,
                unitName: unit.name,
                quantity: bt.quantity,
                price: bt.price,
                amount: bt.amount,
                invoiceNo: "",
                orderNumber: `${row.orderNumber || ""}_batch_${batchIndex + 1}`,
                vehicleId,
                vehicleRegistration,
                vehicleType,
                driverId,
                driverName,
                kmHrReading: km,
                fuelType: unit.fuelType || "diesel",
                openingBalance: bt.openingBalance,
                closingBalance: bt.closingBalance,
                purpose,
                reasonArea: row.reason1Area,
                reasonDescription: row.reason2Description,
                reasonProduce: row.reason3Produce,
                stockPrice: bt.price,
                reason1AreaId: reason1Doc.id,
                reason2WorkDescriptionId: reason2Doc.id,
                reason3ProduceId: reason3Doc.id,
                createdAt: FieldValue.serverTimestamp(),
                createdBy: request.auth!.uid,
                updatedAt: FieldValue.serverTimestamp(),
                isActive: true,
                importJobId,
                importRowKey,
              });

              tx.set(txRef, transactionData);
              tx.set(topLevelRef, transactionData);

              const auditRef = db.collection("companies").doc(companyId).collection("auditTrail").doc();
              tx.set(auditRef, {
                action: "CREATE_TRANSACTION",
                entityType: "transaction",
                entityId: txRef.id,
                userId: request.auth!.uid,
                timestamp: FieldValue.serverTimestamp(),
                details: {
                  transactionType: "dispatch",
                  unitId: unitDocSnap.id,
                  amount: bt.amount,
                  quantity: bt.quantity,
                  batchId: bt.batchId,
                  batchIndex: batchIndex + 1,
                },
              });

              transactionIds.push(txRef.id);
            });
          } else {
            const txRef = db.collection("companies").doc(companyId).collection("transactions").doc();
            const topLevelRef = db.collection("transactions").doc(txRef.id);

            const transactionData = stripUndefined({
              transactionId: txRef.id,
              companyId,
              type: "dispatch",
              date: admin.firestore.Timestamp.fromDate(new Date(dateIso)),
              time: new Date().toTimeString().slice(0, 5),
              unitId: unitDocSnap.id,
              unitType: unit.type,
              unitName: unit.name,
              quantity: row.quantity,
              price: calc.priceUsed,
              amount: calc.amount,
              invoiceNo: "",
              orderNumber: row.orderNumber || "",
              vehicleId,
              vehicleRegistration,
              vehicleType,
              driverId,
              driverName,
              kmHrReading: km,
              fuelType: unit.fuelType || "diesel",
              openingBalance: calc.openingBalance,
              closingBalance: calc.closingBalance,
              purpose,
              reasonArea: row.reason1Area,
              reasonDescription: row.reason2Description,
              reasonProduce: row.reason3Produce,
              stockPrice: calc.priceUsed,
              reason1AreaId: reason1Doc.id,
              reason2WorkDescriptionId: reason2Doc.id,
              reason3ProduceId: reason3Doc.id,
              createdAt: FieldValue.serverTimestamp(),
              createdBy: request.auth!.uid,
              updatedAt: FieldValue.serverTimestamp(),
              isActive: true,
              importJobId,
              importRowKey,
            });

            tx.set(txRef, transactionData);
            tx.set(topLevelRef, transactionData);

            const auditRef = db.collection("companies").doc(companyId).collection("auditTrail").doc();
            tx.set(auditRef, {
              action: "CREATE_TRANSACTION",
              entityType: "transaction",
              entityId: txRef.id,
              userId: request.auth!.uid,
              timestamp: FieldValue.serverTimestamp(),
              details: {
                transactionType: "dispatch",
                unitId: unitDocSnap.id,
                amount: calc.amount,
                quantity: row.quantity,
              },
            });

            transactionIds.push(txRef.id);
          }

          tx.update(unitDocSnap.ref, {
            currentBalance: calc.closingBalance,
            fuelBatches: updatedBatches,
            updatedAt: FieldValue.serverTimestamp(),
          });

          if (isRealVehicle && vehicleId && km) {
            tx.update(db.collection("vehicles").doc(vehicleId), {
              currentKmReading: km,
              updatedAt: FieldValue.serverTimestamp(),
            });
          }

          const companyRef = db.collection("companies").doc(companyId);
          const yearMonth = dateIso.slice(0, 7);
          tx.update(companyRef, {
            [`currentBalances.${unitDocSnap.id}`]: {
              unitId: unitDocSnap.id,
              unitName: unit.name,
              unitType: unit.type,
              balance: calc.closingBalance,
              price: calc.priceUsed,
              tankLevel: unit.tankSize ? (calc.closingBalance / unit.tankSize) * 100 : null,
              lastUpdated: FieldValue.serverTimestamp(),
            },
            [`monthlyAggregates.${yearMonth}`]: {
              yearMonth,
              totalPurchases: FieldValue.increment(0),
              totalDispenses: FieldValue.increment(calc.amount),
              totalAmount: FieldValue.increment(calc.amount),
              transactionCount: FieldValue.increment(1),
              averagePrice: calc.priceUsed,
            },
            "transactionSummary.totalTransactions": FieldValue.increment(1),
            "transactionSummary.totalPurchases": FieldValue.increment(0),
            "transactionSummary.totalDispenses": FieldValue.increment(calc.amount),
            "transactionSummary.totalAmount": FieldValue.increment(calc.amount),
            "transactionSummary.lastTransactionAt": FieldValue.serverTimestamp(),
            "transactionSummary.averageFuelPrice": calc.priceUsed,
            updatedAt: FieldValue.serverTimestamp(),
          });

          tx.set(importRowKeyRef, {
            companyId,
            importJobId,
            importRowKey,
            createdAt: FieldValue.serverTimestamp(),
            createdBy: request.auth!.uid,
            type: "dispatch",
            unitId: unitDocSnap.id,
            date: admin.firestore.Timestamp.fromDate(new Date(dateIso)),
            transactionIds,
          });

          return { status: "created", transactionIds };
        });

        if (result.status === "duplicate") {
          rowsSkippedDuplicates++;
          pendingSkipped++;
        } else if (result.status === "created") {
          rowsCreated++;
          pendingCreated++;
        } else {
          rowsFailed++;
          pendingFailed++;
          throw new HttpsError("internal", `Row ${index + 2}: ${result.message}`);
        }

        if (pendingCreated + pendingSkipped + pendingFailed >= FLUSH_EVERY) {
          await flushJobProgress();
        }
      }

      await flushJobProgress();

      await importJobRef.update({
        status: "completed",
        rowsCreated,
        rowsSkippedDuplicates,
        rowsFailed,
        updatedAt: FieldValue.serverTimestamp(),
        completedAt: FieldValue.serverTimestamp(),
      });

      return {
        importJobId,
        rowsTotal: rows.length,
        rowsCreated,
        rowsSkippedDuplicates,
        rowsFailed,
      };
    } catch (err: any) {
      rowsFailed++;
      pendingFailed++;

      try {
        await flushJobProgress();
      } catch {
        // ignore
      }
      await importJobRef.update({
        status: "failed",
        rowsCreated,
        rowsSkippedDuplicates,
        rowsFailed,
        updatedAt: FieldValue.serverTimestamp(),
      });

      if (err instanceof HttpsError) throw err;
      throw new HttpsError("internal", err?.message || "Import commit failed");
    }
  },
);
