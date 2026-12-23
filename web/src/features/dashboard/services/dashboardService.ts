import { getTransactions } from '@/features/transactions/services/transactionService';
import type { Transaction } from '@/types/transactions';
import {
  collection,
  query,
  where,
  getDocs,
  documentId,
} from 'firebase/firestore';
import { db } from '@/config/firebase';

// Dashboard data interfaces
export interface DashboardMetrics {
  totalFuelPurchased: number;
  totalFuelDispensed: number;
  totalTransactions: number;
  averageFuelPrice: number;
  topDriver: string;
  mostActiveVehicle: string;
}

export interface FuelDispatchedByUser {
  driverName: string;
  totalFuel: number;
  percentage: number;
}

export interface FuelPurchaseByQuarter {
  quarter: string;
  totalPurchases: number;
  percentage: number;
}

export interface FuelUsageByVehicle {
  vehicleRegistration: string;
  totalFuel: number;
  averageConsumption: number;
  percentage: number;
}

export interface FuelUsageByArea {
  area: string;
  totalFuel: number;
  percentage: number;
}

export interface FuelUsageByWorkType {
  workType: string;
  totalFuel: number;
  percentage: number;
}

export interface FuelUsageByProduce {
  produce: string;
  totalFuel: number;
  percentage: number;
}

export interface FuelPurchaseByUnit {
  unitName: string;
  totalFuel: number;
  percentage: number;
}

export interface TankInformation {
  tankSize: number;
  currentLevel: number;
  percentage: number;
  lastUpdated: Date;
}

export interface DashboardData {
  metrics: DashboardMetrics;
  fuelDispatchedByUser: FuelDispatchedByUser[];
  fuelPurchaseByQuarter: FuelPurchaseByQuarter[];
  fuelUsageByVehicle: FuelUsageByVehicle[];
  fuelUsageByArea: FuelUsageByArea[];
  fuelUsageByWorkType: FuelUsageByWorkType[];
  fuelUsageByProduce: FuelUsageByProduce[];
  fuelPurchaseByTransferUnit: FuelPurchaseByUnit[];
  fuelPurchaseByStorageUnit: FuelPurchaseByUnit[];
  tankInformation: TankInformation;
}

const getFirstNonEmptyString = (
  value: unknown,
  ...fallbacks: unknown[]
): string => {
  const allValues = [value, ...fallbacks];
  for (const v of allValues) {
    if (typeof v === 'string') {
      const trimmed = v.trim();
      if (trimmed) return trimmed;
    }
  }
  return '';
};

