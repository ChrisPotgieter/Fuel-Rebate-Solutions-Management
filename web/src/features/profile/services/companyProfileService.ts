import { doc, getDoc, runTransaction, Timestamp } from 'firebase/firestore';
import { db } from '@/config/firebase';
import { driverService } from '@/features/catalog/services/driverService';
import { unitService } from '@/features/catalog/services/unitService';
import { vehicleService } from '@/features/catalog/services/vehicleService';
import { areaService } from '@/features/catalog/services/areaService';
import { checkPermission, logPermissionAction } from '@/services/permissionsService';
import type { CompanyProfile, Company } from '@/types/company';
import type { MyProfileFormData } from '@/features/profile/components/formSchema';

// Company profile service for managing company profile data
export class CompanyProfileService {
  // Get complete company data from normalized collections
  static async getCompanyData(companyId: string): Promise<Company | null> {
    try {
      const companyDoc = await getDoc(doc(db, 'companies', companyId));

      if (!companyDoc.exists()) {
        return null;
      }

      const companyData = companyDoc.data() as Company;

      // Fetch data from normalized collections
      const [drivers, units, vehicles, areas] = await Promise.all([
        driverService.getDriversByCompany(companyId, false), // Include inactive
        unitService.getUnitsByCompany(companyId, false), // Include inactive
        vehicleService.getVehiclesByCompany(companyId, false), // Include inactive
        areaService.getAreasByCompany(companyId, false), // Include inactive
      ]);

      // Convert normalized data back to legacy format for backward compatibility
      const legacyDrivers = drivers.map((driver) => driver.name);
      const normalizeAreaUnit = (raw: unknown): string => {
        if (typeof raw !== 'string') return '';
        const unit = raw.trim();
        if (!unit) return '';
        // Backwards compatibility: previously stored as L/Ha, L/Hr, L/Km
        const lowered = unit.toLowerCase();
        if (lowered === 'l/ha') return 'Ha';
        if (lowered === 'l/hr') return 'Hr';
        if (lowered === 'l/km') return 'Km';
        return unit;
      };
      const legacyAreas = areas.map((area) => ({
        id: area.id,
        value: area.name,
        size: area.size ?? 0,
        unit: normalizeAreaUnit(area.unit),
        is_active: area.isActive !== false,
      }));
      const legacyStorageUnits = units
        .filter((unit) => unit.type === 'storage')
        .map((unit) => ({
          id: unit.id,
          storageUnit: unit.name,
          openingBalance: unit.openingBalance,
          tankSize: unit.tankSize,
          currentPrice: unit.currentPrice,
          isActive: unit.isActive,
        }));

      const legacyTransferUnits = units
        .filter((unit) => unit.type === 'transfer')
        .map((unit) => ({
          id: unit.id,
          transferUnit: unit.name,
          openingBalance: unit.openingBalance,
          tankSize: unit.tankSize,
          currentPrice: unit.currentPrice,
          isActive: unit.isActive,
        }));

      const legacyVehicles = vehicles.map((vehicle) => ({
        id: vehicle.id, // Include document ID
        vehicleNumber: vehicle.vehicleNumber,
        vehicleType: vehicle.vehicleType,
        kmReading: vehicle.currentKmReading,
        isActive: vehicle.isActive,
      }));

      // Merge normalized data with existing company profile
      const enhancedCompanyProfile: CompanyProfile = {
        ...companyData.companyProfile,
        drivers: legacyDrivers,
        areas: legacyAreas,
        storageUnits: legacyStorageUnits,
        transferUnits: legacyTransferUnits,
        vehicles: legacyVehicles,
      };
      console.log(legacyAreas);
      console.log(companyData);
      return {
        ...companyData,
        companyId: companyDoc.id,
        companyProfile: enhancedCompanyProfile,
      } as Company;
    } catch (error) {
      console.error('Error fetching company data:', error);
      throw error;
    }
  }

