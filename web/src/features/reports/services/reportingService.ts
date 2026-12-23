import {
  collection,
  doc,
  addDoc,
  getDocs,
  getDoc,
  query,
  where,
  orderBy,
  limit as firestoreLimit,
  Timestamp,
} from 'firebase/firestore';
import { db } from '@/config/firebase';
import { getTransactions } from '@/features/transactions/services/transactionService';
import type { StorageUnit, Transaction } from '@/types/transactions';
import { areaService } from '@/features/catalog/services/areaService';
import { unitService } from '@/features/catalog/services/unitService';
import { vehicleService } from '@/features/catalog/services/vehicleService';
import { driverService } from '@/features/catalog/services/driverService';
import { workDescriptionService } from '@/features/catalog/services/workDescriptionService';
import { productTypeService } from '@/features/catalog/services/productTypeService';

const isStockTransferDispatch = (t: Transaction): boolean => {
  if (t.type !== 'dispatch') return false;

  const unitType = (t as any)?.unitType;
  const vehicleType = String((t as any)?.vehicleType ?? '')
    .trim()
    .toLowerCase();

  if (!vehicleType.includes('transfer')) return false;

  if (unitType === 'storage') return true;

  if (unitType == null || unitType === '') {
    const reasonArea = String(
      (t as any)?.reasonArea ?? (t as any)?.reason1Area ?? '',
    )
      .trim()
      .toLowerCase();
    const reasonDesc = String(
      (t as any)?.reasonDescription ?? (t as any)?.reason2WorkDescription ?? '',
    )
      .trim()
      .toLowerCase();
    const reasonProduce = String(
      (t as any)?.reasonProduce ?? (t as any)?.reason3Produce ?? '',
    )
      .trim()
      .toLowerCase();

    const looksLikeStockTransferReason =
      reasonArea === 'stock transfer' &&
      reasonDesc === 'stock transfer' &&
      reasonProduce === 'stock transfer';

    const reasonAreaId = String((t as any)?.reason1AreaId ?? '')
      .trim()
      .toLowerCase();
    const reasonWorkId = String((t as any)?.reason2WorkDescriptionId ?? '')
      .trim()
      .toLowerCase();
    const reasonProduceId = String((t as any)?.reason3ProduceId ?? '')
      .trim()
      .toLowerCase();
    const looksLikeStockTransferIds =
      (reasonAreaId.includes('stock-transfer') ||
        reasonAreaId.includes('stock transfer')) &&
      (reasonWorkId.includes('stock-transfer') ||
        reasonWorkId.includes('stock transfer')) &&
      (reasonProduceId.includes('stock-transfer') ||
        reasonProduceId.includes('stock transfer'));

    return looksLikeStockTransferReason || looksLikeStockTransferIds;
  }

  return false;
};

// Report generation interface
export interface ReportGenerationOptions {
  reportType:
    | 'storage_unit'
    | 'transfer_unit'
    | 'rebate_estimate'
    | 'purchase_summary'
    | 'dispatch_summary'
    | 'consumption_analysis'
    | 'driver_usage'
    | 'vehicle_efficiency';
  dateRange: {
    startDate: Date;
    endDate: Date;
  };
  unitId?: string;
  vehicleId?: string;
  driverId?: string;
  format?: 'pdf' | 'csv' | 'excel';
  includeCharts?: boolean;
}

// Report data interfaces
export interface StorageUnitReport {
  unitName: string;
  unitType: 'storage' | 'transfer';
  dateRange: { startDate: Date; endDate: Date };
  openingBalance: number;
  closingBalance: number;
  totalPurchases: number;
  totalDispatches: number;
  transactions: Array<{
    date: Date;
    type: 'purchase' | 'dispense' | 'stock_transfer';
    quantity: number;
    price: number;
    amount: number;
    invoiceNo?: string;
    vehicleRegistration?: string;
    driverName?: string;
    kmReading?: number;
    reason1Area?: string;
    reason2WorkDescription?: string;
    reason3Produce?: string;
  }>;
  summary: {
    totalTransactions: number;
    averagePrice: number;
    fuelTurnover: number;
    stockDays: number;
  };
}

export interface StorageUnitReportTransaction {
  date: Date;
  type: 'purchase' | 'dispense' | 'stock_transfer';
  quantity: number;
  price: number;
  amount: number;
  invoiceNo?: string;
  vehicleRegistration?: string;
  driverName?: string;
  kmReading?: number;
  reason1Area?: string;
  reason2WorkDescription?: string;
  reason3Produce?: string;
}

export interface SARSReportTransaction {
  unitId: string;
  unitName: string;
  date: Date;
  openingBalance: number;
  closingBalance: number;
  purchases: {
    invoiceNo?: string;
    litresReceived: number;
    total: number;
  };
  reading?: number;
  dispenses: {
    totalLitresDispensed: number;
    driver?: string;
    vehicle?: string;
    regSerial?: string;
    reason1Area?: AreaInfo | null;
    reason2Description?: string;
    reason3Produce?: string;
    total: number;
  };
}

export interface RebateEstimateReport {
  dateRange: { startDate: Date; endDate: Date };
  totalFuelUsed: number;
  businessFuelUsed: number;
  privateFuelUsed: number;
  rebateEligibleFuel: number; // 80% of business fuel
  estimatedRebate: number; // rebateEligibleFuel * R3.66
  breakdown: {
    [vehicleId: string]: {
      vehicleRegistration: string;
      vehicleType: string;
      totalFuel: number;
      businessFuel: number;
      privateFuel: number;
      rebateAmount: number;
    };
  };
}

export interface ConsumptionAnalysisReport {
  dateRange: { startDate: Date; endDate: Date };
  vehicles: Array<{
    driverId: string;
    vehicleId: string;
    vehicleRegistration: string;
    vehicleType: string;
    totalFuel: number;
    totalKm: number;
    averageConsumption: number; // L/100km
    transactions: number;
    efficiency: 'excellent' | 'good' | 'average' | 'poor';
    alerts: string[];
    openingKm: number;
    closingKm: number;
    driverName: string;
    segments: Array<{
      timestamp: Date;
      openingKm: number;
      closingKm: number;
      kmDelta: number;
      fuel: number;
    }>;
    dateRange: {
      startDate: Date;
      endDate: Date;
    };
  }>;
  fleetSummary: {
    totalVehicles: number;
    totalFuel: number;
    totalKm: number;
    averageFleetConsumption: number;
    mostEfficientVehicle: string;
    leastEfficientVehicle: string;
  };
}

export interface DriverUsageReport {
  dateRange: { startDate: Date; endDate: Date };
  drivers: Array<{
    driverId: string;
    driverName: string;
    totalFuel: number;
    totalTransactions: number;
    vehiclesUsed: string[];
    averageFuelPerTransaction: number;
    costToCompany: number;
    workDescriptions: { [description: string]: number };
    areas: { [area: string]: number };
    produces: { [produce: string]: number };
  }>;
  summary: {
    totalDrivers: number;
    totalFuelDispensed: number;
    averageFuelPerDriver: number;
    topDriver: string;
    mostActiveDriver: string;
  };
}

export interface PurchaseSummaryReport {
  dateRange: { startDate: Date; endDate: Date };
  purchases: Array<{
    date: Date;
    unitName: string;
    invoiceNo: string;
    quantity: number;
    price: number;
    amount: number;
  }>;
  summary: {
    totalPurchases: number;
    totalAmount: number;
    averagePrice: number;
    transactionCount: number;
  };
}

export interface DispenseSummaryReport {
  dateRange: { startDate: Date; endDate: Date };
  dispenses: Array<{
    date: Date;
    vehicleRegistration: string;
    quantity: number;
    price: number;
    amount: number;
  }>;
  summary: {
    totalDispenses: number;
    totalAmount: number;
    averagePrice: number;
    transactionCount: number;
  };
}

