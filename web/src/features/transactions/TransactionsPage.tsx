import React, { useState, useEffect, useCallback, useRef } from 'react';
import { toast } from 'sonner';
import {
  doc,
  getDoc,
  Timestamp,
  collection,
  query,
  where,
  getDocs,
  documentId,
  DocumentSnapshot,
  type DocumentData,
} from 'firebase/firestore';
import { db } from '@/config/firebase';
import { Plus, Filter, Search, Shield, MoreVertical } from 'lucide-react';
import { Card } from '@/components/ui/primitives/card';
import DynamicTable from '@/components/ui/data-table/DynamicTable';
import {
  createDateTimeColumn,
  createCurrencyColumn,
  createTransactionTypeColumn,
  createViewAction,
  createEditAction,
  createDeleteAction,
  renderUnitInfo,
  renderVehicleInfo,
  formatNumber,
} from '@/components/ui/data-table/DynamicTableHelpers';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/primitives/dialog';
import FormButton from '@/components/ui/forms/FormButton';
import FormInput from '@/components/ui/forms/FormInput';
import { DateRangePicker } from '@/components/ui/forms/DateRangePicker';
import { TransactionForm } from '@/features/transactions/components/TransactionForm';
import { DispenseForm } from '@/features/transactions/components/DispenseForm';
import {
  getTransactions,
  subscribeToTransactions,
  deleteTransaction,
  recalcUnitTransactions,
} from '@/features/transactions/services/transactionService';
import {
  checkPermission,
  getDataAccessFilters,
} from '@/services/permissionsService';
import { useAuthStore } from '@/stores/useAuthStore';
import type { Company } from '@/types/company';
import type {
  Transaction,
  TransactionFilters,
  StorageUnit,
  TransactionVehicle,
  TransactionUser,
} from '@/types/transactions';
import type {
  TableColumn,
  TableAction,
} from '@/components/ui/data-table/DynamicTable';
import ConfirmationDialog from '@/components/ui/forms/ConfirmationDialog';
import { DispatchImportModal, PurchaseImportModal } from './ImportTransactionsPage';
import { workDescriptionService } from '@/features/catalog/services/workDescriptionService';
import { productTypeService } from '@/features/catalog/services/productTypeService';

interface TransactionsPageProps {
  companyId: string;
}