  // Get profile completion percentage based on normalized collections
  static getProfileCompletionPercentage(companyData: Company | null): number {
    try {
      if (!companyData) {
        return 0;
      }

      let completedSections = 0;
      const totalSections = 7;

      // Basic company info
      if (
        companyData.companyName &&
        companyData.contactPerson &&
        companyData.industry
      ) {
        completedSections++;
      }

      // Areas
      if (
        companyData.companyProfile?.areas &&
        companyData.companyProfile.areas.length > 0 &&
        companyData.companyProfile.areas.some((area) => {
          const areaName =
            typeof area === 'string'
              ? area
              : ((area as any)?.value ?? (area as any)?.name);
          return areaName && areaName.trim() !== '';
        })
      ) {
        completedSections++;
      }

      // Storage units
      if (
        companyData.companyProfile?.storageUnits &&
        companyData.companyProfile.storageUnits.length > 0
      ) {
        completedSections++;
      }

      // Transfer units
      if (
        companyData.companyProfile?.transferUnits &&
        companyData.companyProfile.transferUnits.length > 0
      ) {
        completedSections++;
      }

      // Vehicles
      if (
        companyData.companyProfile?.vehicles &&
        companyData.companyProfile.vehicles.length > 0
      ) {
        completedSections++;
      }

      // Drivers
      if (
        companyData.companyProfile?.drivers &&
        companyData.companyProfile.drivers.length > 0 &&
        companyData.companyProfile.drivers.some((driver) => {
          const driverName =
            typeof driver === 'string' ? driver : (driver as any)?.name;
          return driverName && driverName.trim() !== '';
        })
      ) {
        completedSections++;
      }

      // Work descriptions or product types
      const hasAnyNonEmptyId = (arr: any[] | undefined) => {
        if (!Array.isArray(arr) || arr.length === 0) return false;
        return arr.some((item) => {
          if (typeof item === 'string') return item.trim() !== '';
          const id = (item as any)?.id;
          if (typeof id === 'string') return id.trim() !== '';
          // legacy
          const name = (item as any)?.name;
          if (typeof name === 'string') return name.trim() !== '';
          const value = (item as any)?.value;
          if (typeof value === 'string') return value.trim() !== '';
          return false;
        });
      };

      if (
        hasAnyNonEmptyId(companyData.companyProfile?.workDescriptions as any) ||
        hasAnyNonEmptyId(companyData.companyProfile?.productTypes as any)
      ) {
        completedSections++;
      }

      return Math.round((completedSections / totalSections) * 100);
    } catch (error) {
      console.error('Error calculating profile completion:', error);
      return 0;
    }
  }