export interface ReasonBasedReport {
  dateRange: { startDate: Date; endDate: Date };
  reasonType: 'area' | 'workType' | 'produce';
  data: Array<{
    reasonCategory: string;
    litresReceived: number;
    cost: number;
  }>;
  summary: {
    totalLitres: number;
    totalCost: number;
    categoryCount: number;
  };
}

export interface SARSReport {
  dateRange: { startDate: Date; endDate: Date };
  unitType: 'storage' | 'transfer';
  transactions: SARSReportTransaction[];
  summary: {
    totalOpeningBalance: number;
    totalPurchases: number;
    totalDispenses: number;
    totalClosingBalance: number;
  };
}

export type AreaInfo = {
  id: string;
  value: string;
  size: number;
  unit: string;
  usage: number;
  isActive: boolean;
};

const normalizeAreaSizeUnit = (raw: unknown): string => {
  if (typeof raw !== 'string') return '';
  const unit = raw.trim();
  if (!unit) return '';
  const lowered = unit.toLowerCase();
  if (lowered === 'l/ha' || lowered === 'ha') return 'Ha';
  if (lowered === 'l/hr' || lowered === 'hr') return 'Hr';
  if (lowered === 'l/km' || lowered === 'km') return 'Km';
  return unit;
};

const computeAreaUsage = (
  litres: unknown,
  area: Pick<AreaInfo, 'size' | 'unit'> | null | undefined,
): number => {
  const qty =
    typeof litres === 'number' && Number.isFinite(litres) ? litres : 0;
  const size =
    typeof area?.size === 'number' && Number.isFinite(area.size)
      ? area.size
      : 0;
  if (qty <= 0 || size <= 0) return 0;
  return qty / size;
};

/**
 * Map reasonArea string to full area info object
 */

//Lookups

const loadLookupMaps = async (companyId: string) => {
  const [drivers, vehicles, areas, workDescriptions, productTypes, units] =
    await Promise.all([
      driverService.getDriversByCompany(companyId),
      vehicleService.getVehiclesByCompany(companyId),
      areaService.getAreasByCompany(companyId, true),
      workDescriptionService.getAll(false),
      productTypeService.getAll(),
      unitService.getUnitsByCompany(companyId),
    ]);
  console.log('drivers', drivers);
  console.log('vehicles', vehicles);
  console.log('areas', areas);
  console.log('units', units);
  return {
    driverMap: new Map(drivers.map((d) => [d.id, d.name])),
    vehicleMap: new Map(vehicles.map((v) => [v.id, v.vehicleNumber])),
    areaMap: new Map(areas.map((a) => [a.id, a.name])),
    workDescriptionMap: new Map(workDescriptions.map((w) => [w.id, w.name])),
    productTypeMap: new Map(productTypes.map((p) => [p.id, p.name])),
    unitMap: new Map(units.map((u) => [u.id, u.name])),
  };
};

const mapReasonArea = (
  reasonAreaId: string | undefined,
  areas: AreaInfo[],
): AreaInfo | null => {
  if (!reasonAreaId) return null;

  const found = areas.find((a) => a.id === reasonAreaId);
  return found ?? null;
};

