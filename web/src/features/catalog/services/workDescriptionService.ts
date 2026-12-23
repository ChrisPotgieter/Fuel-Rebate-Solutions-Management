import {
  collection,
  getDocs,
  query,
  where,
  orderBy,
} from 'firebase/firestore';
import { db } from '@/config/firebase';

export type WorkDescription = {
  id: string;
  name: string;
  normalizedName: string;
  industries: string[];
  sortOrder: number;
  isActive: boolean;
};

class WorkDescriptionService {
  /**
   * Get all active work descriptions
   */
  async getAll(activeOnly = true): Promise<WorkDescription[]> {
    let q = query(collection(db, 'workDescriptions'));

    if (activeOnly) {
      q = query(q, where('isActive', '==', true));
    }

    q = query(q, orderBy('sortOrder', 'asc'));

    const snapshot = await getDocs(q);

    return snapshot.docs.map(doc => ({
      id: doc.id,
      ...(doc.data() as Omit<WorkDescription, 'id'>),
    }));
  }

  /**
   * Get work descriptions by industry
   */
  async getByIndustry(
    industry: string,
    activeOnly = true
  ): Promise<WorkDescription[]> {
    let q = query(
      collection(db, 'workDescriptions'),
      where('industries', 'array-contains', industry)
    );

    if (activeOnly) {
      q = query(q, where('isActive', '==', true));
    }

    q = query(q, orderBy('sortOrder', 'asc'));

    const snapshot = await getDocs(q);

    return snapshot.docs.map(doc => ({
      id: doc.id,
      ...(doc.data() as Omit<WorkDescription, 'id'>),
    }));
  }
}

export const workDescriptionService = new WorkDescriptionService();
