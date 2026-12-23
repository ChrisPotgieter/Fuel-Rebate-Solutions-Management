// layouts/ProtectedLayout.tsx
import { Outlet, useNavigate } from 'react-router-dom';
import Sidebar from '@/components/layout/Sidebar';
import { useAuthStore } from '@/stores/useAuthStore'; // or your zustand hook

export default function ProtectedLayout() {
  const navigate = useNavigate();
  const role = useAuthStore((s) => s.role); // e.g. "client" or "accountant"
  const isImpersonating = useAuthStore((s) => s.isImpersonating);
  const companyName = useAuthStore((s) => s.companyName);
  const stopImpersonation = useAuthStore((s) => s.stopImpersonation);

  return (
    <div className="min-h-screen bg-gray-50 ">
      <Sidebar role={role ?? 'client'} />
      <main className="ml-0 md:ml-64 p-6 overflow-y-auto ">
        {role === 'admin' && isImpersonating ? (
          <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3">
            <div className="flex items-center justify-between gap-3">
              <div className="text-sm text-amber-900">
                <span className="font-semibold">Viewing as client</span>
                {companyName ? (
                  <span className="ml-2 text-amber-800">({companyName})</span>
                ) : null}
              </div>

              <button
                type="button"
                className="rounded-full bg-amber-100 px-4 py-2 text-sm font-medium text-amber-900 hover:bg-amber-200 transition"
                onClick={() => {
                  navigate('/my-profile', { replace: true });
                  stopImpersonation();
                }}
              >
                Stop
              </button>
            </div>
          </div>
        ) : null}
        <Outlet />
      </main>
    </div>
  );
}
