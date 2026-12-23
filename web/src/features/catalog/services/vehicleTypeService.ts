import { collection, getDocs, orderBy, query, where } from 'firebase/firestore';
import { db } from '@/config/firebase';

export type VehicleType = {
  id: string;
  name: string;
  normalizedName: string;
  industries: string[];
  sortOrder: number;
  isActive: boolean;
};

class VehicleTypeService {
  async getAll(activeOnly = true): Promise<VehicleType[]> {
    console.debug('[vehicleTypeService.getAll] start', { activeOnly });
    let q = query(collection(db, 'vehicleTypes'));

    if (activeOnly) {
      q = query(q, where('isActive', '==', true));
    }

    q = query(q, orderBy('sortOrder', 'asc'));

    try {
      const snapshot = await getDocs(q);
      const items = snapshot.docs.map((doc) => ({
        id: doc.id,
        ...(doc.data() as Omit<VehicleType, 'id'>),
      }));
      console.debug('[vehicleTypeService.getAll] success', {
        count: items.length,
      });
      return items;
    } catch (e) {
      console.error('[vehicleTypeService.getAll] failed', e);
      throw e;
    }
  }

  async getByIndustry(
    industry: string,
    activeOnly = true,
  ): Promise<VehicleType[]> {
    console.debug('[vehicleTypeService.getByIndustry] start', {
      industry,
      activeOnly,
    });
    let q = query(
      collection(db, 'vehicleTypes'),
      where('industries', 'array-contains', industry),
    );

    if (activeOnly) {
      q = query(q, where('isActive', '==', true));
    }

    q = query(q, orderBy('sortOrder', 'asc'));

    try {
      const snapshot = await getDocs(q);
      const items = snapshot.docs.map((doc) => ({
        id: doc.id,
        ...(doc.data() as Omit<VehicleType, 'id'>),
      }));
      console.debug('[vehicleTypeService.getByIndustry] success', {
        count: items.length,
      });
      return items;
    } catch (e) {
      console.error('[vehicleTypeService.getByIndustry] failed', e);
      throw e;
    }
  }
}

export const vehicleTypeService = new VehicleTypeService();
