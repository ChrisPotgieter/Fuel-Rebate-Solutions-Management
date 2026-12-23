// src/stores/selectors.ts
import { useAuthStore } from "./useAuthStore";

export const useIsLoggedIn = () =>
  useAuthStore((state) => !!state.uid || !!state.role);
