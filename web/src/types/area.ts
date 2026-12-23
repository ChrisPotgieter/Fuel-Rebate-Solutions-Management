import { Timestamp } from 'firebase/firestore';

/**
 * Normalized Area interface for the areas collection
 * Replaces the embedded areas structure in company profiles
 */
export interface NormalizedArea {
  nameLower: string;
  size: number;
  unit: string;
  usage?: number;
  /** Unique document ID */
  id: string;

  /** Company this area belongs to */
  companyId: string;

  /** Area name (e.g., "North Field", "South Block") */
  name: string;

  /** Whether the area is active or archived */
  isActive: boolean;

  /** When the area record was created */
  createdAt: Timestamp;

  /** When the area record was last updated */
  updatedAt?: Timestamp;
}

/**
 * Input type for creating a new area (excludes auto-generated fields)
 */
export type CreateAreaInput = Omit<
  NormalizedArea,
  'id' | 'createdAt' | 'updatedAt'
>;

/**
 * Input type for updating an existing area (all fields optional except id)
 */
export type UpdateAreaInput = Partial<
  Omit<NormalizedArea, 'id' | 'companyId' | 'createdAt'>
> & {
  id: string;
};

/**
 * Legacy Area interface from company profile (for migration purposes)
 * @deprecated Use NormalizedArea instead
 */
export interface LegacyArea {
  name: string;
  value: number;
  isActive: boolean;
}
