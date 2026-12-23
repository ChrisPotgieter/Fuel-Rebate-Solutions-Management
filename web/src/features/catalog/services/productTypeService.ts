import {
  collection,
  getDocs,
  query,
  where,
  orderBy,
} from 'firebase/firestore';
import { db } from '@/config/firebase';

export type ProductType = {
  id: string;
  name: string;
  normalizedName: string;
  industries: string[];
  sortOrder: number;
  isActive: boolean;
};

class ProductTypeService {
  /**
   * Get all product types
   */
  async getAll(activeOnly = true): Promise<ProductType[]> {
    let q = query(collection(db, 'productTypes'));

    if (activeOnly) {
      q = query(q, where('isActive', '==', true));
    }

    q = query(q, orderBy('sortOrder', 'asc'));

    const snapshot = await getDocs(q);

    return snapshot.docs.map(doc => ({
      id: doc.id,
      ...(doc.data() as Omit<ProductType, 'id'>),
    }));
  }

  /**
   * Get product types by industry
   */
  async getByIndustry(
    industry: string,
    activeOnly = true
  ): Promise<ProductType[]> {
    let q = query(
      collection(db, 'productTypes'),
      where('industries', 'array-contains', industry)
    );

    if (activeOnly) {
      q = query(q, where('isActive', '==', true));
    }

    q = query(q, orderBy('sortOrder', 'asc'));

    const snapshot = await getDocs(q);

    return snapshot.docs.map(doc => ({
      id: doc.id,
      ...(doc.data() as Omit<ProductType, 'id'>),
    }));
  }
}

export const productTypeService = new ProductTypeService();