const TransactionsPage: React.FC<TransactionsPageProps> = ({
  companyId,
}) => {
  const { uid } = useAuthStore();

  // State management
  const [purchaseImportModalOpen, setPurchaseImportModalOpen] = useState(false);
  const [dispatchImportModalOpen, setDispatchImportModalOpen] = useState(false);
  const [storageTransactions, setStorageTransactions] = useState<Transaction[]>(
    [],
  );
  const [transferTransactions, setTransferTransactions] = useState<
    Transaction[]
  >([]);
  const [loading, setLoading] = useState(true);
  const [permissionsLoading, setPermissionsLoading] = useState(true);
  const [permissions, setPermissions] = useState<{
    canView?: boolean;
    canCreate?: boolean;
    canEdit?: boolean;
    canDelete?: boolean;
    canGenerateReports?: boolean;
    dataFilters?: {
      restrictToOwnData?: boolean;
    };
  }>({});
  const [confirmDialog, setConfirmDialog] = useState<{
    isOpen: boolean;
    type: 'delete' | 'archive';
    onConfirm: () => void;
    title: string;
    message: string;
  }>({
    isOpen: false,
    type: 'delete',
    onConfirm: () => {},
    title: '',
    message: '',
  });
  // UI state
  const [showForm, setShowForm] = useState(false);
  const [selectedTransaction, setSelectedTransaction] =
    useState<Transaction | null>(null);
  const [transactionType, setTransactionType] = useState<
    'dispatch' | 'purchase'
  >('dispatch');

  // Filter state
  const [filters, setFilters] = useState<TransactionFilters>({
    orderBy: 'date',
    orderDirection: 'asc',
    limit: 5000,
  });

  const [searchTerm, setSearchTerm] = useState('');
  const [dateRange, setDateRange] = useState<{
    startDate?: Date;
    endDate?: Date;
  }>({ startDate: undefined, endDate: undefined });

  // Real-time subscription
  const [unsubscribe, setUnsubscribe] = useState<(() => void) | null>(null);
  type ReasonOption = { id: string; name: string };

  const isStockTransferReasonId = useCallback((id?: string) => {
    if (typeof id !== 'string') return false;
    const normalized = id.trim().toLowerCase();
    return (
      normalized.includes('stock-transfer') ||
      normalized.includes('stock transfer')
    );
  }, []);



  // Real data from Firestore
  const [storageUnits, setStorageUnits] = useState<StorageUnit[]>([]);
  const [transferUnits, setTransferUnits] = useState<StorageUnit[]>([]);
  const [vehicles, setVehicles] = useState<TransactionVehicle[]>([]);
  const [drivers, setDrivers] = useState<TransactionUser[]>([]);
  const [areas, setAreas] = useState<ReasonOption[]>([]);
  const [workDescriptions, setWorkDescriptions] = useState<ReasonOption[]>([]);
  const [productTypes, setProductTypes] = useState<ReasonOption[]>([]);
  const [areaNameById, setAreaNameById] = useState<Record<string, string>>({});
  const [workDescriptionNameById, setWorkDescriptionNameById] = useState<
    Record<string, string>
  >({});
  const [productTypeNameById, setProductTypeNameById] = useState<
    Record<string, string>
  >({});
  const areaNameByIdRef = useRef<Record<string, string>>({});
  const workDescriptionNameByIdRef = useRef<Record<string, string>>({});
  const productTypeNameByIdRef = useRef<Record<string, string>>({});

  useEffect(() => {
    areaNameByIdRef.current = areaNameById;
  }, [areaNameById]);

  useEffect(() => {
    workDescriptionNameByIdRef.current = workDescriptionNameById;
  }, [workDescriptionNameById]);

  useEffect(() => {
    productTypeNameByIdRef.current = productTypeNameById;
  }, [productTypeNameById]);

  const [companyName, setCompanyName] = useState<string>('');
  const [vatNo, setVatNo] = useState<string>('');

  const [selectedStorageUnitFilter, setSelectedStorageUnitFilter] = useState<string>('all');
const [selectedTransferUnitFilter, setSelectedTransferUnitFilter] = useState<string>('all');

  // Load user permissions
  useEffect(() => {
    const loadPermissions = async () => {
      if (!uid) {
        setPermissionsLoading(false);
        return;
      }

      try {
        setPermissionsLoading(true);
        const [
          canView,
          canCreate,
          canEdit,
          canDelete,
          canGenerateReports,
          dataFilters,
        ] = await Promise.all([
          checkPermission(uid, companyId, 'canManageTransactions'),
          checkPermission(uid, companyId, 'canManageTransactions'),
          checkPermission(uid, companyId, 'canManageTransactions'),
          checkPermission(uid, companyId, 'canManageTransactions'),
          checkPermission(uid, companyId, 'canGenerateReports'),
          getDataAccessFilters(uid, companyId),
        ]);

        setPermissions({
          canView: canView.hasPermission,
          canCreate: canCreate.hasPermission,
          canEdit: canEdit.hasPermission,
          canDelete: canDelete.hasPermission,
          canGenerateReports: canGenerateReports.hasPermission,
          dataFilters,
        });
      } catch (error) {
        console.error('Error loading permissions:', error);
        toast.error('Failed to load user permissions');
      } finally {
        setPermissionsLoading(false);
      }
    };

    loadPermissions();
  }, [uid, companyId]);

  // Load company basic info (name and VAT) - independent of permissions
  useEffect(() => {
    if (!companyId) return;

    const loadCompanyBasicInfo = async () => {
      try {
        const companyDoc = await getDoc(doc(db, 'companies', companyId));
        if (companyDoc.exists()) {
          const companyData = companyDoc.data() as Company;

          setCompanyName(companyData.companyName || 'Company Name Not Found');
          setVatNo(companyData.vatNo || 'VAT Not Specified');
        }
      } catch (error) {
        console.error('Error loading company basic info:', error);
        setCompanyName('Error Loading Company');
        setVatNo('Error Loading VAT');
      }
    };

    loadCompanyBasicInfo();
  }, [companyId]);

  // Load company profile data for forms
  const loadCompanyData = useCallback(async () => {
    if (!uid || !permissions.canView) return;

    try {
      // Load company profile and normalized collections in parallel
      const [
        companyDoc,
        areasSnapshot,
        driversSnapshot,
        vehiclesSnapshot,
        unitsSnapshot,
        allWorkDescriptions,
        allProductTypes,
      ] = await Promise.all([
        // Load company document to get work descriptions and product types from profile
        getDoc(doc(db, 'companies', companyId)),
        // Load areas from normalized collection
        getDocs(
          query(
            collection(db, 'areas'),
            where('companyId', '==', companyId),
            where('isActive', '==', true),
          ),
        ),
        // Load drivers from normalized collection
        getDocs(
          query(
            collection(db, 'drivers'),
            where('companyId', '==', companyId),
            where('isActive', '==', true),
          ),
        ),

        // Load vehicles from normalized collection
        getDocs(
          query(
            collection(db, 'vehicles'),
            where('companyId', '==', companyId),
            where('isActive', '==', true),
          ),
        ),
        // Load units from normalized collection
        getDocs(
          query(
            collection(db, 'units'),
            where('companyId', '==', companyId),
            where('isActive', '==', true),
          ),
        ),
        workDescriptionService.getAll(true),
        productTypeService.getAll(true),
      ]);

      // Set areas
      const areasList = areasSnapshot.docs.map((doc) => ({
        id: doc.id,
        name: doc.data().name,
      }));
      setAreas(areasList);
      setAreaNameById(Object.fromEntries(areasList.map((a) => [a.id, a.name])));
      const extractIds = (raw: any): string[] => {
        if (!Array.isArray(raw)) return [];
        const byName = new Map<string, string>();
        allWorkDescriptions.forEach((w) =>
          byName.set(w.name.toLowerCase(), w.id),
        );
        allProductTypes.forEach((p) => byName.set(p.name.toLowerCase(), p.id));

        return raw
          .map((item) => {
            if (typeof item === 'string') return item;
            const id = (item as any)?.id;
            if (typeof id === 'string') return id;
            const value = (item as any)?.value;
            if (typeof value === 'string') return value;
            const name = (item as any)?.name;
            if (typeof name === 'string')
              return byName.get(name.toLowerCase()) || '';
            return '';
          })
          .filter((id) => typeof id === 'string' && id.trim() !== '');
      };

      // Get work descriptions and product types from company profile (ids only)
      if (companyDoc.exists()) {
        const companyData = companyDoc.data() as Company;
        const profile = companyData.companyProfile;

        const selectedWorkIds = new Set(
          extractIds((profile as any)?.workDescriptions),
        );
        setWorkDescriptions(
          allWorkDescriptions
            .filter((w) => selectedWorkIds.has(w.id))
            .map((w) => ({ id: w.id, name: w.name })),
        );

        setWorkDescriptionNameById(
          Object.fromEntries(allWorkDescriptions.map((w) => [w.id, w.name])),
        );

        const selectedProductIds = new Set(
          extractIds((profile as any)?.productTypes),
        );
        setProductTypes(
          allProductTypes
            .filter((p) => selectedProductIds.has(p.id))
            .map((p) => ({ id: p.id, name: p.name })),
        );

        setProductTypeNameById(
          Object.fromEntries(allProductTypes.map((p) => [p.id, p.name])),
        );
      } else {
        setWorkDescriptions([]);
        setProductTypes([]);
      }

      // Set drivers
      const driversList: TransactionUser[] = driversSnapshot.docs.map(
        (doc: any) => {
          const data = doc.data();
          return {
            userId: data.userId || doc.id,
            name: data.name,
            isActive: data.isActive,
            createdAt: data.createdAt,
            updatedAt: data.updatedAt,
          };
        },
      );
      setDrivers(driversList);

      // Set vehicles
      const vehiclesList: TransactionVehicle[] = vehiclesSnapshot.docs.map(
        (doc: any) => {
          const data = doc.data();
          return {
            vehicleId: doc.id,
            registration: data.vehicleNumber,
            vehicleType: data.vehicleType,
            currentKmReading: data.currentKmReading || 0,
            openingKmReading: data.openingKmReading || 0,
            isActive: data.isActive,
            createdAt: data.createdAt,
            updatedAt: data.updatedAt,
          };
        },
      );
      setVehicles(vehiclesList);

      // Set units (both storage and transfer)
      const unitsList: StorageUnit[] = unitsSnapshot.docs.map((doc: any) => {
        const data = doc.data();
        return {
          id: doc.id,
          companyId: data.companyId,
          name: data.name,
          type: data.type,
          fuelType: data.fuelType || 'diesel',
          currentBalance: data.currentBalance || 0,
          currentPrice: data.currentPrice || 0,
          tankSize: data.tankSize || 0,
          openingBalance: data.openingBalance || 0,
          openingPrice: data.openingPrice || 0,
          startingDate: data.startingDate || Timestamp.now(),
          isActive: data.isActive,
          createdAt: data.createdAt,
          updatedAt: data.updatedAt,
        };
      });

      // Split units by type
      const storageUnits = unitsList.filter((unit) => unit.type === 'storage');
      const transferUnits = unitsList.filter(
        (unit) => unit.type === 'transfer',
      );

      setStorageUnits(storageUnits);
      setTransferUnits(transferUnits);
    } catch (error) {
      console.error('Error loading company data:', error);
      toast.error('Failed to load company data');
    }
  }, [uid, companyId, permissions]);

  const fetchNamesByIds = useCallback(
    async (
      collectionName: 'areas' | 'workDescriptions' | 'productTypes',
      ids: string[],
      extraWhere?: ReturnType<typeof where>,
    ): Promise<Record<string, string>> => {
      const unique = Array.from(new Set(ids)).filter((id) => id.trim() !== '');
      if (unique.length === 0) return {};

      const out: Record<string, string> = {};
      const chunkSize = 10;

      for (let i = 0; i < unique.length; i += chunkSize) {
        const chunk = unique.slice(i, i + chunkSize);
        const constraints = [where(documentId(), 'in', chunk)];
        if (extraWhere) constraints.push(extraWhere);
        try {
          const snap = await getDocs(
            query(collection(db, collectionName), ...constraints),
          );
          snap.docs.forEach((d) => {
            const name = (d.data() as any)?.name;
            if (typeof name === 'string' && name.trim() !== '') {
              out[d.id] = name;
            }
          });
        } catch (err) {
          console.error(
            `Error fetching names from ${collectionName} by ids (continuing without hydration):`,
            err,
          );
          return out;
        }
      }

      return out;
    },
    [],
  );

  useEffect(() => {
    loadCompanyData();
  }, [loadCompanyData]);

  // Load transactions with real-time updates
  useEffect(() => {
    if (!uid || !permissions.canView) return;

    const loadTransactions = async () => {
      try {
        setLoading(true);

        const enhancedFilters = {
          ...filters,
          ...(permissions.dataFilters?.restrictToOwnData
            ? { driverId: uid }
            : {}),
          lastDoc: filters.lastDoc as
            | DocumentSnapshot<DocumentData, DocumentData>
            | undefined,
        };

        const { transactions: loadedTransactions } = await getTransactions(
          companyId,
          enhancedFilters,
        );

        const areaIds = Array.from(
          new Set(
            loadedTransactions
              .map((t) => t.reason1AreaId)
              .filter(
                (x): x is string => typeof x === 'string' && x.trim() !== '',
              ),
          ),
        ).filter((id) => !isStockTransferReasonId(id));
        const workDescriptionIds = Array.from(
          new Set(
            loadedTransactions
              .map((t) => t.reason2WorkDescriptionId)
              .filter(
                (x): x is string => typeof x === 'string' && x.trim() !== '',
              ),
          ),
        ).filter((id) => !isStockTransferReasonId(id));
        const productTypeIds = Array.from(
          new Set(
            loadedTransactions
              .map((t) => t.reason3ProduceId)
              .filter(
                (x): x is string => typeof x === 'string' && x.trim() !== '',
              ),
          ),
        ).filter((id) => !isStockTransferReasonId(id));

        const currentAreaNameById = areaNameByIdRef.current;
        const currentWorkDescriptionNameById =
          workDescriptionNameByIdRef.current;
        const currentProductTypeNameById = productTypeNameByIdRef.current;

        const missingAreaIds = areaIds.filter((id) => !currentAreaNameById[id]);
        const missingWorkDescriptionIds = workDescriptionIds.filter(
          (id) => !currentWorkDescriptionNameById[id],
        );
        const missingProductTypeIds = productTypeIds.filter(
          (id) => !currentProductTypeNameById[id],
        );

        const [extraAreas, extraWorkDescriptions, extraProductTypes] =
          await Promise.all([
            fetchNamesByIds(
              'areas',
              missingAreaIds,
              where('companyId', '==', companyId),
            ),
            fetchNamesByIds('workDescriptions', missingWorkDescriptionIds),
            fetchNamesByIds('productTypes', missingProductTypeIds),
          ]);

        const nextAreaNameById = { ...currentAreaNameById, ...extraAreas };
        const nextWorkDescriptionNameById = {
          ...currentWorkDescriptionNameById,
          ...extraWorkDescriptions,
        };
        const nextProductTypeNameById = {
          ...currentProductTypeNameById,
          ...extraProductTypes,
        };

        if (Object.keys(extraAreas).length > 0)
          setAreaNameById(nextAreaNameById);
        if (Object.keys(extraWorkDescriptions).length > 0)
          setWorkDescriptionNameById(nextWorkDescriptionNameById);
        if (Object.keys(extraProductTypes).length > 0)
          setProductTypeNameById(nextProductTypeNameById);

        const hydrated = loadedTransactions.map((t) => ({
          ...t,
          driverName: t.driverId
    ? drivers.find((d) => d.userId === t.driverId)?.name ?? t.driverName
    : t.driverName,
          reasonArea:
            t.type === 'transfer'
              ? 'Stock Transfer'
              : isStockTransferReasonId(t.reason1AreaId)
                ? 'Stock Transfer'
                : t.reason1AreaId
                  ? nextAreaNameById[t.reason1AreaId]
                  : t.reasonArea,
          reasonDescription:
            t.type === 'transfer'
              ? 'Stock Transfer'
              : isStockTransferReasonId(t.reason2WorkDescriptionId)
                ? 'Stock Transfer'
                : t.reason2WorkDescriptionId
                  ? nextWorkDescriptionNameById[t.reason2WorkDescriptionId]
                  : t.reasonDescription,
          reasonProduce:
            t.type === 'transfer'
              ? 'Stock Transfer'
              : isStockTransferReasonId(t.reason3ProduceId)
                ? 'Stock Transfer'
                : t.reason3ProduceId
                  ? nextProductTypeNameById[t.reason3ProduceId]
                  : t.reasonProduce,
        }));

        const storage = hydrated.filter((t) => t.unitType === 'storage');
        const transfer = hydrated.filter((t) => t.unitType === 'transfer');
        setStorageTransactions(storage);
        setTransferTransactions(transfer);
      } catch (error) {
        console.error('Error loading transactions:', error);
        toast.error('Failed to load transactions');
      } finally {
        setLoading(false);
      }
    };

    const subscription = subscribeToTransactions(companyId, {
      filters: {
        ...filters,
        ...(permissions.dataFilters?.restrictToOwnData
          ? { driverId: uid }
          : {}),
        lastDoc: filters.lastDoc as
          | DocumentSnapshot<DocumentData, DocumentData>
          | undefined,
      },
      onUpdate: (updatedTransactions) => {
        const currentAreaNameById = areaNameByIdRef.current;
        const currentWorkDescriptionNameById =
          workDescriptionNameByIdRef.current;
        const currentProductTypeNameById = productTypeNameByIdRef.current;

        const hydrated = updatedTransactions.map((t) => ({
          ...t,
          driverName: t.driverId
      ? drivers.find((d) => d.userId === t.driverId)?.name ?? t.driverName
      : t.driverName,

          reasonArea:
            t.type === 'transfer'
              ? 'Stock Transfer'
              : isStockTransferReasonId(t.reason1AreaId)
                ? 'Stock Transfer'
                : t.reason1AreaId
                  ? currentAreaNameById[t.reason1AreaId] ||
                    areas.find((a) => a.id === t.reason1AreaId)?.name
                  : t.reasonArea,

          reasonDescription:
            t.type === 'transfer'
              ? 'Stock Transfer'
              : isStockTransferReasonId(t.reason2WorkDescriptionId)
                ? 'Stock Transfer'
                : t.reason2WorkDescriptionId
                  ? currentWorkDescriptionNameById[
                      t.reason2WorkDescriptionId
                    ] ||
                    workDescriptions.find(
                      (w) => w.id === t.reason2WorkDescriptionId,
                    )?.name
                  : t.reasonDescription,

          reasonProduce:
            t.type === 'transfer'
              ? 'Stock Transfer'
              : isStockTransferReasonId(t.reason3ProduceId)
                ? 'Stock Transfer'
                : t.reason3ProduceId
                  ? currentProductTypeNameById[t.reason3ProduceId] ||
                    productTypes.find((p) => p.id === t.reason3ProduceId)?.name
                  : t.reasonProduce,
        }));
        setStorageTransactions(
          hydrated.filter((t) => t.unitType === 'storage'),
        );
        setTransferTransactions(
          hydrated.filter((t) => t.unitType === 'transfer'),
        );

      },
      onError: (error) => {
        console.error('Real-time subscription error:', error);
        toast.error('Lost real-time connection. Refreshing...');
        loadTransactions();
      },
    });

    setUnsubscribe(() => subscription);
    loadTransactions();

    return () => {
      if (subscription) subscription();
    };
  }, [
    uid,
    companyId,
    permissions,
    filters,
    dateRange,
    drivers,
    areas,
    workDescriptions,
    productTypes,
    fetchNamesByIds,
    isStockTransferReasonId,
  ]);

  // Cleanup subscription
  useEffect(() => {
    return () => {
      if (unsubscribe) {
        unsubscribe();
      }
    };
  }, [unsubscribe]);

  // Filter transactions based on search term
  useEffect(() => {
    // Apply the filtered results back to state if needed for display
    // For now, we'll filter in the render logic
  }, [storageTransactions, transferTransactions, searchTerm]);

  // Watch for searchTerm and dateRange changes and update filters
  useEffect(() => {
    setFilters((prev) => {
      const newFilters: TransactionFilters = {
        ...prev,
        searchTerm: searchTerm.trim() || undefined,
      };

      if (dateRange?.startDate && dateRange?.endDate) {
        newFilters.startDate = dateRange.startDate;
        newFilters.endDate = dateRange.endDate;
      } else {
        delete newFilters.startDate;
        delete newFilters.endDate;
      }

      return newFilters;
    });
  }, [searchTerm, dateRange]);

  // Handle transaction actions
  const handleTransactionSuccess = useCallback(
    async (transactionIdOrUnitId: string) => {
      setShowForm(false);
      setSelectedTransaction(null);
      setTransactionType('dispatch');

      toast.success('Transaction saved successfully');

      // Trigger recalculation for the affected unit
      let unitId = transactionIdOrUnitId;
      try {
        const txSnap = await getDoc(
          doc(db, 'transactions', transactionIdOrUnitId),
        );
        const resolvedUnitId = txSnap.exists() ? txSnap.data()?.unitId : null;
        if (
          typeof resolvedUnitId === 'string' &&
          resolvedUnitId.trim() !== ''
        ) {
          unitId = resolvedUnitId;
        }
      } catch {
        // If lookup fails, fall back to treating the value as a unitId
      }

      try {
        await recalcUnitTransactions(companyId, unitId);
      }  catch (err) {
  console.warn(
    '[recalc] Post-save recalculation encountered an issue:',
    err instanceof Error ? err.message : err
  );
  // Don't surface recalc errors to the user — the transaction was saved successfully.
  // The unit balance will self-correct on the next successful recalc cycle.
}

      refreshTable();
      loadCompanyData();
    },
    [companyId, loadCompanyData],
  );

  const handleEdit = useCallback(async (transaction: Transaction) => {
    setSelectedTransaction(transaction);
    setTransactionType(
      transaction.type === 'dispatch' ? 'dispatch' : 'purchase',
    );
    setShowForm(true);
  }, []);

  function refreshTable() {
    setFilters((prev) => ({
      ...prev,
      updatedAt: new Date().getTime(), // Trigger a refresh with random timestamp :)
    }));
  }

  const handleDelete = useCallback(
    async (transactionId: string, userId: string) => {
      try {
        // Load the old transaction first to get the unit ID
        const txSnap = await getDoc(doc(db, 'transactions', transactionId));
        const deletedUnitId = txSnap.data()?.unitId;

        // Delete the transaction
        await deleteTransaction(companyId, transactionId, userId);

        toast.success('Transaction deleted successfully');

        // Recalculate this unit
        if (deletedUnitId) {
  try {
    await recalcUnitTransactions(companyId, deletedUnitId);
  } catch (err) {
    console.warn('[recalc] Post-delete recalculation issue:', err);
  }
}

        refreshTable();
        loadCompanyData();
      } catch (error) {
        console.error('Error deleting transaction:', error);
        toast.error('Failed to delete transaction');
      }
    },
    [companyId],
  );

  // Table configuration for storage unit transactions
  const storageTransactionColumns: TableColumn<Transaction>[] = [
    createDateTimeColumn('date', 'time', 'Date'),
    {
      key: 'unitName',
      header: 'Storage Unit/Transfer Unit',
      render: (value: string, row: Transaction) =>
        renderUnitInfo(value, row.unitType),
    },
    {
      key: 'openingBalance',
      header: 'Opening\nBalance',
      width: '90px',
      align: 'center',
      className: 'px-2 py-2 whitespace-pre-line leading-tight',
      render: (value: number) => (
        <div className="text-center whitespace-nowrap">{`${formatNumber(value)}L`}</div>
      ),
    },
    createTransactionTypeColumn(),
    {
      key: 'quantity',
      header: 'Quantity',
      align: 'right',
      render: (value: number) => `${formatNumber(value)}L`,
    },
    {
      key: 'driverName',
      header: 'Driver',
      render: (value: string, row: Transaction) =>
        row.type === 'dispatch' && value ? (
          <div className="font-medium">{value}</div>
        ) : (
          <span className="text-gray-400">-</span>
        ),
    },
    {
      key: 'vehicleRegistration',
      header: 'Vehicle',
      render: (value: string, row: Transaction) =>
        row.type === 'dispatch' && value ? (
          renderVehicleInfo(value, row.vehicleType)
        ) : (
          <span className="text-gray-400">-</span>
        ),
    },
    {
      key: 'kmHrReading',
      header: 'KM/HR Reading',
      align: 'right',
      render: (value: number, row: Transaction) =>
        row.type === 'dispatch' &&
        row.vehicleType !== 'Transfer Unit' &&
        typeof value === 'number' &&
        value > 0 ? (
          <div className="font-medium">{formatNumber(value)}</div>
        ) : (
          <span className="text-gray-400">-</span>
        ),
    },
    {
      key: 'price',
      header: 'Price',
      align: 'right',
      render: (value: number) => `R${value.toFixed(2)}`,
    },
    createCurrencyColumn('amount', 'Amount'),
    {
      key: 'closingBalance',
      header: 'Closing\nBalance',
      width: '90px',
      align: 'center',
      className: 'px-2 py-2 whitespace-pre-line leading-tight',
      render: (value: number) => (
        <div className="text-center whitespace-nowrap">{`${formatNumber(value)}L`}</div>
      ),
    },
  ];

  // Table configuration for transfer unit transactions
  const transferTransactionColumns: TableColumn<Transaction>[] = [
    createDateTimeColumn('date', 'time', 'Date'),
    {
      key: 'unitName',
      header: 'Transfer Unit',
      render: (value: string, row: Transaction) =>
        renderUnitInfo(value, row.unitType),
    },
    {
      key: 'driverName',
      header: 'Driver',
      render: (value: string, row: Transaction) =>
        row.type === 'dispatch' && value ? (
          <div className="font-medium">{value}</div>
        ) : (
          <span className="text-gray-400">-</span>
        ),
    },
    {
      key: 'vehicleRegistration',
      header: 'Vehicle',
      render: (value: string, row: Transaction) =>
        row.type === 'dispatch' && value ? (
          renderVehicleInfo(value, row.vehicleType)
        ) : (
          <span className="text-gray-400">-</span>
        ),
    },
    {
      key: 'kmHrReading',
      header: 'KM/HR Reading',
      align: 'right',
      render: (value: number, row: Transaction) =>
        row.type === 'dispatch' &&
        row.vehicleType !== 'Transfer Unit' &&
        typeof value === 'number' &&
        value > 0 ? (
          <div className="font-medium">{formatNumber(value)}</div>
        ) : (
          <span className="text-gray-400">-</span>
        ),
    },
    {
      key: 'openingBalance',
      header: 'Opening\nBalance',
      width: '90px',
      align: 'right',
      className: 'px-2 py-2 whitespace-pre-line leading-tight',
      render: (value: number) => (
        <div className="text-center whitespace-nowrap">{`${formatNumber(value)}L`}</div>
      ),
    },
    createTransactionTypeColumn(),
    {
      key: 'quantity',
      header: 'Quantity',
      align: 'right',
      render: (value: number) => `${formatNumber(value)}L`,
    },
    {
      key: 'price',
      header: 'Price',
      align: 'right',
      render: (value: number) => `R${value.toFixed(2)}`,
    },
    createCurrencyColumn('amount', 'Amount'),
    {
      key: 'closingBalance',
      header: 'Closing\nBalance',
      width: '90px',
      align: 'center',
      className: 'px-2 py-2 whitespace-pre-line leading-tight',
      render: (value: number) => (
        <div className="text-center whitespace-nowrap">{`${formatNumber(value)}L`}</div>
      ),
    },
    {
      key: 'reasonArea',
      header: 'Reason 1 Area',
      render: (value: string, row: Transaction) =>
        (row.type === 'dispatch' || row.type === 'transfer') && value ? (
          <div className="font-medium">{value}</div>
        ) : (
          <span className="text-gray-400">-</span>
        ),
    },
    {
      key: 'reasonDescription',
      header: 'Reason 2 Description',
      render: (value: string, row: Transaction) =>
        (row.type === 'dispatch' || row.type === 'transfer') && value ? (
          <div className="font-medium">{value}</div>
        ) : (
          <span className="text-gray-400">-</span>
        ),
    },
    {
      key: 'reasonProduce',
      header: 'Reason 3 Produce',
      render: (value: string, row: Transaction) =>
        (row.type === 'dispatch' || row.type === 'transfer') && value ? (
          <div className="font-medium">{value}</div>
        ) : (
          <span className="text-gray-400">-</span>
        ),
    },
  ];

  // Common transaction actions
  const transactionActions: TableAction<Transaction>[] = [
    createViewAction(() => toast.info('View details coming soon')),
    createEditAction((transaction) => handleEdit(transaction)),
    createDeleteAction((transaction) =>
      setConfirmDialog({
        isOpen: true,
        type: 'archive',
        title: 'Archive Transactions',
        message: `Are you sure you want to archive "${transaction.orderNumber}"? This will preserve the data for historical records but remove it from active use.`,
        onConfirm: () => {
          handleDelete(transaction.transactionId, uid?.toString() || '');
        },
      }),
    ),
  ];

  if (permissionsLoading) {
    return (
      <div className="p-6 text-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary mx-auto mb-4"></div>
        <h2 className="text-lg font-medium text-gray-900 mb-2">Loading...</h2>
        <p className="text-gray-600">Checking permissions and loading data.</p>
      </div>
    );
  }

  if (!permissions.canView) {
    return (
      <div className="p-6 text-center">
        <Shield className="mx-auto h-12 w-12 text-gray-400 mb-4" />
        <h2 className="text-lg font-medium text-gray-900 mb-2">
          Access Denied
        </h2>
        <p className="text-gray-600">
          You do not have permission to view transactions.
        </p>
      </div>
    );
  }

  return (
    <>
      <div className="p-3 sm:p-6 space-y-5 sm:space-y-6">
        {/* Header */}
        <div className="flex justify-between items-start gap-4">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Transactions</h1>
            <p className="text-gray-600">
              Manage fuel purchases and dispatches by unit type
            </p>
          </div>

          {permissions.canCreate && (
            <>
              <PurchaseImportModal
                open={purchaseImportModalOpen}
                onClose={() => setPurchaseImportModalOpen(false)}
                companyId={companyId}
                userId={uid || 'unknown'}
                onCompleted={() => refreshTable()}
              />

              <DispatchImportModal
                open={dispatchImportModalOpen}
                onClose={() => setDispatchImportModalOpen(false)}
                companyId={companyId}
                userId={uid || 'unknown'}
                onCompleted={() => refreshTable()}
              />

              <div className="hidden md:flex gap-3">
                <FormButton
                  label="Import Purchases"
                  onClick={() => setPurchaseImportModalOpen(true)}
                  className="flex items-center gap-2 bg-primary"
                />

                <FormButton
                  label="Import Dispenses"
                  onClick={() => setDispatchImportModalOpen(true)}
                  className="flex items-center gap-2 bg-primary"
                />

                <FormButton
                  label="New Dispense"
                  onClick={() => {
                    setTransactionType('dispatch');
                    setSelectedTransaction(null);
                    setShowForm(true);
                  }}
                  className="flex items-center gap-2 bg-primary"
                />
                <FormButton
                  label="New Purchase"
                  onClick={() => {
                    setTransactionType('purchase');
                    setSelectedTransaction(null);
                    setShowForm(true);
                  }}
                  className="flex items-center gap-2 bg-primary"
                />
              </div>

              <details className="relative md:hidden">
                <summary className="list-none cursor-pointer rounded-md border border-gray-300 bg-white p-2 text-gray-700 shadow-sm">
                  <MoreVertical size={18} />
                </summary>
                <div className="absolute right-0 mt-2 w-52 rounded-md border border-gray-200 bg-white p-1 shadow-lg z-20">
                  <button
                    type="button"
                    onClick={() => setPurchaseImportModalOpen(true)}
                    className="w-full text-left px-3 py-2 text-sm hover:bg-gray-100 rounded"
                  >
                    Import Purchases
                  </button>
                  <button
                    type="button"
                    onClick={() => setDispatchImportModalOpen(true)}
                    className="w-full text-left px-3 py-2 text-sm hover:bg-gray-100 rounded"
                  >
                    Import Dispenses
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTransactionType('dispatch');
                      setSelectedTransaction(null);
                      setShowForm(true);
                    }}
                    className="w-full text-left px-3 py-2 text-sm hover:bg-gray-100 rounded"
                  >
                    New Dispense
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTransactionType('purchase');
                      setSelectedTransaction(null);
                      setShowForm(true);
                    }}
                    className="w-full text-left px-3 py-2 text-sm hover:bg-gray-100 rounded"
                  >
                    New Purchase
                  </button>
                </div>
              </details>
            </>
          )}
        </div>

        {/* Filters */}
        <Card className="p-5">
          <div className="flex flex-wrap gap-4 items-center">
            <div className="flex items-center gap-2">
              <Filter size={16} />
              <span className="font-medium">Filters:</span>
            </div>

            {/* Search */}
            <div className="flex-1 min-w-64">
              <div className="relative">
                <Search
                  className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400"
                  size={16}
                />
                <FormInput
                  type="text"
                  placeholder="Search transactions..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-10"
                />
              </div>
            </div>

            {/* Date Range */}
            <DateRangePicker
              startDate={dateRange.startDate}
              endDate={dateRange.endDate}
              onChange={(range) => setDateRange(range)}
            />

            {/* Clear Filters */}
            <button
              onClick={() => {
                setSearchTerm('');
                setDateRange({ startDate: undefined, endDate: undefined });
                setFilters({
                  orderBy: 'date',
                  orderDirection: 'asc',
                  limit: 5000,
                });
              }}
              className="bg-gray-500 hover:bg-gray-600 text-white px-3 py-2 rounded-md text-sm"
              title="Clear all filters"
            >
              Clear Filters
            </button>
          </div>
        </Card>

      {/* Storage Unit Table - Tabbed by unit */}