// Generate Storage Unit SARS Report
export const generateStorageUnitReport = async (
  companyId: string,
  options: ReportGenerationOptions,
): Promise<StorageUnitReport> => {
  if (!options.unitId) {
    throw new Error('Unit ID is required for storage unit report');
  }

  const lookup = await loadLookupMaps(companyId);
  console.log(lookup);

  const unitDoc = await getDoc(doc(db, 'units', options.unitId));
  if (!unitDoc.exists()) {
    throw new Error(`Storage unit not found with ID: ${options.unitId}`);
  }

  const unit = unitDoc.data() as StorageUnit;
  if (unit.companyId !== companyId) {
    throw new Error('Unit does not belong to this company');
  }

  const { transactions } = await getTransactions(companyId, {
    unitId: options.unitId,
    unitType: options.reportType === 'transfer_unit' ? 'transfer' : 'storage',
    startDate: options.dateRange.startDate,
    endDate: options.dateRange.endDate,
    orderBy: 'date',
    orderDirection: 'asc',
    limit: 2000,
  });

  const openingBalance =
    transactions.length > 0
      ? transactions[0].openingBalance
      : unit.currentBalance;

  const closingBalance =
    transactions.length > 0
      ? transactions[transactions.length - 1].closingBalance
      : unit.currentBalance;

  const visibleTransactions = transactions.filter(
    (t): t is Transaction & { type: 'purchase' | 'dispatch' | 'transfer' } =>
      t.type === 'purchase' || t.type === 'dispatch' || t.type === 'transfer',
  );

  const processedTransactions = visibleTransactions.map((t) => {
    const txDate = new Date(t.date.seconds * 1000);
    if (t.time) {
      const match = t.time.match(/^(\d{1,2}):(\d{2})/);
      if (match) {
        const hours = Number(match[1]);
        const minutes = Number(match[2]);
        if (Number.isFinite(hours) && Number.isFinite(minutes)) {
          txDate.setHours(hours, minutes, 0, 0);
        }
      }
    }

    const rowType: 'purchase' | 'dispense' | 'stock_transfer' =
      t.type === 'purchase'
        ? 'purchase'
        : t.type === 'transfer'
          ? 'stock_transfer'
          : 'dispense';

    const isStockTransfer =
      rowType === 'stock_transfer' ||
      (options.reportType === 'storage_unit' &&
        t.type === 'dispatch' &&
        String((t as any)?.vehicleType ?? '')
          .toLowerCase()
          .includes('transfer'));

    return {
      date: txDate,
      type: rowType,
      quantity: t.quantity,
      price: t.price,
      amount: t.amount,
      invoiceNo: t.invoiceNo,

      vehicleId: t.vehicleId,
      vehicleRegistration: t.vehicleId
        ? lookup.vehicleMap.get(t.vehicleId)
        : undefined,

      driverId: t.driverId,
      driverName: t.driverId ? lookup.driverMap.get(t.driverId) : undefined,

      kmReading: t.type === 'dispatch' ? t.kmHrReading : undefined,
      kmUsage: t.type === 'dispatch' ? 0 : undefined,

      irregularity: undefined as boolean | undefined,

      reason1Area: isStockTransfer
        ? 'Stock Transfer'
        : t.reason1AreaId
          ? lookup.areaMap.get(t.reason1AreaId)
          : undefined,

      reason1AreaId: t.reason1AreaId,

      reason2WorkDescription: isStockTransfer
        ? 'Stock Transfer'
        : t.reason2WorkDescriptionId
          ? lookup.workDescriptionMap.get(t.reason2WorkDescriptionId)
          : undefined,

      reason2WorkDescriptionId: t.reason2WorkDescriptionId,

      reason3Produce: isStockTransfer
        ? 'Stock Transfer'
        : t.reason3ProduceId
          ? lookup.productTypeMap.get(t.reason3ProduceId)
          : undefined,

      reason3ProduceId: t.reason3ProduceId,

      unitName: t.unitId ? lookup.unitMap.get(t.unitId) : undefined,

      openingBalance: t.openingBalance,
      closingBalance: t.closingBalance,
    };
  });

  if (options.reportType === 'transfer_unit') {
    type VehicleEvent = {
      date: Date;
      km: number;
      driverId?: string;
      fuel: number;
      eventKey: string;
    };

    const startOfPeriod = new Date(options.dateRange.startDate);
    startOfPeriod.setHours(0, 0, 0, 0);
    const endBeforePeriod = new Date(startOfPeriod.getTime() - 1);

    const vehicleBaselineKmById = new Map<string, number>();
    try {
      const vehiclesSnapshot = await getDocs(
        query(collection(db, 'vehicles'), where('companyId', '==', companyId)),
      );
      vehiclesSnapshot.forEach((vehicleDoc) => {
        const data = vehicleDoc.data() as Record<string, unknown>;
        const openingKmReading =
          typeof data.openingKmReading === 'number'
            ? data.openingKmReading
            : undefined;
        const currentKmReading =
          typeof data.currentKmReading === 'number'
            ? data.currentKmReading
            : undefined;
        const baselineKm =
          openingKmReading !== undefined ? openingKmReading : currentKmReading;
        if (baselineKm === undefined || !Number.isFinite(baselineKm)) return;
        vehicleBaselineKmById.set(vehicleDoc.id, baselineKm);
      });
    } catch {}

    const { transactions: baselineTransactions } = await getTransactions(
      companyId,
      {
        type: 'dispatch',
        endDate: endBeforePeriod,
        orderBy: 'date',
        orderDirection: 'desc',
        limit: 2000,
      },
    );

    const baselineByVehicleId = new Map<string, Transaction>();
    baselineTransactions.forEach((t) => {
      if (t.kmHrReading === undefined || t.kmHrReading === null) return;
      if (!t.vehicleId) return;
      if (!baselineByVehicleId.has(t.vehicleId)) {
        baselineByVehicleId.set(t.vehicleId, t);
      }
    });

    const eventsByVehicleId = new Map<string, Map<string, VehicleEvent>>();
    processedTransactions.forEach((row) => {
      if (
        row.type !== 'dispense' ||
        !row.vehicleId ||
        row.kmReading === undefined ||
        row.kmReading === null
      )
        return;

      const vehicleEvents =
        eventsByVehicleId.get(row.vehicleId) || new Map<string, VehicleEvent>();
      const eventKey = `${row.date.toISOString()}|${row.kmReading}|${row.driverId || ''}|${row.vehicleId}`;
      const existing = vehicleEvents.get(eventKey);
      if (existing) {
        existing.fuel += row.quantity;
      } else {
        vehicleEvents.set(eventKey, {
          date: row.date,
          km: row.kmReading,
          driverId: row.driverId,
          fuel: row.quantity,
          eventKey,
        });
      }
      if (!eventsByVehicleId.has(row.vehicleId)) {
        eventsByVehicleId.set(row.vehicleId, vehicleEvents);
      }
    });

    const kmUsageByEventKey = new Map<string, number>();
    eventsByVehicleId.forEach((vehicleEvents, vehicleId) => {
      const baselineTx = baselineByVehicleId.get(vehicleId);
      const baselineKmFromTx =
        baselineTx?.kmHrReading !== undefined &&
        baselineTx?.kmHrReading !== null
          ? baselineTx.kmHrReading
          : undefined;
      const baselineKmFromVehicle = vehicleBaselineKmById.get(vehicleId);
      const baselineKm =
        baselineKmFromTx !== undefined
          ? baselineKmFromTx
          : baselineKmFromVehicle;

      if (baselineKm !== undefined && Number.isFinite(baselineKm)) {
        vehicleEvents.set(`__baseline__${vehicleId}`, {
          date: new Date(startOfPeriod.getTime() - 1),
          km: baselineKm,
          fuel: 0,
          eventKey: `__baseline__${vehicleId}`,
        });
      }

      const sorted = Array.from(vehicleEvents.values()).sort(
        (a, b) => a.date.getTime() - b.date.getTime(),
      );

      for (let i = 1; i < sorted.length; i++) {
        const prev = sorted[i - 1];
        const curr = sorted[i];
        if (curr.eventKey.startsWith('__baseline__')) continue;
        const kmDiff = curr.km - prev.km;
        kmUsageByEventKey.set(curr.eventKey, kmDiff > 0 ? kmDiff : 0);
      }
    });

    const seenEventKeys = new Set<string>();
    processedTransactions.forEach((row) => {
      if (row.type !== 'dispense') {
        row.kmUsage = undefined;
        row.kmReading = undefined;
        return;
      }

      if (
        !row.vehicleId ||
        row.kmReading === undefined ||
        row.kmReading === null
      ) {
        row.kmUsage = undefined;
        return;
      }

      const eventKey = `${row.date.toISOString()}|${row.kmReading}|${row.driverId || ''}|${row.vehicleId}`;
      if (seenEventKeys.has(eventKey)) {
        row.kmUsage = undefined;
        return;
      }
      seenEventKeys.add(eventKey);
      row.kmUsage = kmUsageByEventKey.get(eventKey) ?? 0;
    });

    const fuelByEventKey = new Map<string, number>();
    const reasonKeyByEventKey = new Map<string, string>();
    const eventDateByEventKey = new Map<string, Date>();
    const vehicleIdByEventKey = new Map<string, string>();
    processedTransactions.forEach((row) => {
      if (row.type !== 'dispense') return;
      if (!row.vehicleId) return;
      if (row.kmReading === undefined || row.kmReading === null) return;

      const eventKey = `${row.date.toISOString()}|${row.kmReading}|${row.driverId || ''}|${row.vehicleId}`;
      fuelByEventKey.set(
        eventKey,
        (fuelByEventKey.get(eventKey) ?? 0) + row.quantity,
      );

      if (!reasonKeyByEventKey.has(eventKey)) {
        const r1 = (row.reason1AreaId as string | undefined) ?? '';
        const r2 = (row.reason2WorkDescriptionId as string | undefined) ?? '';
        const r3 = (row.reason3ProduceId as string | undefined) ?? '';
        reasonKeyByEventKey.set(eventKey, `${r1}|${r2}|${r3}`);
        eventDateByEventKey.set(eventKey, row.date);
        vehicleIdByEventKey.set(eventKey, row.vehicleId);
      }
    });

    type ReasonEvent = {
      eventKey: string;
      vehicleId: string;
      reasonKey: string;
      date: Date;
      kmUsage: number;
      fuel: number;
      consumptionKmPerL: number;
    };

    const groups = new Map<string, ReasonEvent[]>();
    Array.from(fuelByEventKey.keys()).forEach((eventKey) => {
      const vehicleId = vehicleIdByEventKey.get(eventKey);
      const reasonKey = reasonKeyByEventKey.get(eventKey);
      const date = eventDateByEventKey.get(eventKey);
      const fuel = fuelByEventKey.get(eventKey) ?? 0;
      const kmUsage = kmUsageByEventKey.get(eventKey) ?? 0;
      if (!vehicleId || !reasonKey || !date) return;
      if (fuel <= 0 || kmUsage <= 0) return;
      const consumptionKmPerL = kmUsage / fuel;

      const groupKey = `${vehicleId}|${reasonKey}`;
      const list = groups.get(groupKey) ?? [];
      list.push({
        eventKey,
        vehicleId,
        reasonKey,
        date,
        kmUsage,
        fuel,
        consumptionKmPerL,
      });
      groups.set(groupKey, list);
    });

    const irregularEventKeys = new Set<string>();
    const LOWER_RATIO = 0.5;
    const UPPER_RATIO = 1.5;
    groups.forEach((events) => {
      events.sort((a, b) => a.date.getTime() - b.date.getTime());
      for (let i = 3; i < events.length; i++) {
        const curr = events[i];
        const prev1 = events[i - 1];
        const prev2 = events[i - 2];

        const avg = (prev1.consumptionKmPerL + prev2.consumptionKmPerL) / 2;
        if (!Number.isFinite(avg) || avg <= 0) continue;
        const ratio = curr.consumptionKmPerL / avg;
        if (ratio < LOWER_RATIO || ratio > UPPER_RATIO) {
          irregularEventKeys.add(curr.eventKey);
        }
      }
    });

    const flaggedEventKeys = new Set<string>();
    processedTransactions.forEach((row) => {
      if (row.type !== 'dispense') {
        row.irregularity = undefined;
        return;
      }
      if (!row.vehicleId) {
        row.irregularity = undefined;
        return;
      }
      if (row.kmReading === undefined || row.kmReading === null) {
        row.irregularity = undefined;
        return;
      }

      const eventKey = `${row.date.toISOString()}|${row.kmReading}|${row.driverId || ''}|${row.vehicleId}`;
      if (flaggedEventKeys.has(eventKey)) {
        row.irregularity = undefined;
        return;
      }
      flaggedEventKeys.add(eventKey);
      row.irregularity = irregularEventKeys.has(eventKey) ? true : undefined;
    });
  }
  console.log(processedTransactions);
  const reportTransactions = transactions.filter(
    (t) => t.type === 'purchase' || t.type === 'dispatch',
  );

  const totalPurchases = reportTransactions
    .filter((t) => t.type === 'purchase')
    .reduce((sum, t) => sum + t.amount, 0);

  const totalDispatches = reportTransactions
    .filter((t) => t.type === 'dispatch')
    .reduce((sum, t) => sum + t.amount, 0);

  const averagePrice =
    reportTransactions.length > 0
      ? reportTransactions.reduce((s, t) => s + t.price, 0) /
        reportTransactions.length
      : 0;

  return {
    unitName: unit.name,
    unitType: unit.type,
    dateRange: options.dateRange,
    openingBalance,
    closingBalance,
    totalPurchases,
    totalDispatches,
    transactions: processedTransactions,
    summary: {
      totalTransactions: reportTransactions.length,
      averagePrice,
      fuelTurnover:
        totalDispatches > 0
          ? (openingBalance + totalPurchases) / totalDispatches
          : 0,
      stockDays: 0,
    },
  };
};

