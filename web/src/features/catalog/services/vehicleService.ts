import {
  collection,
  doc,
  addDoc,
  updateDoc,
  deleteDoc,
  getDocs,
  getDoc,
  query,
  where,
  orderBy,
  limit as firestoreLimit,
  Timestamp,
  onSnapshot,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from '@/config/firebase';
import { checkPermission } from '@/services/permissionsService';
import type {
  NormalizedVehicle,
  CreateVehicleInput,
  UpdateVehicleInput,
  VehicleType,
} from '@/types/vehicle';

/**
 * Service for managing normalized vehicles in the vehicles collection
 * This replaces the embedded vehicles in company profiles
 */
export class VehicleService {
  private static instance: VehicleService;

  static getInstance(): VehicleService {
    if (!VehicleService.instance) {
      VehicleService.instance = new VehicleService();
    }
    return VehicleService.instance;
  }

  /**
   * Get all vehicles for a company
   */
  async getVehiclesByCompany(
    companyId: string,
    activeOnly: boolean = true,
  ): Promise<NormalizedVehicle[]> {
    let q = query(
      collection(db, 'vehicles'),
      where('companyId', '==', companyId),
    );

    if (activeOnly) {
      q = query(q, where('isActive', '==', true));
    }

    q = query(q, orderBy('vehicleNumber', 'asc'));

    const snapshot = await getDocs(q);
    return snapshot.docs.map(
      (doc) =>
        ({
          id: doc.id,
          ...doc.data(),
        }) as NormalizedVehicle,
    );
  }

  /**
   * Get a specific vehicle by ID
   */
  async getVehicleById(vehicleId: string): Promise<NormalizedVehicle | null> {
    const vehicleDoc = await getDoc(doc(db, 'vehicles', vehicleId));

    if (!vehicleDoc.exists()) {
      return null;
    }

    return {
      id: vehicleDoc.id,
      ...vehicleDoc.data(),
    } as NormalizedVehicle;
  }

  /**
   * Add a new vehicle
   */
  async addVehicle(
    vehicleData: CreateVehicleInput,
    userId: string,
  ): Promise<string> {
    // Check permissions
    const permissionCheck = await checkPermission(
      userId,
      vehicleData.companyId,
      'canEditOperationalData',
    );

    if (!permissionCheck.hasPermission) {
      throw new Error('Permission denied: Cannot create vehicles');
    }

    const openingKmReading =
      vehicleData.openingKmReading !== undefined
        ? vehicleData.openingKmReading
        : vehicleData.currentKmReading;

    const newVehicle: Omit<NormalizedVehicle, 'id'> = {
      ...vehicleData,
      vehicleNumber: vehicleData.vehicleNumber.toUpperCase().trim(),
      openingKmReading,
      isActive: vehicleData.isActive ?? true,
      createdAt: Timestamp.now(),
      updatedAt: Timestamp.now(),
    };

    const docRef = await addDoc(collection(db, 'vehicles'), newVehicle);
    return docRef.id;
  }

  /**
   * Update an existing vehicle
   */
  async updateVehicle(
    vehicleId: string,
    updates: Partial<UpdateVehicleInput>,
    userId: string,
  ): Promise<void> {
    // Get current vehicle to check company ID for permissions
    const currentVehicle = await this.getVehicleById(vehicleId);
    if (!currentVehicle) {
      throw new Error('Vehicle not found');
    }

    // Check permissions
    const permissionCheck = await checkPermission(
      userId,
      currentVehicle.companyId,
      'canEditOperationalData',
    );

    if (!permissionCheck.hasPermission) {
      throw new Error('Permission denied: Cannot update vehicles');
    }

    const updateData: any = {
      ...updates,
      updatedAt: Timestamp.now(),
    };

    if (updates.vehicleNumber) {
      updateData.vehicleNumber = updates.vehicleNumber.toUpperCase().trim();
    }

    await updateDoc(doc(db, 'vehicles', vehicleId), updateData);
  }

  /**
   * Archive/unarchive a vehicle (soft delete)
   */
  async archiveVehicle(
    vehicleId: string,
    isActive: boolean,
    userId: string,
  ): Promise<void> {
    const vehicle = await this.getVehicleById(vehicleId);
    if (!vehicle) {
      throw new Error('Vehicle not found');
    }

    // Check permissions
    const permissionCheck = await checkPermission(
      userId,
      vehicle.companyId,
      'canEditOperationalData',
    );

    if (!permissionCheck.hasPermission) {
      throw new Error('Permission denied: Cannot archive/unarchive vehicles');
    }

    await updateDoc(doc(db, 'vehicles', vehicleId), {
      isActive,
      updatedAt: Timestamp.now(),
    });
  }

  /**
   * Delete a vehicle permanently
   */
  async deleteVehicle(vehicleId: string, userId: string): Promise<void> {
    const vehicle = await this.getVehicleById(vehicleId);
    if (!vehicle) {
      throw new Error('Vehicle not found');
    }

    // Check permissions
    const permissionCheck = await checkPermission(
      userId,
      vehicle.companyId,
      'canEditOperationalData',
    );

    if (!permissionCheck.hasPermission) {
      throw new Error('Permission denied: Cannot delete vehicles');
    }

    // Check if vehicle has any transaction history
    const hasTransactions = await this.checkVehicleTransactions(
      vehicle.companyId,
      vehicleId,
    );
    if (hasTransactions) {
      throw new Error(
        'Cannot delete vehicle with transaction history. Archive instead.',
      );
    }

    await deleteDoc(doc(db, 'vehicles', vehicleId));
  }

  /**
   * Subscribe to real-time vehicle updates
   */
  subscribeToVehicles(
    companyId: string,
    onUpdate: (vehicles: NormalizedVehicle[]) => void,
    onError?: (error: Error) => void,
    activeOnly: boolean = true,
  ): Unsubscribe {
    let q = query(
      collection(db, 'vehicles'),
      where('companyId', '==', companyId),
    );

    if (activeOnly) {
      q = query(q, where('isActive', '==', true));
    }

    q = query(q, orderBy('vehicleNumber', 'asc'));

    return onSnapshot(
      q,
      (snapshot) => {
        const vehicles = snapshot.docs.map(
          (doc) =>
            ({
              id: doc.id,
              ...doc.data(),
            }) as NormalizedVehicle,
        );
        onUpdate(vehicles);
      },
      (error) => {
        console.error('Vehicle subscription error:', error);
        onError?.(error);
      },
    );
  }

  /**
   * Search vehicles by registration or type
   */
  async searchVehicles(
    companyId: string,
    searchTerm: string,
    activeOnly: boolean = true,
  ): Promise<NormalizedVehicle[]> {
    const vehicles = await this.getVehiclesByCompany(companyId, activeOnly);

    if (!searchTerm.trim()) {
      return vehicles;
    }

    const term = searchTerm.toLowerCase();
    return vehicles.filter(
      (vehicle) =>
        vehicle.vehicleNumber.toLowerCase().includes(term) ||
        vehicle.vehicleType.toLowerCase().includes(term),
    );
  }

  /**
   * Get vehicles by type
   */
  async getVehiclesByType(
    companyId: string,
    vehicleType: VehicleType,
    activeOnly: boolean = true,
  ): Promise<NormalizedVehicle[]> {
    let q = query(
      collection(db, 'vehicles'),
      where('companyId', '==', companyId),
      where('vehicleType', '==', vehicleType),
    );

    if (activeOnly) {
      q = query(q, where('isActive', '==', true));
    }

    q = query(q, orderBy('vehicleNumber', 'asc'));

    const snapshot = await getDocs(q);
    return snapshot.docs.map(
      (doc) =>
        ({
          id: doc.id,
          ...doc.data(),
        }) as NormalizedVehicle,
    );
  }

  /**
   * Get vehicle statistics
   */
  async getVehicleStats(companyId: string): Promise<{
    total: number;
    active: number;
    inactive: number;
    byType: Record<string, number>;
    averageKm: number;
    totalKm: number;
  }> {
    const allVehicles = await this.getVehiclesByCompany(companyId, false);

    const stats = {
      total: allVehicles.length,
      active: allVehicles.filter((v) => v.isActive).length,
      inactive: allVehicles.filter((v) => !v.isActive).length,
      byType: {} as Record<string, number>,
      averageKm: 0,
      totalKm: 0,
    };

    // Calculate KM stats
    stats.totalKm = allVehicles.reduce((sum, v) => sum + v.currentKmReading, 0);
    stats.averageKm =
      stats.total > 0 ? Math.round(stats.totalKm / stats.total) : 0;

    // Count by type
    allVehicles.forEach((vehicle) => {
      stats.byType[vehicle.vehicleType] =
        (stats.byType[vehicle.vehicleType] || 0) + 1;
    });

    return stats;
  }

  /**
   * Check if vehicle has transaction history
   */
  private async checkVehicleTransactions(
    companyId: string,
    vehicleId: string,
  ): Promise<boolean> {
    try {
      const transactionsQuery = query(
        collection(db, 'companies', companyId, 'transactions'),
        where('vehicleId', '==', vehicleId),
        firestoreLimit(1),
      );
      const snapshot = await getDocs(transactionsQuery);
      return !snapshot.empty;
    } catch (error) {
      // If transactions collection doesn't exist yet, return false
      return false;
    }
  }

  /**
   * Update vehicle KM reading (used by transaction service)
   */
  async updateVehicleKmReading(
    vehicleId: string,
    newKmReading: number,
    _userId: string,
  ): Promise<void> {
    const vehicle = await this.getVehicleById(vehicleId);
    if (!vehicle) {
      throw new Error('Vehicle not found');
    }

    await updateDoc(doc(db, 'vehicles', vehicleId), {
      currentKmReading: newKmReading,
      updatedAt: Timestamp.now(),
    });
  }
}

// Export singleton instance
export const vehicleService = VehicleService.getInstance();
