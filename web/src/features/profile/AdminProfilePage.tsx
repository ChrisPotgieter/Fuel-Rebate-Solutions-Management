import { useEffect, useMemo, useRef, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import FormInput from '@/components/ui/forms/FormInput';
import FormButton from '@/components/ui/forms/FormButton';
import { db } from '@/config/firebase';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  startAfter,
  updateDoc,
  where,
  type DocumentData,
  type QueryDocumentSnapshot,
} from 'firebase/firestore';
import { useAuthStore } from '@/stores/useAuthStore';
import { toast } from 'sonner';
import { getAuth, updatePassword } from 'firebase/auth';
import { ChevronLeft, ChevronRight, Eye, Search, X } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

// ---- Types ----
type AdminProfileFormData = {
  displayName: string;
  email: string;
  resetPassword?: string;
};

type CompanyData = {
  companyId: string;
  companyName: string;
  status: string;
};

type CompanyDoc = CompanyData & {
  companyNameLower?: string;
};

export default function AdminProfilePage() {
  const {
    uid,
    role,
    companyId,
    setCompanyId,
    updateCompany,
    startImpersonation,
  } = useAuthStore();
  const [companies, setCompanies] = useState<CompanyData[]>([]);
  const [companiesLoading, setCompaniesLoading] = useState(false);
  const [companiesError, setCompaniesError] = useState<string | null>(null);
  const [searchInput, setSearchInput] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [pageIndex, setPageIndex] = useState(0);
  const [hasNextPage, setHasNextPage] = useState(false);
  const [pageSize, setPageSize] = useState(20);
  const subscriptionCacheRef = useRef<Map<string, boolean>>(new Map());
  const pageStartAfterRef = useRef<
    (QueryDocumentSnapshot<DocumentData> | null)[]
  >([null]);
  const navigate = useNavigate();

  const { control, handleSubmit, setValue } = useForm<AdminProfileFormData>({
    defaultValues: {
      displayName: '',
      email: '',
    },
  });

  // ---- Load admin user details ----
  useEffect(() => {
    const loadAdminDetails = async () => {
      if (!uid || role !== 'admin') return;

      try {
        const userRef = doc(db, 'users', uid);
        const snap = await getDoc(userRef);

        if (snap.exists()) {
          const data = snap.data();
          setValue('displayName', data.displayName || '');
          setValue('email', data.email || '');
        }
      } catch (err) {
        console.error(err);
        toast.error('Failed to load admin profile');
      }
    };

    loadAdminDetails();
  }, [uid, role, setValue]);

  const debouncedSearch = useMemo(() => searchInput.trim(), [searchInput]);

  useEffect(() => {
    const handle = window.setTimeout(() => {
      setSearchTerm(debouncedSearch);
      setPageIndex(0);
      pageStartAfterRef.current = [null];
    }, 300);

    return () => window.clearTimeout(handle);
  }, [debouncedSearch]);

  useEffect(() => {
    setPageIndex(0);
    pageStartAfterRef.current = [null];
  }, [pageSize]);

  useEffect(() => {
    const getSubscriptionActive = async (companyId: string) => {
      const cached = subscriptionCacheRef.current.get(companyId);
      if (typeof cached === 'boolean') return cached;

      const res = await fetch(
        `https://europe-west1-ftsm-web-platform.cloudfunctions.net/checkSubscriptionStatus?userId=${companyId}`,
      );
      const sub = await res.json();
      const active = Boolean(sub?.active);
      subscriptionCacheRef.current.set(companyId, active);
      return active;
    };

    const loadCompaniesPage = async () => {
      if (role !== 'admin') return;

      setCompaniesLoading(true);
      setCompaniesError(null);
      setHasNextPage(false);

      try {
        const companiesRef = collection(db, 'companies');
        const startAfterDoc = pageStartAfterRef.current[pageIndex] ?? null;
        const normalizedSearch = searchTerm.trim().toLowerCase();

        const buildQuery = (
          afterDoc: QueryDocumentSnapshot<DocumentData> | null,
          take: number,
        ) => {
          const clauses: any[] = [];

          if (normalizedSearch) {
            clauses.push(where('companyNameLower', '>=', normalizedSearch));
            clauses.push(
              where('companyNameLower', '<', normalizedSearch + '\uf8ff'),
            );
            clauses.push(orderBy('companyNameLower'));
          } else {
            clauses.push(orderBy('companyName'));
          }

          if (afterDoc) clauses.push(startAfter(afterDoc));
          clauses.push(limit(take));
          return query(companiesRef, ...clauses);
        };

        const activeCompanies: CompanyData[] = [];
        let cursor: QueryDocumentSnapshot<DocumentData> | null = startAfterDoc;
        let exhausted = false;

        while (activeCompanies.length < pageSize && !exhausted) {
          const remaining = pageSize - activeCompanies.length;
          const fetchBatchSize = Math.min(
            Math.max(remaining * 3, pageSize),
            60,
          );
          const q = buildQuery(cursor, fetchBatchSize);
          const snapshot = await getDocs(q);

          if (snapshot.empty) {
            exhausted = true;
            break;
          }

          cursor = snapshot.docs[snapshot.docs.length - 1];

          const batchCompanies: CompanyDoc[] = snapshot.docs.map((d) => {
            const data = d.data() as CompanyDoc;
            return {
              ...(data as CompanyData),
              companyId: d.id,
            };
          });

          const statuses = await Promise.all(
            batchCompanies.map(async (company) => ({
              company,
              active: await getSubscriptionActive(company.companyId),
            })),
          );

          const justActive = statuses
            .filter((x) => x.active)
            .map((x) => x.company);

          activeCompanies.push(...justActive.slice(0, remaining));

          if (snapshot.docs.length < fetchBatchSize) {
            exhausted = true;
          }
        }

        setCompanies(activeCompanies);

        if (activeCompanies.length > 0 && !companyId && pageIndex === 0) {
          setCompanyId(activeCompanies[0].companyId);
          updateCompany(activeCompanies[0].companyId);
        }

        if (cursor) {
          pageStartAfterRef.current[pageIndex + 1] = cursor;
          const nextSnap = await getDocs(buildQuery(cursor, 1));
          setHasNextPage(!nextSnap.empty);
        } else {
          setHasNextPage(false);
        }
      } catch (err: any) {
        console.error(err);
        const msg =
          typeof err?.message === 'string'
            ? err.message
            : 'Failed to load companies';
        setCompaniesError(msg);
        toast.error('Failed to load companies');
      } finally {
        setCompaniesLoading(false);
      }
    };

    loadCompaniesPage();
  }, [
    companyId,
    pageIndex,
    pageSize,
    role,
    searchTerm,
    setCompanyId,
    updateCompany,
  ]);

  // ---- Password update ----
  const handlePasswordUpdate = async (newPassword: string) => {
    const auth = getAuth();
    const user = auth.currentUser;

    if (!user) {
      toast.error('Not authenticated');
      return;
    }

    try {
      await updatePassword(user, newPassword);
      toast.success('Password updated successfully');
    } catch (err: any) {
      if (err.code === 'auth/requires-recent-login') {
        toast.error('Please re-login to update your password');
      } else {
        toast.error('Failed to update password');
      }
    }
  };

  // ---- Submit ----
  const onSubmit = async (data: AdminProfileFormData) => {
    if (!uid) return;

    try {
      const userRef = doc(db, 'users', uid);

      await updateDoc(userRef, {
        displayName: data.displayName,
        email: data.email,
        updatedAt: new Date(),
      });

      if (data.resetPassword?.trim()) {
        await handlePasswordUpdate(data.resetPassword.trim());
      }

      toast.success('Admin profile updated');
    } catch (err) {
      console.error(err);
      toast.error('Failed to update profile');
    }
  };

  return (
    <div>
      <h1 className="text-3xl md:text-4xl font-bold mb-6">Admin Profile</h1>

      <form onSubmit={handleSubmit(onSubmit)}>
        <section className="max-w-5xl mb-10">
          <h2 className="text-lg text-primary mb-6">Profile Details</h2>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
            <Controller
              name="displayName"
              control={control}
              render={({ field }) => (
                <FormInput type="text" label="Display Name" {...field} />
              )}
            />

            <Controller
              name="email"
              control={control}
              render={({ field }) => (
                <FormInput type="email" label="Email Address" {...field} />
              )}
            />

            <Controller
              name="resetPassword"
              control={control}
              render={({ field }) => (
                <FormInput
                  type="password"
                  label="Reset Password"
                  placeholder="Leave empty to keep current password"
                  {...field}
                />
              )}
            />
          </div>
        </section>

        <section className="max-w-5xl mb-10">
          <h2 className="text-lg text-primary mb-4">Active Companies</h2>

          <div className="mb-4 flex flex-col md:flex-row md:items-center md:justify-between gap-3">
            <div className="w-full md:max-w-md">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                <input
                  type="text"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Search companies..."
                  className="w-full pl-9 pr-9 py-2 border outline-none shadow-[5px_4px_15px_rgba(0,0,0,0.2)] bg-white"
                />

                {searchInput ? (
                  <button
                    type="button"
                    onClick={() => setSearchInput('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-gray-400 hover:text-gray-700"
                    aria-label="Clear search"
                  >
                    <X className="w-4 h-4" />
                  </button>
                ) : null}
              </div>
            </div>

            <div className="flex items-center gap-3">
              <div className="flex items-center gap-2">
                <span className="text-sm text-gray-600">Items</span>
                <select
                  value={pageSize}
                  onChange={(e) => setPageSize(Number(e.target.value))}
                  className="py-2 px-3 border bg-white shadow-[5px_4px_15px_rgba(0,0,0,0.2)] outline-none text-sm"
                >
                  <option value={10}>10</option>
                  <option value={20}>20</option>
                  <option value={50}>50</option>
                  <option value={100}>100</option>
                </select>
              </div>

              {pageIndex > 0 || hasNextPage ? (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    className={`p-2 rounded-full transition ${
                      pageIndex === 0 || companiesLoading
                        ? 'bg-gray-100 text-gray-400 cursor-not-allowed'
                        : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                    }`}
                    onClick={() => setPageIndex((p) => Math.max(0, p - 1))}
                    disabled={pageIndex === 0 || companiesLoading}
                    aria-label="Previous page"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    className={`p-2 rounded-full transition ${
                      !hasNextPage || companiesLoading
                        ? 'bg-gray-100 text-gray-400 cursor-not-allowed'
                        : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                    }`}
                    onClick={() => setPageIndex((p) => p + 1)}
                    disabled={!hasNextPage || companiesLoading}
                    aria-label="Next page"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              ) : null}
            </div>
          </div>

          <div className="mb-3 flex items-center justify-between">
            <p className="text-sm text-gray-600">
              {companiesLoading
                ? 'Loading...'
                : `Showing ${companies.length} (Page ${pageIndex + 1})`}
            </p>
          </div>

          {companiesError ? (
            <p className="text-sm text-red-600">{companiesError}</p>
          ) : companies.length === 0 && !companiesLoading ? (
            <p className="text-sm text-gray-500">No active companies found.</p>
          ) : (
            <div className="space-y-3">
              {companies.map((company) => (
                <div
                  key={company.companyId}
                  className="relative transition-all"
                >
                  <FormInput
                    type="text"
                    value={company.companyName}
                    readOnly
                    label=""
                    className="w-full pr-16"
                  />

                  <button
                    type="button"
                    className={`absolute inset-y-0 right-3 flex items-center text-sm ${
                      company.companyId === companyId
                        ? 'text-primary'
                        : 'text-gray-500 hover:text-primary'
                    }`}
                    onClick={async () => {
                      await startImpersonation(company.companyId);
                      toast.info(`Viewing ${company.companyName} as client`);
                      toast.info(`Viewing ${company.companyName}`);
                      navigate(`/impersonate/${company.companyId}/dashboard`);
                    }}
                  >
                    <Eye className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        <div className="flex justify-end">
          <FormButton label="Update Profile" type="submit" />
        </div>
      </form>
    </div>
  );
}