// Generate Rebate Estimate Report
export const generateRebateEstimateReport = async (
  companyId: string,
  options: ReportGenerationOptions,
): Promise<RebateEstimateReport> => {
  // 🔑 Load lookup maps
  const lookup = await loadLookupMaps(companyId);

  // Get all dispatch transactions for the period
  const { transactions: rawTransactions } = await getTransactions(companyId, {
    type: 'dispatch',
    startDate: options.dateRange.startDate,
    endDate: options.dateRange.endDate,
    orderBy: 'date',
    orderDirection: 'asc',
    limit: 2000,
  });

  const transactions = rawTransactions.filter(
    (t) => !isStockTransferDispatch(t),
  );

  const breakdown: RebateEstimateReport['breakdown'] = {};
  let totalFuelUsed = 0;
  let businessFuelUsed = 0;
  let privateFuelUsed = 0;

  // 🔁 Process transactions by VEHICLE ID
  transactions.forEach((t) => {
    if (!t.vehicleId) return;

    totalFuelUsed += t.quantity;

    if (t.purpose === 'business') {
      businessFuelUsed += t.quantity;
    } else {
      privateFuelUsed += t.quantity;
    }

    if (!breakdown[t.vehicleId]) {
      breakdown[t.vehicleId] = {
        vehicleRegistration:
          lookup.vehicleMap.get(t.vehicleId) ?? 'Unknown Vehicle',
        vehicleType: t.vehicleType || 'Unknown',
        totalFuel: 0,
        businessFuel: 0,
        privateFuel: 0,
        rebateAmount: 0,
      };
    }

    const vehicle = breakdown[t.vehicleId];

    vehicle.totalFuel += t.quantity;
    if (t.purpose === 'business') {
      vehicle.businessFuel += t.quantity;
    } else {
      vehicle.privateFuel += t.quantity;
    }
  });

  // 💰 Calculate rebate amounts (80% of business fuel * R3.66)
  const REBATE_RATE = 3.66;
  const rebateEligibleFuel = businessFuelUsed * 0.8;
  const estimatedRebate = rebateEligibleFuel * REBATE_RATE;

  Object.values(breakdown).forEach((vehicle) => {
    vehicle.rebateAmount = vehicle.businessFuel * 0.8 * REBATE_RATE;
  });

  return {
    dateRange: options.dateRange,
    totalFuelUsed,
    businessFuelUsed,
    privateFuelUsed,
    rebateEligibleFuel,
    estimatedRebate,
    breakdown,
  };
};

