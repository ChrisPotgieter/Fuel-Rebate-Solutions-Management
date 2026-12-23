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
  NormalizedArea,
  CreateAreaInput,
  UpdateAreaInput,
} from '@/types/area';

/**
 * Service for managing normalized areas in the areas collection
 * This replaces the embedded areas in company profiles
 */
export class AreaService {
  private static instance: AreaService;

  static getInstance(): AreaService {
    if (!AreaService.instance) {
      AreaService.instance = new AreaService();
    }
    return AreaService.instance;
  }

  /**
   * Get all areas for a company
   */
  async getAreasByCompany(
    companyId: string,
    includeInactive: boolean = false,
  ): Promise<NormalizedArea[]> {
    let q = query(collection(db, 'areas'), where('companyId', '==', companyId));

    if (!includeInactive) {
      q = query(q, where('isActive', '==', true));
    }

    // q = query(q, orderBy('name'));

    const snapshot = await getDocs(q);

    return snapshot.docs.map((doc) => {
      const data = doc.data();

      return {
        id: doc.id,
        companyId: data.companyId,
        name: (data.name ?? '').trim(),
        size: data.size ?? 0,
        unit: data.unit ?? '',
        usage: typeof data.usage === 'number' ? data.usage : undefined,
        isActive: data.isActive !== false, // default true
        createdAt: data.createdAt,
        updatedAt: data.updatedAt,
      } as NormalizedArea;
    });
  }

  /**
   * Get a specific area by ID
   */
  async getAreaById(areaId: string): Promise<NormalizedArea | null> {
    const areaDoc = await getDoc(doc(db, 'areas', areaId));

    if (!areaDoc.exists()) {
      return null;
    }

    return {
      id: areaDoc.id,
      ...areaDoc.data(),
    } as NormalizedArea;
  }

  /**
   * Add a new area
   */
  async addArea(
    areaData: CreateAreaInput,
    userId: string,
  ): Promise<{ id: string; existed: boolean }> {
    const permissionCheck = await checkPermission(
      userId,
      areaData.companyId,
      'canManageCompanySettings',
    );

    if (!permissionCheck.hasPermission) {
      throw new Error('Permission denied: Cannot create areas');
    }

    const name = areaData.name.trim();
    const nameLower = name.toLowerCase();

    const q = query(
      collection(db, 'areas'),
      where('companyId', '==', areaData.companyId),
      where('nameLower', '==', nameLower),
    );

    const snapshot = await getDocs(q);

    if (!snapshot.empty) {
      const existingDoc = snapshot.docs[0];
      return { id: existingDoc.id, existed: true };
    }

    const newArea: Omit<NormalizedArea, 'id'> = {
      ...areaData,
      name,
      nameLower,
      isActive: areaData.isActive ?? true,
      createdAt: Timestamp.now(),
      updatedAt: Timestamp.now(),
    };

    const docRef = await addDoc(collection(db, 'areas'), newArea);

    return { id: docRef.id, existed: false };
  }

  /**
   * Update an existing area
   */
  async updateArea(
    areaId: string,
    updates: Partial<UpdateAreaInput>,
    userId: string,
  ): Promise<void> {
    const currentArea = await this.getAreaById(areaId);
    if (!currentArea) {
      throw new Error('Area not found');
    }

    const permissionCheck = await checkPermission(
      userId,
      currentArea.companyId,
      'canManageCompanySettings',
    );

    if (!permissionCheck.hasPermission) {
      throw new Error('Permission denied: Cannot update areas');
    }

    const updateData: any = {
      updatedAt: Timestamp.now(),
    };

    if (updates.name) {
      const name = updates.name.trim();
      const nameLower = name.toLowerCase();

      // 🔹 Index-free duplicate check
      const q = query(
        collection(db, 'areas'),
        where('companyId', '==', currentArea.companyId),
        where('nameLower', '==', nameLower),
      );

      const snapshot = await getDocs(q);

      const duplicate = snapshot.docs.find((doc) => doc.id !== areaId);
      if (duplicate) {
        throw new Error(`Area "${name}" already exists`);
      }

      updateData.name = name;
      updateData.nameLower = nameLower;
    }

    if (updates.isActive !== undefined) {
      updateData.isActive = updates.isActive;
    }

    if (updates.size !== undefined) updateData.size = updates.size;
    if (updates.unit !== undefined) updateData.unit = updates.unit;
    if (updates.usage !== undefined) updateData.usage = updates.usage;

    await updateDoc(doc(db, 'areas', areaId), updateData);
  }

