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
  Timestamp,
  writeBatch,
} from 'firebase/firestore';
import { db } from '@/config/firebase';
import type {
  NormalizedUnit,
  CreateUnitData,
  UpdateUnitData,
  LegacyStorageUnit,
  LegacyTransferUnit,
} from '@/types/unit';

const COLLECTION_NAME = 'units';

export class UnitService {
  // Create a new unit
  async addUnit(unitData: CreateUnitData, _createdBy: string): Promise<string> {
    try {
      // Check for duplicate names within the same company
      const existingUnits = await this.getUnitsByCompany(unitData.companyId);
      const duplicate = existingUnits.find(
        (unit) => unit.name.toLowerCase() === unitData.name.toLowerCase() && unit.type === unitData.type
      );

      if (duplicate) {
        throw new Error(`A ${unitData.type} unit with the name "${unitData.name}" already exists`);
      }

      const now = Timestamp.now();
      
      // Initialize FIFO fuel batches if opening balance and price are provided
      const fuelBatches = (unitData.openingBalance && unitData.currentPrice) ? [{
        batchId: `initial_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
        quantity: unitData.openingBalance,
        price: unitData.currentPrice,
        purchaseDate: now,
        invoiceNo: 'OPENING_BALANCE',
        remainingQuantity: unitData.openingBalance,
      }] : [];
      
      const newUnit: Omit<NormalizedUnit, 'id'> = {
        companyId: unitData.companyId,
        name: unitData.name.trim(),
        type: unitData.type,
        openingBalance: unitData.openingBalance || 0,
        tankSize: unitData.tankSize || 0,
        currentBalance: unitData.currentBalance || unitData.openingBalance || 0,
        currentPrice: unitData.currentPrice || 0,
        fuelBatches, // Initialize FIFO batches
        isActive: unitData.isActive ?? true,
        createdAt: now,
        updatedAt: now,
      };
      console.log(newUnit);
      const docRef = await addDoc(collection(db, COLLECTION_NAME), newUnit);
      return docRef.id;
    } catch (error) {
      console.error('Error adding unit:', error);
      throw error;
    }
  }

  // Get all units for a company
  async getUnitsByCompany(companyId: string, activeOnly: boolean = false): Promise<NormalizedUnit[]> {
    try {
      let q = query(
        collection(db, COLLECTION_NAME),
        where('companyId', '==', companyId),
        orderBy('name', 'asc')
      );

      const querySnapshot = await getDocs(q);
      const units = querySnapshot.docs.map((doc) => ({
        id: doc.id,
        ...doc.data(),
      })) as NormalizedUnit[];

      return activeOnly ? units.filter((unit) => unit.isActive) : units;
    } catch (error) {
      console.error('Error getting units:', error);
      throw error;
    }
  }

  // Get units by type
  async getUnitsByType(companyId: string, type: 'storage' | 'transfer', activeOnly: boolean = false): Promise<NormalizedUnit[]> {
    try {
      let q = query(
        collection(db, COLLECTION_NAME),
        where('companyId', '==', companyId),
        where('type', '==', type),
        orderBy('name', 'asc')
      );

      const querySnapshot = await getDocs(q);
      const units = querySnapshot.docs.map((doc) => ({
        id: doc.id,
        ...doc.data(),
      })) as NormalizedUnit[];

      return activeOnly ? units.filter((unit) => unit.isActive) : units;
    } catch (error) {
      console.error('Error getting units by type:', error);
      throw error;
    }
  }

  // Get a single unit by ID
  async getUnitById(unitId: string): Promise<NormalizedUnit | null> {
    try {
      const docRef = doc(db, COLLECTION_NAME, unitId);
      const docSnap = await getDoc(docRef);

      if (docSnap.exists()) {
        return {
          id: docSnap.id,
          ...docSnap.data(),
        } as NormalizedUnit;
      }

      return null;
    } catch (error) {
      console.error('Error getting unit:', error);
      throw error;
    }
  }

  // Update a unit
  async updateUnit(unitId: string, updates: UpdateUnitData, _updatedBy: string): Promise<void> {
    try {
      const docRef = doc(db, COLLECTION_NAME, unitId);
      
      // Check if unit exists
      const unitDoc = await getDoc(docRef);
      if (!unitDoc.exists()) {
        throw new Error('Unit not found');
      }

      const currentUnit = unitDoc.data() as NormalizedUnit;

      // Check for duplicate names if name is being updated
      if (updates.name && updates.name !== currentUnit.name) {
        const existingUnits = await this.getUnitsByCompany(currentUnit.companyId);
        const duplicate = existingUnits.find(
          (unit) => 
            unit.id !== unitId && 
            unit.name.toLowerCase() === updates.name!.toLowerCase() && 
            unit.type === currentUnit.type
        );

        if (duplicate) {
          throw new Error(`A ${currentUnit.type} unit with the name "${updates.name}" already exists`);
        }
      }

      const updateData = {
        ...updates,
        updatedAt: Timestamp.now(),
      };

      if (updates.name) {
        updateData.name = updates.name.trim();
      }

      await updateDoc(docRef, updateData);
    } catch (error) {
      console.error('Error updating unit:', error);
      throw error;
    }
  }

  // Delete a unit (soft delete by setting isActive to false)
  async deleteUnit(unitId: string, _deletedBy: string): Promise<void> {
    try {
      const docRef = doc(db, COLLECTION_NAME, unitId);
      
      // Check if unit exists
      const unitDoc = await getDoc(docRef);
      if (!unitDoc.exists()) {
        throw new Error('Unit not found');
      }

      await updateDoc(docRef, {
        isActive: false,
        updatedAt: Timestamp.now(),
      });
    } catch (error) {
      console.error('Error deleting unit:', error);
      throw error;
    }
  }

  // Hard delete a unit (permanent removal)
  async permanentlyDeleteUnit(unitId: string): Promise<void> {
    try {
      const docRef = doc(db, COLLECTION_NAME, unitId);
      await deleteDoc(docRef);
    } catch (error) {
      console.error('Error permanently deleting unit:', error);
      throw error;
    }
  }

  // Migration helper: Migrate legacy units from company profile
  async migrateLegacyUnits(
    companyId: string,
    storageUnits: LegacyStorageUnit[],
    transferUnits: LegacyTransferUnit[],
    _migratedBy: string
  ): Promise<{ storageCount: number; transferCount: number }> {
    try {
      const batch = writeBatch(db);
      let storageCount = 0;
      let transferCount = 0;
      const now = Timestamp.now();

      // Check if units already exist for this company
      const existingUnits = await this.getUnitsByCompany(companyId);
      const existingNames = new Set(
        existingUnits.map(unit => `${unit.type}:${unit.name.toLowerCase()}`)
      );

      // Migrate storage units
      for (const legacyUnit of storageUnits) {
        if (legacyUnit.storageUnit && legacyUnit.storageUnit.trim()) {
          const unitKey = `storage:${legacyUnit.storageUnit.toLowerCase()}`;
          
          if (!existingNames.has(unitKey)) {
            const newUnitRef = doc(collection(db, COLLECTION_NAME));
            const newUnit: Omit<NormalizedUnit, 'id'> = {
              companyId,
              name: legacyUnit.storageUnit.trim(),
              type: 'storage',
              openingBalance: legacyUnit.openingBalance || 0,
              tankSize: legacyUnit.tankSize || 0,
              currentBalance: legacyUnit.openingBalance || 0,
              isActive: true,
              createdAt: now,
              updatedAt: now,
            };

            batch.set(newUnitRef, newUnit);
            storageCount++;
          }
        }
      }

      // Migrate transfer units
      for (const legacyUnit of transferUnits) {
        if (legacyUnit.transferUnit && legacyUnit.transferUnit.trim()) {
          const unitKey = `transfer:${legacyUnit.transferUnit.toLowerCase()}`;
          
          if (!existingNames.has(unitKey)) {
            const newUnitRef = doc(collection(db, COLLECTION_NAME));
            const newUnit: Omit<NormalizedUnit, 'id'> = {
              companyId,
              name: legacyUnit.transferUnit.trim(),
              type: 'transfer',
              openingBalance: legacyUnit.openingBalance || 0,
              tankSize: legacyUnit.tankSize || 0,
              currentBalance: legacyUnit.openingBalance || 0,
              isActive: true,
              createdAt: now,
              updatedAt: now,
            };

            batch.set(newUnitRef, newUnit);
            transferCount++;
          }
        }
      }

      if (storageCount > 0 || transferCount > 0) {
        await batch.commit();
      }

      return { storageCount, transferCount };
    } catch (error) {
      console.error('Error migrating legacy units:', error);
      throw error;
    }
  }

  // Update current balance for a unit
  async updateCurrentBalance(unitId: string, newBalance: number): Promise<void> {
    try {
      const docRef = doc(db, COLLECTION_NAME, unitId);
      await updateDoc(docRef, {
        currentBalance: newBalance,
        updatedAt: Timestamp.now(),
      });
    } catch (error) {
      console.error('Error updating unit balance:', error);
      throw error;
    }
  }
}

// Export singleton instance
export const unitService = new UnitService();
