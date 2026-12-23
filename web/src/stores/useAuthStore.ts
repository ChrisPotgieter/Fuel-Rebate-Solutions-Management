import { create } from 'zustand';
import { doc, getDoc } from 'firebase/firestore';
import { signInWithEmailAndPassword, signOut, type User } from 'firebase/auth';
import { auth, db } from '@/config/firebase';
import axios from 'axios';

type Role = 'client' | 'accountant' | 'admin' | null;

interface AuthStore {
  uid: string | null;
  email: string | null;
  companyName?: string;
  companyId?: string;
  role: Role;
  loading: boolean;
  isImpersonating: boolean;
  adminCompanyId?: string;
  subscriptionActive: boolean | null; // null = unchecked, true = active, false = inactive

  startImpersonation: (companyId: string) => Promise<void>;
  stopImpersonation: () => Promise<void>;
  setCompanyId: (companyId: string) => void;
  updateCompany: (companyId: string) => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  fetchUserProfile: (user: User) => Promise<void>;
  checkSubscription: () => Promise<void>;
}

export const useAuthStore = create<AuthStore>((set, get) => ({
  uid: null,
  email: null,
  role: null,
  companyName: undefined,
  companyId: undefined,
  loading: true,
  isImpersonating: false,
  adminCompanyId: undefined,
  subscriptionActive: null,

  setCompanyId: (companyId: string) => {
    set({ companyId });
  },

  checkSubscription: async () => {
    const { uid, role } = get();

    if (!uid) return;

    // Admins and accountants are always active — no need to call the function
    if (role === 'admin' || role === 'accountant') {
      set({ subscriptionActive: true });
      return;
    }

    try {
      const res = await axios.get(
        `https://europe-west1-ftsm-web-platform.cloudfunctions.net/checkSubscriptionStatus?userId=${uid}`
      );
      set({ subscriptionActive: !!res.data?.active });
    } catch (err) {
      console.error('Subscription check failed:', err);
      // Fail open — don't lock users out due to a network error
      set({ subscriptionActive: null });
    }
  },

  startImpersonation: async (companyId: string) => {
    const currentCompanyId = get().companyId;
    set({
      isImpersonating: true,
      adminCompanyId: currentCompanyId,
    });
    await get().updateCompany(companyId);
  },

  stopImpersonation: async () => {
    const adminCompanyId = get().adminCompanyId;
    set({
      isImpersonating: false,
      adminCompanyId: undefined,
    });

    if (adminCompanyId) {
      try {
        await get().updateCompany(adminCompanyId);
      } catch {
        // updateCompany already logs; keep impersonation stopped regardless
      }
      return;
    }

    set({
      companyId: undefined,
      companyName: undefined,
    });
  },

  login: async (email, password) => {
    const result = await signInWithEmailAndPassword(auth, email, password);
    await get().fetchUserProfile(result.user);
  },

  logout: async () => {
    await signOut(auth);
    set({
      uid: null,
      email: null,
      role: null,
      companyName: undefined,
      companyId: undefined,
      subscriptionActive: null,
    });
  },

  updateCompany: async (companyId: string) => {
    try {
      if (!get().uid) return;

      const companyRef = doc(db, 'companies', companyId);
      const companySnap = await getDoc(companyRef);

      if (companySnap.exists()) {
        const data = companySnap.data();
        set({ companyId, companyName: data.companyName });
      } else {
        console.warn('Company not found:', companyId);
      }
    } catch (err) {
      console.error('Failed to update company in store:', err);
    }
  },

  fetchUserProfile: async (user: User) => {
    try {
      const docRef = doc(db, 'users', user.uid);
      const snapshot = await getDoc(docRef);

      if (!snapshot.exists()) {
        console.log('[DEBUG] No user profile found');
        set({
          uid: user.uid,
          email: user.email,
          role: null,
          companyName: undefined,
          companyId: undefined,
          loading: false,
          subscriptionActive: null,
        });
        return;
      }

      const profile = snapshot.data();
      const primaryCompanyId = profile.primaryCompanyId as string | undefined;

      let companyName: string | undefined = undefined;
      if (primaryCompanyId) {
        try {
          const comRef = doc(db, 'companies', primaryCompanyId);
          const compSnapshot = await getDoc(comRef);
          const compData = compSnapshot.data();
          companyName = !compData ? undefined : (compData['companyName'] as string);
        } catch (err) {
          console.error('Failed to read company doc during login:', err);
        }
      }

      set({
        uid: user.uid,
        email: user.email,
        role: profile.role,
        companyName,
        companyId: primaryCompanyId,
        loading: false,
      });

      // Run subscription check after profile is set
      // so checkSubscription() has access to uid and role
      await get().checkSubscription();

    } catch (err) {
      console.error('Failed to fetch user profile:', err);
      set({
        uid: user.uid,
        email: user.email,
        role: null,
        companyName: undefined,
        companyId: undefined,
        loading: false,
        subscriptionActive: null,
      });
    }
  },
}));