const isStockTransferDispatch = (t: Transaction): boolean => {
  if (t.type !== 'dispatch') return false;

  const unitType = (t as any)?.unitType;
  const vehicleType = getFirstNonEmptyString((t as any)?.vehicleType);
  const normalizedVehicleType = vehicleType.trim().toLowerCase();

  const looksLikeTransferUnitVehicle =
    normalizedVehicleType === 'transfer unit' ||
    normalizedVehicleType === 'transfer_unit';

  // A stock transfer in this app is a dispatch from a storage unit to a transfer unit.
  // These should be excluded from dashboard consumption/purchase charts and totals.
  if (!looksLikeTransferUnitVehicle) return false;

  if (unitType === 'storage') return true;

  // Fallback for legacy dispatch docs that might not have unitType.
  // Only treat these as stock transfers when reason fields clearly indicate Stock Transfer.
  if (unitType == null || unitType === '') {
    const reasonArea = getFirstNonEmptyString(
      (t as any)?.reasonArea,
      (t as any)?.reason1Area,
    )
      .trim()
      .toLowerCase();
    const reasonDesc = getFirstNonEmptyString(
      (t as any)?.reasonDescription,
      (t as any)?.reason2WorkDescription,
    )
      .trim()
      .toLowerCase();
    const reasonProduce = getFirstNonEmptyString(
      (t as any)?.reasonProduce,
      (t as any)?.reason3Produce,
    )
      .trim()
      .toLowerCase();

    const looksLikeStockTransferReason =
      reasonArea === 'stock transfer' &&
      reasonDesc === 'stock transfer' &&
      reasonProduce === 'stock transfer';

    const reasonAreaId = getFirstNonEmptyString((t as any)?.reason1AreaId)
      .trim()
      .toLowerCase();
    const reasonWorkId = getFirstNonEmptyString(
      (t as any)?.reason2WorkDescriptionId,
    )
      .trim()
      .toLowerCase();
    const reasonProduceId = getFirstNonEmptyString((t as any)?.reason3ProduceId)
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

const isIgnoredConsumptionBucket = (bucket: string): boolean => {
  const normalized = bucket.trim().toLowerCase();
  return normalized === 'fuel transfer';
};

const chunk = <T>(arr: T[], size: number): T[][] => {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
};

const fetchNameMapByIds = async (
  collectionName: 'areas' | 'workDescriptions' | 'productTypes',
  ids: string[],
  extraWhere?: ReturnType<typeof where>,
): Promise<Record<string, string>> => {
  const unique = Array.from(new Set(ids)).filter(
    (id) => typeof id === 'string' && id.trim() !== '',
  );
  if (unique.length === 0) return {};

  const out: Record<string, string> = {};

  for (const group of chunk(unique, 10)) {
    const constraints = [where(documentId(), 'in', group)];
    if (extraWhere) constraints.push(extraWhere);

    const snap = await getDocs(
      query(collection(db, collectionName), ...constraints),
    );

    snap.docs.forEach((d) => {
      const name = (d.data() as any)?.name;
      if (typeof name === 'string' && name.trim() !== '') {
        out[d.id] = name;
      }
    });
  }

  return out;
};

const loadReasonNameMaps = async (
  companyId: string,
  transactions: Transaction[],
): Promise<{
  areaNameById: Record<string, string>;
  workDescriptionNameById: Record<string, string>;
  productTypeNameById: Record<string, string>;
}> => {
  const dispatches = transactions.filter((t) => t.type === 'dispatch');

  const areaIds = dispatches
    .map((t) => t.reason1AreaId)
    .filter((x): x is string => typeof x === 'string' && x.trim() !== '');
  const workIds = dispatches
    .map((t) => t.reason2WorkDescriptionId)
    .filter((x): x is string => typeof x === 'string' && x.trim() !== '');
  const productIds = dispatches
    .map((t) => t.reason3ProduceId)
    .filter((x): x is string => typeof x === 'string' && x.trim() !== '');

  const [areaNameById, workDescriptionNameById, productTypeNameById] =
    await Promise.all([
      fetchNameMapByIds('areas', areaIds, where('companyId', '==', companyId)),
      fetchNameMapByIds('workDescriptions', workIds),
      fetchNameMapByIds('productTypes', productIds),
    ]);

  return { areaNameById, workDescriptionNameById, productTypeNameById };
};

// Generate dashboard data for date range
export const getDashboardData = async (
  companyId: string,
  dateRange: { startDate: Date; endDate: Date },
): Promise<DashboardData> => {
  try {
    // Get transactions for the period (using conservative limit)
    const { transactions } = await getTransactions(companyId, {
      startDate: dateRange.startDate,
      endDate: dateRange.endDate,
      orderBy: 'date',
      orderDirection: 'desc',
      limit: 2000, // Conservative limit to avoid Firebase errors
    });

    const dashboardTransactions = transactions.filter(
      (t) => !isStockTransferDispatch(t),
    );

    // Calculate metrics
    const metrics = calculateMetrics(dashboardTransactions);

    const { areaNameById, workDescriptionNameById, productTypeNameById } =
      await loadReasonNameMaps(companyId, dashboardTransactions);

    // Generate chart data
    const fuelDispatchedByUser = generateFuelDispatchedByUser(
      dashboardTransactions,
    );
    const fuelPurchaseByQuarter = generateFuelPurchaseByQuarter(
      dashboardTransactions,
    );
    const fuelUsageByVehicle = generateFuelUsageByVehicle(
      dashboardTransactions,
    );
    const fuelUsageByArea = generateFuelUsageByArea(
      dashboardTransactions,
      areaNameById,
    );
    const fuelUsageByWorkType = generateFuelUsageByWorkType(
      dashboardTransactions,
      workDescriptionNameById,
    );
    const fuelUsageByProduce = generateFuelUsageByProduce(
      dashboardTransactions,
      productTypeNameById,
    );
    const fuelPurchaseByTransferUnit = generateFuelPurchaseByTransferUnit(
      dashboardTransactions,
    );
    const fuelPurchaseByStorageUnit = generateFuelPurchaseByStorageUnit(
      dashboardTransactions,
    );
    const tankInformation = await getTankInformation(companyId);

    return {
      metrics,
      fuelDispatchedByUser,
      fuelPurchaseByQuarter,
      fuelUsageByVehicle,
      fuelUsageByArea,
      fuelUsageByWorkType,
      fuelUsageByProduce,
      fuelPurchaseByTransferUnit,
      fuelPurchaseByStorageUnit,
      tankInformation,
    };
  } catch (error) {
    console.error('Error fetching dashboard data:', error);
    throw new Error(
      `Failed to fetch dashboard data: ${error instanceof Error ? error.message : 'Unknown error'}`,
    );
  }
};

// Calculate overall dashboard metrics
const calculateMetrics = (transactions: Transaction[]): DashboardMetrics => {
  const purchases = transactions.filter((t) => t.type === 'purchase');
  const dispatches = transactions.filter((t) => t.type === 'dispatch');

  const totalFuelPurchased = purchases.reduce((sum, t) => sum + t.quantity, 0);
  const totalFuelDispensed = dispatches.reduce((sum, t) => sum + t.quantity, 0);
  const totalTransactions = transactions.length;
  const averageFuelPrice =
    purchases.length > 0
      ? purchases.reduce((sum, t) => sum + t.price, 0) / purchases.length
      : 0;

  // Find top driver by fuel dispensed
  const driverFuel: { [key: string]: number } = {};
  dispatches.forEach((t) => {
    if (t.driverName) {
      driverFuel[t.driverName] = (driverFuel[t.driverName] || 0) + t.quantity;
    }
  });
  const topDriver = Object.entries(driverFuel).reduce(
    (top, [driver, fuel]) => (fuel > top.fuel ? { driver, fuel } : top),
    { driver: 'N/A', fuel: 0 },
  ).driver;

  // Find most active vehicle by transaction count
  const vehicleTransactions: { [key: string]: number } = {};
  dispatches.forEach((t) => {
    if (t.vehicleRegistration) {
      vehicleTransactions[t.vehicleRegistration] =
        (vehicleTransactions[t.vehicleRegistration] || 0) + 1;
    }
  });
  const mostActiveVehicle = Object.entries(vehicleTransactions).reduce(
    (most, [vehicle, count]) =>
      count > most.count ? { vehicle, count } : most,
    { vehicle: 'N/A', count: 0 },
  ).vehicle;

  return {
    totalFuelPurchased,
    totalFuelDispensed,
    totalTransactions,
    averageFuelPrice,
    topDriver,
    mostActiveVehicle,
  };
};

// Generate fuel dispatched by user data
const generateFuelDispatchedByUser = (
  transactions: Transaction[],
): FuelDispatchedByUser[] => {
  const dispatches = transactions.filter((t) => t.type === 'dispatch');
  const driverFuel: { [key: string]: number } = {};

  dispatches.forEach((t) => {
    if (t.driverName) {
      driverFuel[t.driverName] = (driverFuel[t.driverName] || 0) + t.quantity;
    }
  });

  const totalFuelAllDrivers = Object.values(driverFuel).reduce(
    (sum, fuel) => sum + fuel,
    0,
  );

  return Object.entries(driverFuel)
    .map(([driverName, driverTotalFuel]) => ({
      driverName,
      totalFuel: driverTotalFuel,
      percentage:
        totalFuelAllDrivers > 0
          ? (driverTotalFuel / totalFuelAllDrivers) * 100
          : 0,
    }))
    .sort((a, b) => b.totalFuel - a.totalFuel)
    .slice(0, 10); // Top 10 drivers
};

// Generate fuel purchase by quarter data
const generateFuelPurchaseByQuarter = (
  transactions: Transaction[],
): FuelPurchaseByQuarter[] => {
  const purchases = transactions.filter((t) => t.type === 'purchase');
  const quarterData: { [key: string]: number } = {};

  purchases.forEach((t) => {
    const date = new Date(t.date.seconds * 1000);
    const quarter = `Q${Math.floor(date.getMonth() / 3) + 1} ${date.getFullYear()}`;
    quarterData[quarter] = (quarterData[quarter] || 0) + t.amount;
  });

  const totalAllPurchases = Object.values(quarterData).reduce(
    (sum, amount) => sum + amount,
    0,
  );

  return Object.entries(quarterData)
    .map(([quarter, quarterPurchases]) => ({
      quarter,
      totalPurchases: quarterPurchases,
      percentage:
        totalAllPurchases > 0
          ? (quarterPurchases / totalAllPurchases) * 100
          : 0,
    }))
    .sort((a, b) => a.quarter.localeCompare(b.quarter));
};

// Generate fuel usage by vehicle data
const generateFuelUsageByVehicle = (
  transactions: Transaction[],
): FuelUsageByVehicle[] => {
  const dispatches = transactions.filter((t) => t.type === 'dispatch');
  const vehicleData: {
    [key: string]: {
      totalFuel: number;
      totalKm: number;
      transactionCount: number;
    };
  } = {};

  dispatches.forEach((t) => {
    if (t.vehicleRegistration) {
      if (!vehicleData[t.vehicleRegistration]) {
        vehicleData[t.vehicleRegistration] = {
          totalFuel: 0,
          totalKm: 0,
          transactionCount: 0,
        };
      }
      vehicleData[t.vehicleRegistration].totalFuel += t.quantity;
      vehicleData[t.vehicleRegistration].transactionCount += 1;
      if (t.kmHrReading) {
        vehicleData[t.vehicleRegistration].totalKm += t.kmHrReading;
      }
    }
  });

  const totalFuel = Object.values(vehicleData).reduce(
    (sum, data) => sum + data.totalFuel,
    0,
  );

  return Object.entries(vehicleData)
    .map(([vehicleRegistration, data]) => ({
      vehicleRegistration,
      totalFuel: data.totalFuel,
      averageConsumption:
        data.totalKm > 0 ? (data.totalFuel / data.totalKm) * 100 : 0,
      percentage: totalFuel > 0 ? (data.totalFuel / totalFuel) * 100 : 0,
    }))
    .sort((a, b) => b.totalFuel - a.totalFuel)
    .slice(0, 10); // Top 10 vehicles
};

// Generate fuel usage by area data
const generateFuelUsageByArea = (
  transactions: Transaction[],
  areaNameById: Record<string, string>,
): FuelUsageByArea[] => {
  const dispatches = transactions.filter((t) => t.type === 'dispatch');
  const areaData: { [key: string]: number } = {};

  dispatches.forEach((t) => {
    const areaFromId = t.reason1AreaId ? areaNameById[t.reason1AreaId] : '';
    const area = getFirstNonEmptyString(
      areaFromId,
      (t as any).reasonArea,
      (t as any).reason1Area,
    );
    if (!area || isIgnoredConsumptionBucket(area)) return;
    areaData[area] = (areaData[area] || 0) + t.quantity;
  });

  const totalFuel = Object.values(areaData).reduce((sum, val) => sum + val, 0);

  return Object.entries(areaData)
    .map(([area, fuel]) => ({
      area,
      totalFuel: fuel,
      percentage: totalFuel > 0 ? (fuel / totalFuel) * 100 : 0,
    }))
    .sort((a, b) => b.totalFuel - a.totalFuel)
    .slice(0, 10); // Top 10 areas
};

// Generate fuel usage by work type data
const generateFuelUsageByWorkType = (
  transactions: Transaction[],
  workDescriptionNameById: Record<string, string>,
): FuelUsageByWorkType[] => {
  const dispatches = transactions.filter((t) => t.type === 'dispatch');
  const workTypeData: { [key: string]: number } = {};

  dispatches.forEach((t) => {
    const workTypeFromId = t.reason2WorkDescriptionId
      ? workDescriptionNameById[t.reason2WorkDescriptionId]
      : '';
    const workType = getFirstNonEmptyString(
      workTypeFromId,
      (t as any).reasonDescription,
      (t as any).reason2WorkDescription,
    );
    if (!workType || isIgnoredConsumptionBucket(workType)) return;
    workTypeData[workType] = (workTypeData[workType] || 0) + t.quantity;
  });

  const totalFuel = Object.values(workTypeData).reduce(
    (sum, val) => sum + val,
    0,
  );

  return Object.entries(workTypeData)
    .map(([workType, fuel]) => ({
      workType,
      totalFuel: fuel,
      percentage: totalFuel > 0 ? (fuel / totalFuel) * 100 : 0,
    }))
    .sort((a, b) => b.totalFuel - a.totalFuel)
    .slice(0, 10); // Top 10 work types
};

// Generate fuel usage by produce data
const generateFuelUsageByProduce = (
  transactions: Transaction[],
  productTypeNameById: Record<string, string>,
): FuelUsageByProduce[] => {
  const dispatches = transactions.filter((t) => t.type === 'dispatch');
  const produceData: { [key: string]: number } = {};

  dispatches.forEach((t) => {
    const produceFromId = t.reason3ProduceId
      ? productTypeNameById[t.reason3ProduceId]
      : '';
    const produce = getFirstNonEmptyString(
      produceFromId,
      (t as any).reasonProduce,
      (t as any).reason3Produce,
    );
    if (!produce || isIgnoredConsumptionBucket(produce)) return;
    produceData[produce] = (produceData[produce] || 0) + t.quantity;
  });

  const totalFuel = Object.values(produceData).reduce(
    (sum, val) => sum + val,
    0,
  );

  return Object.entries(produceData)
    .map(([produce, fuel]) => ({
      produce,
      totalFuel: fuel,
      percentage: totalFuel > 0 ? (fuel / totalFuel) * 100 : 0,
    }))
    .sort((a, b) => b.totalFuel - a.totalFuel)
    .slice(0, 10); // Top 10 produce types
};

// Generate fuel purchase by transfer unit data
const generateFuelPurchaseByTransferUnit = (
  transactions: Transaction[],
): FuelPurchaseByUnit[] => {
  const purchases = transactions.filter(
    (t) => t.type === 'purchase' && t.unitType === 'transfer',
  );
  const unitData: { [key: string]: number } = {};

  purchases.forEach((t) => {
    const unitName = t.unitName || 'Unknown Unit';
    unitData[unitName] = (unitData[unitName] || 0) + t.quantity;
  });

  const totalFuel = Object.values(unitData).reduce((sum, val) => sum + val, 0);

  return Object.entries(unitData)
    .map(([unitName, fuel]) => ({
      unitName,
      totalFuel: fuel,
      percentage: totalFuel > 0 ? (fuel / totalFuel) * 100 : 0,
    }))
    .sort((a, b) => b.totalFuel - a.totalFuel);
};

// Generate fuel purchase by storage unit data
const generateFuelPurchaseByStorageUnit = (
  transactions: Transaction[],
): FuelPurchaseByUnit[] => {
  const purchases = transactions.filter(
    (t) => t.type === 'purchase' && t.unitType === 'storage',
  );
  const unitData: { [key: string]: number } = {};

  purchases.forEach((t) => {
    const unitName = t.unitName || 'Unknown Unit';
    unitData[unitName] = (unitData[unitName] || 0) + t.quantity;
  });

  const totalFuel = Object.values(unitData).reduce((sum, val) => sum + val, 0);

  return Object.entries(unitData)
    .map(([unitName, fuel]) => ({
      unitName,
      totalFuel: fuel,
      percentage: totalFuel > 0 ? (fuel / totalFuel) * 100 : 0,
    }))
    .sort((a, b) => b.totalFuel - a.totalFuel);
};

// Get tank information from all storage and transfer units
const getTankInformation = async (
  companyId: string,
): Promise<TankInformation> => {
  try {
    // Fetch all units for the company
    const unitsRef = collection(db, 'units');
    const q = query(
      unitsRef,
      where('companyId', '==', companyId),
      where('isActive', '==', true),
    );

    const unitsSnapshot = await getDocs(q);

    if (unitsSnapshot.empty) {
      return {
        tankSize: 0,
        currentLevel: 0,
        percentage: 0,
        lastUpdated: new Date(),
      };
    }

    // Calculate total tank size and current level across all units
    let totalTankSize = 0;
    let totalCurrentLevel = 0;
    let latestUpdate = new Date(0); // Start with epoch

    unitsSnapshot.docs.forEach((doc) => {
      const unitData = doc.data();
      totalTankSize += unitData.tankSize || 0;
      totalCurrentLevel += unitData.currentBalance || 0;

      // Track the most recent update
      if (unitData.updatedAt) {
        // Handle both Firestore Timestamp and Date objects
        const updateDate = unitData.updatedAt.toDate
          ? unitData.updatedAt.toDate()
          : new Date(unitData.updatedAt);

        if (updateDate > latestUpdate) {
          latestUpdate = updateDate;
        }
      }
    });

    const percentage =
      totalTankSize > 0 ? (totalCurrentLevel / totalTankSize) * 100 : 0;

    return {
      tankSize: totalTankSize,
      currentLevel: totalCurrentLevel,
      percentage,
      lastUpdated: latestUpdate.getTime() > 0 ? latestUpdate : new Date(),
    };
  } catch (error) {
    console.error('Error fetching tank information:', error);
    // Return zeros on error
    return {
      tankSize: 0,
      currentLevel: 0,
      percentage: 0,
      lastUpdated: new Date(),
    };
  }
};

// Get real-time dashboard metrics (for live updates)
export const getRealTimeDashboardMetrics = async (
  companyId: string,
): Promise<DashboardMetrics> => {
  try {
    const today = new Date();
    const startOfMonth = new Date(today.getFullYear(), today.getMonth(), 1);

    const { transactions } = await getTransactions(companyId, {
      startDate: startOfMonth,
      endDate: today,
      limit: 2000, // Conservative limit to avoid Firebase errors
    });

    const dashboardTransactions = transactions.filter(
      (t) => !isStockTransferDispatch(t),
    );

    return calculateMetrics(dashboardTransactions);
  } catch (error) {
    console.error('Error fetching real-time dashboard metrics:', error);
    throw new Error(
      `Failed to fetch real-time metrics: ${error instanceof Error ? error.message : 'Unknown error'}`,
    );
  }
};

// Get dashboard data for specific date range with caching
export const getCachedDashboardData = async (
  companyId: string,
  dateRange: { startDate: Date; endDate: Date },
): Promise<DashboardData> => {
  // In production, implement caching logic here
  // For now, just return fresh data
  return getDashboardData(companyId, dateRange);
};
