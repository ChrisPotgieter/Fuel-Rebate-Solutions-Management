import {
  collection,
  doc,
  getDocs,
  getDoc,
  query,
  where,
  orderBy,
  limit,
  startAfter,
  Timestamp,
  runTransaction,
  writeBatch,
  onSnapshot,
  DocumentSnapshot,
  QueryConstraint,
  increment,
  updateDoc,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from '@/config/firebase';
import type {
  Transaction,
  TransactionFormData,
  StorageUnit,
  TransactionVehicle,
  TransactionUser,
  UnitBalance,
  FuelBatch,
  StockLot,
} from '@/types/transactions';

// Transaction filters interface
export interface TransactionFilters {
  unitId?: string;
  unitType?: 'storage' | 'transfer';
  vehicleRegistration?: string;
  vehicleId?: string;
  driverId?: string;
  driverName?: string;
  type?: 'purchase' | 'dispatch' | 'transfer';
  purpose?: 'business' | 'private';
  startDate?: Date;
  endDate?: Date;
  reason1Area?: string;
  reason2WorkDescription?: string;
  reason3Produce?: string;
  minAmount?: number;
  maxAmount?: number;
  fuelType?: 'diesel' | 'petrol';
  limit?: number;
  orderBy?: 'date' | 'amount' | 'quantity';
  orderDirection?: 'asc' | 'desc';
  lastDoc?: DocumentSnapshot;
  isActive?: boolean;
  searchTerm?: string;
  reason1AreaId?: string;
  reason2WorkDescriptionId?: string;
  reason3ProduceId?: string;
}

// Real-time subscription options
export interface SubscriptionOptions {
  filters?: TransactionFilters;
  onUpdate: (transactions: Transaction[]) => void;
  onError?: (error: Error) => void;
}

// Batch operation interface
export interface BatchTransactionData {
  transactions: TransactionFormData[];
  validateStock?: boolean;
  skipDuplicateCheck?: boolean;
}

// Transaction statistics
export interface TransactionStats {
  totalTransactions: number;
  totalPurchases: number;
  totalDispenses: number;
  totalAmount: number;
  averageTransactionAmount: number;
  fuelEfficiency: {
    [vehicleId: string]: {
      vehicleRegistration: string;
      totalFuel: number;
      totalKm: number;
      efficiency: number; // L/100km
    };
  };
  monthlyTrends: {
    [yearMonth: string]: {
      purchases: number;
      dispatches: number;
      amount: number;
    };
  };
}

// Unit opening change interface (used by applyUnitOpeningChangesAndRecalc)
export interface UnitOpeningChange {
  unitId: string;
  newOpeningBalance: number;
  newOpeningPrice: number;
}

// Calculate transaction balances and amounts with FIFO logic
export const calculateTransaction = (
  formData: TransactionFormData,
  currentUnit: StorageUnit,
): {
  openingBalance: number;
  closingBalance: number;
  amount: number;
  priceUsed: number;
  stockDepletionWarning?: boolean;
  fifoResult?: {
    updatedBatches: FuelBatch[];
    consumedBatches: Array<{
      batchId: string;
      quantity: number;
      price: number;
    }>;
    totalAmount: number;
  };
  purchaseResult?: {
    updatedBatches: FuelBatch[];
  };
  // New: Multiple transactions for FIFO batches
  multipleTransactions?: Array<{
    quantity: number;
    price: number;
    amount: number;
    batchId: string;
    openingBalance: number;
    closingBalance: number;
  }>;
} => {
  // Initialize fuel batches if not present (for backward compatibility)
  const unitWithBatches = {
    ...currentUnit,
    fuelBatches: initializeFuelBatches(currentUnit),
  };

  const openingBalance = unitWithBatches.currentBalance;
  let closingBalance: number;
  let amount: number;
  let priceUsed: number;
  let stockDepletionWarning = false;
  let fifoResult:
    | {
        updatedBatches: FuelBatch[];
        consumedBatches: Array<{
          batchId: string;
          quantity: number;
          price: number;
        }>;
        totalAmount: number;
      }
    | undefined;
  let purchaseResult:
    | {
        updatedBatches: FuelBatch[];
      }
    | undefined;
  let multipleTransactions:
    | Array<{
        quantity: number;
        price: number;
        amount: number;
        batchId: string;
        openingBalance: number;
        closingBalance: number;
      }>
    | undefined;

  if (formData.type === 'purchase') {
    // For purchases, add new fuel batch
    closingBalance = openingBalance + formData.quantity;

    // Check if purchase would exceed tank capacity
    if (currentUnit.tankSize && closingBalance > currentUnit.tankSize) {
      const availableCapacity = currentUnit.tankSize - openingBalance;
      throw new Error(
        `Tank capacity exceeded. Tank size: ${currentUnit.tankSize}L, Current: ${openingBalance}L, Available capacity: ${availableCapacity}L, Requested: ${formData.quantity}L`,
      );
    }

    priceUsed = formData.price || 0;
    amount = formData.quantity * priceUsed;

    purchaseResult = addFuelBatch(
      unitWithBatches,
      formData.quantity,
      priceUsed,
      formData.invoiceNo,
    );
  } else {
    // For dispatch, use FIFO consumption
    closingBalance = openingBalance - formData.quantity;

    // Check if sufficient fuel is available
    if (formData.quantity > openingBalance) {
      throw new Error(
        `Insufficient fuel. Available: ${openingBalance}L, Requested: ${formData.quantity}L`,
      );
    }

    fifoResult = consumeFuelFIFO(unitWithBatches, formData.quantity);
    amount = fifoResult.totalAmount;

    // Calculate average price used for this dispatch (for reporting purposes)
    priceUsed =
      fifoResult.consumedBatches.length > 0
        ? amount / formData.quantity
        : getCurrentFuelPrice(unitWithBatches);

    // Create multiple transaction records for each batch consumed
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

    // Check if this depletes stock significantly
    if (closingBalance < openingBalance * 0.2) {
      stockDepletionWarning = true;
    }
  }

  return {
    openingBalance,
    closingBalance,
    amount,
    priceUsed,
    stockDepletionWarning,
    fifoResult,
    purchaseResult,
    multipleTransactions:
      formData.type === 'dispatch' ? multipleTransactions : undefined,
  };
};

// Create a new transaction with full business logic
export const createTransaction = async (
  companyId: string,
  formData: TransactionFormData,
  userId: string,
): Promise<string | string[]> => {
  const transactionRef = doc(collection(db, 'transactions'));

  const importRowKeyRef = formData.importRowKey
    ? doc(db, 'companies', companyId, 'importRowKeys', formData.importRowKey)
    : null;

  const stripUndefined = (obj: Record<string, unknown>) =>
    Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined));

  // Get current unit data for calculations from normalized units collection
  const unitRef = doc(db, 'units', formData.unitId);
  const unitDoc = await getDoc(unitRef);

  if (!unitDoc.exists()) {
    throw new Error('Storage/Transfer unit not found');
  }

  const currentUnit = unitDoc.data() as StorageUnit;

  // Calculate balances
  const calculation = calculateTransaction(formData, currentUnit);

  // Get additional data for denormalization
  let vehicleData: TransactionVehicle | null = null;
  let userData: TransactionUser | null = null;
  let isRealVehicle = false;

  const safeGetDoc = async (ref: any): Promise<any> => {
    try {
      return await getDoc(ref);
    } catch (err: any) {
      const code = typeof err?.code === 'string' ? err.code : '';
      if (code === 'permission-denied') return null;
      throw err;
    }
  };

  if (
    formData.type === 'dispatch' &&
    (formData.vehicleId || formData.driverId)
  ) {
    const [vehicleDoc, driverDoc] = await Promise.all([
      formData.vehicleId
        ? safeGetDoc(doc(db, 'vehicles', formData.vehicleId))
        : Promise.resolve(null),
      formData.driverId
        ? safeGetDoc(doc(db, 'drivers', formData.driverId))
        : Promise.resolve(null),
    ]);

    if (vehicleDoc?.exists?.()) {
      isRealVehicle = true;
      const vehicle = vehicleDoc.data();
      vehicleData = {
        registration: vehicle.vehicleNumber,
        vehicleType: vehicle.vehicleType,
      } as TransactionVehicle;
    } else if (formData.vehicleId) {
      // Support transfer-unit destinations where vehicleId is actually a units/{unitId} doc.
      const transferUnitDoc = await safeGetDoc(
        doc(db, 'units', formData.vehicleId),
      );
      if (transferUnitDoc?.exists?.()) {
        const transferUnit = transferUnitDoc.data() as StorageUnit;
        if (transferUnit.type === 'transfer') {
          vehicleData = {
            registration: transferUnit.name,
            vehicleType: 'Transfer Unit',
          } as TransactionVehicle;
        }
      }
    }

    if (driverDoc?.exists?.()) {
      const driver = driverDoc.data();
      userData = {
        name: driver.name,
      } as TransactionUser;
    }
  }

  // Create transaction data with automatic categorization and companyId
  const transactionData: Omit<Transaction, 'transactionId'> = {
    companyId: companyId, // Add companyId for new schema
    type: formData.type,
    date: Timestamp.fromDate(formData.date),
    time: formData.time,
    unitId: formData.unitId,
    unitType: currentUnit.type, // Updated field name
    unitName: currentUnit.name, // Updated field name
    quantity: formData.quantity,
    price: calculation.priceUsed,
    amount: calculation.amount,
    invoiceNo: formData.invoiceNo || '',
    orderNumber: formData.orderNumber,
    vehicleId: formData.vehicleId || '',
    vehicleRegistration: vehicleData?.registration || '',
    vehicleType: vehicleData?.vehicleType || '',
    driverId: formData.driverId || '',
    driverName: userData?.name || '',
    kmHrReading: formData.kmHrReading,
    fuelType: currentUnit.fuelType || 'diesel', // Default fuel type
    openingBalance: calculation.openingBalance,
    closingBalance: calculation.closingBalance,
    purpose: formData.purpose || 'purchase',
    reasonArea:
      formData.reason1Area ||
      (formData.type === 'dispatch' && currentUnit.type === 'storage'
        ? 'Fuel Transfer'
        : ''),
    reasonDescription:
      formData.reason2WorkDescription ||
      (formData.type === 'dispatch' && currentUnit.type === 'storage'
        ? 'Fuel Transfer'
        : ''),
    reasonProduce:
      formData.reason3Produce ||
      (formData.type === 'dispatch' && currentUnit.type === 'storage'
        ? 'Fuel Transfer'
        : ''),
    stockPrice: calculation.priceUsed, // Add for FIFO tracking
    createdAt: Timestamp.now(),
    createdBy: userId,
    updatedAt: Timestamp.now(),
    isActive: formData?.isActive || true,

    importJobId: formData.importJobId,
    importRowKey: formData.importRowKey,

    reason1AreaId: formData.reason1AreaId,
    reason2WorkDescriptionId: formData.reason2WorkDescriptionId,
    reason3ProduceId: formData.reason3ProduceId,
  };

  const transferDestinationUnitId =
    formData.type === 'dispatch' &&
    currentUnit.type === 'storage' &&
    !isRealVehicle &&
    vehicleData?.vehicleType === 'Transfer Unit' &&
    formData.vehicleId
      ? formData.vehicleId
      : null;

  // ...

  // Use Firestore transaction to ensure consistency
  await runTransaction(db, async (transaction) => {
    if (importRowKeyRef) {
      const existing = await transaction.get(importRowKeyRef);
      if (existing.exists()) {
        (transactionRef as any).isDuplicateImport = true;
        (transactionRef as any).existingImportTransactionIds = (
          existing.data() as any
        )?.transactionIds;
        return;
      }
    }

    const destinationRef = transferDestinationUnitId
      ? doc(db, 'units', transferDestinationUnitId)
      : null;
    const destinationSnap = destinationRef
      ? await transaction.get(destinationRef)
      : null;

    const destinationUnit: StorageUnit | null = destinationSnap?.exists()
      ? (destinationSnap.data() as StorageUnit)
      : null;

    if (transferDestinationUnitId) {
      if (!destinationUnit) {
        throw new Error('Transfer unit not found');
      }
      if (destinationUnit.type !== 'transfer') {
        throw new Error('Invalid transfer unit');
      }
    }

    const vehicleRefForRead =
      formData.type === 'dispatch' &&
      isRealVehicle &&
      formData.vehicleId &&
      formData.kmHrReading !== undefined &&
      formData.kmHrReading !== null
        ? doc(db, 'vehicles', formData.vehicleId)
        : null;
    const existingVehicleSnap = vehicleRefForRead
      ? await transaction.get(vehicleRefForRead)
      : null;
    const existingVehicleData = existingVehicleSnap?.exists()
      ? (existingVehicleSnap.data() as Record<string, unknown>)
      : undefined;
    const existingOpeningKmReading =
      typeof existingVehicleData?.openingKmReading === 'number'
        ? existingVehicleData.openingKmReading
        : undefined;
    const existingCurrentKmReading =
      typeof existingVehicleData?.currentKmReading === 'number'
        ? existingVehicleData.currentKmReading
        : undefined;

    let dispatchBaseTransactionId = transactionRef.id;

    // Handle multiple transactions for FIFO batches (dispatch only)
    if (
      formData.type === 'dispatch' &&
      calculation.multipleTransactions &&
      calculation.multipleTransactions.length > 1
    ) {
      // Create separate transaction for each batch consumed
      const transactionIds: string[] = [];

      let destinationRunningBalance = destinationUnit?.currentBalance || 0;

      calculation.multipleTransactions.forEach((batchTransaction, index) => {
        const batchTransactionRef = doc(collection(db, 'transactions'));

        const batchTransactionData: Omit<Transaction, 'transactionId'> = {
          ...transactionData,
          quantity: batchTransaction.quantity,
          price: batchTransaction.price,
          stockPrice: batchTransaction.price,
          amount: batchTransaction.amount,
          openingBalance: batchTransaction.openingBalance,
          closingBalance: batchTransaction.closingBalance,
          // Add batch identifier for tracking
          orderNumber: `${formData.orderNumber || ''}_batch_${index + 1}`,
        };

        transaction.set(
          batchTransactionRef,
          stripUndefined({
            ...batchTransactionData,
            transactionId: batchTransactionRef.id,
          }),
        );

        transactionIds.push(batchTransactionRef.id);

        if (transferDestinationUnitId && destinationUnit) {
          const transferRef = doc(collection(db, 'transactions'));

          const openingBalance = destinationRunningBalance;
          const closingBalance =
            destinationRunningBalance + batchTransaction.quantity;
          destinationRunningBalance = closingBalance;

          const transferTx: Omit<Transaction, 'transactionId'> = {
            ...transactionData,
            type: 'transfer',
            unitId: transferDestinationUnitId,
            unitType: 'transfer',
            unitName: destinationUnit.name,
            quantity: batchTransaction.quantity,
            price: batchTransaction.price,
            stockPrice: batchTransaction.price,
            amount: batchTransaction.amount,
            invoiceNo: '',
            vehicleId: '',
            vehicleRegistration: '',
            vehicleType: '',
            driverId: '',
            driverName: '',
            purpose: 'purchase',
            reasonArea: 'Stock Transfer',
            reasonDescription: 'Stock Transfer',
            reasonProduce: 'Stock Transfer',
            reason1AreaId: undefined,
            reason2WorkDescriptionId: undefined,
            reason3ProduceId: undefined,
            openingBalance,
            closingBalance,
            systemGenerated: true,
            transferFromUnitId: formData.unitId,
            transferToUnitId: transferDestinationUnitId,
            linkedTransactionId: batchTransactionRef.id,
          };

          transaction.set(
            transferRef,
            stripUndefined({
              ...transferTx,
              transactionId: transferRef.id,
            }),
          );
        }
      });

      if (transactionIds.length > 0) {
        dispatchBaseTransactionId = transactionIds[0];
      }

      if (importRowKeyRef) {
        transaction.set(
          importRowKeyRef,
          stripUndefined({
            companyId,
            importJobId: formData.importJobId,
            importRowKey: formData.importRowKey,
            createdAt: Timestamp.now(),
            createdBy: userId,
            type: formData.type,
            unitId: formData.unitId,
            date: Timestamp.fromDate(formData.date),
            transactionIds,
          }),
        );
      }

      // Store transaction IDs for return
      (transactionRef as any).multipleIds = transactionIds;

      // Create audit trail entries for each transaction
      transactionIds.forEach((id, index) => {
        const auditRef = doc(
          collection(db, 'companies', companyId, 'auditTrail'),
        );
        transaction.set(auditRef, {
          action: 'CREATE_TRANSACTION',
          entityType: 'transaction',
          entityId: id,
          userId,
          timestamp: Timestamp.now(),
          details: {
            transactionType: formData.type,
            unitId: formData.unitId,
            amount: calculation.multipleTransactions![index].amount,
            quantity: calculation.multipleTransactions![index].quantity,
            batchId: calculation.multipleTransactions![index].batchId,
            batchIndex: index + 1,
          },
        });
      });
    } else {
      // Single transaction (purchase or single-batch dispatch)
      transaction.set(
        transactionRef,
        stripUndefined({
          ...transactionData,
          transactionId: transactionRef.id,
        }),
      );

      if (transferDestinationUnitId && destinationUnit) {
        const transferRef = doc(collection(db, 'transactions'));

        const openingBalance = destinationUnit.currentBalance || 0;
        const closingBalance = openingBalance + (formData.quantity || 0);

        const transferTx: Omit<Transaction, 'transactionId'> = {
          ...transactionData,
          type: 'transfer',
          unitId: transferDestinationUnitId,
          unitType: 'transfer',
          unitName: destinationUnit.name,
          quantity: formData.quantity,
          price: calculation.priceUsed,
          stockPrice: calculation.priceUsed,
          amount: (formData.quantity || 0) * (calculation.priceUsed || 0),
          invoiceNo: '',
          vehicleId: '',
          vehicleRegistration: '',
          vehicleType: '',
          driverId: '',
          driverName: '',
          purpose: 'purchase',
          reasonArea: 'Stock Transfer',
          reasonDescription: 'Stock Transfer',
          reasonProduce: 'Stock Transfer',
          reason1AreaId: undefined,
          reason2WorkDescriptionId: undefined,
          reason3ProduceId: undefined,
          openingBalance,
          closingBalance,
          systemGenerated: true,
          transferFromUnitId: formData.unitId,
          transferToUnitId: transferDestinationUnitId,
          linkedTransactionId: transactionRef.id,
        };

        transaction.set(
          transferRef,
          stripUndefined({
            ...transferTx,
            transactionId: transferRef.id,
          }),
        );
      }

      if (importRowKeyRef) {
        transaction.set(
          importRowKeyRef,
          stripUndefined({
            companyId,
            importJobId: formData.importJobId,
            importRowKey: formData.importRowKey,
            createdAt: Timestamp.now(),
            createdBy: userId,
            type: formData.type,
            unitId: formData.unitId,
            date: Timestamp.fromDate(formData.date),
            transactionIds: [transactionRef.id],
          }),
        );
      }
    }

    // Update unit balance and fuel batches using FIFO logic
    let updatedBatches: FuelBatch[];

    if (formData.type === 'purchase') {
      // For purchases, add new fuel batch
      const purchaseResult = calculation.purchaseResult!;
      updatedBatches = purchaseResult.updatedBatches;
    } else {
      // For dispatches, use FIFO consumption result
      const fifoResult = calculation.fifoResult!;
      updatedBatches = fifoResult.updatedBatches;
    }

    transaction.update(unitRef, {
      currentBalance: calculation.closingBalance,
      fuelBatches: updatedBatches,
      updatedAt: Timestamp.now(),
    });

    let destinationUnitForCompanyBalance: {
      id: string;
      name: string;
      type: 'storage' | 'transfer';
      balance: number;
      tankSize: number;
    } | null = null;

    if (transferDestinationUnitId) {
      if (!destinationRef || !destinationUnit) {
        throw new Error('Transfer unit not found');
      }

      const destinationCurrentBalance = destinationUnit.currentBalance || 0;
      const projectedDestinationBalance =
        destinationCurrentBalance + (formData.quantity || 0);

      if (
        destinationUnit.tankSize &&
        projectedDestinationBalance > destinationUnit.tankSize
      ) {
        const availableCapacity =
          destinationUnit.tankSize - destinationCurrentBalance;
        throw new Error(
          `Tank capacity exceeded. Tank size: ${destinationUnit.tankSize}L, Current: ${destinationCurrentBalance}L, Available capacity: ${availableCapacity}L, Requested: ${formData.quantity}L`,
        );
      }

      const existingDestinationBatches = [
        ...(destinationUnit.fuelBatches || []),
      ];
      const now = Timestamp.now();
      const consumed = calculation.fifoResult?.consumedBatches;
      const batchesToAdd =
        Array.isArray(consumed) && consumed.length > 0
          ? consumed
          : [
              {
                batchId: 'transfer',
                quantity: formData.quantity,
                price: calculation.priceUsed,
              },
            ];

      batchesToAdd.forEach((b, index) => {
        const qty = Number(b.quantity || 0);
        if (!qty || qty <= 0) return;
        existingDestinationBatches.push({
          batchId: `transfer_${dispatchBaseTransactionId}_${index + 1}`,
          quantity: qty,
          price: Number(b.price || calculation.priceUsed || 0),
          purchaseDate: now,
          invoiceNo: formData.orderNumber,
          remainingQuantity: qty,
        });
      });

      transaction.update(destinationRef, {
        currentBalance: projectedDestinationBalance,
        fuelBatches: existingDestinationBatches,
        updatedAt: Timestamp.now(),
      });

      destinationUnitForCompanyBalance = {
        id: transferDestinationUnitId,
        name: destinationUnit.name,
        type: destinationUnit.type,
        balance: projectedDestinationBalance,
        tankSize: destinationUnit.tankSize,
      };
    }

    // Update vehicle KM reading if dispatch (real vehicles only)
    if (
      formData.type === 'dispatch' &&
      isRealVehicle &&
      formData.vehicleId &&
      formData.kmHrReading !== undefined &&
      formData.kmHrReading !== null
    ) {
      const vehicleRef = doc(db, 'vehicles', formData.vehicleId);
      transaction.update(vehicleRef, {
        ...(existingOpeningKmReading === undefined &&
        existingCurrentKmReading !== undefined
          ? { openingKmReading: existingCurrentKmReading }
          : {}),
        currentKmReading: formData.kmHrReading,
        updatedAt: Timestamp.now(),
      });
    }

    // Update company aggregated data
    const companyRef = doc(db, 'companies', companyId);
    const yearMonth = formData.date.toISOString().slice(0, 7); // YYYY-MM format

    // Update current balances
    const companyUpdate: Record<string, unknown> = {
      [`currentBalances.${formData.unitId}`]: {
        unitId: formData.unitId,
        unitName: currentUnit.name,
        unitType: currentUnit.type,
        balance: calculation.closingBalance,
        price: calculation.priceUsed, // Use the actual price from FIFO calculation
        tankLevel: currentUnit.tankSize
          ? (calculation.closingBalance / currentUnit.tankSize) * 100
          : null,
        lastUpdated: Timestamp.now(),
      } as UnitBalance,

      // Update monthly aggregates
      [`monthlyAggregates.${yearMonth}`]: {
        yearMonth,
        totalPurchases: increment(
          formData.type === 'purchase' ? calculation.amount : 0,
        ),
        totalDispenses: increment(
          formData.type === 'dispatch' ? calculation.amount : 0,
        ),
        totalAmount: increment(calculation.amount),
        transactionCount: increment(1),
        averagePrice: calculation.priceUsed,
      },

      // Update transaction summary
      'transactionSummary.totalTransactions': increment(1),
      'transactionSummary.totalPurchases': increment(
        formData.type === 'purchase' ? calculation.amount : 0,
      ),
      'transactionSummary.totalDispenses': increment(
        formData.type === 'dispatch' ? calculation.amount : 0,
      ),
      'transactionSummary.totalAmount': increment(calculation.amount),
      'transactionSummary.lastTransactionAt': Timestamp.now(),
      'transactionSummary.averageFuelPrice': calculation.priceUsed,

      updatedAt: Timestamp.now(),
    };

    if (destinationUnitForCompanyBalance) {
      (companyUpdate as any)[
        `currentBalances.${destinationUnitForCompanyBalance.id}`
      ] = {
        unitId: destinationUnitForCompanyBalance.id,
        unitName: destinationUnitForCompanyBalance.name,
        unitType: destinationUnitForCompanyBalance.type,
        balance: destinationUnitForCompanyBalance.balance,
        price: calculation.priceUsed,
        tankLevel: destinationUnitForCompanyBalance.tankSize
          ? (destinationUnitForCompanyBalance.balance /
              destinationUnitForCompanyBalance.tankSize) *
            100
          : null,
        lastUpdated: Timestamp.now(),
      } as UnitBalance;
    }

    transaction.update(companyRef, companyUpdate);

    // Create audit trail entry
    const auditEntityId =
      formData.type === 'dispatch' &&
      calculation.multipleTransactions &&
      calculation.multipleTransactions.length > 1 &&
      Array.isArray((transactionRef as any).multipleIds) &&
      (transactionRef as any).multipleIds.length > 0
        ? ((transactionRef as any).multipleIds[0] as string)
        : transactionRef.id;
    const auditRef = doc(collection(db, 'companies', companyId, 'auditTrail'));
    transaction.set(auditRef, {
      action: 'CREATE_TRANSACTION',
      entityType: 'transaction',
      entityId: auditEntityId,
      userId,
      timestamp: Timestamp.now(),
      details: {
        transactionType: formData.type,
        unitId: formData.unitId,
        amount: calculation.amount,
        quantity: formData.quantity,
      },
    });
  });

  if ((transactionRef as any).isDuplicateImport) {
    throw new Error('IMPORT_DUPLICATE');
  }

  // Return appropriate transaction ID(s)
  if (
    formData.type === 'dispatch' &&
    calculation.multipleTransactions &&
    calculation.multipleTransactions.length > 1
  ) {
    return (transactionRef as any).multipleIds as string[];
  } else {
    return transactionRef.id;
  }
};

