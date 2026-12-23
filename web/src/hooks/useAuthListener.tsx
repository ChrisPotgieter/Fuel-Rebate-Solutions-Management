import { useEffect } from "react";
import { onAuthStateChanged } from "firebase/auth";
import { auth } from '@/config/firebase';
import { useAuthStore } from "@/stores/useAuthStore";

export const useAuthListener = () => {
  const fetchUserProfile = useAuthStore((state) => state.fetchUserProfile);
  const setAuthState = useAuthStore.setState;

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      if (user) {
        fetchUserProfile(user);
      } else {
        setAuthState({ 
          uid: null, 
          email: null, 
          role: null, 
          companyName: undefined, 
          companyId: undefined,
          loading: false
        });
      }
    });

    return () => unsubscribe();
  }, [fetchUserProfile, setAuthState]);
};
