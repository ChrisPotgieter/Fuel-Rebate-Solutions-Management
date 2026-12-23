// src/routes/RootRoutes.tsx
import {
  Routes,
  Route,
  Navigate,
  useNavigate,
  useSearchParams,
} from 'react-router-dom';
import LoginPage from '@/features/auth/LoginPage';
import RegisterPage from '@/features/registration/RegisterPage';
import AccountantRegisterPage from '@/features/registration/AccountantRegisterPage';
import DashboardPage from '@/features/dashboard/DashboardPage';
import NotFoundPage from '@/features/errors/NotFoundPage';
import ProtectedLayout from '@/app/routes/ProtectedLayout';
import MyProfilePage from '@/features/profile/MyProfilePage';
import VehiclesPage from '@/features/vehicles/VehiclesPage';
import UsersPage from '@/features/users/UsersPage';
import TransactionsPage from '@/features/transactions/TransactionsPage';
import { useAuthStore } from '@/stores/useAuthStore';
import ReportsPage from '@/features/reports/ReportsPage';
import RequestResetPasswordPage from '@/features/auth/RequestResetPasswordPage';
import ResetPasswordPage from '@/features/auth/ResetPasswordPage';
import AccountantProfilePage from '@/features/profile/AccountantProfilePage';
import PaymentPage from '@/features/registration/PaymentPage';
import AdminProfilePage from '@/features/profile/AdminProfilePage';
import DropDownCatalog from '@/features/catalog/DropdownCatalogPage';
import ImpersonationGate from '@/app/routes/ImpersonationGate';
import { useEffect, useState } from 'react';
import axios from 'axios';
import { auth } from '@/config/firebase';
import DeleteAccountPage from '@/features/settings/DeleteAccountPage';
import PrivacyPolicyPage from '@/features/settings/PrivacyPolicyPage';

const ResetPasswordRouter = () => {
  const [searchParams] = useSearchParams();
  const oobCode = searchParams.get('oobCode');

  return oobCode ? <ResetPasswordPage /> : <RequestResetPasswordPage />;
};

const RootRoutes = () => {
  const navigate = useNavigate();
  const { uid, role, loading, isImpersonating } = useAuthStore();
  const isLoggedIn = !!uid && !!role;
  const effectiveRole = role === 'admin' && isImpersonating ? 'client' : role;
  const [subscriptionGateLoading, setSubscriptionGateLoading] = useState(false);

  useEffect(() => {
    if (!uid || !role || role !== 'client') return;

    let cancelled = false;
    const run = async () => {
      try {
        setSubscriptionGateLoading(true);
        const res = await axios.get(
          `https://europe-west1-ftsm-web-platform.cloudfunctions.net/checkSubscriptionStatus?userId=${uid}`,
        );

        const isActive = !!res.data?.active;
        if (cancelled || isActive) return;

        const email = useAuthStore.getState().email ?? '';
        const companyName =
          useAuthStore.getState().companyName ?? 'Unknown Company';

        auth.signOut();
        useAuthStore.getState().logout();

        const params = new URLSearchParams();
        params.set('invalid', 'true');
        params.set('uid', uid);
        params.set('email', email);
        params.set('companyName', companyName);
        navigate(`/payment?${params.toString()}`, { replace: true });
      } catch (err) {
        if (cancelled) return;

        const email = useAuthStore.getState().email ?? '';
        const companyName =
          useAuthStore.getState().companyName ?? 'Unknown Company';

        auth.signOut();
        useAuthStore.getState().logout();

        const params = new URLSearchParams();
        params.set('invalid', 'true');
        params.set('uid', uid);
        params.set('email', email);
        params.set('companyName', companyName);
        navigate(`/payment?${params.toString()}`, { replace: true });
      } finally {
        if (!cancelled) setSubscriptionGateLoading(false);
      }
    };

    run();
    return () => {
      cancelled = true;
    };
  }, [uid, role, navigate]);

  // Show loading spinner while Firebase determines auth state
  if (loading || (isLoggedIn && role === 'client' && subscriptionGateLoading)) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-32 w-32 border-b-2 border-blue-600"></div>
      </div>
    );
  }

  return (
    <Routes>
      {/* Root redirect - redirect to dashboard if logged in, otherwise to login */}
      <Route
        path="/"
        element={
          isLoggedIn ? (
            <Navigate to="/dashboard" replace />
          ) : (
            <Navigate to="/login" replace />
          )
        }
      />

      {/* Public Routes */}
      <Route path="/login" element={<LoginPage />} />
      <Route path="/reset-password" element={<ResetPasswordRouter />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route path="/register/accountant" element={<AccountantRegisterPage />} />
      <Route path="/payment" element={<PaymentPage />} />
      <Route path="/delete-account" element={<DeleteAccountPage />} />
      <Route path="/privacy-policy" element={<PrivacyPolicyPage />} />

      {/* Protected Routes */}

      <Route
        element={
          isLoggedIn ? <ProtectedLayout /> : <Navigate to="/login" replace />
        }
      >
        <Route path="/dashboard" element={<DashboardPage />} />
        <Route path="/dropdowns" element={<DropDownCatalog />} />
        <Route
          path="/my-profile"
          element={
            effectiveRole === 'accountant' ? (
              <AccountantProfilePage />
            ) : effectiveRole === 'admin' ? (
              <AdminProfilePage />
            ) : (
              <MyProfilePage />
            )
          }
        />
        <Route path="/vehicles" element={<VehiclesPageWrapper />} />
        <Route path="/users" element={<UsersPageWrapper />} />
        <Route
          path="/transactions"
          element={<TransactionsPageWrapper />}
        />
        <Route path="/reports" element={<ReportsPageWrapper />} />

        <Route path="/impersonate/:companyId" element={<ImpersonationGate />}>
          <Route index element={<Navigate to="dashboard" replace />} />
          <Route path="dashboard" element={<DashboardPage />} />
          <Route path="dropdowns" element={<DropDownCatalog />} />
          <Route
            path="my-profile"
            element={
              effectiveRole === 'accountant' ? (
                <AccountantProfilePage />
              ) : effectiveRole === 'admin' ? (
                <AdminProfilePage />
              ) : (
                <MyProfilePage />
              )
            }
          />
          <Route path="vehicles" element={<VehiclesPageWrapper />} />
          <Route path="users" element={<UsersPageWrapper />} />
          <Route
            path="transactions"
            element={<TransactionsPageWrapper />}
          />
          <Route path="reports" element={<ReportsPageWrapper />} />
        </Route>
      </Route>

      {/* Fallback */}
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
};

// Wrapper components to provide companyId
const VehiclesPageWrapper = () => {
  const { uid, companyId } = useAuthStore();
  // Use the actual companyId from user profile
  const actualCompanyId = companyId || uid || 'default-company';

  return <VehiclesPage companyId={actualCompanyId} />;
};

const UsersPageWrapper = () => {
  const { uid, companyId } = useAuthStore();
  // Use the actual companyId from user profile
  const actualCompanyId = companyId || uid || 'default-company';

  return <UsersPage companyId={actualCompanyId} />;
};

const TransactionsPageWrapper = () => {
  const { uid, companyId } = useAuthStore();
  // Use the actual companyId from user profile
  const actualCompanyId = companyId || uid || 'default-company';

  return <TransactionsPage companyId={actualCompanyId} />;
};

const ReportsPageWrapper = () => {
  const { uid, companyId } = useAuthStore();
  // Use the actual companyId from user profile
  const actualCompanyId = companyId || uid || 'default-company';

  return <ReportsPage companyId={actualCompanyId} />;
};

export default RootRoutes;