// Generate Consumption Analysis Report
export const generateConsumptionAnalysisReport = async (
  companyId: string,
  options: ReportGenerationOptions,
): Promise<ConsumptionAnalysisReport> => {
  // 🔑 Load lookup maps
  const lookup = await loadLookupMaps(companyId);

  const vehicleBaselineKmById = new Map<string, number>();
  const vehicleBaselineKmByRegistration = new Map<string, number>();
  try {
    const vehiclesSnapshot = await getDocs(
      query(collection(db, 'vehicles'), where('companyId', '==', companyId)),
    );
    vehiclesSnapshot.forEach((vehicleDoc) => {
      const data = vehicleDoc.data() as Record<string, unknown>;
      const registration =
        typeof data.vehicleNumber === 'string' ? data.vehicleNumber : undefined;
      const openingKmReading =
        typeof data.openingKmReading === 'number'
          ? data.openingKmReading
          : undefined;
      const currentKmReading =
        typeof data.currentKmReading === 'number'
          ? data.currentKmReading
          : undefined;

      const baselineKm =
        openingKmReading !== undefined ? openingKmReading : currentKmReading;
      if (baselineKm === undefined || !Number.isFinite(baselineKm)) return;

      vehicleBaselineKmById.set(vehicleDoc.id, baselineKm);
      if (registration) {
        vehicleBaselineKmByRegistration.set(
          registration.toUpperCase().trim(),
          baselineKm,
        );
      }
    });
  } catch {
    try {
      const vehiclesSnapshot = await getDocs(
        query(collection(db, 'companies', companyId, 'vehicles')),
      );
      vehiclesSnapshot.forEach((vehicleDoc) => {
        const data = vehicleDoc.data() as Record<string, unknown>;
        const registration =
          typeof data.registration === 'string' ? data.registration : undefined;
        const openingKmReading =
          typeof data.openingKmReading === 'number'
            ? data.openingKmReading
            : undefined;
        const currentKmReading =
          typeof data.currentKmReading === 'number'
            ? data.currentKmReading
            : undefined;

        const baselineKm =
          openingKmReading !== undefined ? openingKmReading : currentKmReading;
        if (baselineKm === undefined || !Number.isFinite(baselineKm)) return;

        vehicleBaselineKmById.set(vehicleDoc.id, baselineKm);
        if (registration) {
          vehicleBaselineKmByRegistration.set(
            registration.toUpperCase().trim(),
            baselineKm,
          );
        }
      });
    } catch {
      // Intentionally ignore vehicle baseline fallback if vehicles cannot be read
    }
  }

  const startOfPeriod = new Date(options.dateRange.startDate);
  startOfPeriod.setHours(0, 0, 0, 0);

  const endBeforePeriod = new Date(startOfPeriod.getTime() - 1);

  const { transactions: baselineTransactions } = await getTransactions(
    companyId,
    {
      type: 'dispatch',
      endDate: endBeforePeriod,
      orderBy: 'date',
      orderDirection: 'desc',
      limit: 2000,
    },
  );

  const baselineByVehicleId = new Map<string, Transaction>();
  const baselineByVehicleRegistration = new Map<string, Transaction>();

  const normalizeReg = (value: string) => value.toUpperCase().trim();
  baselineTransactions.forEach((t) => {
    if (t.kmHrReading === undefined || t.kmHrReading === null) return;

    if (t.vehicleId && !baselineByVehicleId.has(t.vehicleId)) {
      baselineByVehicleId.set(t.vehicleId, t);
    }

    if (t.vehicleRegistration) {
      const regKey = normalizeReg(t.vehicleRegistration);
      if (!baselineByVehicleRegistration.has(regKey)) {
        baselineByVehicleRegistration.set(regKey, t);
      }
    }
  });

  // Get all dispatch transactions
  const { transactions } = await getTransactions(companyId, {
    type: 'dispatch',
    startDate: options.dateRange.startDate,
    endDate: options.dateRange.endDate,
    orderBy: 'date',
    orderDirection: 'asc',
    limit: 2000,
  });

  type ConsumptionRowAgg = {
    driverId: string;
    vehicleId: string;
    driverName: string;
    vehicleRegistration: string;
    vehicleType: string;
    totalFuelDispensed: number;
    transactions: number;
    totalKm: number;
    openingKm?: number;
    closingKm?: number;
    segments: Array<{
      timestamp: Date;
      openingKm: number;
      closingKm: number;
      kmDelta: number;
      fuel: number;
    }>;
    dateRange: { startDate: Date; endDate: Date };
    alerts: string[];
  };

  type VehicleEvent = {
    date: Date;
    km: number;
    driverId?: string;
    fuel: number;
  };

  const rowsByKey = new Map<string, ConsumptionRowAgg>();
  const eventsByVehicleId = new Map<string, Map<string, VehicleEvent>>();

  transactions.forEach((t) => {
    if (
      !t.driverId ||
      !t.vehicleId ||
      t.kmHrReading === undefined ||
      t.kmHrReading === null
    )
      return;

    const driverName = lookup.driverMap.get(t.driverId) ?? 'Unknown Driver';
    const vehicleRegistration =
      lookup.vehicleMap.get(t.vehicleId) ?? 'Unknown Vehicle';

    const rowKey = `${t.driverId}-${t.vehicleId}`;
    const txDate = new Date(t.date.seconds * 1000);
    if (t.time) {
      const match = t.time.match(/^(\d{1,2}):(\d{2})/);
      if (match) {
        const hours = Number(match[1]);
        const minutes = Number(match[2]);
        if (Number.isFinite(hours) && Number.isFinite(minutes)) {
          txDate.setHours(hours, minutes, 0, 0);
        }
      }
    }

    const existingRow = rowsByKey.get(rowKey);
    if (!existingRow) {
      rowsByKey.set(rowKey, {
        driverId: t.driverId,
        vehicleId: t.vehicleId,
        driverName,
        vehicleRegistration,
        vehicleType: t.vehicleType || 'Unknown',
        totalFuelDispensed: t.quantity,
        transactions: 1,
        totalKm: 0,
        segments: [],
        dateRange: { startDate: txDate, endDate: txDate },
        alerts: [],
      });
    } else {
      existingRow.transactions += 1;
      existingRow.totalFuelDispensed += t.quantity;
      existingRow.dateRange.startDate =
        txDate < existingRow.dateRange.startDate
          ? txDate
          : existingRow.dateRange.startDate;
      existingRow.dateRange.endDate =
        txDate > existingRow.dateRange.endDate
          ? txDate
          : existingRow.dateRange.endDate;
    }

    const perVehicleEvents =
      eventsByVehicleId.get(t.vehicleId) || new Map<string, VehicleEvent>();

    const eventKey = `${txDate.toISOString()}|${t.kmHrReading}|${t.driverId}`;
    const existingEvent = perVehicleEvents.get(eventKey);
    if (existingEvent) {
      existingEvent.fuel += t.quantity;
    } else {
      perVehicleEvents.set(eventKey, {
        date: txDate,
        km: t.kmHrReading,
        driverId: t.driverId,
        fuel: t.quantity,
      });
    }

    if (!eventsByVehicleId.has(t.vehicleId)) {
      eventsByVehicleId.set(t.vehicleId, perVehicleEvents);
    }
  });

  eventsByVehicleId.forEach((vehicleEvents, vehicleId) => {
    const vehicleRegistration =
      lookup.vehicleMap.get(vehicleId) ?? 'Unknown Vehicle';
    const baselineTx =
      baselineByVehicleId.get(vehicleId) ||
      (vehicleRegistration !== 'Unknown Vehicle'
        ? baselineByVehicleRegistration.get(normalizeReg(vehicleRegistration))
        : undefined);

    const baselineKmFromVehicle =
      vehicleBaselineKmById.get(vehicleId) ||
      (vehicleRegistration !== 'Unknown Vehicle'
        ? vehicleBaselineKmByRegistration.get(normalizeReg(vehicleRegistration))
        : undefined);

    const baselineKmFromTx =
      baselineTx?.kmHrReading !== undefined && baselineTx?.kmHrReading !== null
        ? baselineTx.kmHrReading
        : undefined;

    const baselineKm =
      baselineKmFromTx !== undefined ? baselineKmFromTx : baselineKmFromVehicle;

    if (baselineKm !== undefined && Number.isFinite(baselineKm)) {
      vehicleEvents.set(`__baseline__${vehicleId}`, {
        date: new Date(startOfPeriod.getTime() - 1),
        km: baselineKm,
        fuel: 0,
      });
    }

    const sortedEvents = Array.from(vehicleEvents.values()).sort(
      (a, b) => a.date.getTime() - b.date.getTime(),
    );

    for (let i = 1; i < sortedEvents.length; i++) {
      const prev = sortedEvents[i - 1];
      const curr = sortedEvents[i];
      if (!curr.driverId) continue;

      const kmDiff = curr.km - prev.km;
      const rowKey = `${curr.driverId}-${vehicleId}`;
      const row = rowsByKey.get(rowKey);

      if (!row) continue;

      if (kmDiff > 0) {
        row.totalKm += kmDiff;
        row.openingKm = row.openingKm ?? prev.km;
        row.closingKm = curr.km;
        row.segments.push({
          timestamp: curr.date,
          openingKm: prev.km,
          closingKm: curr.km,
          kmDelta: kmDiff,
          fuel: curr.fuel,
        });
      } else if (kmDiff < 0) {
        row.alerts.push('Decreasing KM reading detected.');
      }
    }
  });

  const vehicles: ConsumptionAnalysisReport['vehicles'] = [];

  let totalFleetFuel = 0;
  let totalFleetKm = 0;
  let bestEfficiency = Infinity;
  let worstEfficiency = 0;
  let mostEfficientVehicle = '';
  let leastEfficientVehicle = '';

  Array.from(rowsByKey.values()).forEach((row) => {
    if (row.totalKm <= 0) {
      row.alerts.push('Insufficient KM movement across the period.');
    }

    const averageConsumption =
      row.totalKm > 0 ? (row.totalFuelDispensed / row.totalKm) * 100 : 0;

    let efficiency: 'excellent' | 'good' | 'average' | 'poor' = 'poor';
    if (row.totalKm > 0) {
      if (averageConsumption <= 8) efficiency = 'excellent';
      else if (averageConsumption <= 12) efficiency = 'good';
      else if (averageConsumption <= 18) efficiency = 'average';
      else efficiency = 'poor';
    }

    if (row.totalKm > 0 && averageConsumption > 25) {
      row.alerts.push('Very high fuel consumption detected.');
    }

    vehicles.push({
      driverId: row.driverId,
      vehicleId: row.vehicleId,
      driverName: row.driverName,
      vehicleRegistration: row.vehicleRegistration,
      vehicleType: row.vehicleType,
      totalFuel: row.totalFuelDispensed,
      totalKm: row.totalKm,
      averageConsumption,
      transactions: row.transactions,
      efficiency,
      alerts: row.alerts,
      openingKm: row.openingKm ?? 0,
      closingKm: row.closingKm ?? 0,
      segments: row.segments,
      dateRange: row.dateRange,
    });

    totalFleetFuel += row.totalFuelDispensed;
    totalFleetKm += row.totalKm;

    if (row.totalKm > 0 && averageConsumption < bestEfficiency) {
      bestEfficiency = averageConsumption;
      mostEfficientVehicle = row.vehicleRegistration;
    }

    if (row.totalKm > 0 && averageConsumption > worstEfficiency) {
      worstEfficiency = averageConsumption;
      leastEfficientVehicle = row.vehicleRegistration;
    }
  });

  const averageFleetConsumption =
    totalFleetKm > 0 ? (totalFleetFuel / totalFleetKm) * 100 : 0;

  return {
    dateRange: options.dateRange,
    vehicles,
    fleetSummary: {
      totalVehicles: vehicles.length,
      totalFuel: totalFleetFuel,
      totalKm: totalFleetKm,
      averageFleetConsumption,
      mostEfficientVehicle,
      leastEfficientVehicle,
    },
  };
};

