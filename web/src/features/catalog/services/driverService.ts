import {
  collection,
  doc,
  getDocs,
  getDoc,
  addDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  orderBy,
  limit as firestoreLimit,
  onSnapshot,
  Timestamp,
  runTransaction as _runTransaction,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from '@/config/firebase';
import { checkPermission } from '@/services/permissionsService';
import type { 
  NormalizedDriver, 
  CreateDriverInput, 
  UpdateDriverInput,
  LicenseType
} from '@/types/driver';

/**
 * Service for managing normalized drivers in the drivers collection
 * This replaces the embedded drivers in company profiles
 */
export class DriverService {
  private static instance: DriverService;

  static getInstance(): DriverService {
    if (!DriverService.instance) {
      DriverService.instance = new DriverService();
    }
    return DriverService.instance;
  }

  /**
   * Get all drivers for a company
   */
  async getDriversByCompany(
    companyId: string,
    activeOnly: boolean = true
  ): Promise<NormalizedDriver[]> {
    try {
      const constraints = [
        where('companyId', '==', companyId),
        orderBy('name', 'asc')
      ];

      if (activeOnly) {
        constraints.push(where('isActive', '==', true));
      }

      const q = query(collection(db, 'drivers'), ...constraints);
      const snapshot = await getDocs(q);

      return snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      } as NormalizedDriver));
    } catch (error) {
      console.error('Error fetching drivers:', error);
      throw new Error('Failed to fetch drivers');
    }
  }

  /**
   * Get a single driver by ID
   */
  async getDriverById(driverId: string): Promise<NormalizedDriver | null> {
    try {
      const driverDoc = await getDoc(doc(db, 'drivers', driverId));
      
      if (!driverDoc.exists()) {
        return null;
      }

      return {
        id: driverDoc.id,
        ...driverDoc.data()
      } as NormalizedDriver;
    } catch (error) {
      console.error('Error fetching driver:', error);
      throw new Error('Failed to fetch driver');
    }
  }

  /**
   * Add a new driver
   */
  async addDriver(
    driverData: CreateDriverInput,
    userId: string
  ): Promise<string> {
    // Check permissions
    const permissionCheck = await checkPermission(
      userId,
      driverData.companyId,
      'canEditOperationalData'
    );
    
    if (!permissionCheck.hasPermission) {
      throw new Error('Permission denied: Cannot create drivers');
    }

    // Create the driver document
    const newDriver: Omit<NormalizedDriver, 'id'> = {
      ...driverData,
      name: driverData.name.trim(),
      isActive: driverData.isActive ?? true,
      createdAt: Timestamp.now(),
      updatedAt: Timestamp.now(),
    };

    const docRef = await addDoc(collection(db, 'drivers'), newDriver);
    
    // Update the document with userId set to the document ID
    await updateDoc(doc(db, 'drivers', docRef.id), {
      userId: docRef.id,
    });
    
    return docRef.id;
  }

  /**
   * Update an existing driver
   */
  async updateDriver(
    driverId: string,
    updates: Partial<UpdateDriverInput>,
    userId: string
  ): Promise<void> {
    // Get current driver to check company ID for permissions
    const currentDriver = await this.getDriverById(driverId);
    if (!currentDriver) {
      throw new Error('Driver not found');
    }

    // Check permissions
    const permissionCheck = await checkPermission(
      userId,
      currentDriver.companyId,
      'canEditOperationalData'
    );
    
    if (!permissionCheck.hasPermission) {
      throw new Error('Permission denied: Cannot update drivers');
    }

    const updateData: any = {
      ...updates,
      updatedAt: Timestamp.now(),
    };

    if (updates.name) {
      updateData.name = updates.name.trim();
    }

    await updateDoc(doc(db, 'drivers', driverId), updateData);
  }

  /**
   * Archive a driver (soft delete)
   */
  async archiveDriver(
    driverId: string,
    archive: boolean,
    userId: string
  ): Promise<void> {
    // Get current driver to check company ID for permissions
    const currentDriver = await this.getDriverById(driverId);
    if (!currentDriver) {
      throw new Error('Driver not found');
    }

    // Check permissions
    const permissionCheck = await checkPermission(
      userId,
      currentDriver.companyId,
      'canEditOperationalData'
    );
    
    if (!permissionCheck.hasPermission) {
      throw new Error('Permission denied: Cannot archive/restore drivers');
    }

    await updateDoc(doc(db, 'drivers', driverId), {
      isActive: !archive,
      updatedAt: Timestamp.now(),
    });
  }

  /**
   * Delete a driver permanently (only if no transaction history)
   */
  async deleteDriver(
    driverId: string,
    userId: string
  ): Promise<void> {
    // Get current driver to check company ID for permissions
    const currentDriver = await this.getDriverById(driverId);
    if (!currentDriver) {
      throw new Error('Driver not found');
    }

    // Check permissions
    const permissionCheck = await checkPermission(
      userId,
      currentDriver.companyId,
      'canEditOperationalData'
    );
    
    if (!permissionCheck.hasPermission) {
      throw new Error('Permission denied: Cannot delete drivers');
    }

    // Check if driver has transaction history
    const hasTransactions = await this.checkDriverTransactions(
      currentDriver.companyId,
      driverId
    );

    if (hasTransactions) {
      throw new Error(
        'Cannot delete driver with transaction history. Archive instead.'
      );
    }

    await deleteDoc(doc(db, 'drivers', driverId));
  }

  /**
   * Subscribe to real-time driver updates
   */
  subscribeToDrivers(
    companyId: string,
    activeOnly: boolean = true,
    callback: (drivers: NormalizedDriver[]) => void
  ): Unsubscribe {
    const constraints = [
      where('companyId', '==', companyId),
      orderBy('name', 'asc')
    ];

    if (activeOnly) {
      constraints.push(where('isActive', '==', true));
    }

    const q = query(collection(db, 'drivers'), ...constraints);

    return onSnapshot(q, (snapshot) => {
      const drivers = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      } as NormalizedDriver));
      
      callback(drivers);
    });
  }

  /**
   * Search drivers by name
   */
  async searchDrivers(
    companyId: string,
    searchTerm: string,
    activeOnly: boolean = true
  ): Promise<NormalizedDriver[]> {
    const allDrivers = await this.getDriversByCompany(companyId, activeOnly);
    
    if (!searchTerm.trim()) {
      return allDrivers;
    }

    const term = searchTerm.toLowerCase();
    return allDrivers.filter(driver =>
      driver.name.toLowerCase().includes(term) ||
      driver.licenseNumber?.toLowerCase().includes(term) ||
      driver.phoneNumber?.includes(term) ||
      driver.email?.toLowerCase().includes(term)
    );
  }

  /**
   * Get drivers by license type
   */
  async getDriversByLicenseType(
    companyId: string,
    licenseType: LicenseType,
    activeOnly: boolean = true
  ): Promise<NormalizedDriver[]> {
    try {
      const constraints = [
        where('companyId', '==', companyId),
        where('licenseType', '==', licenseType),
        orderBy('name', 'asc')
      ];

      if (activeOnly) {
        constraints.push(where('isActive', '==', true));
      }

      const q = query(collection(db, 'drivers'), ...constraints);
      const snapshot = await getDocs(q);

      return snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      } as NormalizedDriver));
    } catch (error) {
      console.error('Error fetching drivers by license type:', error);
      throw new Error('Failed to fetch drivers by license type');
    }
  }

  /**
   * Get driver statistics
   */
  async getDriverStats(companyId: string): Promise<{
    total: number;
    active: number;
    archived: number;
    byLicenseType: { [key: string]: number };
  }> {
    const allDrivers = await this.getDriversByCompany(companyId, false);
    
    const stats = {
      total: allDrivers.length,
      active: allDrivers.filter(d => d.isActive).length,
      archived: allDrivers.filter(d => !d.isActive).length,
      byLicenseType: {} as { [key: string]: number },
    };

    // Count by license type
    allDrivers.forEach(driver => {
      if (driver.licenseType) {
        stats.byLicenseType[driver.licenseType] = (stats.byLicenseType[driver.licenseType] || 0) + 1;
      }
    });

    return stats;
  }

  /**
   * Check if driver has transaction history
   */
  private async checkDriverTransactions(companyId: string, driverId: string): Promise<boolean> {
    try {
      const transactionsQuery = query(
        collection(db, 'companies', companyId, 'transactions'),
        where('driverId', '==', driverId),
        firestoreLimit(1)
      );

      const snapshot = await getDocs(transactionsQuery);
      return !snapshot.empty;
    } catch (error) {
      console.error('Error checking driver transactions:', error);
      return false;
    }
  }
}

// Export singleton instance
export const driverService = DriverService.getInstance();
