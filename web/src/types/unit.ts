import { Timestamp } from 'firebase/firestore';
import type { FuelBatch } from './transactions';

export interface NormalizedUnit {
  id: string;
  companyId: string;
  name: string;
  type: 'storage' | 'transfer';
  openingBalance: number;
  tankSize: number;
  currentBalance: number;
  isActive: boolean;
  createdAt: Timestamp;
  updatedAt?: Timestamp;
  currentPrice?: number;
  fuelBatches?: FuelBatch[]; // FIFO inventory batches
}

export interface CreateUnitData {
  companyId: string;
  name: string;
  type: 'storage' | 'transfer';
  openingBalance: number;
  tankSize: number;
  currentBalance?: number;
  currentPrice?: number;
  isActive?: boolean;
}

export interface UpdateUnitData {
  name?: string;
  openingBalance?: number;
  tankSize?: number;
  currentBalance?: number;
  currentPrice?: number;
  isActive?: boolean;
}

// Legacy types for migration
export interface LegacyStorageUnit {
  storageUnit: string;
  openingBalance: number;
  tankSize: number;
}

export interface LegacyTransferUnit {
  transferUnit: string;
  openingBalance: number;
  tankSize: number;
}