<Card className="overflow-hidden">
  <div className="px-4 py-4 border-b border-gray-200 flex flex-col gap-3 sm:px-6 sm:flex-row sm:justify-between sm:items-center">
    <h3 className="text-lg font-medium text-gray-900">Storage Unit Transactions</h3>
  </div>

  {storageUnits.length >= 1 && (
    <div className="px-4 pt-4 sm:px-6">
      <div className="flex flex-col lg:flex-row lg:items-center border-b border-gray-200">
        <button
          onClick={() => setSelectedStorageUnitFilter('all')}
          className={`w-full lg:w-auto px-4 py-2 font-medium text-sm border-b transition-colors text-left lg:text-center ${
            selectedStorageUnitFilter === 'all'
              ? 'border-primary text-primary bg-primary/10'
              : 'border-transparent text-gray-500 hover:text-primary hover:bg-gray-50'
          }`}
        >
          All Units
        </button>
        {storageUnits.map((unit) => {
          const sameNameCount = storageUnits.filter((u) => u.name === unit.name).length;
          const label = sameNameCount > 1 ? `${unit.name} (${String(unit.id).slice(0, 4)})` : unit.name;
          return (
            <button
              key={unit.id}
              onClick={() => setSelectedStorageUnitFilter(unit.id)}
              className={`w-full lg:w-auto px-4 py-2 font-medium text-sm border-b transition-colors text-left lg:text-center ${
                selectedStorageUnitFilter === unit.id
                  ? 'border-primary text-primary bg-primary/10'
                  : 'border-transparent text-gray-500 hover:text-primary hover:bg-gray-50'
              }`}
            >
              {label}
            </button>
          );
        })}
      </div>
    </div>
  )}

  <DynamicTable<Transaction>
    data={
      selectedStorageUnitFilter === 'all'
        ? storageTransactions
        : storageTransactions.filter((t) => t.unitId === selectedStorageUnitFilter)
    }
    columns={storageTransactionColumns}
    keyField="transactionId"
    loading={loading}
    emptyMessage="No storage transactions found. Add your first transaction to get started."
    actions={transactionActions}
    cellClassName="px-3 py-3 whitespace-nowrap text-sm text-gray-900"
    className="border-0 shadow-none"
  />
