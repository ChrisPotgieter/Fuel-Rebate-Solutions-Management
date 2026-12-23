import { useState, useEffect, useContext, createContext } from 'react';
import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
} from 'firebase/auth';
import type { User } from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { auth, db } from '@/config/firebase';

// Define types
interface AppUser {
  uid: string;
  email: string | null;
  role: 'client' | 'accountant' | 'admin';
  companyName?: string;
  companyId?: string;
  primaryCompanyId?: string;
}

interface AuthContextType {
  user: AppUser | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider = ({ children }: { children: React.ReactNode }) => {
  const [user, setUser] = useState<AppUser | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchUserProfile = async (firebaseUser: User) => {
    try {
      // Get user data from the new structure
      const userRef = doc(db, 'users', firebaseUser.uid);
      const userSnap = await getDoc(userRef);

      if (userSnap.exists()) {
        const userData = userSnap.data();
        console.log('[DEBUG] Found user data:', userData);

        setUser({
          uid: firebaseUser.uid,
          email: firebaseUser.email,
          role: userData.role,
          companyName: userData.companyName,
          companyId: userData.primaryCompanyId,
          primaryCompanyId: userData.primaryCompanyId,
        });
        return;
      }

      // If no user document found, there's an issue
      console.log('[DEBUG] No user document found for:', firebaseUser.uid);
      setUser({
        uid: firebaseUser.uid,
        email: firebaseUser.email,
        role: 'client', // default if profile not found
      });
    } catch (error) {
      console.error('[DEBUG] Error fetching user profile:', error);
      setUser({
        uid: firebaseUser.uid,
        email: firebaseUser.email,
        role: 'client', // default on error
      });
    }
  };

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      if (firebaseUser) {
        await fetchUserProfile(firebaseUser);
      } else {
        setUser(null);
      }
      setLoading(false);
    });

    return () => unsubscribe();
  }, []);

  const login = async (email: string, password: string) => {
    const result = await signInWithEmailAndPassword(auth, email, password);
    await fetchUserProfile(result.user);
  };

  const logout = async () => {
    await signOut(auth);
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = (): AuthContextType => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return context;
};