  // Convert company data to form data format (replacement for removed function)
  static companyDataToFormData(companyData: Company): any {
    const profile = companyData.companyProfile;

    const normalizeAreaUnit = (raw: unknown): string => {
      if (typeof raw !== 'string') return '';
      const unit = raw.trim();
      if (!unit) return '';
      const lowered = unit.toLowerCase();
      if (lowered === 'l/ha') return 'Ha';
      if (lowered === 'l/hr') return 'Hr';
      if (lowered === 'l/km') return 'Km';
      return unit;
    };

    const extractIdItems = (raw: any): Array<{ id: string }> => {
      if (!Array.isArray(raw)) return [];
      return raw
        .map((item) => {
          if (typeof item === 'string') return { id: item };
          const id = (item as any)?.id;
          if (typeof id === 'string') return { id };
          const value = (item as any)?.value;
          if (typeof value === 'string') return { id: value };
          return { id: '' };
        })
        .filter((x) => typeof x.id === 'string');
    };

    return {
      companyName: companyData.companyName || '',
      contactPerson: companyData.contactPerson || '',
      email: '', // This should come from user auth context
      industry: companyData.industry || '',
      vatNumber: companyData.vatNo || '',
      contactNumber: companyData.contactNumber || '',
      resetpassword: '', // Always empty for security
      fuelType: profile?.fuelType
        ? ((profile.fuelType.charAt(0).toUpperCase() +
            profile.fuelType.slice(1)) as 'Petrol' | 'Diesel')
        : 'Petrol',
      fromDate: profile?.startingDate
        ? profile.startingDate.toDate()
        : companyData.createdAt
          ? companyData.createdAt.toDate()
          : new Date(),

      areas: (() => {
        const mapped =
          profile?.areas
            ?.map((area) => {
              if (typeof area === 'string') {
                // fallback if old data is string only
                return {
                  value: area,
                  size: 0,
                  unit: '',
                  is_active: true,
                };
              } else {
                return {
                  value: area.value || '',
                  size: area.size ?? 0,
                  unit: normalizeAreaUnit(area.unit),
                  is_active:
                    area.is_active !== undefined ? area.is_active : true,
                };
              }
            })
            .filter((area) => area.value.trim() !== '') || [];
        return mapped.length > 0 ? mapped : [];
      })(),

      users: (() => {
        const mapped =
          profile?.drivers
            ?.map((driver) => ({
              value:
                typeof driver === 'string'
                  ? driver
                  : (driver as any)?.name || '',
              is_active: true,
            }))
            .filter((user) => user.value.trim() !== '') || [];
        return mapped.length > 0 ? mapped : [];
      })(),

      workDescriptions: (() => {
        const mapped = extractIdItems((profile as any)?.workDescriptions);
        return mapped.length > 0 ? mapped : [];
      })(),

      productTypes: (() => {
        const mapped = extractIdItems((profile as any)?.productTypes);
        return mapped.length > 0 ? mapped : [];
      })(),

      storageUnits: (() => {
        const mapped =
          profile?.storageUnits?.map((unit) => {
            const result = {
              id: (unit as any).id, // Include document ID for existing storage units
              storageUnit: (unit as any).storageUnit || '',
              openingBalance: (unit as any).openingBalance || 0,
              tankSize: (unit as any).tankSize || 0,
              currentPrice: (unit as any).currentPrice || 0,
              is_active:
                (unit as any).is_active !== undefined
                  ? (unit as any).is_active
                  : true,
            };
            return result;
          }) || [];
        return mapped.length > 0 ? mapped : [];
      })(),

      transferUnits: (() => {
        const mapped =
          profile?.transferUnits?.map((unit) => {
            const result = {
              id: (unit as any).id, // Include document ID for existing transfer units
              transferUnit: (unit as any).transferUnit || '',
              openingBalance: (unit as any).openingBalance || 0,
              tankSize: (unit as any).tankSize || 0,
              currentPrice: (unit as any).currentPrice || 0,
              is_active:
                (unit as any).is_active !== undefined
                  ? (unit as any).is_active
                  : true,
            };
            return result;
          }) || [];
        return mapped.length > 0 ? mapped : [];
      })(),

      vehicles: (() => {
        const mapped =
          profile?.vehicles?.map((vehicle) => ({
            id: (vehicle as any).id, // Include document ID for existing vehicles
            vehicleNumber: (vehicle as any).vehicleNumber || '',
            vehicleType: {
              name: (vehicle as any).vehicleType || '',
              value: 0,
            },
            kmReading: (vehicle as any).kmReading || 0,
            is_active: (vehicle as any).is_active || true,
          })) || [];

        return mapped.length > 0 ? mapped : [];
      })(),

      accountants: (() => {
        const mapped =
          profile?.accountants?.map((accountant) => ({
            accountantName: (accountant as any).accountantName?.name || '',
            email: (accountant as any).email || '',
          })) || [];
        return mapped.length > 0 ? mapped : [];
      })(),
    };
  }

