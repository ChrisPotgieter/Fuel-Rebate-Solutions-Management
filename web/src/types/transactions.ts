import { DocumentSnapshot, Timestamp } from 'firebase/firestore';

// FIFO Inventory Management
export interface FuelBatch {
  batchId: string;
  quantity: number;
  price: number;
  purchaseDate: Timestamp;
  invoiceNo?: string;
  remainingQuantity: number;
}

export interface StockLot {
  quantity: number;
  price: number;
}

// Base transaction interface
export interface Transaction {
  transactionId: string;
  companyId: string; // Add companyId for new normalized schema
  type: 'purchase' | 'dispatch' | 'transfer';
  date: Timestamp;
  time: string;

  // Unit information
  unitId: string; // Storage or Transfer unit
  unitType: 'storage' | 'transfer';
  unitName: string; // Denormalized for reporting

  // Transaction details
  quantity: number; // Litres
  price: number; // Per litre price
  amount: number; // Calculated: quantity * price
  invoiceNo?: string; // For purchases
  orderNumber?: string;

  // Vehicle/Driver (for dispatch transactions)
  vehicleId?: string;
  vehicleRegistration?: string; // Denormalized
  vehicleType?: string; // Denormalized
  driverId?: string;
  driverName?: string; // Denormalized
  kmHrReading?: number;

  // Fuel tracking
  fuelType: 'diesel' | 'petrol';
  openingBalance: number;
  closingBalance: number;

  // Business reasons (for dispatch) - updated field names for new schema
  purpose?: 'business' | 'private' | 'purchase';
  reasonArea?: string; // Updated from reason1Area
  reasonDescription?: string; // Updated from reason2WorkDescription
  reasonProduce?: string; // Updated from reason3Produce
  stockPrice: number; // Add for FIFO tracking
  reason1AreaId?: string;
  reason2WorkDescriptionId?: string;
  reason3ProduceId?: string;

  // Metadata
  createdAt: Timestamp;
  createdBy: string; // User ID
  updatedAt: Timestamp;
  updatedBy?: string;

  //status
  isActive?: boolean;

  importJobId?: string;
  importRowKey?: string;

  systemGenerated?: boolean;
  transferFromUnitId?: string;
  transferToUnitId?: string;
  linkedTransactionId?: string;
}

// Purchase transaction specific fields
export interface PurchaseTransaction extends Transaction {
  type: 'purchase';
  invoiceNo: string;
  // Vehicle/Driver fields are not applicable for purchases
  vehicleId?: never;
  vehicleRegistration?: never;
  vehicleType?: never;
  driverId?: never;
  driverName?: never;
  kmHrReading?: never;
  purpose?: never;
  reason1Area?: never;
  reason2WorkDescription?: never;
  reason3Produce?: never;
}

// Dispatch transaction specific fields
export interface DispatchTransaction extends Transaction {
  type: 'dispatch';
  vehicleId: string;
  vehicleRegistration: string;
  vehicleType: string;
  driverId: string;
  driverName: string;
  kmHrReading: number;
  purpose: 'business' | 'private';
  reason1Area: string;
  reason2WorkDescription: string;
  reason3Produce: string;
  // Invoice is not applicable for dispatch
  invoiceNo?: never;
}

export interface TransferTransaction extends Transaction {
  type: 'transfer';
}

// Storage/Transfer unit interface - updated for normalized schema
export interface StorageUnit {
  id: string; // Document ID
  companyId: string; // Company reference
  name: string; // Unit name (updated field name)
  type: 'storage' | 'transfer'; // Unit type (updated field name)
  fuelType?: 'diesel' | 'petrol';

  // Current state
  currentBalance: number;
  currentPrice?: number; // Current weighted average price (for compatibility)
  tankSize: number;

  // FIFO Inventory Management
  fuelBatches?: FuelBatch[]; // Ordered array of fuel batches (oldest first)

  // Historical tracking
  openingBalance: number; // From profile setup
  openingPrice?: number; // From profile setup
  startingDate?: Timestamp;