// Generate Driver Usage Report
export const generateDriverUsageReport = async (
  companyId: string,
  options: ReportGenerationOptions,
): Promise<DriverUsageReport> => {
  // 🔑 Load lookup maps once
  const lookup = await loadLookupMaps(companyId);

  // Get all dispatch transactions
  const { transactions } = await getTransactions(companyId, {
    type: 'dispatch',
    startDate: options.dateRange.startDate,
    endDate: options.dateRange.endDate,
    orderBy: 'date',
    orderDirection: 'asc',
    limit: 2000,
  });

  const driverData: {
    [driverId: string]: {
      driverName: string;
      totalFuel: number;
      totalTransactions: number;
      vehiclesUsed: Set<string>;
      totalCost: number;
      workDescriptions: Record<string, number>;
      areas: Record<string, number>;
      produces: Record<string, number>;
    };
  } = {};

  transactions.forEach((t) => {
    if (!t.driverId) return;

    const driverName = lookup.driverMap.get(t.driverId) ?? 'Unknown Driver';

    if (!driverData[t.driverId]) {
      driverData[t.driverId] = {
        driverName,
        totalFuel: 0,
        totalTransactions: 0,
        vehiclesUsed: new Set(),
        totalCost: 0,
        workDescriptions: {},
        areas: {},
        produces: {},
      };
    }

    const driver = driverData[t.driverId];

    driver.totalFuel += t.quantity;
    driver.totalTransactions += 1;
    driver.totalCost += t.amount;

    if (t.vehicleId) {
      const vehicleReg = lookup.vehicleMap.get(t.vehicleId);
      if (vehicleReg) {
        driver.vehiclesUsed.add(vehicleReg);
      }
    }

    if (t.reason2WorkDescriptionId) {
      const desc = lookup.workDescriptionMap.get(t.reason2WorkDescriptionId);
      if (desc) {
        driver.workDescriptions[desc] =
          (driver.workDescriptions[desc] || 0) + t.quantity;
      }
    }

    if (t.reason1AreaId) {
      const area = lookup.areaMap.get(t.reason1AreaId);
      if (area) {
        driver.areas[area] = (driver.areas[area] || 0) + t.quantity;
      }
    }

    if (t.reason3ProduceId) {
      const produce = lookup.productTypeMap.get(t.reason3ProduceId);
      if (produce) {
        driver.produces[produce] = (driver.produces[produce] || 0) + t.quantity;
      }
    }
  });
  const drivers = Object.entries(driverData).map(([driverId, data]) => ({
    driverId,
    driverName: data.driverName,
    totalFuel: data.totalFuel,
    totalTransactions: data.totalTransactions,
    vehiclesUsed: Array.from(data.vehiclesUsed),
    averageFuelPerTransaction:
      data.totalTransactions > 0 ? data.totalFuel / data.totalTransactions : 0,
    costToCompany: data.totalCost,
    workDescriptions: data.workDescriptions,
    areas: data.areas,
    produces: data.produces,
  }));

  const totalFuelDispensed = drivers.reduce((sum, d) => sum + d.totalFuel, 0);

  const averageFuelPerDriver =
    drivers.length > 0 ? totalFuelDispensed / drivers.length : 0;

  const topDriver = drivers.reduce(
    (top, current) => (current.totalFuel > top.totalFuel ? current : top),
    drivers[0] ?? { driverName: 'N/A', totalFuel: 0 },
  ).driverName;

  const mostActiveDriver = drivers.reduce(
    (most, current) =>
      current.totalTransactions > most.totalTransactions ? current : most,
    drivers[0] ?? { driverName: 'N/A', totalTransactions: 0 },
  ).driverName;

  return {
    dateRange: options.dateRange,
    drivers,
    summary: {
      totalDrivers: drivers.length,
      totalFuelDispensed,
      averageFuelPerDriver,
      topDriver,
      mostActiveDriver,
    },
  };
};

// Save report to database
export const saveReport = async (
  companyId: string,
  reportType: string,
  reportData: any,
  userId: string,
): Promise<string> => {
  const reportRef = await addDoc(
    collection(db, 'companies', companyId, 'reports'),
    {
      reportType,
      data: reportData,
      generatedAt: Timestamp.now(),
      generatedBy: userId,
      status: 'completed',
      format: 'json',
    },
  );

  return reportRef.id;
};

// Get saved reports
export const getSavedReports = async (
  companyId: string,
  reportType?: string,
  limit?: number,
) => {
  let q = query(
    collection(db, 'companies', companyId, 'reports'),
    orderBy('generatedAt', 'desc'),
  );

  if (reportType) {
    q = query(q, where('reportType', '==', reportType));
  }

  if (limit) {
    q = query(q, firestoreLimit(limit));
  }

  const snapshot = await getDocs(q);
  return snapshot.docs.map((doc) => ({
    id: doc.id,
    ...doc.data(),
  }));
};

// Export report to different formats
export const exportReport = async (
  reportData: any,
  format: 'csv' | 'pdf' | 'excel',
): Promise<Blob> => {
  switch (format) {
    case 'csv':
      return exportToCSV(reportData);
    case 'pdf':
      return exportToPDF(reportData);
    case 'excel':
      return exportToExcel(reportData);
    default:
      throw new Error(`Unsupported export format: ${format}`);
  }
};

// Helper function to export to CSV
const exportToCSV = (data: any): Blob => {
  // This is a simplified CSV export - in a real implementation,
  // you'd want to use a proper CSV library
  const csvContent = JSON.stringify(data, null, 2);
  return new Blob([csvContent], { type: 'text/csv' });
};

// Helper function to export to PDF
const exportToPDF = (data: any): Blob => {
  // This would integrate with a PDF library like jsPDF or PDFKit
  // For now, returning a placeholder
  const pdfContent = `PDF Report\n${JSON.stringify(data, null, 2)}`;
  return new Blob([pdfContent], { type: 'application/pdf' });
};