  // Save profile data changes to normalized collections
  static async saveProfileData(
    companyId: string,
    profileData: Partial<MyProfileFormData>,
    userId: string,
  ): Promise<void> {
    // Check permissions
    const permissionCheck = await checkPermission(
      userId,
      companyId,
      'canManageCompanySettings',
    );

    if (!permissionCheck.hasPermission) {
      throw new Error(
        permissionCheck.reason ||
          'You do not have permission to update company settings',
      );
    }

    try {
      // Update basic company info in transaction
      await runTransaction(db, async (transaction) => {
        const companyRef = doc(db, 'companies', companyId);
        const companyDoc = await transaction.get(companyRef);

        if (!companyDoc.exists()) {
          throw new Error('Company not found');
        }

        const existingData = companyDoc.data() as Company;

        // Update company basic info
        const updatedCompany: Partial<Company> = {
          ...existingData,
          companyName: profileData.companyName || existingData.companyName,
          contactPerson:
            profileData.contactPerson || existingData.contactPerson,
          industry: profileData.industry || existingData.industry,
          vatNo: profileData.vatNumber || existingData.vatNo,
          contactNumber:
            profileData.contactNumber || existingData.contactNumber,
          updatedAt: Timestamp.now(),
        };

        // Update company profile data (fuelType, startingDate, and reason IDs)
        if (
          profileData.fuelType ||
          profileData.fromDate !== undefined ||
          profileData.productTypes !== undefined ||
          profileData.workDescriptions !== undefined
        ) {
          const productTypeIds =
            profileData.productTypes !== undefined
              ? (profileData.productTypes as any[])
                  .map((x) => (typeof x?.id === 'string' ? x.id : ''))
                  .filter((id) => typeof id === 'string' && id.trim() !== '')
              : undefined;

          const workDescriptionIds =
            profileData.workDescriptions !== undefined
              ? (profileData.workDescriptions as any[])
                  .map((x) => (typeof x?.id === 'string' ? x.id : ''))
                  .filter((id) => typeof id === 'string' && id.trim() !== '')
              : undefined;

          const updatedProfile = {
            ...existingData.companyProfile,
            ...(profileData.fuelType && {
              fuelType: profileData.fuelType.toLowerCase() as
                | 'diesel'
                | 'petrol',
            }),
            ...(profileData.fromDate !== undefined &&
              profileData.fromDate && {
                startingDate: Timestamp.fromDate(profileData.fromDate),
              }),
            ...(profileData.productTypes !== undefined && {
              productTypes: productTypeIds,
            }),
            ...(profileData.workDescriptions !== undefined && {
              workDescriptions: workDescriptionIds,
            }),
          };

          updatedCompany.companyProfile = updatedProfile;
        }
        transaction.update(companyRef, updatedCompany);
      });

      // Sync data to normalized collections
      await Promise.all([
        this.syncDrivers(companyId, profileData.users, userId),
        this.syncAreas(companyId, profileData.areas, userId),
        this.syncStorageUnits(companyId, profileData.storageUnits, userId),
        this.syncTransferUnits(companyId, profileData.transferUnits, userId),
        this.syncVehicles(companyId, profileData.vehicles, userId),
      ]);

      // Log the permission action
      await logPermissionAction(
        userId,
        companyId,
        'UPDATE_COMPANY_PROFILE',
        'company_profile',
        companyId,
        true,
        { message: 'Company profile updated successfully' },
      );
    } catch (error) {
      console.error('Error saving profile data:', error);
      throw error;
    }
  }

  // Sync drivers to normalized collection
  private static async syncDrivers(
    companyId: string,
    drivers: Array<{ value: string; is_active?: boolean }> | undefined,
    userId: string,
  ): Promise<void> {
    if (!drivers || drivers.length === 0) return;

    try {
      const existingDrivers = await driverService.getDriversByCompany(
        companyId,
        false,
      );
      const activeDrivers = drivers.filter(
        (d) => d.is_active !== false && d.value?.trim(),
      );

      // Process drivers: add new, update existing, deactivate removed
      let addedCount = 0;
      let updatedCount = 0;
      let deactivatedCount = 0;

      // Create maps for efficient lookups
      const existingDriversMap = new Map(
        existingDrivers.map((d) => [d.name.toLowerCase(), d]),
      );
      const activeDriversMap = new Map(
        activeDrivers.map((d) => [d.value.toLowerCase(), d]),
      );

      // Add new drivers and update existing ones
      for (const driver of activeDrivers) {
        const trimmedValue = driver.value.trim();
        if (!trimmedValue) continue;

        const lowerName = trimmedValue.toLowerCase();
        const existingDriver = existingDriversMap.get(lowerName);

        if (!existingDriver) {
          // Add new driver
          await driverService.addDriver(
            {
              companyId,
              name: trimmedValue,
              isActive: true,
            },
            userId,
          );
          addedCount++;
        } else if (existingDriver.name !== trimmedValue) {
          // Update driver name (case change or minor edit)
          await driverService.updateDriver(
            existingDriver.id,
            {
              name: trimmedValue,
              isActive: true,
            },
            userId,
          );
          updatedCount++;
        } else if (!existingDriver.isActive) {
          // Reactivate existing driver
          await driverService.updateDriver(
            existingDriver.id,
            {
              isActive: true,
            },
            userId,
          );
          updatedCount++;
        }
      }

      // Deactivate removed drivers
      for (const existingDriver of existingDrivers) {
        if (
          !activeDriversMap.has(existingDriver.name.toLowerCase()) &&
          existingDriver.isActive
        ) {
          await driverService.updateDriver(
            existingDriver.id,
            {
              isActive: false,
            },
            userId,
          );
          deactivatedCount++;
        }
      }
    } catch (error) {
      console.error('Error syncing drivers:', error);
    }
  }

