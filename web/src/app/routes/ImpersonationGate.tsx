import { useEffect, useRef, useState } from 'react';
import { Navigate, Outlet, useParams } from 'react-router-dom';
import { useAuthStore } from '@/stores/useAuthStore';

export default function ImpersonationGate() {
  const { companyId } = useParams<{ companyId: string }>();
  const {
    role,
    isImpersonating,
    companyId: activeCompanyId,
    startImpersonation,
  } = useAuthStore();
  const [ready, setReady] = useState(false);
  const wasImpersonatingThisCompany = useRef(false);

  if (
    role === 'admin' &&
    companyId &&
    isImpersonating &&
    activeCompanyId === companyId
  ) {
    wasImpersonatingThisCompany.current = true;
  }

  useEffect(() => {
    let cancelled = false;

    const ensureImpersonation = async () => {
      if (role !== 'admin' || !companyId) {
        if (!cancelled) setReady(true);
        return;
      }

      if (wasImpersonatingThisCompany.current && !isImpersonating) {
        if (!cancelled) setReady(true);
        return;
      }

      if (isImpersonating && activeCompanyId === companyId) {
        if (!cancelled) setReady(true);
        return;
      }

      try {
        await startImpersonation(companyId);
      } finally {
        if (!cancelled) setReady(true);
      }
    };

    ensureImpersonation();

    return () => {
      cancelled = true;
    };
  }, [role, companyId, isImpersonating, activeCompanyId, startImpersonation]);

  if (role !== 'admin') {
    return <Navigate to="/dashboard" replace />;
  }

  if (!companyId) {
    return <Navigate to="/my-profile" replace />;
  }

  if (wasImpersonatingThisCompany.current && !isImpersonating) {
    return <Navigate to="/my-profile" replace />;
  }

  if (!ready) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-32 w-32 border-b-2 border-blue-600"></div>
      </div>
    );
  }

  return <Outlet />;
}
