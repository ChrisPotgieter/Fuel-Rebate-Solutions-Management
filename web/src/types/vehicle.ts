import { Timestamp } from 'firebase/firestore';

/**
 * Normalized Vehicle interface for the vehicles collection
 * Replaces the embedded NameValue structure in company profiles
 */
export interface NormalizedVehicle {
  /** Unique document ID */
  id: string;

  /** Company this vehicle belongs to */
  companyId: string;

  /** Vehicle registration number (e.g., "ABC123GP") */
  vehicleNumber: string;

  /** Type of vehicle (e.g., "Tractor", "Bakkie", "TLB") */
  vehicleType: string;

  /** Current kilometer reading */
  currentKmReading: number;

  /** Opening kilometer reading captured when the vehicle was created */
  openingKmReading: number;

  /** Whether the vehicle is active or archived */
  isActive: boolean;

  /** When the vehicle record was created */
  createdAt: Timestamp;

  /** When the vehicle record was last updated */
  updatedAt?: Timestamp;
}

/**
 * Input type for creating a new vehicle (excludes auto-generated fields)
 */
export type CreateVehicleInput = Omit<
  NormalizedVehicle,
  'id' | 'createdAt' | 'updatedAt' | 'openingKmReading'
> & {
  openingKmReading?: number;
};

/**
 * Input type for updating an existing vehicle (all fields optional except id)
 */
export type UpdateVehicleInput = Partial<
  Omit<NormalizedVehicle, 'id' | 'companyId' | 'createdAt'>
> & {
  id: string;
};

/**
 * Vehicle types available in the system
 */
export const VEHICLE_TYPES = [
  'Tractor',
  'Bakkie',
  'Stoper',
  'TLB',
  'Truck',
  'Genset',
  'Harvester',
  'Generator',
  'Compressor',
  'Excavator',
] as const;

export type VehicleType = (typeof VEHICLE_TYPES)[number];

/**
 * Legacy Vehicle interface from company profile (for migration purposes)
 * @deprecated Use NormalizedVehicle instead
 */
export interface LegacyVehicle {
  vehicleNumber: { name: string; value: number };
  vehicleType: { name: string; value: number };
  kmReading: { name: string; value: number };
}