</Card>

{/* Transfer Unit Table - Tabbed by unit */}
<Card className="overflow-hidden">
  <div className="px-4 py-4 border-b border-gray-200 flex flex-col gap-3 sm:px-6 sm:flex-row sm:justify-between sm:items-center">
    <h3 className="text-lg font-medium text-gray-900">Transfer Unit Transactions</h3>
  </div>

  {transferUnits.length >= 1 && (
    <div className="px-4 pt-4 sm:px-6">
      <div className="flex flex-col lg:flex-row lg:items-center border-b border-gray-200">
        <button
          onClick={() => setSelectedTransferUnitFilter('all')}
          className={`w-full lg:w-auto px-4 py-2 font-medium text-sm border-b transition-colors text-left lg:text-center ${
            selectedTransferUnitFilter === 'all'
              ? 'border-primary text-primary bg-primary/10'
              : 'border-transparent text-gray-500 hover:text-primary hover:bg-gray-50'
          }`}
        >
          All Units
        </button>
        {transferUnits.map((unit) => {
          const sameNameCount = transferUnits.filter((u) => u.name === unit.name).length;
          const label = sameNameCount > 1 ? `${unit.name} (${String(unit.id).slice(0, 4)})` : unit.name;
          return (
            <button
              key={unit.id}
              onClick={() => setSelectedTransferUnitFilter(unit.id)}
              className={`w-full lg:w-auto px-4 py-2 font-medium text-sm border-b transition-colors text-left lg:text-center ${
                selectedTransferUnitFilter === unit.id
                  ? 'border-primary text-primary bg-primary/10'
                  : 'border-transparent text-gray-500 hover:text-primary hover:bg-gray-50'
              }`}
            >
              {label}
            </button>
          );
        })}
      </div>
    </div>
  )}

  <DynamicTable<Transaction>
    data={
      selectedTransferUnitFilter === 'all'
        ? transferTransactions
        : transferTransactions.filter((t) => t.unitId === selectedTransferUnitFilter)
    }
    columns={transferTransactionColumns}
    keyField="transactionId"
    loading={loading}
    emptyMessage="No transfer transactions found. Add your first transaction to get started."
    actions={transactionActions}
    cellClassName="px-3 py-3 whitespace-nowrap text-sm text-gray-900"
    className="border-0 shadow-none"
  />
