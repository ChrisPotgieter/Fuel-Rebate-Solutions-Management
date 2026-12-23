import { Timestamp } from 'firebase/firestore';
import type { UnitBalance, MonthlyAggregate } from './transactions';

// Base name-value pair interface
export interface NameValue {
  name: string;
  value: number;
  isActive?: boolean;
}

export interface AreaValue {
  value: string;
  size: number;
  unit: string;
  usage?: number;
  is_active?: boolean;
}

// Storage unit interface for company profile (LEGACY - for migration only)
// @deprecated Use NormalizedUnit from types/unit.ts instead
export interface StorageUnit {
  storageUnit: string;
  openingBalance: number;
  tankSize: number;
  isActive?: boolean;
}

// Transfer unit interface for company profile (LEGACY - for migration only)
// @deprecated Use NormalizedUnit from types/unit.ts instead
export interface TransferUnit {
  transferUnit: string;
  openingBalance: number;
  tankSize: number;
  isActive?: boolean;
}

// Vehicle interface for company profile (LEGACY - for migration only)
// @deprecated Use NormalizedVehicle from types/vehicle.ts instead
export interface Vehicle {
  vehicleNumber: string;
  vehicleType: string;
  kmReading: number;
  isActive?: boolean;
}

// Accountant interface for company profile
export interface Accountant {
  accountantName: NameValue;
  email: string;
}

// Company profile data structure
export interface CompanyProfile {
  // Basic operational data
  areas?: any[];
  storageUnits?: StorageUnit[];
  transferUnits?: TransferUnit[];
  vehicles?: Vehicle[]; // LEGACY - will be removed after migration to normalized vehicles collection
  users?: NameValue[];
  drivers?: string[]; // LEGACY - will be removed after migration to normalized drivers collection
  workDescriptions?: string[] | Array<{ id?: string }> | NameValue[];
  productTypes?: string[] | Array<{ id?: string }> | NameValue[];
  accountants?: Accountant[];

  // Fuel management specific fields
  fuelType?: 'diesel' | 'petrol';
  startingDate?: Timestamp;

  // Profile completion tracking
  isProfileComplete?: boolean;
  lastUpdated?: Timestamp;
}

// User company membership interface
export interface UserCompany {
  companyId: string;
  companyName: string;
  role: 'owner' | 'admin' | 'member' | 'accountant';
  status: 'active' | 'inactive' | 'pending';
  joinedAt: Timestamp;
  isPrimary: boolean;
  permissions?: string[];
}

// Company member interface
export interface CompanyMember {
  userId: string;
  email: string;
  displayName: string;
  role: 'owner' | 'admin' | 'member' | 'accountant';
  status: 'active' | 'inactive' | 'pending';
  joinedAt: Timestamp;
  invitedBy?: string;
  permissions?: string[];
  lastActive?: Timestamp;
}

// Company invitation interface
export interface CompanyInvitation {
  invitationId: string;
  email: string;
  role: 'accountant' | 'member';
  status: 'pending' | 'accepted' | 'declined' | 'expired';
  invitedBy: string;
  invitedByName: string;
  createdAt: Timestamp;
  expiresAt: Timestamp;
  invitationCode: string;
  acceptedAt?: Timestamp;
}

// Main Company interface with transaction aggregation
export interface Company {
  companyId: string;
  companyName: string;
  industry: string;
  contactPerson: string;
  contactNumber: string;
  vatNo?: string;
  ownerId: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
  isActive: boolean;
  memberCount: number;

  // Extended profile data from MyProfile page
  companyProfile: CompanyProfile;

  // Transaction aggregation data for performance
  currentBalances?: {
    [unitId: string]: UnitBalance;
  };

  // Monthly aggregated data for quick reporting
  monthlyAggregates?: {
    [yearMonth: string]: MonthlyAggregate;
  };

  // Transaction summary data
  transactionSummary?: {
    totalTransactions: number;
    totalPurchases: number;
    totalDispenses: number;
    totalAmount: number;
    lastTransactionAt?: Timestamp;
    averageFuelPrice: number;
  };

  // Dashboard data for quick access
  dashboardData?: {
    totalFuelInStock: number;
    totalVehicles: number;
    totalActiveUnits: number;
    monthlyFuelUsage: number;
    estimatedMonthlyRebate: number;
    lowStockAlerts: string[]; // Unit IDs with low stock
  };

  // SARS compliance tracking
  complianceData?: {
    lastReportGenerated?: Timestamp;
    reportingPeriod?: {
      startDate: Timestamp;
      endDate: Timestamp;
    };
    isCompliant: boolean;
    pendingReports: string[]; // Report types that need generation
  };
}

// Company creation data
export interface CreateCompanyData {
  companyName: string;
  industry: string;
  contactPerson: string;
  contactNumber: string;
  vatNo?: string;
  ownerId: string;
}

// Company update data
export interface UpdateCompanyData {
  companyName?: string;
  industry?: string;
  contactPerson?: string;
  contactNumber?: string;
  vatNo?: string;
  companyProfile?: Partial<CompanyProfile>;
  updatedAt: Timestamp;
}

// Company permissions interface (aligned with Firebase Functions)
export interface CompanyPermissions {
  canViewTransactions: boolean;
  canCreateTransactions: boolean;
  canEditTransactions: boolean;
  canDeleteTransactions: boolean;
  canViewReports: boolean;
  canGenerateReports: boolean;
  canExportData: boolean;
  canManageUsers: boolean;
  canEditOperationalData: boolean;
  canManageCompanySettings: boolean;
  canViewAuditTrail: boolean;
  canManageBackups: boolean;
  canAccessAllData: boolean;
  canDeleteCompany: boolean;
  canManageInvitations: boolean;
  canManageRoles: boolean;
  canManageStorageUnits: boolean;
  canManageTransactions: boolean;
  canManageVehicles: boolean;
}

// Helper function type for getting permissions
export type GetCompanyPermissions = (userRole: string) => CompanyPermissions;

// Company statistics interface
export interface CompanyStatistics {
  totalMembers: number;
  activeMembers: number;
  pendingInvitations: number;
  totalTransactions: number;
  thisMonthTransactions: number;
  totalFuelPurchased: number;
  totalFuelDispensed: number;
  averageMonthlyUsage: number;
  topVehicleByUsage?: {
    vehicleId: string;
    registration: string;
    totalUsage: number;
  };
  topDriverByUsage?: {
    driverId: string;
    name: string;
    totalUsage: number;
  };
}

// Company search/filter interface
export interface CompanyFilter {
  industry?: string;
  isActive?: boolean;
  memberCount?: {
    min?: number;
    max?: number;
  };
  createdAfter?: Timestamp;
  createdBefore?: Timestamp;
}