  /**
   * Archive/unarchive an area (soft delete)
   */
  async archiveArea(
    areaId: string,
    isActive: boolean,
    userId: string,
  ): Promise<void> {
    const area = await this.getAreaById(areaId);
    if (!area) {
      throw new Error('Area not found');
    }

    // Check permissions
    const permissionCheck = await checkPermission(
      userId,
      area.companyId,
      'canManageCompanySettings',
    );

    if (!permissionCheck.hasPermission) {
      throw new Error('Permission denied: Cannot archive/unarchive areas');
    }

    await updateDoc(doc(db, 'areas', areaId), {
      isActive,
      updatedAt: Timestamp.now(),
    });
  }

  /**
   * Delete an area permanently
   */
  async deleteArea(areaId: string, userId: string): Promise<void> {
    const area = await this.getAreaById(areaId);
    if (!area) {
      throw new Error('Area not found');
    }

    // Check permissions
    const permissionCheck = await checkPermission(
      userId,
      area.companyId,
      'canManageCompanySettings',
    );

    if (!permissionCheck.hasPermission) {
      throw new Error('Permission denied: Cannot delete areas');
    }

    // Check if area has any transaction history
    const hasTransactions = await this.checkAreaTransactions(
      area.companyId,
      areaId,
    );
    if (hasTransactions) {
      throw new Error(
        'Cannot delete area with transaction history. Archive instead.',
      );
    }

    await deleteDoc(doc(db, 'areas', areaId));
  }

  /**
   * Subscribe to real-time area updates
   */
  subscribeToAreas(
    companyId: string,
    onUpdate: (areas: NormalizedArea[]) => void,
    onError?: (error: Error) => void,
    activeOnly: boolean = true,
  ): Unsubscribe {
    let q = query(collection(db, 'areas'), where('companyId', '==', companyId));

    if (activeOnly) {
      q = query(q, where('isActive', '==', true));
    }

    q = query(q, orderBy('name', 'asc'));

    return onSnapshot(
      q,
      (snapshot) => {
        const areas = snapshot.docs.map(
          (doc) =>
            ({
              id: doc.id,
              ...doc.data(),
            }) as NormalizedArea,
        );
        onUpdate(areas);
      },
      (error) => {
        console.error('Area subscription error:', error);
        onError?.(error);
      },
    );
  }

  /**
   * Search areas by name
   */
  async searchAreas(
    companyId: string,
    searchTerm: string,
    activeOnly: boolean = true,
  ): Promise<NormalizedArea[]> {
    const areas = await this.getAreasByCompany(companyId, activeOnly);

    if (!searchTerm.trim()) {
      return areas;
    }

    const term = searchTerm.toLowerCase();
    return areas.filter((area) => area.name.toLowerCase().includes(term));
  }

  /**
   * Get area statistics
   */
  async getAreaStats(companyId: string): Promise<{
    total: number;
    active: number;
    inactive: number;
  }> {
    const allAreas = await this.getAreasByCompany(companyId, false);

    return {
      total: allAreas.length,
      active: allAreas.filter((a) => a.isActive).length,
      inactive: allAreas.filter((a) => !a.isActive).length,
    };
  }

  /**
   * Check if area has transaction history
   */
  private async checkAreaTransactions(
    companyId: string,
    areaId: string,
  ): Promise<boolean> {
    try {
      const transactionsQuery = query(
        collection(db, 'companies', companyId, 'transactions'),
        where('areaId', '==', areaId),
        firestoreLimit(1),
      );
      const snapshot = await getDocs(transactionsQuery);
      return !snapshot.empty;
    } catch (error) {
      // If transactions collection doesn't exist yet, return false
      return false;
    }
  }
}

// Export singleton instance
export const areaService = AreaService.getInstance();
