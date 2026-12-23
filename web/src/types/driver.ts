import { Timestamp } from 'firebase/firestore';

/**
 * Normalized Driver interface for the drivers collection
 * This replaces the simple string array in company profiles
 */
export interface NormalizedDriver {
  id: string;
  userId: string;
  companyId: string;
  name: string;
  licenseNumber?: string;
  licenseType?: string;
  phoneNumber?: string;
  email?: string;
  isActive: boolean;
  createdAt: Timestamp;
  updatedAt?: Timestamp;
}

/**
 * Input interface for creating a new driver
 */
export interface CreateDriverInput {
  companyId: string;
  name: string;
  licenseNumber?: string;
  licenseType?: string;
  phoneNumber?: string;
  email?: string;
  isActive?: boolean;
}

/**
 * Input interface for updating an existing driver
 */
export interface UpdateDriverInput {
  name?: string;
  licenseNumber?: string;
  licenseType?: string;
  phoneNumber?: string;
  email?: string;
  isActive?: boolean;
}

/**
 * South African license types
 */
export const LICENSE_TYPES = [
  'Code A1', // Motorcycles up to 125cc
  'Code A', // Motorcycles over 125cc
  'Code B', // Light motor vehicles (cars, bakkies)
  'Code C1', // Heavy motor vehicles up to 16,000kg
  'Code C', // Heavy motor vehicles over 16,000kg
  'Code EC1', // Heavy motor vehicles with trailer up to 16,000kg
  'Code EC', // Heavy motor vehicles with trailer over 16,000kg
  'Code EB', // Light motor vehicle with trailer
  'PrDP', // Professional Driving Permit
] as const;

export type LicenseType = typeof LICENSE_TYPES[number];

/**
 * Legacy driver interface (simple string) - marked for migration
 * @deprecated Use NormalizedDriver instead
 */
export type LegacyDriver = string;