  // Sync areas to normalized collection
  private static async syncAreas(
    companyId: string,
    areas:
      | Array<{
          id?: string;
          value: string;
          size?: number;
          unit?: string;
          is_active?: boolean;
        }>
      | undefined,
    userId: string,
  ): Promise<void> {
    const incomingAreas = areas ?? [];

    try {
      const existingAreas = await areaService.getAreasByCompany(
        companyId,
        false,
      );

      const existingById = new Map(existingAreas.map((a) => [a.id, a]));
      const existingByName = new Map(
        existingAreas.map((a) => [a.nameLower ?? a.name.toLowerCase(), a]),
      );

      const incomingIds = new Set<string>();

      for (const area of incomingAreas) {
        const name = area.value?.trim();
        if (!name) continue;

        const key = name.toLowerCase();
        const existing =
          (area.id && existingById.get(area.id)) || existingByName.get(key);

        if (existing) {
          incomingIds.add(existing.id);

          await areaService.updateArea(
            existing.id,
            {
              name,
              size: area.size ?? existing.size,
              unit: area.unit ?? existing.unit,
              isActive: area.is_active !== false,
            },
            userId,
          );
        } else {
          const created = await areaService.addArea(
            {
              companyId,
              name,
              nameLower: name.toLowerCase(),
              size: area.size ?? 0,
              unit: area.unit ?? '',
              isActive: area.is_active !== false,
            },
            userId,
          );

          incomingIds.add(created.id);
        }
      }

      // Deactivate only active areas missing from input
      for (const existing of existingAreas) {
        if (!existing.isActive) continue;
        if (!incomingIds.has(existing.id)) {
          await areaService.updateArea(
            existing.id,
            {
              isActive: false,
            },
            userId,
          );
        }
      }
    } catch (error) {
      console.error('Error syncing areas:', error);
    }
  }

  // Sync storage units to normalized collection
  private static async syncStorageUnits(
    companyId: string,
    storageUnits:
      | Array<{
          id?: string;
          storageUnit?: string;
          openingBalance?: number;
          currentPrice?: number;
          tankSize?: number;
        }>
      | undefined,
    userId: string,
  ): Promise<void> {
    if (!storageUnits || storageUnits.length === 0) return;

    try {
      const existingUnits = await unitService.getUnitsByCompany(
        companyId,
        false,
      );
      const existingStorageUnits = existingUnits.filter(
        (u) => u.type === 'storage',
      );
      const activeStorageUnits = storageUnits.filter((u) =>
        u.storageUnit?.trim(),
      );

      // Process storage units: add new, update existing, deactivate removed
      let addedCount = 0;
      let updatedCount = 0;
      let deactivatedCount = 0;

      // Create maps for efficient lookups using document ID as primary key
      const existingStorageUnitsMap = new Map(
        existingStorageUnits.map((u) => [u.id, u]),
      );

      // Add new storage units and update existing ones
      for (const unit of activeStorageUnits) {
        const trimmedName = unit.storageUnit!.trim();
        if (!trimmedName) continue;

        if (unit.id) {
          // Existing storage unit - update it
          const existingUnit = existingStorageUnitsMap.get(unit.id);
          if (existingUnit) {
  const needsUpdate =
    existingUnit.name !== trimmedName ||
    existingUnit.openingBalance !== (unit.openingBalance || 0) ||
    existingUnit.currentPrice !== (unit.currentPrice || 0) ||
    existingUnit.tankSize !== (unit.tankSize || 0) ||
    !existingUnit.isActive;

  if (needsUpdate) {
    const openingBalanceChanged =
      existingUnit.openingBalance !== (unit.openingBalance || 0);

    await unitService.updateUnit(
      existingUnit.id,
      {
        name: trimmedName,
        openingBalance: unit.openingBalance || 0,
        tankSize: unit.tankSize || 0,
        // Only reset currentBalance if opening balance changed
        // recalcUnitTransactions will recompute it correctly
        ...(openingBalanceChanged && {
          currentBalance: unit.openingBalance || 0,
        }),
        currentPrice: unit.currentPrice || 0,
        isActive: true,
      },
      userId,
    );

        if (existingUnit.name !== trimmedName) {
      await CompanyProfileService.syncUnitNameInTransactions(
        companyId,
        existingUnit.id,
        trimmedName,
      );
    }
    updatedCount++;
  }
}
        } else {
          // New storage unit - add it
          await unitService.addUnit(
            {
              companyId,
              name: trimmedName,
              type: 'storage',
              openingBalance: unit.openingBalance || 0,
              tankSize: unit.tankSize || 0,
              currentBalance: unit.openingBalance || 0,
              currentPrice: unit.currentPrice || 0,
              isActive: true,
            },
            userId,
          );
          addedCount++;
        }
      }

      // Deactivate removed storage units
      const activeStorageUnitIds = new Set(
        activeStorageUnits.map((u) => u.id).filter(Boolean),
      );

      for (const existingUnit of existingStorageUnits) {
        if (
          !activeStorageUnitIds.has(existingUnit.id) &&
          existingUnit.isActive
        ) {
          await unitService.updateUnit(
            existingUnit.id,
            {
              isActive: false,
            },
            userId,
          );
          deactivatedCount++;
        }
      }
    } catch (error) {
      console.error('Error syncing storage units:', error);
    }
  }