  // Status
  isActive: boolean;
  createdAt: Timestamp;
  updatedAt?: Timestamp;
}

// Vehicle interface for transaction tracking
export interface TransactionVehicle {
  vehicleId: string;
  registration: string;
  vehicleType: string;

  // Current state
  currentKmReading: number;

  // Historical
  openingKmReading: number;

  // Status
  isActive: boolean;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

// Driver/User interface for transactions
export interface TransactionUser {
  userId: string;
  name: string;
  isActive: boolean;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

// Balance tracking for units
export interface UnitBalance {
  unitId: string;
  unitName: string;
  unitType: 'storage' | 'transfer';
  balance: number;
  price: number;
  tankLevel?: number; // Percentage if tankSize available
  lastUpdated: Timestamp;
}

// Monthly aggregated data
export interface MonthlyAggregate {
  yearMonth: string; // Format: "2024-01"
  totalPurchases: number;
  totalDispenses: number;
  totalAmount: number;
  transactionCount: number;
  averagePrice: number;
}

// SARS Report interfaces
export interface PurchaseEntry {
  date: Timestamp;
  invoiceNo: string;
  quantity: number;
  price: number;
  amount: number;
  unitName: string;
}

export interface DispatchEntry {
  date: Timestamp;
  vehicleRegistration: string;
  vehicleType: string;
  driverName: string;
  quantity: number;
  price: number;
  amount: number;
  kmHrReading: number;
  reason1Area: string;
  reason2WorkDescription: string;
  reason3Produce: string;
  purpose: 'business' | 'private';
}

export interface SARSReport {
  reportId: string;
  reportType:
    | 'storage_unit'
    | 'transfer_unit'
    | 'rebate_estimate'
    | 'purchase_summary'
    | 'dispatch_summary';
  unitId?: string; // For unit-specific reports
  unitName?: string;
  dateRange: {
    startDate: Timestamp;
    endDate: Timestamp;
  };

  // Pre-calculated report data
  data: {
    openingBalance: number;
    purchases: PurchaseEntry[];
    dispatches: DispatchEntry[];
    closingBalance: number;
    totalFuelUsed?: number; // For rebate calculation
    estimatedRebate?: number; // 80% * totalFuelUsed * R3.66
    totalPurchaseAmount?: number;
    totalDispatchAmount?: number;
  };

  // Metadata
  generatedAt: Timestamp;
  generatedBy: string;
  status: 'draft' | 'final';
}

// Form interfaces for transaction entry
export interface TransactionFormData {
  type: 'purchase' | 'dispatch';
  date: Date;
  time: string;
  unitId: string;
  quantity: number;
  price: number; // For purchases
  invoiceNo?: string;
  orderNumber?: string;
  amount: number;
  // For dispatch transactions
  vehicleId?: string;
  driverId?: string;
  kmHrReading?: number;
  purpose?: 'business' | 'private';
  reason1Area?: string;
  reason2WorkDescription?: string;
  reason3Produce?: string;

  //status
  isActive?: boolean;

  reason1AreaId?: string;
  reason2WorkDescriptionId?: string;
  reason3ProduceId?: string;

  importJobId?: string;
  importRowKey?: string;
}

// Transaction validation result
export interface TransactionValidation {
  isValid: boolean;
  errors: string[];
  warnings: string[];
}

// Transaction calculation result
export interface TransactionCalculation {
  openingBalance: number;
  closingBalance: number;
  amount: number;
  priceUsed: number; // Actual price used from stock
  stockDepletionWarning?: boolean;
}

// Transaction filters interface for advanced filtering
export interface TransactionFilters {
  unitId?: string;
  unitType?: 'storage' | 'transfer';
  vehicleId?: string;
  driverId?: string;
  type?: 'purchase' | 'dispatch';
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
  lastDoc?: DocumentSnapshot<unknown>; // DocumentSnapshot
  searchTerm?: string;
}

// Transaction statistics interface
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