</Card>
      </div>

      {/* Transaction Form Dialog */}
      <Dialog open={showForm} onOpenChange={setShowForm}>
        <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Plus size={20} />
              {selectedTransaction
                ? 'Edit Transaction'
                : `New ${
                    transactionType === 'dispatch' ? 'Dispense' : 'Purchase'
                  }`}
            </DialogTitle>
          </DialogHeader>
          <div className="mt-4">
            {transactionType === 'dispatch' ? (
              <DispenseForm
                companyId={companyId}
                userId={uid || 'unknown'}
                companyName={companyName}
                vatNo={vatNo}
                storageUnits={[...storageUnits, ...transferUnits]}
                vehicles={vehicles}
                drivers={drivers}
                areas={areas}
                workDescriptions={workDescriptions}
                productTypes={productTypes}
                onSuccess={(unitId) => handleTransactionSuccess(unitId)}
                onCancel={() => setShowForm(false)}
                transactionId={selectedTransaction?.transactionId || ''}
              />
            ) : (
              <TransactionForm
                companyId={companyId}
                userId={uid || 'unknown'}
                companyName={companyName}
                vatNo={vatNo}
                storageUnits={[...storageUnits, ...transferUnits]}
                vehicles={vehicles}
                drivers={drivers}
                areas={areas}
                workDescriptions={workDescriptions}
                productTypes={productTypes}
                onSuccess={(unitId) => handleTransactionSuccess(unitId)}
                onCancel={() => setShowForm(false)}
                transactionId={selectedTransaction?.transactionId || ''}
              />
            )}
          </div>
        </DialogContent>
      </Dialog>
      <ConfirmationDialog
        isOpen={confirmDialog.isOpen}
        onClose={() => setConfirmDialog((prev) => ({ ...prev, isOpen: false }))}
        onConfirm={confirmDialog.onConfirm}
        title={confirmDialog.title}
        message={confirmDialog.message}
        type={confirmDialog.type}
        confirmText={confirmDialog.type === 'archive' ? 'Archive' : 'Delete'}
      />
    </>
  );
};

export default TransactionsPage;