  // Sync transfer units to normalized collection
  private static async syncTransferUnits(
    companyId: string,
    transferUnits:
      | Array<{
          id?: string;
          transferUnit?: string;
          openingBalance?: number;
          currentPrice?: number;
          tankSize?: number;
        }>
      | undefined,
    userId: string,
  ): Promise<void> {
    if (!transferUnits || transferUnits.length === 0) return;

    try {
      const existingUnits = await unitService.getUnitsByCompany(
        companyId,
        false,
      );
      const existingTransferUnits = existingUnits.filter(
        (u) => u.type === 'transfer',
      );
      const activeTransferUnits = transferUnits.filter((u) =>
        u.transferUnit?.trim(),
      );

      // Process transfer units: add new, update existing, deactivate removed
      let addedCount = 0;
      let updatedCount = 0;
      let deactivatedCount = 0;

      // Create maps for efficient lookups using document ID as primary key
      const existingTransferUnitsMap = new Map(
        existingTransferUnits.map((u) => [u.id, u]),
      );

      // Add new transfer units and update existing ones
      for (const unit of activeTransferUnits) {
        const trimmedName = unit.transferUnit!.trim();
        if (!trimmedName) continue;

        if (unit.id) {
          // Existing transfer unit - update it
          const existingUnit = existingTransferUnitsMap.get(unit.id);
          if (existingUnit) {
            // Check if any unit data needs updating
            const needsUpdate =
              existingUnit.name !== trimmedName ||
              existingUnit.openingBalance !== (unit.openingBalance || 0) ||
              existingUnit.currentPrice !== (unit.currentPrice || 0) ||
              existingUnit.tankSize !== (unit.tankSize || 0) ||
              !existingUnit.isActive;

            if (needsUpdate) {
              const openingBalanceChanged =
  existingUnit.openingBalance !== (unit.openingBalance || 0);

await unitService.updateUnit(
  existingUnit.id,
  {
    name: trimmedName,
    openingBalance: unit.openingBalance || 0,
    tankSize: unit.tankSize || 0,
    ...(openingBalanceChanged && {
      currentBalance: unit.openingBalance || 0,
    }),
    currentPrice: unit.currentPrice || 0,
    isActive: true,
  },
  userId,
);

                if (existingUnit.name !== trimmedName) {
    await CompanyProfileService.syncUnitNameInTransactions(
      companyId,
      existingUnit.id,
      trimmedName,
    );
  }
              updatedCount++;
            }
          }
        } else {
          // New transfer unit - add it
          await unitService.addUnit(
            {
              companyId,
              name: trimmedName,
              type: 'transfer',
              openingBalance: unit.openingBalance || 0,
              tankSize: unit.tankSize || 0,
              currentBalance: unit.openingBalance || 0,
              currentPrice: unit.currentPrice || 0,
              isActive: true,
            },
            userId,
          );
          addedCount++;
        }
      }

      // Deactivate removed transfer units
      const activeTransferUnitIds = new Set(
        activeTransferUnits.map((u) => u.id).filter(Boolean),
      );

      for (const existingUnit of existingTransferUnits) {
        if (
          !activeTransferUnitIds.has(existingUnit.id) &&
          existingUnit.isActive
        ) {
          await unitService.updateUnit(
            existingUnit.id,
            {
              isActive: false,
            },
            userId,
          );
          deactivatedCount++;
        }
      }
    } catch (error) {
      console.error('Error syncing transfer units:', error);
    }
  }