// FIFO Inventory Management Functions

// Add a new fuel batch to the unit (for purchases)
export const addFuelBatch = (
  currentUnit: StorageUnit,
  quantity: number,
  price: number,
  invoiceNo?: string,
): { updatedBatches: FuelBatch[] } => {
  const newBatch: FuelBatch = {
    batchId: `batch_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
    quantity,
    price,
    purchaseDate: Timestamp.now(),
    invoiceNo,
    remainingQuantity: quantity,
  };

  const updatedBatches = [...(currentUnit.fuelBatches || []), newBatch];

  return { updatedBatches };
};

// Consume fuel using FIFO logic (for dispatches)
export const consumeFuelFIFO = (
  currentUnit: StorageUnit,
  quantityToConsume: number,
): {
  updatedBatches: FuelBatch[];
  consumedBatches: Array<{ batchId: string; quantity: number; price: number }>;
  totalAmount: number;
} => {
  const updatedBatches = [...(currentUnit.fuelBatches || [])];
  const consumedBatches: Array<{
    batchId: string;
    quantity: number;
    price: number;
  }> = [];
  let remainingToConsume = quantityToConsume;
  let totalAmount = 0;

  // Consume from oldest batches first
  for (let i = 0; i < updatedBatches.length && remainingToConsume > 0; i++) {
    const batch = updatedBatches[i];

    if (batch.remainingQuantity > 0) {
      const quantityFromThisBatch = Math.min(
        batch.remainingQuantity,
        remainingToConsume,
      );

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

  // Remove empty batches
  const filteredBatches = updatedBatches.filter(
    (batch) => batch.remainingQuantity > 0,
  );

  if (remainingToConsume > 0) {
    throw new Error(
      `Insufficient FIFO batch quantity. Requested: ${quantityToConsume}L, Unallocated: ${remainingToConsume}L. Unit batches may be out of sync with current balance.`,
    );
  }

  return {
    updatedBatches: filteredBatches,
    consumedBatches,
    totalAmount,
  };
};

// Get current price for new dispatches (price of oldest available fuel)
export const getCurrentFuelPrice = (currentUnit: StorageUnit): number => {
  const availableBatch = (currentUnit.fuelBatches || []).find(
    (batch) => batch.remainingQuantity > 0,
  );

  if (availableBatch && availableBatch.price > 0) {
    return availableBatch.price;
  }

  if (currentUnit.currentPrice && currentUnit.currentPrice > 0) {
    return currentUnit.currentPrice;
  }

  throw new Error('No valid fuel price available in unit');
};

// Initialize fuel batches for existing units (migration helper)
export const initializeFuelBatches = (
  currentUnit: StorageUnit,
): FuelBatch[] => {
  if (currentUnit.fuelBatches && currentUnit.fuelBatches.length > 0) {
    return currentUnit.fuelBatches;
  }

  // Create initial batch from current balance and price
  if (currentUnit.currentBalance > 0) {
    return [
      {
        batchId: `initial_${currentUnit.id}_${Date.now()}`,
        quantity: currentUnit.currentBalance,
        price: currentUnit.currentPrice || 0,
        purchaseDate: currentUnit.startingDate || Timestamp.now(),
        remainingQuantity: currentUnit.currentBalance,
      },
    ];
  }

  return [];
};

const parseTimeString = (time: string | undefined) => {
  if (!time) return 0;

  const [h, m] = time.split(':').map(Number);
  return h * 3600000 + m * 60000;
};

const parseBatchOrder = (orderNumber: unknown): number => {
  if (typeof orderNumber !== 'string') return Number.POSITIVE_INFINITY;
  const match = orderNumber.match(/_batch_(\d+)/i);
  if (!match) return Number.POSITIVE_INFINITY;
  const n = Number(match[1]);
  return Number.isFinite(n) ? n : Number.POSITIVE_INFINITY;
};

const getTxMillis = (tx: any) => {
  if ((tx.transactionAt as Timestamp)?.toMillis) {
    return (tx.transactionAt as Timestamp).toMillis();
  }
  // Strip time from date, then add time string
  const dateMillis = tx.date.toMillis();
  const dateOnly = dateMillis - (dateMillis % 86400000); // floor to midnight UTC
  return dateOnly + parseTimeString(tx.time);
};

export const validateVehicleKmReading = async ({
  companyId,
  vehicleId,
  txDate,
  txTime,
  kmReading,
  excludeTransactionId, // for updates
}: {
  companyId: string;
  vehicleId: string;
  txDate: Date;
  txTime: string;
  kmReading: number;
  excludeTransactionId?: string;
}) => {
  if (!kmReading || kmReading <= 0) return;

  const q = query(
    collection(db, 'transactions'),
    where('companyId', '==', companyId),
    where('vehicleId', '==', vehicleId),
    where('type', '==', 'dispatch'),
    where('isActive', '==', true),
  );

  const snapshot = await getDocs(q);

  const dateOnly = new Date(txDate);
  dateOnly.setHours(0, 0, 0, 0);
  const txMillis = dateOnly.getTime() + parseTimeString(txTime);

  const txs = snapshot.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .filter((tx) => tx.id !== excludeTransactionId)
    .sort((a, b) => getTxMillis(a) - getTxMillis(b));

  let prevTx: any = null;
  let nextTx: any = null;

  for (const tx of txs) {
    const m = getTxMillis(tx);

    if (m < txMillis) prevTx = tx;
    if (m > txMillis) {
      nextTx = tx;
      break;
    }
  }

 const MIN_VALID_KM = 10; 

if (prevTx && prevTx.kmHrReading > MIN_VALID_KM && kmReading < prevTx.kmHrReading) {
  throw new Error(
    `KM reading (${kmReading}) cannot be less than previous reading (${prevTx.kmHrReading})`,
  );
}
/*
if (nextTx && nextTx.kmHrReading > MIN_VALID_KM && kmReading > nextTx.kmHrReading) {
  throw new Error(
    `KM reading (${kmReading}) cannot exceed next reading (${nextTx.kmHrReading})`,
  );
}*/
};

// Recalculate all transactions for a storage or transfer unit
export const recalcUnitTransactions = async (
  companyId: string,
  unitId: string,
) => {
  /* ---------------------------------
     1. Load all active transactions
  ---------------------------------- */
  const q = query(
    collection(db, 'transactions'),
    where('companyId', '==', companyId),
    where('unitId', '==', unitId),
    where('isActive', '==', true),
  );
 
  const snapshot = await getDocs(q);
  if (snapshot.empty) return;
 
  const transactions = snapshot.docs.map((d) => ({
    id: d.id,
    ...d.data(),
  })) as any[];
 
  /* ---------------------------------
     2. Load unit opening state
  ---------------------------------- */
  const unitRef = doc(db, 'units', unitId);
  const unitSnap = await getDoc(unitRef);
 
  if (!unitSnap.exists()) return;
 
  const unitData = unitSnap.data();
 
  let runningBalance: number =
    unitData.openingBalance ?? unitData.currentBalance ?? 0;
 
  // FIFO stock lots — rebuilt from scratch on every recalc.
  // We intentionally ignore the existing `fuelBatches` field on the unit doc
  // because it may be stale/inconsistent. We replay from openingBalance.
  const fifoQueue: StockLot[] = [];
 
  // Seed FIFO with opening balance (single lot at opening price)
  if (runningBalance > 0) {
    fifoQueue.push({
      quantity: runningBalance,
      price: unitData.openingPrice ?? unitData.currentPrice ?? 0,
    });
  }
 
  /* ---------------------------------
     3. Sort transactions chronologically
  ---------------------------------- */
  const parseTimeString = (time: string | undefined) => {
    if (!time) return 0;
    const [h, m] = time.split(':').map(Number);
    return h * 3600000 + m * 60000;
  };
 
  const parseBatchOrder = (orderNumber: unknown): number => {
    if (typeof orderNumber !== 'string') return Number.POSITIVE_INFINITY;
    const match = orderNumber.match(/_batch_(\d+)/i);
    if (!match) return Number.POSITIVE_INFINITY;
    const n = Number(match[1]);
    return Number.isFinite(n) ? n : Number.POSITIVE_INFINITY;
  };
 
transactions.sort((a, b) => {
  const ta = a.date.toMillis() + parseTimeString(a.time);
  const tb = b.date.toMillis() + parseTimeString(b.time);
  if (ta !== tb) return ta - tb;
  const ab = parseBatchOrder(a.orderNumber);
  const bb = parseBatchOrder(b.orderNumber);
  if (ab !== bb) return ab - bb;
  return (a.id || '').localeCompare(b.id || '');
});
 
  /* ---------------------------------
     4. Recalculate ledger (FIFO)
  ---------------------------------- */
  let batch = writeBatch(db);
  let opCount = 0;
  const MAX_OPS_PER_BATCH = 450;
 
  for (const tx of transactions) {
    const txRef = doc(db, 'transactions', tx.id);
    const openingBalance = runningBalance;
    let stockPriceUpdate: number | undefined;
 
    if (tx.type === 'purchase' || tx.type === 'transfer') {
      if (tx.quantity <= 0) {
        console.warn(`[recalc] Skipping invalid purchase quantity for tx ${tx.id}`);
        continue;
      }
 
      fifoQueue.push({
        quantity: tx.quantity,
        price: tx.price || 0,
      });
 
      runningBalance += tx.quantity;
    }
 
    if (tx.type === 'dispatch') {
      if (tx.quantity <= 0) {
        console.warn(`[recalc] Skipping invalid dispatch quantity for tx ${tx.id}`);
        continue;
      }
 
      let remaining = tx.quantity;
      let weightedCost = 0;
      let consumed = 0;
 
      while (remaining > 0 && fifoQueue.length > 0) {
        const lot = fifoQueue[0];
        const used = Math.min(lot.quantity, remaining);
 
        weightedCost += used * lot.price;
        consumed += used;
 
        lot.quantity -= used;
        remaining -= used;
 
        if (lot.quantity <= 0) fifoQueue.shift();
      }
 
      if (remaining > 0) {
        console.warn(
          `[recalc] Insufficient FIFO stock for dispatch tx ${tx.id} on unit ${unitId}. ` +
          `Shortfall: ${remaining.toFixed(2)}L. FIFO queue exhausted; balance will clamp to 0.`,
        );
        fifoQueue.length = 0; // drain remaining queue
        remaining = 0;        // don't double-subtract
      }
 
      const fifoPrice = consumed > 0 ? weightedCost / consumed : 0;
      runningBalance -= tx.quantity;
      stockPriceUpdate = fifoPrice;
    }
 
    // ── Single clamp point ────────────────────────────────────────────────
    if (runningBalance < 0) {
      console.warn(
        `[recalc] Negative balance (${runningBalance.toFixed(2)}L) after tx ${tx.id} ` +
        `on unit ${unitId}. Clamping to 0.`,
      );
      runningBalance = 0;
    }
 
    const closingBalance = runningBalance;
 
    const txUpdate: Record<string, unknown> = {
      openingBalance,
      closingBalance,
      updatedAt: new Date(),
    };
    if (stockPriceUpdate !== undefined) {
      txUpdate.stockPrice = stockPriceUpdate;
    }
 
    batch.update(txRef, txUpdate);
    opCount += 1;
 
    if (opCount >= MAX_OPS_PER_BATCH) {
      await batch.commit();
      batch = writeBatch(db);
      opCount = 0;
    }
  }
 
  /* ---------------------------------
     5. Update unit current state + rebuild fuelBatches
  ---------------------------------- */
  const lastPrice =
    fifoQueue.length > 0
      ? fifoQueue[0].price
      : (unitData.openingPrice ?? unitData.currentPrice ?? 0);
 
  // Rebuild fuelBatches from the remaining FIFO queue so that the next
  // createTransaction call uses consistent batch state.
  const rebuiltFuelBatches: FuelBatch[] = fifoQueue.map((lot, i) => ({
    batchId: `recalc_${unitId}_lot_${i}_${Date.now()}`,
    quantity: lot.quantity,
    price: lot.price,
    purchaseDate: Timestamp.now(),
    remainingQuantity: lot.quantity,
  }));
 
  batch.update(unitRef, {
    currentBalance: runningBalance,
    currentPrice: lastPrice,
    fuelBatches: rebuiltFuelBatches,
    updatedAt: new Date(),
  });
 
  await batch.commit();
 
  console.log(
    `[recalc] Unit ${unitId} recalculated. ` +
    `Final balance: ${runningBalance.toFixed(2)}L, ` +
    `FIFO lots remaining: ${rebuiltFuelBatches.length}`,
  );
};

// ─────────────────────────────────────────────────────────────────────────────
// Apply new opening balance / price to units then replay all transactions.
// Call this from MyProfilePage after saving unit changes in the profile.
// ─────────────────────────────────────────────────────────────────────────────
export const applyUnitOpeningChangesAndRecalc = async (
  companyId: string,
  changes: UnitOpeningChange[],
): Promise<void> => {
  for (const { unitId, newOpeningBalance, newOpeningPrice } of changes) {
    const unitRef = doc(db, 'units', unitId);
    const unitSnap = await getDoc(unitRef);

    if (!unitSnap.exists()) {
      console.warn(`[recalc] Unit ${unitId} not found – skipping`);
      continue;
    }

    const unitData = unitSnap.data() as StorageUnit;

    // Build a fresh seed batch representing the opening stock
    const seedBatch: FuelBatch = {
      batchId: `opening_${unitId}_${Date.now()}`,
      quantity: newOpeningBalance,
      price: newOpeningPrice,
      purchaseDate: unitData.startingDate ?? Timestamp.now(),
      remainingQuantity: newOpeningBalance,
    };

    // Step 1 – write the new opening values and reset current values.
    // recalcUnitTransactions will recompute currentBalance / currentPrice
    // correctly after replaying all transactions on top of this new seed.
    await updateDoc(unitRef, {
      openingBalance: newOpeningBalance,
      openingPrice: newOpeningPrice,
      currentBalance: newOpeningBalance,
      currentPrice: newOpeningPrice,
      fuelBatches: newOpeningBalance > 0 ? [seedBatch] : [],
      updatedAt: Timestamp.now(),
    });

    // Step 2 – replay all transactions so every row gets correct
    // openingBalance, closingBalance and stockPrice values.
    await recalcUnitTransactions(companyId, unitId);
  }
};

// Get transactions with advanced filtering and pagination
export const getTransactions = async (
  companyId: string,
  filters: TransactionFilters = {},
): Promise<{
  transactions: Transaction[];
  hasMore: boolean;
  lastDoc?: DocumentSnapshot;
}> => {
  const constraints: QueryConstraint[] = [];
  // Apply filters
  if (filters.unitId) constraints.push(where('unitId', '==', filters.unitId));
  if (filters.unitType)
    constraints.push(where('unitType', '==', filters.unitType));
  if (filters.vehicleRegistration)
    constraints.push(where('vehicleRegistration', '==', filters.vehicleId));
  if (filters.vehicleId)
    constraints.push(where('vehicleId', '==', filters.vehicleId));
  if (filters.driverName)
    constraints.push(where('driverName', '==', filters.driverName));
  if (filters.driverId)
    constraints.push(where('driverId', '==', filters.driverId));
  if (filters.type) constraints.push(where('type', '==', filters.type));
  if (filters.purpose)
    constraints.push(where('purpose', '==', filters.purpose));
  if (filters.fuelType)
    constraints.push(where('fuelType', '==', filters.fuelType));

  if (filters.reason1AreaId)
    constraints.push(where('reason1AreaId', '==', filters.reason1AreaId));
  if (filters.reason2WorkDescriptionId)
    constraints.push(
      where('reason2WorkDescriptionId', '==', filters.reason2WorkDescriptionId),
    );
  if (filters.reason3ProduceId)
    constraints.push(where('reason3ProduceId', '==', filters.reason3ProduceId));

  if (filters.startDate)
    constraints.push(
      where('date', '>=', Timestamp.fromDate(filters.startDate)),
    );
  if (filters.endDate) {
    const endOfDay = new Date(filters.endDate);
    endOfDay.setHours(23, 59, 59, 999);
    constraints.push(where('date', '<=', Timestamp.fromDate(endOfDay)));
  }

  // Ordering
  const orderField = filters.orderBy || 'date';
  const orderDirection = filters.orderDirection || 'desc';
  constraints.push(orderBy(orderField, orderDirection));

  // Pagination
  if (filters.lastDoc) constraints.push(startAfter(filters.lastDoc));

  // Limit
  const queryLimit = filters.limit || 5000;
  constraints.push(limit(queryLimit + 1)); // Fetch one extra to check for "hasMore"

  const transactionsRef = collection(db, 'transactions');
  const q = query(
    transactionsRef,
    where('companyId', '==', companyId),
    where('isActive', '==', true),
    ...constraints,
  );

  const snapshot = await getDocs(q);

  const transactions = snapshot.docs.map(
    (doc) =>
      ({
        ...doc.data(),
        transactionId: doc.id,
      }) as Transaction,
  );

  const visibleTransactions = transactions.filter(
    (t): t is Transaction & { type: 'purchase' | 'dispatch' | 'transfer' } =>
      t.type === 'purchase' || t.type === 'dispatch' || t.type === 'transfer',
  );

  // Client-side amount filtering
  let filteredTransactions = visibleTransactions;
  if (filters.minAmount !== undefined || filters.maxAmount !== undefined) {
    filteredTransactions = filteredTransactions.filter((t) => {
      if (filters.minAmount !== undefined && t.amount < filters.minAmount)
        return false;
      if (filters.maxAmount !== undefined && t.amount > filters.maxAmount)
        return false;
      return true;
    });
  }

  filteredTransactions.sort((a, b) => {
  const dateA = (a.date as Timestamp).toMillis();
  const dateB = (b.date as Timestamp).toMillis();
  
  if (dateA !== dateB) {
    return filters.orderDirection === 'desc' ? dateB - dateA : dateA - dateB;
  }
  
  const timeA = typeof a.time === 'string' ? a.time : '00:00';
  const timeB = typeof b.time === 'string' ? b.time : '00:00';
  
  return filters.orderDirection === 'desc'
    ? timeB.localeCompare(timeA)
    : timeA.localeCompare(timeB);
});

  // Client-side text search filtering
  if (filters.searchTerm) {
    const term = filters.searchTerm.toLowerCase();
    filteredTransactions = filteredTransactions.filter(
      (t) =>
        t.driverName?.toLowerCase().includes(term) ||
        t.vehicleRegistration?.toLowerCase().includes(term) ||
        t.orderNumber?.toLowerCase().includes(term) ||
        t.invoiceNo?.toLowerCase().includes(term) ||
        t.unitName?.toLowerCase().includes(term),
    );
  }

  return {
    transactions: filteredTransactions.slice(0, queryLimit),
    hasMore: snapshot.docs.length > queryLimit,
    lastDoc: snapshot.docs[queryLimit - 1],
  };
};

// Real-time transaction subscription
export const subscribeToTransactions = (
  companyId: string,
  options: SubscriptionOptions,
): Unsubscribe => {
  const constraints: QueryConstraint[] = [];
  const filters = options.filters || {};

  // Apply filters (same as getTransactions)
  if (filters.unitId) constraints.push(where('unitId', '==', filters.unitId));
  if (filters.unitType)
    constraints.push(where('unitType', '==', filters.unitType));
  if (filters.vehicleId)
    constraints.push(where('vehicleId', '==', filters.vehicleId));
  if (filters.type) constraints.push(where('type', '==', filters.type));
  if (filters.startDate)
    constraints.push(
      where('date', '>=', Timestamp.fromDate(filters.startDate)),
    );
  if (filters.endDate) {
    const endOfDay = new Date(filters.endDate);
    endOfDay.setHours(23, 59, 59, 999);
    constraints.push(where('date', '<=', Timestamp.fromDate(endOfDay)));
  }

  constraints.push(
    orderBy(filters.orderBy || 'date', filters.orderDirection || 'desc'),
  );

  if (filters.limit) {
    constraints.push(limit(filters.limit));
  }

  const q = query(
    collection(db, 'transactions'),
    where('companyId', '==', companyId),
    where('isActive', '==', true),
    ...constraints,
  );

  return onSnapshot(q, (snapshot) => {
  const transactions = snapshot.docs.map(
    (doc) => ({ ...doc.data(), transactionId: doc.id }) as Transaction,
  );

  const sorted = transactions
    .filter((t): t is Transaction & { type: 'purchase' | 'dispatch' | 'transfer' } =>
      t.type === 'purchase' || t.type === 'dispatch' || t.type === 'transfer',
    )
    .sort((a, b) => {
  const dateA = (a.date as Timestamp).toMillis();
  const dateB = (b.date as Timestamp).toMillis();
  if (dateA !== dateB) return filters.orderDirection === 'desc' ? dateB - dateA : dateA - dateB;
  const timeA = typeof a.time === 'string' ? a.time : '00:00';
  const timeB = typeof b.time === 'string' ? b.time : '00:00';
  return filters.orderDirection === 'desc' ? timeB.localeCompare(timeA) : timeA.localeCompare(timeB);
});

  options.onUpdate(sorted);
    },
    (error) => {
      console.error('Transaction subscription error:', error);
      options.onError?.(error);
    },
  );
};

// Update transaction with audit trail
export const updateTransaction = async (
  companyId: string,
  transactionId: string,
  updates: Partial<TransactionFormData>,
  userId: string,
): Promise<void> => {
  const transactionRef = doc(
    db,
    'companies',
    companyId,
    'transactions',
    transactionId,
  );

  // Get current transaction for audit trail
  const currentDoc = await getDoc(transactionRef);
  if (!currentDoc.exists()) {
    throw new Error('Transaction not found');
  }

  const currentTransaction = currentDoc.data() as Transaction;

  await runTransaction(db, async (transaction) => {
    // Update transaction
    transaction.update(transactionRef, {
      ...updates,
      updatedAt: Timestamp.now(),
      updatedBy: userId,
    });

    // Create audit trail entry
    const auditRef = doc(collection(db, 'companies', companyId, 'auditTrail'));
    transaction.set(auditRef, {
      action: 'UPDATE_TRANSACTION',
      entityType: 'transaction',
      entityId: transactionId,
      userId,
      timestamp: Timestamp.now(),
      details: {
        previousData: currentTransaction,
        updates,
      },
    });

    // If quantity or unit changed, recalculate balances
    if (updates.quantity !== undefined || updates.unitId !== undefined) {
      // This would require complex recalculation logic
      // For now, we'll mark for manual review
      transaction.update(transactionRef, {
        requiresReview: true,
        reviewReason:
          'Quantity or unit changed - balances may need recalculation',
      });
    }
  });
};

// Delete transaction with balance recalculation
export const deleteTransaction = async (
  companyId: string,
  transactionId: string,
  userId: string,
): Promise<void> => {
  // Transaction is now in top-level 'transactions' collection
  const transactionRef = doc(db, 'transactions', transactionId);

  // Fetch the transaction document
  const transactionDoc = await getDoc(transactionRef);
  if (!transactionDoc.exists()) {
    throw new Error('Transaction not found');
  }

  const transactionData = transactionDoc.data() as Transaction;

  await runTransaction(db, async (transaction) => {
    // Soft-delete: set isActive to false
    transaction.update(transactionRef, {
      isActive: false,
      updatedAt: Timestamp.now(),
    });

    // Reverse unit balance change (still in 'companies/{companyId}/storageUnits')
    const unitRef = doc(
      db,
      'companies',
      companyId,
      'storageUnits',
      transactionData.unitId,
    );
    const unitDoc = await getDoc(unitRef);

    if (unitDoc.exists()) {
      const currentUnit = unitDoc.data() as StorageUnit;
      let newBalance: number;

      if (
        transactionData.type === 'purchase' ||
        transactionData.type === 'transfer'
      ) {
        newBalance = currentUnit.currentBalance - transactionData.quantity;
      } else {
        newBalance = currentUnit.currentBalance + transactionData.quantity;
      }

      transaction.update(unitRef, {
        currentBalance: newBalance,
        updatedAt: Timestamp.now(),
      });
    }

    // Update company summary fields (still in 'companies/{companyId}')
    const companyRef = doc(db, 'companies', companyId);
    const yearMonth = new Date(transactionData.date.seconds * 1000)
      .toISOString()
      .slice(0, 7);

    transaction.update(companyRef, {
      'transactionSummary.totalTransactions': increment(-1),
      'transactionSummary.totalPurchases': increment(
        transactionData.type === 'purchase' ? -transactionData.amount : 0,
      ),
      'transactionSummary.totalDispenses': increment(
        transactionData.type === 'dispatch' ? -transactionData.amount : 0,
      ),
      'transactionSummary.totalAmount': increment(-transactionData.amount),
      [`monthlyAggregates.${yearMonth}.transactionCount`]: increment(-1),
      [`monthlyAggregates.${yearMonth}.totalAmount`]: increment(
        -transactionData.amount,
      ),
      updatedAt: Timestamp.now(),
    });

    // Write audit log
    const auditRef = doc(collection(db, 'companies', companyId, 'auditTrail'));
    transaction.set(auditRef, {
      action: 'DELETE_TRANSACTION',
      entityType: 'transaction',
      entityId: transactionId,
      userId,
      timestamp: Timestamp.now(),
      details: {
        deletedTransaction: transactionData,
      },
    });
  });
};

// Batch create transactions
export const createBatchTransactions = async (
  companyId: string,
  batchData: BatchTransactionData,
  userId: string,
): Promise<{
  successful: string[];
  failed: { index: number; error: string }[];
}> => {
  const successful: string[] = [];
  const failed: { index: number; error: string }[] = [];

  const batch = writeBatch(db);
  const transactionRefs: { ref: any; data: any }[] = [];

  try {
    // Prepare all transactions
    for (let i = 0; i < batchData.transactions.length; i++) {
      const formData = batchData.transactions[i];

      try {
        const transactionRef = doc(
          collection(db, 'companies', companyId, 'transactions'),
        );

        // Get unit data
        const unitDoc = await getDoc(
          doc(db, 'companies', companyId, 'storageUnits', formData.unitId),
        );
        if (!unitDoc.exists()) {
          failed.push({ index: i, error: 'Storage/Transfer unit not found' });
          continue;
        }

        const currentUnit = unitDoc.data() as StorageUnit;
        const calculation = calculateTransaction(formData, currentUnit);

        // Basic stock validation if enabled
        if (
          batchData.validateStock &&
          formData.type === 'dispatch' &&
          formData.quantity > currentUnit.currentBalance
        ) {
          failed.push({
            index: i,
            error: `Insufficient fuel. Available: ${currentUnit.currentBalance}L, Requested: ${formData.quantity}L`,
          });
          continue;
        }

        const normalizeToMidnight = (d: Date): Date => new Date(d.getFullYear(), d.getMonth(), d.getDate());
        const transactionData = {
          transactionId: transactionRef.id,
          companyId: companyId,
          type: formData.type,
          date: Timestamp.fromDate(normalizeToMidnight(formData.date)),
          time: formData.time,
          unitId: formData.unitId,
          unitType: currentUnit.type,
          unitName: currentUnit.name,
          quantity: formData.quantity,
          price: calculation.priceUsed,
          amount: calculation.amount,
          invoiceNo: formData.invoiceNo || '',
          orderNumber: formData.orderNumber || '',
          vehicleId: formData.vehicleId || '',
          driverId: formData.driverId,
          kmHrReading: formData.kmHrReading,
          fuelType: currentUnit.fuelType || 'diesel',
          openingBalance: calculation.openingBalance,
          closingBalance: calculation.closingBalance,
          purpose: formData.purpose,
          reasonArea: formData.reason1Area,
          reasonDescription: formData.reason2WorkDescription,
          reasonProduce: formData.reason3Produce,
          stockPrice: calculation.priceUsed,
          createdAt: Timestamp.now(),
          createdBy: userId,
          updatedAt: Timestamp.now(),
          batchId: `batch_${Date.now()}`, // Mark as batch operation
        };

        batch.set(transactionRef, transactionData);
        transactionRefs.push({ ref: transactionRef, data: transactionData });
      } catch (error) {
        failed.push({
          index: i,
          error: error instanceof Error ? error.message : 'Unknown error',
        });
      }
    }

    // Commit batch
    await batch.commit();

    // Add successful transaction IDs
    transactionRefs.forEach(({ ref }) => {
      successful.push(ref.id);
    });
  } catch (error) {
    console.error('Batch transaction error:', error);
    throw new Error('Batch operation failed');
  }

  return { successful, failed };
};

// Get transaction statistics
export const getTransactionStats = async (
  companyId: string,
  dateRange?: { startDate: Date; endDate: Date },
): Promise<TransactionStats> => {
  const filters: TransactionFilters = {};
  if (dateRange) {
    filters.startDate = dateRange.startDate;
    filters.endDate = dateRange.endDate;
  }

  const { transactions } = await getTransactions(companyId, {
    ...filters,
    limit: 5000,
  });

  const stats: TransactionStats = {
    totalTransactions: transactions.filter(
      (t) => t.type === 'purchase' || t.type === 'dispatch',
    ).length,
    totalPurchases: 0,
    totalDispenses: 0,
    totalAmount: 0,
    averageTransactionAmount: 0,
    fuelEfficiency: {},
    monthlyTrends: {},
  };

  // Calculate basic stats
  transactions.forEach((t) => {
    if (t.type === 'purchase') {
      stats.totalPurchases += t.amount;
      stats.totalAmount += t.amount;
    } else if (t.type === 'dispatch') {
      stats.totalDispenses += t.amount;
      stats.totalAmount += t.amount;
    }

    // Monthly trends
    const yearMonth = new Date(t.date.seconds * 1000).toISOString().slice(0, 7);
    if (!stats.monthlyTrends[yearMonth]) {
      stats.monthlyTrends[yearMonth] = {
        purchases: 0,
        dispatches: 0,
        amount: 0,
      };
    }
    if (t.type === 'purchase') {
      stats.monthlyTrends[yearMonth].amount += t.amount;
      stats.monthlyTrends[yearMonth].purchases += t.amount;
    } else if (t.type === 'dispatch') {
      stats.monthlyTrends[yearMonth].amount += t.amount;
      stats.monthlyTrends[yearMonth].dispatches += t.amount;
    }
  });

  stats.averageTransactionAmount =
    stats.totalTransactions > 0
      ? stats.totalAmount / stats.totalTransactions
      : 0;

  // Calculate fuel efficiency for vehicles
  const vehicleData: {
    [vehicleId: string]: { fuel: number; km: number; registration: string };
  } = {};

  transactions
    .filter((t) => t.type === 'dispatch' && t.vehicleId && t.kmHrReading)
    .forEach((t) => {
      if (!vehicleData[t.vehicleId!]) {
        vehicleData[t.vehicleId!] = {
          fuel: 0,
          km: 0,
          registration: t.vehicleRegistration || t.vehicleId!,
        };
      }
      vehicleData[t.vehicleId!].fuel += t.quantity;
    });

  // Calculate KM differences (simplified - would need more complex logic for accurate calculation)
  Object.entries(vehicleData).forEach(([vehicleId, data]) => {
    if (data.km > 0) {
      stats.fuelEfficiency[vehicleId] = {
        vehicleRegistration: data.registration,
        totalFuel: data.fuel,
        totalKm: data.km,
        efficiency: (data.fuel / data.km) * 100, // L/100km
      };
    }
  });

  return stats;
};

// Report-specific query methods

// Storage Unit Report - transactions between storage units and transfer vehicles
export const getStorageUnitReport = async (
  companyId: string,
  unitId: string,
  dateRange: { startDate: Date; endDate: Date },
): Promise<{
  transactions: Transaction[];
  summary: {
    openingBalance: number;
    totalPurchases: number;
    totalDispenses: number;
    closingBalance: number;
    totalAmount: number;
  };
}> => {
  const { transactions } = await getTransactions(companyId, {
    unitId,
    startDate: dateRange.startDate,
    endDate: dateRange.endDate,
    orderBy: 'date',
    orderDirection: 'asc',
  });

  // Calculate summary
  let openingBalance = 0;
  let totalPurchases = 0;
  let totalDispenses = 0;
  let totalAmount = 0;

  if (transactions.length > 0) {
    openingBalance = transactions[0].openingBalance;

    transactions.forEach((t) => {
      if (t.type === 'purchase') {
        totalPurchases += t.quantity;
        totalAmount += t.amount;
        return;
      }
      if (t.type === 'dispatch') {
        totalDispenses += t.quantity;
        totalAmount += t.amount;
      }
    });
  }

  const closingBalance =
    transactions.length > 0
      ? transactions[transactions.length - 1].closingBalance
      : openingBalance;

  return {
    transactions,
    summary: {
      openingBalance,
      totalPurchases,
      totalDispenses,
      closingBalance,
      totalAmount,
    },
  };
};

// Transfer Unit Report - transactions from transfer vehicles to usage vehicles
export const getTransferUnitReport = async (
  companyId: string,
  unitId: string,
  dateRange: { startDate: Date; endDate: Date },
): Promise<{
  transactions: Transaction[];
  consumptionAnalysis: Array<{
    vehicleId: string;
    vehicleRegistration: string;
    averageConsumption: number;
    irregularTransactions: Transaction[];
  }>;
  summary: {
    openingBalance: number;
    totalDispenses: number;
    closingBalance: number;
    totalAmount: number;
  };
}> => {
  const { transactions } = await getTransactions(companyId, {
    unitId,
    startDate: dateRange.startDate,
    endDate: dateRange.endDate,
    type: 'dispatch',
    orderBy: 'date',
    orderDirection: 'asc',
  });

  // Group by vehicle for consumption analysis
  const vehicleTransactions: { [vehicleId: string]: Transaction[] } = {};
  transactions.forEach((t) => {
    if (t.vehicleId) {
      if (!vehicleTransactions[t.vehicleId]) {
        vehicleTransactions[t.vehicleId] = [];
      }
      vehicleTransactions[t.vehicleId].push(t);
    }
  });

  const consumptionAnalysis = Object.entries(vehicleTransactions).map(
    ([vehicleId, vTransactions]) => {
      // Calculate average consumption over last 4 transactions
      const recentTransactions = vTransactions.slice(-4);
      const averageConsumption =
        recentTransactions.length > 0
          ? recentTransactions.reduce((sum, t) => sum + t.quantity, 0) /
            recentTransactions.length
          : 0;

      // Find irregular transactions (deviation > 20% from average)
      const irregularTransactions = vTransactions.filter((t) => {
        const deviation =
          Math.abs(t.quantity - averageConsumption) / averageConsumption;
        return deviation > 0.2; // 20% threshold
      });

      return {
        vehicleId,
        vehicleRegistration: vTransactions[0]?.vehicleRegistration || vehicleId,
        averageConsumption,
        irregularTransactions,
      };
    },
  );

  // Calculate summary
  let openingBalance = 0;
  let totalDispenses = 0;
  let totalAmount = 0;

  if (transactions.length > 0) {
    openingBalance = transactions[0].openingBalance;
    totalDispenses = transactions.reduce((sum, t) => sum + t.quantity, 0);
    totalAmount = transactions.reduce((sum, t) => sum + t.amount, 0);
  }

  const closingBalance =
    transactions.length > 0
      ? transactions[transactions.length - 1].closingBalance
      : openingBalance;

  return {
    transactions,
    consumptionAnalysis,
    summary: {
      openingBalance,
      totalDispenses,
      closingBalance,
      totalAmount,
    },
  };
};

// Driver Usage Report - total dispensed fuel and costs per driver
export const getDriverUsageReport = async (
  companyId: string,
  dateRange: { startDate: Date; endDate: Date },
): Promise<
  Array<{
    driverId: string;
    driverName: string;
    totalFuel: number;
    totalCost: number;
    transactionCount: number;
    averageFuelPerTransaction: number;
  }>
> => {
  const { transactions } = await getTransactions(companyId, {
    startDate: dateRange.startDate,
    endDate: dateRange.endDate,
    type: 'dispatch',
  });

  // Group by driver
  const driverData: {
    [driverId: string]: {
      name: string;
      totalFuel: number;
      totalCost: number;
      transactionCount: number;
    };
  } = {};

  transactions.forEach((t) => {
    if (t.driverId) {
      if (!driverData[t.driverId]) {
        driverData[t.driverId] = {
          name: t.driverName || t.driverId,
          totalFuel: 0,
          totalCost: 0,
          transactionCount: 0,
        };
      }
      driverData[t.driverId].totalFuel += t.quantity;
      driverData[t.driverId].totalCost += t.amount;
      driverData[t.driverId].transactionCount += 1;
    }
  });

  return Object.entries(driverData).map(([driverId, data]) => ({
    driverId,
    driverName: data.name,
    totalFuel: data.totalFuel,
    totalCost: data.totalCost,
    transactionCount: data.transactionCount,
    averageFuelPerTransaction:
      data.transactionCount > 0 ? data.totalFuel / data.transactionCount : 0,
  }));
};

// Vehicle Consumption Report - KM/fuel efficiency calculations
export const getVehicleConsumptionReport = async (
  companyId: string,
  dateRange: { startDate: Date; endDate: Date },
): Promise<
  Array<{
    vehicleId: string;
    vehicleRegistration: string;
    totalFuel: number;
    totalKm: number;
    efficiency: number; // L/100km
    transactionCount: number;
    costPerKm: number;
  }>
> => {
  const { transactions } = await getTransactions(companyId, {
    startDate: dateRange.startDate,
    endDate: dateRange.endDate,
    type: 'dispatch',
  });

  // Group by vehicle and calculate KM differences
  const vehicleData: {
    [vehicleId: string]: {
      registration: string;
      transactions: Transaction[];
      totalFuel: number;
      totalCost: number;
    };
  } = {};

  transactions
    .filter((t) => t.vehicleId && t.kmHrReading)
    .forEach((t) => {
      if (!vehicleData[t.vehicleId!]) {
        vehicleData[t.vehicleId!] = {
          registration: t.vehicleRegistration || t.vehicleId!,
          transactions: [],
          totalFuel: 0,
          totalCost: 0,
        };
      }
      vehicleData[t.vehicleId!].transactions.push(t);
      vehicleData[t.vehicleId!].totalFuel += t.quantity;
      vehicleData[t.vehicleId!].totalCost += t.amount;
    });

  return Object.entries(vehicleData).map(([vehicleId, data]) => {
    // Sort transactions by date to calculate KM differences
    const sortedTransactions = data.transactions.sort(
      (a, b) => a.date.seconds - b.date.seconds,
    );

    let totalKm = 0;
    for (let i = 1; i < sortedTransactions.length; i++) {
      const kmDiff =
        (sortedTransactions[i].kmHrReading || 0) -
        (sortedTransactions[i - 1].kmHrReading || 0);
      if (kmDiff > 0) {
        totalKm += kmDiff;
      }
    }

    const efficiency = totalKm > 0 ? (data.totalFuel / totalKm) * 100 : 0;
    const costPerKm = totalKm > 0 ? data.totalCost / totalKm : 0;

    return {
      vehicleId,
      vehicleRegistration: data.registration,
      totalFuel: data.totalFuel,
      totalKm,
      efficiency,
      transactionCount: data.transactions.length,
      costPerKm,
    };
  });
};

// Purchase Summary Report - all purchases by storage/transfer unit
export const getPurchaseSummaryReport = async (
  companyId: string,
  dateRange: { startDate: Date; endDate: Date },
): Promise<
  Array<{
    unitId: string;
    unitName: string;
    unitType: string;
    totalPurchases: number;
    totalQuantity: number;
    totalAmount: number;
    averagePrice: number;
    transactionCount: number;
  }>
> => {
  const { transactions } = await getTransactions(companyId, {
    startDate: dateRange.startDate,
    endDate: dateRange.endDate,
    type: 'purchase',
  });

  // Group by unit
  const unitData: {
    [unitId: string]: {
      name: string;
      type: string;
      totalQuantity: number;
      totalAmount: number;
      transactionCount: number;
    };
  } = {};

  transactions.forEach((t) => {
    if (!unitData[t.unitId]) {
      unitData[t.unitId] = {
        name: t.unitName || t.unitId,
        type: t.unitType || 'storage',
        totalQuantity: 0,
        totalAmount: 0,
        transactionCount: 0,
      };
    }
    unitData[t.unitId].totalQuantity += t.quantity;
    unitData[t.unitId].totalAmount += t.amount;
    unitData[t.unitId].transactionCount += 1;
  });

  return Object.entries(unitData).map(([unitId, data]) => ({
    unitId,
    unitName: data.name,
    unitType: data.type,
    totalPurchases: data.totalQuantity,
    totalQuantity: data.totalQuantity,
    totalAmount: data.totalAmount,
    averagePrice:
      data.totalQuantity > 0 ? data.totalAmount / data.totalQuantity : 0,
    transactionCount: data.transactionCount,
  }));
};

// Dispense Summary Report - all dispenses by vehicle
export const getDispenseSummaryReport = async (
  companyId: string,
  dateRange: { startDate: Date; endDate: Date },
): Promise<
  Array<{
    vehicleId: string;
    vehicleRegistration: string;
    totalDispenses: number;
    totalAmount: number;
    averagePrice: number;
    transactionCount: number;
    primaryDriver: string;
  }>
> => {
  const { transactions } = await getTransactions(companyId, {
    startDate: dateRange.startDate,
    endDate: dateRange.endDate,
    type: 'dispatch',
  });

  // Group by vehicle
  const vehicleData: {
    [vehicleId: string]: {
      registration: string;
      totalQuantity: number;
      totalAmount: number;
      transactionCount: number;
      drivers: { [driverId: string]: number };
    };
  } = {};

  transactions
    .filter((t) => t.vehicleId)
    .forEach((t) => {
      if (!vehicleData[t.vehicleId!]) {
        vehicleData[t.vehicleId!] = {
          registration: t.vehicleRegistration || t.vehicleId!,
          totalQuantity: 0,
          totalAmount: 0,
          transactionCount: 0,
          drivers: {},
        };
      }
      vehicleData[t.vehicleId!].totalQuantity += t.quantity;
      vehicleData[t.vehicleId!].totalAmount += t.amount;
      vehicleData[t.vehicleId!].transactionCount += 1;

      if (t.driverId) {
        vehicleData[t.vehicleId!].drivers[t.driverId] =
          (vehicleData[t.vehicleId!].drivers[t.driverId] || 0) + 1;
      }
    });

  return Object.entries(vehicleData).map(([vehicleId, data]) => {
    // Find primary driver (most transactions)
    const primaryDriverId =
      Object.entries(data.drivers).sort(([, a], [, b]) => b - a)[0]?.[0] || '';

    const primaryDriverTransaction = transactions.find(
      (t) => t.vehicleId === vehicleId && t.driverId === primaryDriverId,
    );

    return {
      vehicleId,
      vehicleRegistration: data.registration,
      totalDispenses: data.totalQuantity,
      totalAmount: data.totalAmount,
      averagePrice:
        data.totalQuantity > 0 ? data.totalAmount / data.totalQuantity : 0,
      transactionCount: data.transactionCount,
      primaryDriver: primaryDriverTransaction?.driverName || primaryDriverId,
    };
  });
};

// Reason-based Reports (Area, Work Type, Produce Type)
export const getReasonBasedReport = async (
  companyId: string,
  dateRange: { startDate: Date; endDate: Date },
  reasonType: 'area' | 'workDescription' | 'produce',
): Promise<
  Array<{
    reason: string;
    totalFuel: number;
    totalAmount: number;
    transactionCount: number;
    averageFuelPerTransaction: number;
  }>
> => {
  const { transactions } = await getTransactions(companyId, {
    startDate: dateRange.startDate,
    endDate: dateRange.endDate,
    type: 'dispatch',
  });

  // Group by reason type
  const reasonData: {
    [reason: string]: {
      totalFuel: number;
      totalAmount: number;
      transactionCount: number;
    };
  } = {};

  transactions.forEach((t) => {
    let reasonValue = '';
    switch (reasonType) {
      case 'area':
        reasonValue = t.reasonArea || 'Unspecified';
        break;
      case 'workDescription':
        reasonValue = t.reasonDescription || 'Unspecified';
        break;
      case 'produce':
        reasonValue = t.reasonProduce || 'Unspecified';
        break;
    }

    if (!reasonData[reasonValue]) {
      reasonData[reasonValue] = {
        totalFuel: 0,
        totalAmount: 0,
        transactionCount: 0,
      };
    }
    reasonData[reasonValue].totalFuel += t.quantity;
    reasonData[reasonValue].totalAmount += t.amount;
    reasonData[reasonValue].transactionCount += 1;
  });

  return Object.entries(reasonData).map(([reason, data]) => ({
    reason,
    totalFuel: data.totalFuel,
    totalAmount: data.totalAmount,
    transactionCount: data.transactionCount,
    averageFuelPerTransaction:
      data.transactionCount > 0 ? data.totalFuel / data.transactionCount : 0,
  }));
};

// SARS Compliance Reports
export const getSARSReport = async (
  companyId: string,
  unitId: string,
  dateRange: { startDate: Date; endDate: Date },
): Promise<{
  unitDetails: {
    unitId: string;
    unitName: string;
    unitType: string;
  };
  summary: {
    openingBalance: number;
    totalPurchases: number;
    totalDispenses: number;
    closingBalance: number;
  };
  estimatedRebate: number; // 80% of fuel used × R3.66
  transactions: Transaction[];
}> => {
  const { transactions, summary } = await getStorageUnitReport(
    companyId,
    unitId,
    dateRange,
  );

  // Get unit details
  const unitDoc = await getDoc(
    doc(db, 'companies', companyId, 'units', unitId),
  );
  const unitDetails = unitDoc.exists()
    ? {
        unitId,
        unitName: unitDoc.data().name || unitId,
        unitType: unitDoc.data().type || 'storage',
      }
    : {
        unitId,
        unitName: unitId,
        unitType: 'storage',
      };

  // Calculate estimated rebate (80% of fuel used × R3.66)
  const estimatedRebate = summary.totalDispenses * 0.8 * 3.66;

  return {
    unitDetails,
    summary,
    estimatedRebate,
    transactions,
  };
};

// Advanced consumption irregularity detection
export const detectConsumptionIrregularities = async (
  companyId: string,
  dateRange: { startDate: Date; endDate: Date },
): Promise<{
  vehicleAnomalies: Array<{
    vehicleId: string;
    vehicleRegistration: string;
    anomalies: Array<{
      type:
        | 'excessive_consumption'
        | 'unusual_pattern'
        | 'efficiency_drop'
        | 'frequency_spike';
      severity: 'low' | 'medium' | 'high';
      description: string;
      transactionId: string;
      date: Date;
      value: number;
      threshold: number;
    }>;
  }>;
  driverAnomalies: Array<{
    driverId: string;
    driverName: string;
    anomalies: Array<{
      type: 'excessive_fueling' | 'unusual_timing' | 'multiple_vehicles';
      severity: 'low' | 'medium' | 'high';
      description: string;
      transactionIds: string[];
      value: number;
    }>;
  }>;
  systemAnomalies: Array<{
    type: 'duplicate_transactions' | 'missing_km_readings' | 'price_variations';
    severity: 'low' | 'medium' | 'high';
    description: string;
    affectedTransactions: string[];
    count: number;
  }>;
}> => {
  const { transactions } = await getTransactions(companyId, {
    startDate: dateRange.startDate,
    endDate: dateRange.endDate,
    type: 'dispatch',
    limit: 10000,
  });

  const vehicleAnomalies: any[] = [];
  const driverAnomalies: any[] = [];
  const systemAnomalies: any[] = [];

  // Group transactions by vehicle and driver
  const vehicleTransactions: { [vehicleId: string]: Transaction[] } = {};
  const driverTransactions: { [driverId: string]: Transaction[] } = {};

  transactions.forEach((t) => {
    if (t.vehicleId) {
      if (!vehicleTransactions[t.vehicleId]) {
        vehicleTransactions[t.vehicleId] = [];
      }
      vehicleTransactions[t.vehicleId].push(t);
    }

    if (t.driverId) {
      if (!driverTransactions[t.driverId]) {
        driverTransactions[t.driverId] = [];
      }
      driverTransactions[t.driverId].push(t);
    }
  });

  // Analyze vehicle consumption patterns
  Object.entries(vehicleTransactions).forEach(([vehicleId, vTransactions]) => {
    const sortedTransactions = vTransactions.sort(
      (a, b) => a.date.seconds - b.date.seconds,
    );
    const anomalies: any[] = [];

    // Calculate baseline consumption (average of last 10 transactions)
    const recentTransactions = sortedTransactions.slice(-10);
    const avgConsumption =
      recentTransactions.length > 0
        ? recentTransactions.reduce((sum, t) => sum + t.quantity, 0) /
          recentTransactions.length
        : 0;

    // Detect excessive consumption (>50% above average)
    sortedTransactions.forEach((t) => {
      if (avgConsumption > 0 && t.quantity > avgConsumption * 1.5) {
        anomalies.push({
          type: 'excessive_consumption',
          severity: t.quantity > avgConsumption * 2 ? 'high' : 'medium',
          description: `Fuel consumption ${t.quantity}L is ${Math.round(((t.quantity - avgConsumption) / avgConsumption) * 100)}% above average (${Math.round(avgConsumption)}L)`,
          transactionId: t.transactionId,
          date: new Date(t.date.seconds * 1000),
          value: t.quantity,
          threshold: avgConsumption * 1.5,
        });
      }
    });

    // Detect efficiency drops (if KM readings available)
    const transactionsWithKm = sortedTransactions.filter((t) => t.kmHrReading);
    if (transactionsWithKm.length >= 3) {
      for (let i = 1; i < transactionsWithKm.length; i++) {
        const current = transactionsWithKm[i];
        const previous = transactionsWithKm[i - 1];

        const kmDiff = (current.kmHrReading || 0) - (previous.kmHrReading || 0);
        if (kmDiff > 0) {
          const efficiency = (current.quantity / kmDiff) * 100; // L/100km

          // Calculate baseline efficiency from previous transactions
          let totalEfficiency = 0;
          let efficiencyCount = 0;

          for (let j = 1; j < i; j++) {
            const t1 = transactionsWithKm[j];
            const t0 = transactionsWithKm[j - 1];
            const km = (t1.kmHrReading || 0) - (t0.kmHrReading || 0);
            if (km > 0) {
              totalEfficiency += (t1.quantity / km) * 100;
              efficiencyCount++;
            }
          }

          const avgEfficiency =
            efficiencyCount > 0 ? totalEfficiency / efficiencyCount : 0;

          if (avgEfficiency > 0 && efficiency > avgEfficiency * 1.3) {
            anomalies.push({
              type: 'efficiency_drop',
              severity: efficiency > avgEfficiency * 1.5 ? 'high' : 'medium',
              description: `Poor fuel efficiency: ${efficiency.toFixed(1)}L/100km vs average ${avgEfficiency.toFixed(1)}L/100km`,
              transactionId: current.transactionId,
              date: new Date(current.date.seconds * 1000),
              value: efficiency,
              threshold: avgEfficiency * 1.3,
            });
          }
        }
      }
    }

    // Detect unusual fueling frequency
    const dailyTransactions: { [date: string]: number } = {};
    sortedTransactions.forEach((t) => {
      const dateKey = new Date(t.date.seconds * 1000)
        .toISOString()
        .split('T')[0];
      dailyTransactions[dateKey] = (dailyTransactions[dateKey] || 0) + 1;
    });

    const maxDailyTransactions = Math.max(...Object.values(dailyTransactions));
    const avgDailyTransactions =
      Object.values(dailyTransactions).reduce((a, b) => a + b, 0) /
      Object.keys(dailyTransactions).length;

    if (
      maxDailyTransactions > avgDailyTransactions * 2 &&
      maxDailyTransactions > 3
    ) {
      const anomalyDate = Object.entries(dailyTransactions).find(
        ([, count]) => count === maxDailyTransactions,
      )?.[0];
      const dayTransactions = sortedTransactions.filter(
        (t) =>
          new Date(t.date.seconds * 1000).toISOString().split('T')[0] ===
          anomalyDate,
      );

      anomalies.push({
        type: 'frequency_spike',
        severity:
          maxDailyTransactions > avgDailyTransactions * 3 ? 'high' : 'medium',
        description: `Unusual fueling frequency: ${maxDailyTransactions} transactions on ${anomalyDate} vs average ${avgDailyTransactions.toFixed(1)} per day`,
        transactionId: dayTransactions[0]?.transactionId || '',
        date: anomalyDate ? new Date(anomalyDate) : new Date(),
        value: maxDailyTransactions,
        threshold: avgDailyTransactions * 2,
      });
    }

    if (anomalies.length > 0) {
      vehicleAnomalies.push({
        vehicleId,
        vehicleRegistration:
          sortedTransactions[0]?.vehicleRegistration || vehicleId,
        anomalies,
      });
    }
  });

  // Analyze driver patterns
  Object.entries(driverTransactions).forEach(([driverId, dTransactions]) => {
    const anomalies: any[] = [];

    // Check for excessive fueling amounts
    const avgFueling =
      dTransactions.reduce((sum, t) => sum + t.quantity, 0) /
      dTransactions.length;
    const excessiveTransactions = dTransactions.filter(
      (t) => t.quantity > avgFueling * 2,
    );

    if (excessiveTransactions.length > 0) {
      anomalies.push({
        type: 'excessive_fueling',
        severity: excessiveTransactions.length > 3 ? 'high' : 'medium',
        description: `${excessiveTransactions.length} transactions with excessive fuel amounts (>2x average)`,
        transactionIds: excessiveTransactions.map((t) => t.transactionId),
        value: excessiveTransactions.length,
      });
    }

    // Check for unusual timing patterns (fueling outside business hours)
    const nightTransactions = dTransactions.filter((t) => {
      const hour = new Date(t.date.seconds * 1000).getHours();
      return hour < 6 || hour > 20; // Outside 6 AM - 8 PM
    });

    if (nightTransactions.length > dTransactions.length * 0.3) {
      anomalies.push({
        type: 'unusual_timing',
        severity:
          nightTransactions.length > dTransactions.length * 0.5
            ? 'high'
            : 'medium',
        description: `${Math.round((nightTransactions.length / dTransactions.length) * 100)}% of transactions outside business hours`,
        transactionIds: nightTransactions.map((t) => t.transactionId),
        value: nightTransactions.length,
      });
    }

    // Check for multiple vehicle usage
    const uniqueVehicles = new Set(
      dTransactions.map((t) => t.vehicleId).filter(Boolean),
    );
    if (uniqueVehicles.size > 5) {
      anomalies.push({
        type: 'multiple_vehicles',
        severity: uniqueVehicles.size > 10 ? 'high' : 'medium',
        description: `Driver uses ${uniqueVehicles.size} different vehicles`,
        transactionIds: dTransactions.map((t) => t.transactionId),
        value: uniqueVehicles.size,
      });
    }

    if (anomalies.length > 0) {
      driverAnomalies.push({
        driverId,
        driverName: dTransactions[0]?.driverName || driverId,
        anomalies,
      });
    }
  });

  // System-level anomaly detection

  // Detect potential duplicate transactions
  const duplicateGroups: { [key: string]: Transaction[] } = {};
  transactions.forEach((t) => {
    const key = `${t.unitId}-${t.vehicleId}-${t.quantity}-${Math.floor(t.date.seconds / 3600)}`; // Group by hour
    if (!duplicateGroups[key]) {
      duplicateGroups[key] = [];
    }
    duplicateGroups[key].push(t);
  });

  const duplicates = Object.values(duplicateGroups).filter(
    (group) => group.length > 1,
  );
  if (duplicates.length > 0) {
    systemAnomalies.push({
      type: 'duplicate_transactions',
      severity: duplicates.length > 5 ? 'high' : 'medium',
      description: `${duplicates.length} potential duplicate transaction groups detected`,
      affectedTransactions: duplicates.flat().map((t) => t.transactionId),
      count: duplicates.length,
    });
  }

  // Detect missing KM readings
  const missingKmTransactions = transactions.filter(
    (t) => !t.kmHrReading && t.vehicleId,
  );
  if (missingKmTransactions.length > transactions.length * 0.2) {
    systemAnomalies.push({
      type: 'missing_km_readings',
      severity:
        missingKmTransactions.length > transactions.length * 0.5
          ? 'high'
          : 'medium',
      description: `${Math.round((missingKmTransactions.length / transactions.length) * 100)}% of transactions missing KM readings`,
      affectedTransactions: missingKmTransactions.map((t) => t.transactionId),
      count: missingKmTransactions.length,
    });
  }

  // Detect unusual price variations
  const prices = transactions.map((t) => t.price).filter((p) => p > 0);
  if (prices.length > 0) {
    const avgPrice = prices.reduce((a, b) => a + b, 0) / prices.length;
    const priceVariations = transactions.filter(
      (t) =>
        t.price > 0 && (t.price > avgPrice * 1.2 || t.price < avgPrice * 0.8),
    );

    if (priceVariations.length > transactions.length * 0.1) {
      systemAnomalies.push({
        type: 'price_variations',
        severity:
          priceVariations.length > transactions.length * 0.3 ? 'high' : 'low',
        description: `${Math.round((priceVariations.length / transactions.length) * 100)}% of transactions have unusual price variations`,
        affectedTransactions: priceVariations.map((t) => t.transactionId),
        count: priceVariations.length,
      });
    }
  }

  return {
    vehicleAnomalies,
    driverAnomalies,
    systemAnomalies,
  };
};

// Duplicate detection
export const checkDuplicateTransaction = async (
  companyId: string,
  formData: TransactionFormData,
  excludeTransactionId?: string,
): Promise<{ isDuplicate: boolean; similarTransactions: Transaction[] }> => {
  const constraints: QueryConstraint[] = [
    where('type', '==', formData.type),
    where('unitId', '==', formData.unitId),
    where('quantity', '==', formData.quantity),
  ];

  // Add date range (same day)
  const startOfDay = new Date(formData.date);
  startOfDay.setHours(0, 0, 0, 0);
  const endOfDay = new Date(formData.date);
  endOfDay.setHours(23, 59, 59, 999);

  constraints.push(
    where('date', '>=', Timestamp.fromDate(startOfDay)),
    where('date', '<=', Timestamp.fromDate(endOfDay)),
  );

  const q = query(
    collection(db, 'companies', companyId, 'transactions'),
    ...constraints,
  );

  const snapshot = await getDocs(q);
  const similarTransactions = snapshot.docs
    .filter((doc) => doc.id !== excludeTransactionId)
    .map((doc) => doc.data() as Transaction);

  // Check for exact duplicates
  const exactDuplicates = similarTransactions.filter((t) => {
    if (formData.type === 'purchase') {
      return t.invoiceNo === formData.invoiceNo && t.price === formData.price;
    } else {
      return (
        t.vehicleId === formData.vehicleId &&
        t.driverId === formData.driverId &&
        Math.abs(
          new Date(t.date.seconds * 1000).getTime() - formData.date.getTime(),
        ) < 3600000
      ); // Within 1 hour
    }
  });

  return {
    isDuplicate: exactDuplicates.length > 0,
    similarTransactions,
  };
};

// Multi-currency support (for future expansion)
export const convertCurrency = async (
  amount: number,
  fromCurrency: string,
  toCurrency: string,
): Promise<number> => {
  // Placeholder for currency conversion
  // In a real implementation, this would call a currency API
  if (fromCurrency === toCurrency) return amount;

  // Mock conversion rates (ZAR base)
  const rates: { [key: string]: number } = {
    ZAR: 1,
    USD: 0.055,
    EUR: 0.051,
    GBP: 0.044,
  };

  const zarAmount =
    fromCurrency === 'ZAR' ? amount : amount / rates[fromCurrency];
  return toCurrency === 'ZAR' ? zarAmount : zarAmount * rates[toCurrency];
};

// Transaction reconciliation
export const reconcileTransactions = async (
  companyId: string,
  unitId: string,
  dateRange: { startDate: Date; endDate: Date },
): Promise<{
  isReconciled: boolean;
  discrepancies: Array<{
    transactionId: string;
    issue: string;
    suggestedFix?: string;
  }>;
  summary: {
    expectedBalance: number;
    actualBalance: number;
    difference: number;
  };
}> => {
  // Get all transactions for the unit in the date range
  const { transactions } = await getTransactions(companyId, {
    unitId,
    startDate: dateRange.startDate,
    endDate: dateRange.endDate,
    orderBy: 'date',
    orderDirection: 'asc',
    limit: 5000,
  });

  // Get current unit data
  const unitDoc = await getDoc(
    doc(db, 'companies', companyId, 'storageUnits', unitId),
  );
  if (!unitDoc.exists()) {
    throw new Error('Unit not found');
  }

  const currentUnit = unitDoc.data() as StorageUnit;
  const discrepancies: Array<{
    transactionId: string;
    issue: string;
    suggestedFix?: string;
  }> = [];

  // Calculate expected balance by replaying transactions
  let expectedBalance = currentUnit.openingBalance;
  let previousTransaction: Transaction | null = null;

  transactions.forEach((transaction) => {
    // Check for balance continuity
    if (Math.abs(transaction.openingBalance - expectedBalance) > 0.01) {
      discrepancies.push({
        transactionId: transaction.transactionId,
        issue: `Opening balance mismatch. Expected: ${expectedBalance}L, Found: ${transaction.openingBalance}L`,
        suggestedFix: 'Recalculate transaction balances',
      });
    }

    // Check calculation accuracy
    const calculatedAmount = transaction.quantity * transaction.price;
    if (Math.abs(transaction.amount - calculatedAmount) > 0.01) {
      discrepancies.push({
        transactionId: transaction.transactionId,
        issue: `Amount calculation error. Expected: ${calculatedAmount.toFixed(
          2,
        )}, Found: ${transaction.amount.toFixed(2)}`,
        suggestedFix: 'Recalculate transaction amount',
      });
    }

    // Update expected balance
    if (transaction.type === 'purchase' || transaction.type === 'transfer') {
      expectedBalance += transaction.quantity;
    } else {
      expectedBalance -= transaction.quantity;
    }

    // Check closing balance
    if (Math.abs(transaction.closingBalance - expectedBalance) > 0.01) {
      discrepancies.push({
        transactionId: transaction.transactionId,
        issue: `Closing balance mismatch. Expected: ${expectedBalance}L, Found: ${transaction.closingBalance}L`,
        suggestedFix: 'Recalculate transaction balances',
      });
    }

    // Check for logical issues
    if (
      transaction.type === 'dispatch' &&
      transaction.quantity > transaction.openingBalance
    ) {
      discrepancies.push({
        transactionId: transaction.transactionId,
        issue: 'Dispatch quantity exceeds available fuel',
        suggestedFix:
          'Verify transaction quantity or check for missing purchase transactions',
      });
    }

    // Check date sequence
    if (
      previousTransaction &&
      transaction.date.seconds < previousTransaction.date.seconds
    ) {
      discrepancies.push({
        transactionId: transaction.transactionId,
        issue: 'Transaction date is earlier than previous transaction',
        suggestedFix: 'Verify transaction dates and reorder if necessary',
      });
    }

    previousTransaction = transaction;
  });

  const actualBalance = currentUnit.currentBalance;
  const difference = Math.abs(expectedBalance - actualBalance);

  return {
    isReconciled: discrepancies.length === 0 && difference < 0.01,
    discrepancies,
    summary: {
      expectedBalance,
      actualBalance,
      difference,
    },
  };
};