// Helper function to export to Excel
const exportToExcel = (data: any): Blob => {
  // This would integrate with a library like SheetJS
  // For now, returning a placeholder
  const excelContent = JSON.stringify(data, null, 2);
  return new Blob([excelContent], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
};

// Helper function to calculate days between dates
const getDaysBetween = (startDate: Date, endDate: Date): number => {
  const timeDiff = endDate.getTime() - startDate.getTime();
  return Math.ceil(timeDiff / (1000 * 3600 * 24));
};

// Automated report scheduling
export const scheduleAutomatedReport = async (
  companyId: string,
  reportConfig: {
    reportType: string;
    frequency: 'daily' | 'weekly' | 'monthly' | 'quarterly';
    recipients: string[];
    format: 'pdf' | 'csv' | 'excel';
    enabled: boolean;
  },
  userId: string,
): Promise<string> => {
  const scheduleRef = await addDoc(
    collection(db, 'companies', companyId, 'reportSchedules'),
    {
      ...reportConfig,
      createdBy: userId,
      createdAt: Timestamp.now(),
      lastRun: null,
      nextRun: calculateNextRun(reportConfig.frequency),
    },
  );

  return scheduleRef.id;
};

// Generate Purchase Summary Report
export const generatePurchaseSummaryReport = async (
  companyId: string,
  options: ReportGenerationOptions,
): Promise<PurchaseSummaryReport> => {
  const lookup = await loadLookupMaps(companyId);

  const { transactions } = await getTransactions(companyId, {
    type: 'purchase',
    startDate: options.dateRange.startDate,
    endDate: options.dateRange.endDate,
    orderBy: 'date',
    orderDirection: 'desc',
    limit: 2000,
  });

  const purchases = transactions.map((t) => ({
    date: new Date(t.date.seconds * 1000),

    unitName: t.unitId
      ? (lookup.unitMap.get(t.unitId) ?? 'Unknown Unit')
      : 'Unknown Unit',

    invoiceNo: t.invoiceNo || '',
    quantity: t.quantity,
    price: t.price,
    amount: t.amount,
  }));

  const totalPurchases = purchases.reduce((sum, p) => sum + p.quantity, 0);

  const totalAmount = purchases.reduce((sum, p) => sum + p.amount, 0);

  const averagePrice = totalPurchases > 0 ? totalAmount / totalPurchases : 0;

  return {
    dateRange: options.dateRange,
    purchases,
    summary: {
      totalPurchases,
      totalAmount,
      averagePrice,
      transactionCount: purchases.length,
    },
  };
};

// Generate Dispense Summary Report
export const generateDispenseSummaryReport = async (
  companyId: string,
  options: ReportGenerationOptions,
): Promise<DispenseSummaryReport> => {
  const lookup = await loadLookupMaps(companyId);

  const { transactions: rawTransactions } = await getTransactions(companyId, {
    type: 'dispatch',
    startDate: options.dateRange.startDate,
    endDate: options.dateRange.endDate,
    orderBy: 'date',
    orderDirection: 'desc',
    limit: 2000,
  });

  const transactions = rawTransactions.filter(
    (t) => !isStockTransferDispatch(t),
  );

  // Group transactions by VEHICLE ID + price + day
  const grouped: {
    [key: string]: {
      date: Date;
      vehicleId: string;
      vehicleRegistration: string;
      price: number;
      quantity: number;
      amount: number;
    };
  } = {};

  transactions.forEach((t) => {
    if (
      !t.vehicleId ||
      t.price == null ||
      t.quantity == null ||
      t.amount == null ||
      !t.date
    ) {
      return;
    }

    const date = new Date(t.date.seconds * 1000);
    const dateKey = date.toISOString().split('T')[0];
    const key = `${t.vehicleId}-${t.price}-${dateKey}`;

    if (!grouped[key]) {
      grouped[key] = {
        date,
        vehicleId: t.vehicleId,
        vehicleRegistration:
          lookup.vehicleMap.get(t.vehicleId) ?? 'Unknown Vehicle',
        price: t.price,
        quantity: 0,
        amount: 0,
      };
    }

    grouped[key].quantity += t.quantity;
    grouped[key].amount += t.amount;
  });

  const dispenses = Object.values(grouped);

  const totalDispenses = dispenses.reduce((sum, d) => sum + d.quantity, 0);

  const totalAmount = dispenses.reduce((sum, d) => sum + d.amount, 0);

  const averagePrice = totalDispenses > 0 ? totalAmount / totalDispenses : 0;

  return {
    dateRange: options.dateRange,
    dispenses,
    summary: {
      totalDispenses,
      totalAmount,
      averagePrice,
      transactionCount: dispenses.length,
    },
  };
};

// Generate Reason-Based Report
export const generateReasonBasedReport = async (
  companyId: string,
  options: ReportGenerationOptions,
  reasonType: 'area' | 'workType' | 'produce',
): Promise<ReasonBasedReport> => {
  const lookup = await loadLookupMaps(companyId);

  const { transactions: rawTransactions } = await getTransactions(companyId, {
    type: 'dispatch',
    startDate: options.dateRange.startDate,
    endDate: options.dateRange.endDate,
    orderBy: 'date',
    orderDirection: 'desc',
    limit: 2000,
  });

  const transactions = rawTransactions.filter(
    (t) => !isStockTransferDispatch(t),
  );

  const reasonData: {
    [reasonId: string]: {
      reasonName: string;
      litres: number;
      cost: number;
    };
  } = {};

  transactions.forEach((t) => {
    let reasonId: string | undefined;
    let reasonName: string;

    switch (reasonType) {
      case 'area':
        reasonId = t.reason1AreaId;
        reasonName = reasonId
          ? (lookup.areaMap.get(reasonId) ?? 'Unknown Area')
          : 'Unknown Area';
        break;

      case 'workType':
        reasonId = t.reason2WorkDescriptionId;
        reasonName = reasonId
          ? (lookup.workDescriptionMap.get(reasonId) ?? 'Unknown Work Type')
          : 'Unknown Work Type';
        break;

      case 'produce':
        reasonId = t.reason3ProduceId;
        reasonName = reasonId
          ? (lookup.productTypeMap.get(reasonId) ?? 'Unknown Produce')
          : 'Unknown Produce';
        break;
    }

    const key = reasonId ?? `unknown-${reasonType}`;

    if (!reasonData[key]) {
      reasonData[key] = {
        reasonName,
        litres: 0,
        cost: 0,
      };
    }

    reasonData[key].litres += t.quantity;
    reasonData[key].cost += t.amount;
  });

  const data = Object.entries(reasonData).map(([_, values]) => ({
    reasonCategory: values.reasonName,
    litresReceived: values.litres,
    cost: values.cost,
  }));

  const totalLitres = data.reduce((sum, d) => sum + d.litresReceived, 0);

  const totalCost = data.reduce((sum, d) => sum + d.cost, 0);

  return {
    dateRange: options.dateRange,
    reasonType,
    data,
    summary: {
      totalLitres,
      totalCost,
      categoryCount: data.length,
    },
  };
};

// Generate SARS Report (Storage or Transfer Unit)
export const generateSARSReport = async (
  companyId: string,
  options: ReportGenerationOptions,
  unitType: 'storage' | 'transfer',
): Promise<SARSReport> => {
  const lookup = await loadLookupMaps(companyId);
  const { transactions: rawTransactions } = await getTransactions(companyId, {
    unitType,
    startDate: options.dateRange.startDate,
    endDate: options.dateRange.endDate,
    orderBy: 'date',
    orderDirection: 'asc',
    limit: 2000,
  });
  const transactions = [...rawTransactions].sort((a, b) => {
    const aSec = a.date?.seconds ?? 0;
    const bSec = b.date?.seconds ?? 0;
    if (aSec !== bSec) return aSec - bSec;

    const aNs = (a.date as any)?.nanoseconds ?? 0;
    const bNs = (b.date as any)?.nanoseconds ?? 0;
    if (aNs !== bNs) return aNs - bNs;

    const aTime = a.time || '';
    const bTime = b.time || '';
    if (aTime !== bTime) return aTime.localeCompare(bTime);

    const typeOrder = (t: { type: string }) => (t.type === 'purchase' ? 0 : 1);
    const tDiff = typeOrder(a) - typeOrder(b);
    if (tDiff !== 0) return tDiff;

    const aCreatedSec = (a.createdAt as any)?.seconds ?? 0;
    const bCreatedSec = (b.createdAt as any)?.seconds ?? 0;
    if (aCreatedSec !== bCreatedSec) return aCreatedSec - bCreatedSec;

    const aCreatedNs = (a.createdAt as any)?.nanoseconds ?? 0;
    const bCreatedNs = (b.createdAt as any)?.nanoseconds ?? 0;
    if (aCreatedNs !== bCreatedNs) return aCreatedNs - bCreatedNs;

    return (a.transactionId || '').localeCompare(b.transactionId || '');
  });
  // Fetch company areas once
  const companyAreasRaw = await areaService.getAreasByCompany(
    companyId,
    true,
  );
  const companyAreas: AreaInfo[] = companyAreasRaw.map((a) => ({
    id: a.id,
    value: a.name,
    size: a.size ?? 0,
    unit: normalizeAreaSizeUnit(a.unit),
    usage: 0,
    isActive: a.isActive !== undefined ? a.isActive : true,
  }));

  const runningBalancesByUnit = new Map<string, number>();
  const sarsTransactions = transactions.map((t) => {
    const date = new Date(t.date.seconds * 1000);

    const purchases =
      t.type === 'purchase' || t.type === 'transfer'
        ? {
            invoiceNo:
              t.type === 'purchase'
                ? t.invoiceNo || ''
                : t.type === 'transfer'
                  ? 'Stock Transfer'
                  : '',
            litresReceived: t.quantity,
            total: t.amount,
          }
        : { invoiceNo: '', litresReceived: 0, total: 0 };

    const dispenses =
      t.type === 'dispatch'
        ? {
            totalLitresDispensed: t.quantity,
            driver: t.driverName || '',
            vehicle: t.vehicleType || '',
            regSerial: t.vehicleRegistration || '',
            reason1Area: (() => {
              const isStockTransferDispense =
                unitType === 'storage' &&
                (t.vehicleType || '').toLowerCase().includes('transfer');
              if (isStockTransferDispense) {
                return {
                  id: '',
                  value: 'Stock Transfer',
                  size: 0,
                  unit: '',
                  usage: 0,
                  isActive: true,
                };
              }

              // Try to get area from reason1AreaId first
              let area = mapReasonArea(t.reason1AreaId, companyAreas);

              // If not found, try legacy area fields
              if (!area) {
                const legacyAreaName =
                  (t as any).reason1Area || (t as any).reasonArea || '';
                if (legacyAreaName) {
                  // Try to find area by name
                  area =
                    companyAreas.find((a) => a.value === legacyAreaName) ||
                    null;

                  // If still not found, create a basic area object from the legacy name
                  if (!area) {
                    area = {
                      id: '',
                      value: legacyAreaName,
                      size: 0,
                      unit: '',
                      usage: 0,
                      isActive: true,
                    };
                  }
                }
              }

              if (area) {
                // Usage is computed per-transaction as L per configured area size unit (Ha/Hr/Km)
                const computedUsage = computeAreaUsage(t.quantity, area);
                return {
                  ...area,
                  unit: normalizeAreaSizeUnit(area.unit),
                  usage: computedUsage,
                };
              }

              return area;
            })(),
            reason2Description: (() => {
              const isStockTransferDispense =
                unitType === 'storage' &&
                (t.vehicleType || '').toLowerCase().includes('transfer');
              if (isStockTransferDispense) return 'Stock Transfer';

              const lookedUpWorkDescription = t.reason2WorkDescriptionId
                ? (lookup.workDescriptionMap.get(t.reason2WorkDescriptionId) ??
                  '')
                : '';
              const legacyWorkDescription =
                (t as any).reason2WorkDescription || '';
              const fallbackDescription = t.reasonDescription || '';
              const resolved =
                lookedUpWorkDescription ||
                legacyWorkDescription ||
                fallbackDescription;

              return resolved;
            })(),
            reason3Produce: (() => {
              const isStockTransferDispense =
                unitType === 'storage' &&
                (t.vehicleType || '').toLowerCase().includes('transfer');
              if (isStockTransferDispense) return 'Stock Transfer';
              return t.reason3ProduceId
                ? (lookup.productTypeMap.get(t.reason3ProduceId) ?? '')
                : '';
            })(),
            total: t.amount,
          }
        : {
            totalLitresDispensed: 0,
            driver: '',
            vehicle: '',
            regSerial: '',
            reason1Area: null,
            reason2Description: '',
            reason3Produce: '',
            total: 0,
          };

    const previousRunningBalance = runningBalancesByUnit.has(t.unitId)
      ? (runningBalancesByUnit.get(t.unitId) as number)
      : typeof t.openingBalance === 'number'
        ? t.openingBalance
        : typeof t.closingBalance === 'number'
          ? t.closingBalance -
            purchases.litresReceived +
            dispenses.totalLitresDispensed
          : 0;

    const openingBalance = previousRunningBalance;
    const closingBalance =
      openingBalance +
      purchases.litresReceived -
      dispenses.totalLitresDispensed;

    runningBalancesByUnit.set(t.unitId, closingBalance);

    return {
      unitId: t.unitId,
      unitName: t.unitName,
      date,
      openingBalance,
      closingBalance,
      purchases,
      reading: t.kmHrReading,
      dispenses,
    };
  });
  const unitOpeningBalances = new Map<string, number>();
  const unitClosingBalances = new Map<string, number>();
  sarsTransactions.forEach((t) => {
    if (!unitOpeningBalances.has(t.unitId)) {
      unitOpeningBalances.set(t.unitId, t.openingBalance);
    }
    unitClosingBalances.set(t.unitId, t.closingBalance);
  });

  const totalOpeningBalance = Array.from(unitOpeningBalances.values()).reduce(
    (sum, b) => sum + b,
    0,
  );
  const totalPurchases = sarsTransactions.reduce(
    (sum, t) => sum + t.purchases.litresReceived,
    0,
  );
  const totalDispenses = sarsTransactions.reduce(
    (sum, t) => sum + t.dispenses.totalLitresDispensed,
    0,
  );
  const totalClosingBalance = Array.from(unitClosingBalances.values()).reduce(
    (sum, b) => sum + b,
    0,
  );

  return {
    dateRange: options.dateRange,
    unitType,
    transactions: sarsTransactions,
    summary: {
      totalOpeningBalance,
      totalPurchases,
      totalDispenses,
      totalClosingBalance,
    },
  };
};

// Calculate next run date for scheduled reports
const calculateNextRun = (frequency: string): Timestamp => {
  const now = new Date();
  let nextRun = new Date(now);

  switch (frequency) {
    case 'daily':
      nextRun.setDate(now.getDate() + 1);
      break;
    case 'weekly':
      nextRun.setDate(now.getDate() + 7);
      break;
    case 'monthly':
      nextRun.setMonth(now.getMonth() + 1);
      break;
    case 'quarterly':
      nextRun.setMonth(now.getMonth() + 3);
      break;
  }

  return Timestamp.fromDate(nextRun);
};

//Works for storage and transfer units
export function mergeStorageUnitReports(
  reports: StorageUnitReport[],
): StorageUnitReport {
  const allTransactions = reports.flatMap((r) => r.transactions);
  const totalPurchases = reports.reduce((sum, r) => sum + r.totalPurchases, 0);
  const totalDispatches = reports.reduce(
    (sum, r) => sum + r.totalDispatches,
    0,
  );
  const openingBalance = reports.reduce((sum, r) => sum + r.openingBalance, 0);
  const closingBalance = reports.reduce((sum, r) => sum + r.closingBalance, 0);

  const averagePrice =
    allTransactions.length > 0
      ? allTransactions.reduce((sum, t) => sum + t.price, 0) /
        allTransactions.length
      : 0;

  const fuelTurnover =
    totalDispatches > 0
      ? (openingBalance + totalPurchases) / totalDispatches
      : 0;

  const totalDays =
    reports.length > 0
      ? getDaysBetween(
          reports[0].dateRange.startDate,
          reports[0].dateRange.endDate,
        )
      : 0;

  const stockDays =
    averagePrice > 0 && totalDispatches > 0
      ? (closingBalance * averagePrice) / (totalDispatches / totalDays)
      : 0;

  return {
    unitName: 'All Storage Units',
    unitType: 'storage',
    dateRange: reports[0].dateRange,
    openingBalance,
    closingBalance,
    totalPurchases,
    totalDispatches,
    transactions: allTransactions,
    summary: {
      totalTransactions: allTransactions.length,
      averagePrice,
      fuelTurnover,
      stockDays,
    },
  };
}