  // Sync vehicles to normalized collection
  private static async syncVehicles(
    companyId: string,
    vehicles:
      | Array<{
          id?: string;
          vehicleNumber?: string;
          vehicleType?: { name: string };
          kmReading?: number;
        }>
      | undefined,
    userId: string,
  ): Promise<void> {
    if (!vehicles || vehicles.length === 0) return;

    try {
      const existingVehicles =
        await vehicleService.getVehiclesByCompany(companyId, false);
      const activeVehicles = vehicles.filter((v) => v.vehicleNumber?.trim());

      // Process vehicles: add new, update existing, deactivate removed
      let addedCount = 0;
      let updatedCount = 0;
      let deactivatedCount = 0;

      // Create maps for efficient lookups using document ID as primary key
      const existingVehiclesMap = new Map(
        existingVehicles.map((v) => [v.id, v]),
      );

      // Add new vehicles and update existing ones
      for (const vehicle of activeVehicles) {
        const trimmedNumber = vehicle.vehicleNumber!.trim();
        if (!trimmedNumber) continue;

        if (vehicle.id) {
          // Existing vehicle - update it
          const existingVehicle = existingVehiclesMap.get(vehicle.id);
          if (existingVehicle) {
            // Check if any vehicle data needs updating
            const needsUpdate =
              existingVehicle.vehicleNumber !== trimmedNumber ||
              existingVehicle.vehicleType !==
                (vehicle.vehicleType?.name || 'Unknown') ||
              existingVehicle.currentKmReading !== (vehicle.kmReading || 0) ||
              !existingVehicle.isActive;

            if (needsUpdate) {
              await vehicleService.updateVehicle(
                existingVehicle.id,
                {
                  vehicleNumber: trimmedNumber,
                  vehicleType: vehicle.vehicleType?.name || 'Unknown',
                  currentKmReading: vehicle.kmReading || 0,
                  isActive: true,
                },
                userId,
              );
              updatedCount++;
            }
          }
        } else {
          // New vehicle - add it
          await vehicleService.addVehicle(
            {
              companyId,
              vehicleNumber: trimmedNumber,
              vehicleType: vehicle.vehicleType?.name || 'Unknown',
              currentKmReading: vehicle.kmReading || 0,
              isActive: true,
            },
            userId,
          );
          addedCount++;
        }
      }

      // Deactivate removed vehicles
      const activeVehicleIds = new Set(
        activeVehicles.map((v) => v.id).filter(Boolean),
      );

      for (const existingVehicle of existingVehicles) {
        if (
          !activeVehicleIds.has(existingVehicle.id) &&
          existingVehicle.isActive
        ) {
          await vehicleService.updateVehicle(
            existingVehicle.id,
            {
              isActive: false,
            },
            userId,
          );
          deactivatedCount++;
        }
      }
    } catch (error) {
      console.error('Error syncing vehicles:', error);
    }
  }

  // Add this private static method to CompanyProfileService class
private static async syncUnitNameInTransactions(
  companyId: string,
  unitId: string,
  newName: string,
): Promise<void> {
  try {
    const { getDocs, collection, query, where, writeBatch, doc } = await import('firebase/firestore');
    const { db } = await import('@/config/firebase');

    const q = query(
      collection(db, 'transactions'),
      where('companyId', '==', companyId),
      where('unitId', '==', unitId),
      where('isActive', '==', true),
    );

    const snapshot = await getDocs(q);
    if (snapshot.empty) return;

    const BATCH_SIZE = 450;
    let batch = writeBatch(db);
    let opCount = 0;

    for (const docSnap of snapshot.docs) {
      if (docSnap.data().unitName === newName) continue; // Already correct

      batch.update(doc(db, 'transactions', docSnap.id), {
        unitName: newName,
        updatedAt: new Date(),
      });
      opCount++;

      if (opCount >= BATCH_SIZE) {
        await batch.commit();
        batch = writeBatch(db);
        opCount = 0;
      }
    }

    if (opCount > 0) {
      await batch.commit();
    }
  } catch (err) {
    console.warn('[syncUnitName] Failed to update transaction unit names:', err);
  }
}
}

export default CompanyProfileService;
