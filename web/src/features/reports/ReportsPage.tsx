import React, {
  useState,
  useEffect,
  useCallback,
  useMemo,
  useRef,
} from 'react';
import { toast } from 'sonner';
import { Plus } from 'lucide-react';
import FormButton from '@/components/ui/forms/FormButton';
import { checkPermission } from '@/services/permissionsService';
import { useAuthStore } from '@/stores/useAuthStore';
import {
  generateStorageUnitReport,
  generateDriverUsageReport,
  generateConsumptionAnalysisReport,
  generateRebateEstimateReport,
  generatePurchaseSummaryReport,
  generateDispenseSummaryReport,
  generateReasonBasedReport,
  generateSARSReport,
  type StorageUnitReport,
  type DriverUsageReport,
  type ConsumptionAnalysisReport,
  type RebateEstimateReport,
  type PurchaseSummaryReport,
  type DispenseSummaryReport,
  type ReasonBasedReport,
  type SARSReport,
} from '@/features/reports/services/reportingService';
import {
  printReport,
  formatCurrency,
  formatDate,
  formatNumber,
  exportFullReportsToExcel,
  exportFullReportsToPdf,
  exportToExcel,
  exportSARSReportToExcel,
  exportSARSReportToPdf,
  exportGenericReportToPdf,
  exportGroupedUnitReportsToExcel,
  exportGroupedGenericReportToPdf,
  getBase64FromUrl,
} from '@/features/reports/services/reportTransformationService';
import DynamicTable, {
  type TableColumn,
} from '@/components/ui/data-table/DynamicTable';
import PageHeader from '@/features/reports/components/PageHeader';
import ReportCard from '@/features/reports/components/ReportCard';
import { Card } from '@/components/ui/primitives/card';
import ReportFilters from '@/features/reports/components/ReportFilters';
import { storageUnitColumns } from '@/features/reports/components/columns/StorageUnitColumns';
import { transferUnitColumns } from '@/features/reports/components/columns/TransferUnitColumns';
import { purchaseColumns } from '@/features/reports/components/columns/PurchasesColumn';
import { dispenseColumns } from '@/features/reports/components/columns/DispensedColumn';
import { reason1AreaColumns } from '@/features/reports/components/columns/Reason1AreaColumns';
import { reason2WorkTypeColumns } from '@/features/reports/components/columns/Reason2WorkType';
import { reason3ProduceColumns } from '@/features/reports/components/columns/Reason3ProduceColumn';
import {
  sarsStorageColumns,
  sarsStorageTableColumns,
} from '@/features/reports/components/columns/SarsStorageColumns';
import { rebateReportColumns } from '@/features/reports/components/columns/RebateReportColumn';
import { driverUsageColumns } from '@/features/reports/components/columns/DriverUsageColumns';
import { consumptionColumns } from '@/features/reports/components/columns/ConsumptionColumn';
import {
  sarsTransferColumn,
  sarsTransferTableColumns,
} from '@/features/reports/components/columns/SarsTransferColumn';
import {
  doc,
  getDoc,
  Timestamp,
  collection,
  query,
  where,
  getDocs,
} from 'firebase/firestore';
import { db } from '@/config/firebase';
import type { Company } from '@/types/company';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/primitives/dialog';
import ConfirmationDialog from '@/components/ui/forms/ConfirmationDialog';
import { DispenseForm } from '@/features/transactions/components/DispenseForm';
import { TransactionForm } from '@/features/transactions/components/TransactionForm';
import type {
  Transaction,
  StorageUnit,
  TransactionVehicle,
  TransactionUser,
} from '@/types/transactions';
import {
  deleteTransaction,
  getCurrentFuelPrice,
} from '@/features/transactions/services/transactionService';
import { workDescriptionService } from '@/features/catalog/services/workDescriptionService';
import { productTypeService } from '@/features/catalog/services/productTypeService';

interface ReportsPageProps {
  companyId: string;
}

const ReportsPage: React.FC<ReportsPageProps> = ({
  companyId,
}) => {
  const { uid, role } = useAuthStore();

  const exportLogoBase64Ref = useRef<string | null>(null);
  const getExportLogoBase64 = useCallback(async () => {
    if (exportLogoBase64Ref.current) return exportLogoBase64Ref.current;
    const base64 = await getBase64FromUrl(`/Logo.png?v=${Date.now()}`);
    exportLogoBase64Ref.current = base64;
    return base64;
  }, []);

  // State management
  const [loading, setLoading] = useState(false);
  const [permissions, setPermissions] = useState<{
    canView?: boolean;
    canGenerateReports?: boolean;
  }>({});

  // Report data
  const [storageUnitReportsByUnit, setStorageUnitReportsByUnit] = useState<
    { unitId: string; report: StorageUnitReport }[]
  >([]);
  const [transferUnitReportsByUnit, setTransferUnitReportsByUnit] = useState<
    { unitId: string; report: StorageUnitReport }[]
  >([]);
  const [driverUsageReport, setDriverUsageReport] =
    useState<DriverUsageReport | null>(null);
  const [consumptionReport, setConsumptionReport] =
    useState<ConsumptionAnalysisReport | null>(null);
  const [rebateReport, setRebateReport] = useState<RebateEstimateReport | null>(
    null,
  );

  // New report data states
  const [purchaseSummaryReport, setPurchaseSummaryReport] =
    useState<PurchaseSummaryReport | null>(null);
  const [dispenseSummaryReport, setDispenseSummaryReport] =
    useState<DispenseSummaryReport | null>(null);
  const [areaReport, setAreaReport] = useState<ReasonBasedReport | null>(null);
  const [workTypeReport, setWorkTypeReport] =
    useState<ReasonBasedReport | null>(null);
  const [produceReport, setProduceReport] = useState<ReasonBasedReport | null>(
    null,
  );
  const [storageUnitSARSReports, setStorageUnitSARSReports] = useState<
    SARSReport[]
  >([]);
  const [transferUnitSARSReports, setTransferUnitSARSReports] = useState<
    SARSReport[]
  >([]);

  const [consumptionDetailsOpen, setConsumptionDetailsOpen] = useState(false);
  const [selectedConsumptionRow, setSelectedConsumptionRow] = useState<
    ConsumptionAnalysisReport['vehicles'][number] | null
  >(null);

  // Tab state for SARS reports
  const [selectedStorageTab, setSelectedStorageTab] = useState<string>('');
  const [selectedTransferTab, setSelectedTransferTab] = useState<string>('');

  // Tab state for Storage/Transfer Unit tables
  const [selectedStorageUnitTab, setSelectedStorageUnitTab] =
    useState<string>('');
  const [selectedTransferUnitTab, setSelectedTransferUnitTab] =
    useState<string>('');

  // Filter state
  const [dateRange, setDateRange] = useState<{
    startDate: Date;
    endDate: Date;
  }>({
    startDate: new Date(new Date().getFullYear(), new Date().getMonth(), 1), // Today
    endDate: new Date(), // Today
  });

  //ui
  const [showForm, setShowForm] = useState(false);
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

  //Form
  const [companyName, setCompanyName] = useState<string>('');
  const [vatNo, setVatNo] = useState<string>('');
  const [selectedTransaction, setSelectedTransaction] =
    useState<Transaction | null>(null);

  type ReasonOption = { id: string; name: string };
  //Dropdown Data
  const [storageUnits, setStorageUnits] = useState<StorageUnit[]>([]);
  const [transferUnits, setTransferUnits] = useState<StorageUnit[]>([]);
  const [vehicles, setVehicles] = useState<TransactionVehicle[]>([]);
  const [drivers, setDrivers] = useState<TransactionUser[]>([]);
  const [areas, setAreas] = useState<ReasonOption[]>([]);
  const [workDescriptions, setWorkDescriptions] = useState<ReasonOption[]>([]);
  const [productTypes, setProductTypes] = useState<ReasonOption[]>([]);

  const sortedStorageUnits = useMemo(() => {
    return [...storageUnits].sort((a, b) => {
      const aSec = (a.createdAt as any)?.seconds ?? 0;
      const bSec = (b.createdAt as any)?.seconds ?? 0;
      if (aSec !== bSec) return aSec - bSec;
      const aNs = (a.createdAt as any)?.nanoseconds ?? 0;
      const bNs = (b.createdAt as any)?.nanoseconds ?? 0;
      return aNs - bNs;
    });
  }, [storageUnits]);

  const sortedTransferUnits = useMemo(() => {
    return [...transferUnits].sort((a, b) => {
      const aSec = (a.createdAt as any)?.seconds ?? 0;
      const bSec = (b.createdAt as any)?.seconds ?? 0;
      if (aSec !== bSec) return aSec - bSec;
      const aNs = (a.createdAt as any)?.nanoseconds ?? 0;
      const bNs = (b.createdAt as any)?.nanoseconds ?? 0;
      return aNs - bNs;
    });
  }, [transferUnits]);

  useEffect(() => {
    if (sortedStorageUnits.length === 0) return;
    const firstId = sortedStorageUnits[0].id;
    const isValid = sortedStorageUnits.some((u) => u.id === selectedStorageTab);
    if (!selectedStorageTab || !isValid) {
      setSelectedStorageTab(firstId);
    }
  }, [sortedStorageUnits, selectedStorageTab]);

  useEffect(() => {
    if (sortedTransferUnits.length === 0) return;
    const firstId = sortedTransferUnits[0].id;
    const isValid = sortedTransferUnits.some(
      (u) => u.id === selectedTransferTab,
    );
    if (!selectedTransferTab || !isValid) {
      setSelectedTransferTab(firstId);
    }
  }, [sortedTransferUnits, selectedTransferTab]);

  useEffect(() => {
    if (sortedStorageUnits.length === 0) return;
    const firstId = sortedStorageUnits[0].id;
    const isValid = sortedStorageUnits.some(
      (u) => u.id === selectedStorageUnitTab,
    );
    if (!selectedStorageUnitTab || !isValid) {
      setSelectedStorageUnitTab(firstId);
    }
  }, [sortedStorageUnits, selectedStorageUnitTab]);

  useEffect(() => {
    if (sortedTransferUnits.length === 0) return;
    const firstId = sortedTransferUnits[0].id;
    const isValid = sortedTransferUnits.some(
      (u) => u.id === selectedTransferUnitTab,
    );
    if (!selectedTransferUnitTab || !isValid) {
      setSelectedTransferUnitTab(firstId);
    }
  }, [sortedTransferUnits, selectedTransferUnitTab]);

  useEffect(() => {
    if (sortedStorageUnits.length > 0) return;
    if (selectedStorageTab) return;
    const firstFromReport =
      storageUnitSARSReports[0]?.transactions?.[0]?.unitId;
    if (firstFromReport) {
      setSelectedStorageTab(firstFromReport);
    }
  }, [sortedStorageUnits.length, selectedStorageTab, storageUnitSARSReports]);

  useEffect(() => {
    if (sortedTransferUnits.length > 0) return;
    if (selectedTransferTab) return;
    const firstFromReport =
      transferUnitSARSReports[0]?.transactions?.[0]?.unitId;
    if (firstFromReport) {
      setSelectedTransferTab(firstFromReport);
    }
  }, [
    sortedTransferUnits.length,
    selectedTransferTab,
    transferUnitSARSReports,
  ]);

  // Load user permissions
  useEffect(() => {
    const loadPermissions = async () => {
      if (!uid) {
        return;
      }

      try {
        const [canView, canGenerateReports] = await Promise.all([
          checkPermission(uid, companyId, 'canViewReports'),
          checkPermission(uid, companyId, 'canGenerateReports'),
        ]);

        setPermissions({
          canView: canView.hasPermission,
          canGenerateReports: canGenerateReports.hasPermission,
        });
      } catch (error) {
        console.error('Error loading permissions:', error);
        toast.error('Failed to load user permissions');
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

        const selectedProductIds = new Set(
          extractIds((profile as any)?.productTypes),
        );
        setProductTypes(
          allProductTypes
            .filter((p) => selectedProductIds.has(p.id))
            .map((p) => ({ id: p.id, name: p.name })),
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

  useEffect(() => {
    loadCompanyData();
  }, [loadCompanyData]);

  // Load reports data
  const loadReports = useCallback(async () => {
    if (!uid || !permissions.canView) return;

    try {
      setLoading(true);

      // -----------------------------
      // Load available units
      // -----------------------------
      let storageUnits: any[] = [];
      let transferUnits: any[] = [];

      try {
        const { unitService } = await import(
          '@/features/catalog/services/unitService'
        );
        const availableUnits = await unitService.getUnitsByCompany(
          companyId,
          true,
        );

        storageUnits = availableUnits.filter((u) => u.type === 'storage');
        transferUnits = availableUnits.filter((u) => u.type === 'transfer');
      } catch (err) {
        console.warn(
          'Could not load units, skipping unit-specific reports:',
          err,
        );
      }

      // -----------------------------
      // Global reports (NO unitId)
      // -----------------------------
      const globalReportsPromise = Promise.all([
        generateDriverUsageReport(companyId, {
          reportType: 'driver_usage',
          dateRange,
        }),

        generateConsumptionAnalysisReport(companyId, {
          reportType: 'consumption_analysis',
          dateRange,
        }),

        generateRebateEstimateReport(companyId, {
          reportType: 'rebate_estimate',
          dateRange,
        }),

        generatePurchaseSummaryReport(companyId, {
          reportType: 'purchase_summary',
          dateRange,
        }),

        generateDispenseSummaryReport(companyId, {
          reportType: 'dispatch_summary',
          dateRange,
        }),

        generateReasonBasedReport(
          companyId,
          { reportType: 'dispatch_summary', dateRange },
          'area',
        ),

        generateReasonBasedReport(
          companyId,
          { reportType: 'dispatch_summary', dateRange },
          'workType',
        ),

        generateReasonBasedReport(
          companyId,
          { reportType: 'dispatch_summary', dateRange },
          'produce',
        ),
      ]);

      // -----------------------------
      // Storage unit reports
      // -----------------------------
      const storageUnitReportsByUnitPromise =
        storageUnits.length > 0
          ? Promise.all(
              storageUnits.map((unit) =>
                generateStorageUnitReport(companyId, {
                  reportType: 'storage_unit',
                  dateRange,
                  unitId: unit.id,
                })
                  .then((report) => ({ unitId: unit.id, report }))
                  .catch((err) => {
                    console.warn(`Storage unit report failed: ${unit.id}`, err);
                    return null;
                  }),
              ),
            ).then(
              (items) =>
                items.filter(Boolean) as {
                  unitId: string;
                  report: StorageUnitReport;
                }[],
            )
          : Promise.resolve([]);

      // -----------------------------
      // Transfer unit reports
      // -----------------------------
      const transferUnitReportsByUnitPromise =
        transferUnits.length > 0
          ? Promise.all(
              transferUnits.map((unit) =>
                generateStorageUnitReport(companyId, {
                  reportType: 'transfer_unit',
                  dateRange,
                  unitId: unit.id,
                })
                  .then((report) => ({ unitId: unit.id, report }))
                  .catch((err) => {
                    console.warn(
                      `Transfer unit report failed: ${unit.id}`,
                      err,
                    );
                    return null;
                  }),
              ),
            ).then(
              (items) =>
                items.filter(Boolean) as {
                  unitId: string;
                  report: StorageUnitReport;
                }[],
            )
          : Promise.resolve([]);

      // -----------------------------
      // SARS reports
      // -----------------------------
      const storageUnitSARSPromise =
        storageUnits.length > 0
          ? generateSARSReport(
              companyId,
              {
                reportType: 'storage_unit',
                dateRange,
                unitId: storageUnits[0].id,
              },
              'storage',
            )
          : Promise.resolve(null);

      const transferUnitSARSPromise =
        transferUnits.length > 0
          ? generateSARSReport(
              companyId,
              {
                reportType: 'transfer_unit',
                dateRange,
                unitId: transferUnits[0].id,
              },
              'transfer',
            )
          : Promise.resolve(null);

      // -----------------------------
      // Await everything
      // -----------------------------
      const [
        driverUsage,
        consumption,
        rebate,
        purchaseSummary,
        dispenseSummary,
        areaReport,
        workTypeReport,
        produceReport,
      ] = await globalReportsPromise;

      const [
        storageUnitSARS,
        transferUnitSARS,
        storageUnitReportsByUnit,
        transferUnitReportsByUnit,
      ] = await Promise.all([
        storageUnitSARSPromise,
        transferUnitSARSPromise,
        storageUnitReportsByUnitPromise,
        transferUnitReportsByUnitPromise,
      ]);

      // -----------------------------
      // Set state
      // -----------------------------
      setDriverUsageReport(driverUsage);
      setConsumptionReport(consumption);
      setRebateReport(rebate);
      setPurchaseSummaryReport(purchaseSummary);
      setDispenseSummaryReport(dispenseSummary);
      setAreaReport(areaReport);
      setWorkTypeReport(workTypeReport);
      setProduceReport(produceReport);
      setStorageUnitReportsByUnit(storageUnitReportsByUnit);
      setTransferUnitReportsByUnit(transferUnitReportsByUnit);
      setStorageUnitSARSReports(storageUnitSARS ? [storageUnitSARS] : []);
      setTransferUnitSARSReports(transferUnitSARS ? [transferUnitSARS] : []);

      // Selected SARS tabs are driven by createdAt sorting (see effects above)
    } catch (error) {
      console.error('Error loading reports:', error);

      const message =
        error instanceof Error ? error.message : 'Unknown error occurred';

      if (message.includes('Missing or insufficient permissions')) {
        toast.error('You do not have permission to access reports.');
      } else if (message.includes('Limit value')) {
        toast.error('Too many transactions. Please shorten the date range.');
      } else if (message.includes('Storage unit not found')) {
        toast.error('Storage unit configuration issue.');
      } else {
        toast.error(`Failed to load reports: ${message}`);
      }
    } finally {
      setLoading(false);
    }
  }, [uid, permissions, companyId, dateRange, role]);

  useEffect(() => {
    loadReports();
  }, [loadReports]);

  /*PRINT AND CSV */
  const moveColumnBeforeActions = useCallback(
    (cols: TableColumn<any>[], key: string) => {
      const idx = cols.findIndex((c) => c.key === key);
      if (idx === -1) return cols;

      const picked = cols[idx];
      const remaining = cols.filter((_c, i) => i !== idx);
      const actionsIdx = remaining.findIndex((c) => c.key === 'actions');

      if (actionsIdx === -1) {
        return [...remaining, picked];
      }

      return [
        ...remaining.slice(0, actionsIdx),
        picked,
        ...remaining.slice(actionsIdx),
      ];
    },
    [],
  );

  const getReportColumnsByName = (reportName: string): TableColumn<any>[] => {
    switch (reportName) {
      case 'Storage Unit':
        return moveColumnBeforeActions(
          storageUnitColumns(
            () => {},
            () => {},
          ),
          'closingBalance',
        );
      case 'Transfer Unit':
        return moveColumnBeforeActions(
          transferUnitColumns(
            () => {},
            () => {},
          ),
          'closingBalance',
        );
      case 'Driver Usage':
        return driverUsageColumns;
      case 'Transaction Consumption':
        return consumptionColumns();
      case 'Purchases':
        return purchaseColumns;
      case 'Dispensed':
        return dispenseColumns;
      case 'Reason 1: Area':
        return reason1AreaColumns;
      case 'Reason 2: Work Type':
        return reason2WorkTypeColumns;
      case 'Reason 3: Produce Type':
        return reason3ProduceColumns;
      case 'Storage Unit SARS Report':
        return sarsStorageColumns;
      case 'Transfer Unit SARS Report':
        return sarsTransferColumn;
      case 'Estimated Rebate Report':
        return rebateReportColumns;
      default:
        console.warn(`Unknown report name: ${reportName}`);
        return []; // Or throw an error if you prefer
    }
  };

  // Export functions
  const handleExport = useCallback(
    (
      reportData: any[] | undefined,
      reportName: string,
      format: 'excel' | 'print',
    ) => {
      void (async () => {
        const safeReportData = Array.isArray(reportData) ? reportData : [];
        const columns = getReportColumnsByName(reportName);
        const fileBaseName = `${reportName}_${formatDate(new Date(), 'ISO')}`;

        if (format === 'excel') {
          const logoBase64 = await getExportLogoBase64();
          exportToExcel({
            filename: fileBaseName,
            data: safeReportData,
            columns,
            logoBase64,
          });
          toast.success(`${reportName} exported to Excel`);
          return;
        }

        if (reportName === 'Storage Unit') {
          const logoBase64 = await getExportLogoBase64();

          const pdfBlob = await exportGenericReportToPdf({
            data: safeReportData,
            columns,
            title: `${reportName} Report`,
            logoBase64,
            dateRange,
          });

          const url = URL.createObjectURL(pdfBlob);
          const pdfFilename = `${fileBaseName}.pdf`;
          const w = window.open('', '_blank');

          if (w) {
            w.document.open();
            w.document.write(`
              <html>
                <head>
                  <title>${pdfFilename}</title>
                  <style>
                    html, body { margin: 0; padding: 0; height: 100%; }
                    .bar {
                      height: 44px;
                      display: flex;
                      align-items: center;
                      justify-content: space-between;
                      padding: 0 12px;
                      border-bottom: 1px solid #e5e7eb;
                      font-family: Arial, sans-serif;
                      font-size: 12px;
                    }
                    .bar a {
                      text-decoration: none;
                      color: #111827;
                      border: 1px solid #d1d5db;
                      padding: 6px 10px;
                      border-radius: 6px;
                      background: #fff;
                    }
                    .frame { width: 100%; height: calc(100% - 44px); border: 0; }
                  </style>
                </head>
                <body>
                  <div class="bar">
                    <div>${reportName}</div>
                    <a href="${url}" download="${pdfFilename}">Download PDF</a>
                  </div>
                  <iframe class="frame" src="${url}"></iframe>
                </body>
              </html>
            `);
            w.document.close();
          } else {
            window.open(url, '_blank');
          }

          setTimeout(() => URL.revokeObjectURL(url), 60_000);
          return;
        }

        if (reportName === 'Transfer Unit') {
          const logoBase64 = await getExportLogoBase64();

          const pdfBlob = await exportGenericReportToPdf({
            data: safeReportData,
            columns,
            title: `${reportName} Report`,
            logoBase64,
            dateRange,
          });

          const url = URL.createObjectURL(pdfBlob);
          const pdfFilename = `${fileBaseName}.pdf`;
          const w = window.open('', '_blank');

          if (w) {
            w.document.open();
            w.document.write(`
              <html>
                <head>
                  <title>${pdfFilename}</title>
                  <style>
                    html, body { margin: 0; padding: 0; height: 100%; }
                    .bar {
                      height: 44px;
                      display: flex;
                      align-items: center;
                      justify-content: space-between;
                      padding: 0 12px;
                      border-bottom: 1px solid #e5e7eb;
                      font-family: Arial, sans-serif;
                      font-size: 12px;
                    }
                    .bar a {
                      text-decoration: none;
                      color: #111827;
                      border: 1px solid #d1d5db;
                      padding: 6px 10px;
                      border-radius: 6px;
                      background: #fff;
                    }
                    .frame { width: 100%; height: calc(100% - 44px); border: 0; }
                  </style>
                </head>
                <body>
                  <div class="bar">
                    <div>${reportName}</div>
                    <a href="${url}" download="${pdfFilename}">Download PDF</a>
                  </div>
                  <iframe class="frame" src="${url}"></iframe>
                </body>
              </html>
            `);
            w.document.close();
          } else {
            window.open(url, '_blank');
          }

          setTimeout(() => URL.revokeObjectURL(url), 60_000);
          return;
        }

        if (reportName === 'Driver Usage') {
          const logoBase64 = await getExportLogoBase64();

          const pdfBlob = await exportGenericReportToPdf({
            data: safeReportData,
            columns,
            title: `${reportName} Report`,
            logoBase64,
            dateRange,
          });

          const url = URL.createObjectURL(pdfBlob);
          const pdfFilename = `${fileBaseName}.pdf`;
          const w = window.open('', '_blank');

          if (w) {
            w.document.open();
            w.document.write(`
              <html>
                <head>
                  <title>${pdfFilename}</title>
                  <style>
                    html, body { margin: 0; padding: 0; height: 100%; }
                    .bar {
                      height: 44px;
                      display: flex;
                      align-items: center;
                      justify-content: space-between;
                      padding: 0 12px;
                      border-bottom: 1px solid #e5e7eb;
                      font-family: Arial, sans-serif;
                      font-size: 12px;
                    }
                    .bar a {
                      text-decoration: none;
                      color: #111827;
                      border: 1px solid #d1d5db;
                      padding: 6px 10px;
                      border-radius: 6px;
                      background: #fff;
                    }
                    .frame { width: 100%; height: calc(100% - 44px); border: 0; }
                  </style>
                </head>
                <body>
                  <div class="bar">
                    <div>${reportName}</div>
                    <a href="${url}" download="${pdfFilename}">Download PDF</a>
                  </div>
                  <iframe class="frame" src="${url}"></iframe>
                </body>
              </html>
            `);
            w.document.close();
          } else {
            window.open(url, '_blank');
          }

          setTimeout(() => URL.revokeObjectURL(url), 60_000);
          return;
        }

        if (reportName === 'Transaction Consumption') {
          const logoBase64 = await getExportLogoBase64();

          const pdfBlob = await exportGenericReportToPdf({
            data: safeReportData,
            columns,
            title: `${reportName} Report`,
            logoBase64,
            dateRange,
          });

          const url = URL.createObjectURL(pdfBlob);
          const pdfFilename = `${fileBaseName}.pdf`;
          const w = window.open('', '_blank');

          if (w) {
            w.document.open();
            w.document.write(`
              <html>
                <head>
                  <title>${pdfFilename}</title>
                  <style>
                    html, body { margin: 0; padding: 0; height: 100%; }
                    .bar {
                      height: 44px;
                      display: flex;
                      align-items: center;
                      justify-content: space-between;
                      padding: 0 12px;
                      border-bottom: 1px solid #e5e7eb;
                      font-family: Arial, sans-serif;
                      font-size: 12px;
                    }
                    .bar a {
                      text-decoration: none;
                      color: #111827;
                      border: 1px solid #d1d5db;
                      padding: 6px 10px;
                      border-radius: 6px;
                      background: #fff;
                    }
                    .frame { width: 100%; height: calc(100% - 44px); border: 0; }
                  </style>
                </head>
                <body>
                  <div class="bar">
                    <div>${reportName}</div>
                    <a href="${url}" download="${pdfFilename}">Download PDF</a>
                  </div>
                  <iframe class="frame" src="${url}"></iframe>
                </body>
              </html>
            `);
            w.document.close();
          } else {
            window.open(url, '_blank');
          }

          setTimeout(() => URL.revokeObjectURL(url), 60_000);
          return;
        }

        if (reportName === 'Purchases') {
          const logoBase64 = await getExportLogoBase64();

          const pdfBlob = await exportGenericReportToPdf({
            data: safeReportData,
            columns,
            title: `${reportName} Report`,
            logoBase64,
            dateRange,
          });

          const url = URL.createObjectURL(pdfBlob);
          const pdfFilename = `${fileBaseName}.pdf`;
          const w = window.open('', '_blank');

          if (w) {
            w.document.open();
            w.document.write(`
              <html>
                <head>
                  <title>${pdfFilename}</title>
                  <style>
                    html, body { margin: 0; padding: 0; height: 100%; }
                    .bar {
                      height: 44px;
                      display: flex;
                      align-items: center;
                      justify-content: space-between;
                      padding: 0 12px;
                      border-bottom: 1px solid #e5e7eb;
                      font-family: Arial, sans-serif;
                      font-size: 12px;
                    }
                    .bar a {
                      text-decoration: none;
                      color: #111827;
                      border: 1px solid #d1d5db;
                      padding: 6px 10px;
                      border-radius: 6px;
                      background: #fff;
                    }
                    .frame { width: 100%; height: calc(100% - 44px); border: 0; }
                  </style>
                </head>
                <body>
                  <div class="bar">
                    <div>${reportName}</div>
                    <a href="${url}" download="${pdfFilename}">Download PDF</a>
                  </div>
                  <iframe class="frame" src="${url}"></iframe>
                </body>
              </html>
            `);
            w.document.close();
          } else {
            window.open(url, '_blank');
          }

          setTimeout(() => URL.revokeObjectURL(url), 60_000);
          return;
        }

        if (reportName === 'Dispensed') {
          const logoBase64 = await getExportLogoBase64();

          const pdfBlob = await exportGenericReportToPdf({
            data: safeReportData,
            columns,
            title: `${reportName} Report`,
            logoBase64,
            dateRange,
          });

          const url = URL.createObjectURL(pdfBlob);
          const pdfFilename = `${fileBaseName}.pdf`;
          const w = window.open('', '_blank');

          if (w) {
            w.document.open();
            w.document.write(`
              <html>
                <head>
                  <title>${pdfFilename}</title>
                  <style>
                    html, body { margin: 0; padding: 0; height: 100%; }
                    .bar {
                      height: 44px;
                      display: flex;
                      align-items: center;
                      justify-content: space-between;
                      padding: 0 12px;
                      border-bottom: 1px solid #e5e7eb;
                      font-family: Arial, sans-serif;
                      font-size: 12px;
                    }
                    .bar a {
                      text-decoration: none;
                      color: #111827;
                      border: 1px solid #d1d5db;
                      padding: 6px 10px;
                      border-radius: 6px;
                      background: #fff;
                    }
                    .frame { width: 100%; height: calc(100% - 44px); border: 0; }
                  </style>
                </head>
                <body>
                  <div class="bar">
                    <div>${reportName}</div>
                    <a href="${url}" download="${pdfFilename}">Download PDF</a>
                  </div>
                  <iframe class="frame" src="${url}"></iframe>
                </body>
              </html>
            `);
            w.document.close();
          } else {
            window.open(url, '_blank');
          }

          setTimeout(() => URL.revokeObjectURL(url), 60_000);
          return;
        }

        if (reportName === 'Reason 1: Area') {
          const logoBase64 = await getExportLogoBase64();

          const pdfBlob = await exportGenericReportToPdf({
            data: safeReportData,
            columns,
            title: `${reportName} Report`,
            logoBase64,
            dateRange,
          });

          const url = URL.createObjectURL(pdfBlob);
          const pdfFilename = `${fileBaseName}.pdf`;
          const w = window.open('', '_blank');

          if (w) {
            w.document.open();
            w.document.write(`
              <html>
                <head>
                  <title>${pdfFilename}</title>
                  <style>
                    html, body { margin: 0; padding: 0; height: 100%; }
                    .bar {
                      height: 44px;
                      display: flex;
                      align-items: center;
                      justify-content: space-between;
                      padding: 0 12px;
                      border-bottom: 1px solid #e5e7eb;
                      font-family: Arial, sans-serif;
                      font-size: 12px;
                    }
                    .bar a {
                      text-decoration: none;
                      color: #111827;
                      border: 1px solid #d1d5db;
                      padding: 6px 10px;
                      border-radius: 6px;
                      background: #fff;
                    }
                    .frame { width: 100%; height: calc(100% - 44px); border: 0; }
                  </style>
                </head>
                <body>
                  <div class="bar">
                    <div>${reportName}</div>
                    <a href="${url}" download="${pdfFilename}">Download PDF</a>
                  </div>
                  <iframe class="frame" src="${url}"></iframe>
                </body>
              </html>
            `);
            w.document.close();
          } else {
            window.open(url, '_blank');
          }

          setTimeout(() => URL.revokeObjectURL(url), 60_000);
          return;
        }

        if (reportName === 'Reason 2: Work Type') {
          const logoBase64 = await getExportLogoBase64();

          const pdfBlob = await exportGenericReportToPdf({
            data: safeReportData,
            columns,
            title: `${reportName} Report`,
            logoBase64,
            dateRange,
          });

          const url = URL.createObjectURL(pdfBlob);
          const pdfFilename = `${fileBaseName}.pdf`;
          const w = window.open('', '_blank');

          if (w) {
            w.document.open();
            w.document.write(`
              <html>
                <head>
                  <title>${pdfFilename}</title>
                  <style>
                    html, body { margin: 0; padding: 0; height: 100%; }
                    .bar {
                      height: 44px;
                      display: flex;
                      align-items: center;
                      justify-content: space-between;
                      padding: 0 12px;
                      border-bottom: 1px solid #e5e7eb;
                      font-family: Arial, sans-serif;
                      font-size: 12px;
                    }
                    .bar a {
                      text-decoration: none;
                      color: #111827;
                      border: 1px solid #d1d5db;
                      padding: 6px 10px;
                      border-radius: 6px;
                      background: #fff;
                    }
                    .frame { width: 100%; height: calc(100% - 44px); border: 0; }
                  </style>
                </head>
                <body>
                  <div class="bar">
                    <div>${reportName}</div>
                    <a href="${url}" download="${pdfFilename}">Download PDF</a>
                  </div>
                  <iframe class="frame" src="${url}"></iframe>
                </body>
              </html>
            `);
            w.document.close();
          } else {
            window.open(url, '_blank');
          }

          setTimeout(() => URL.revokeObjectURL(url), 60_000);
          return;
        }

        if (reportName === 'Reason 3: Produce Type') {
          const logoBase64 = await getExportLogoBase64();

          const pdfBlob = await exportGenericReportToPdf({
            data: safeReportData,
            columns,
            title: `${reportName} Report`,
            logoBase64,
            dateRange,
          });

          const url = URL.createObjectURL(pdfBlob);
          const pdfFilename = `${fileBaseName}.pdf`;
          const w = window.open('', '_blank');

          if (w) {
            w.document.open();
            w.document.write(`
              <html>
                <head>
                  <title>${pdfFilename}</title>
                  <style>
                    html, body { margin: 0; padding: 0; height: 100%; }
                    .bar {
                      height: 44px;
                      display: flex;
                      align-items: center;
                      justify-content: space-between;
                      padding: 0 12px;
                      border-bottom: 1px solid #e5e7eb;
                      font-family: Arial, sans-serif;
                      font-size: 12px;
                    }
                    .bar a {
                      text-decoration: none;
                      color: #111827;
                      border: 1px solid #d1d5db;
                      padding: 6px 10px;
                      border-radius: 6px;
                      background: #fff;
                    }
                    .frame { width: 100%; height: calc(100% - 44px); border: 0; }
                  </style>
                </head>
                <body>
                  <div class="bar">
                    <div>${reportName}</div>
                    <a href="${url}" download="${pdfFilename}">Download PDF</a>
                  </div>
                  <iframe class="frame" src="${url}"></iframe>
                </body>
              </html>
            `);
            w.document.close();
          } else {
            window.open(url, '_blank');
          }

          setTimeout(() => URL.revokeObjectURL(url), 60_000);
          return;
        }

        if (reportName === 'Estimated Rebate Report') {
          const logoBase64 = await getExportLogoBase64();

          const pdfBlob = await exportGenericReportToPdf({
            data: safeReportData,
            columns,
            title: `${reportName} Report`,
            logoBase64,
            dateRange,
          });

          const url = URL.createObjectURL(pdfBlob);
          const pdfFilename = `${fileBaseName}.pdf`;
          const w = window.open('', '_blank');

          if (w) {
            w.document.open();
            w.document.write(`
              <html>
                <head>
                  <title>${pdfFilename}</title>
                  <style>
                    html, body { margin: 0; padding: 0; height: 100%; }
                    .bar {
                      height: 44px;
                      display: flex;
                      align-items: center;
                      justify-content: space-between;
                      padding: 0 12px;
                      border-bottom: 1px solid #e5e7eb;
                      font-family: Arial, sans-serif;
                      font-size: 12px;
                    }
                    .bar a {
                      text-decoration: none;
                      color: #111827;
                      border: 1px solid #d1d5db;
                      padding: 6px 10px;
                      border-radius: 6px;
                      background: #fff;
                    }
                    .frame { width: 100%; height: calc(100% - 44px); border: 0; }
                  </style>
                </head>
                <body>
                  <div class="bar">
                    <div>${reportName}</div>
                    <a href="${url}" download="${pdfFilename}">Download PDF</a>
                  </div>
                  <iframe class="frame" src="${url}"></iframe>
                </body>
              </html>
            `);
            w.document.close();
          } else {
            window.open(url, '_blank');
          }

          setTimeout(() => URL.revokeObjectURL(url), 60_000);
          return;
        }

        const logoBase64 = await getExportLogoBase64();
        const reportHtml = generateReportHTML(
          safeReportData,
          reportName,
          undefined,
          true,
          logoBase64,
        );
        printReport(reportHtml, reportName);
      })();
    },
    [dateRange, getExportLogoBase64],
  );
  const generateReportHTML = (
    reportData: any[] | undefined,
    reportName: string,
    customColumns?: TableColumn<any>[],
    wrapInHtml: boolean = true, // default is true for individual reports
    logoBase64?: string,
  ) => {
    const safeReportData = Array.isArray(reportData) ? reportData : [];
    const logoSrc = logoBase64
      ? `data:image/png;base64,${logoBase64}`
      : '/Logo.png';

    const columns = customColumns || getReportColumnsByName(reportName);

    const normalizeAreaUnitLabel = (raw: unknown): string => {
      if (typeof raw !== 'string') return '';
      const unit = raw.trim();
      if (!unit) return '';
      const lowered = unit.toLowerCase();
      if (lowered === 'l/ha' || lowered === 'ha') return 'Ha';
      if (lowered === 'l/hr' || lowered === 'hr') return 'Hr';
      if (lowered === 'l/km' || lowered === 'km') return 'Km';
      return unit;
    };

    const buildTable = () => {
      const headers = columns
        .filter((col) => col.key !== 'actions')
        .map(
          (col) =>
            `<th style="text-align:${col.align === 'right' ? 'right' : 'left'}">${col.header}</th>`,
        )
        .join('');

      const rows = safeReportData
        .map((row, rowIndex) => {
          const rowHtml = columns
            .filter((col) => col.key !== 'actions')
            .map((col) => {
              let value = col.render
                ? col.render(row[col.key], row, rowIndex)
                : row[col.key];

              if (React.isValidElement(value)) {
                // PRINT SAFE FALLBACKS
                if (col.key === 'reason1Area') {
                  const area = row?.dispenses?.reason1Area;
                  if (area && typeof area === 'object') {
                    const unitLabel = normalizeAreaUnitLabel(
                      (area as any).unit,
                    );
                    const usageLabel = unitLabel ? `L/${unitLabel}` : 'L/unit';
                    const usageValue =
                      typeof (area as any).usage === 'number' &&
                      Number.isFinite((area as any).usage)
                        ? `${formatNumber((area as any).usage)} ${usageLabel}`
                        : '-';
                    const sizeValue =
                      typeof (area as any).size === 'number' &&
                      Number.isFinite((area as any).size)
                        ? `${formatNumber((area as any).size)} ${unitLabel || ''}`.trim()
                        : '-';
                    value = `Area: ${(area as any).value || '-'} | Size: ${sizeValue} | Usage: ${usageValue}`;
                  } else {
                    value = '-';
                  }
                } else if (col.key === 'type') {
                  value = row[col.key] === 'purchase' ? 'Purchase' : 'Dispense';
                } else if (
                  typeof row[col.key] === 'string' ||
                  typeof row[col.key] === 'number'
                ) {
                  value = row[col.key];
                } else {
                  value = '-';
                }
              }

              return `<td style="text-align:${col.align === 'right' ? 'right' : 'left'}">${value ?? '-'}</td>`;
            })
            .join('');

          return `<tr>${rowHtml}</tr>`;
        })
        .join('');

      return `
      <table>
        <thead><tr>${headers}</tr></thead>
        <tbody>${rows}</tbody>
      </table>
    `;
    };

    // Return just the table when used inside full report
    if (!wrapInHtml) {
      return buildTable();
    }

    // For individual prints, include full HTML document
    return `
    <html>
      <head>
        <title>${reportName}</title>
        <style>
          body {
            font-family: Arial, sans-serif;
            padding: 40px;
            color: #333;
          }
          .logo {
            text-align: center;
            margin-bottom: 20px;
          }
          .logo img {
            max-height: 80px;
          }
          .header {
            text-align: center;
            margin-bottom: 30px;
          }
          .header h1 {
            margin: 0;
            font-size: 24px;
          }
          .header p {
            margin: 4px 0;
            font-size: 14px;
            color: #666;
          }
          table {
            width: 100%;
            border-collapse: collapse;
            margin-top: 10px;
            font-size: 12px;
          }
          th, td {
            border: 1px solid #ccc;
            padding: 8px 10px;
          }
          th {
            background-color: #f0f0f0;
            text-transform: uppercase;
            font-size: 11px;
          }
          tr:nth-child(even) {
            background-color: #fafafa;
          }
        </style>
      </head>
      <body>
        <div class="logo">
          <img src="${logoSrc}" alt="FRSM Logo" />
        </div>
        <div class="header">
          <h1>${reportName} Report</h1>
          <p>Date Range: ${formatDate(dateRange.startDate)} - ${formatDate(dateRange.endDate)}</p>
        </div>
        ${buildTable()}
      </body>
    </html>
  `;
  };

  const handleExport2 = useCallback(
    async (
      reportData: any[] | undefined,
      reportName: string,
      format: 'excel' | 'print',
    ) => {
      const logoBase64 = await getExportLogoBase64();
      const safeReportData = Array.isArray(reportData) ? reportData : [];
      const columns = getReportColumnsByName(reportName);
      const fileBaseName = `${reportName}_${formatDate(new Date(), 'ISO')}`;

      const unitTypeForFuelPrice: 'storage' | 'transfer' = reportName.includes(
        'Transfer',
      )
        ? 'transfer'
        : 'storage';

      const getUnitFuelPrice = (unitId?: string) => {
        if (!unitId) return undefined;
        const unit =
          unitTypeForFuelPrice === 'transfer'
            ? transferUnits.find((u) => u.id === unitId)
            : storageUnits.find((u) => u.id === unitId);
        if (!unit) return undefined;
        try {
          return getCurrentFuelPrice(unit);
        } catch {
          return undefined;
        }
      };

      // ---------- EXCEL ----------
      if (format === 'excel') {
        if (
          reportName === 'Transfer Unit SARS Report' ||
          reportName === 'Storage Unit SARS Report'
        ) {
          const grouped = groupBy(
            safeReportData,
            (x) => x.unitId || x.unitName,
          );
          const sarsSheets = Object.entries(grouped).map(([key, rows]) => {
            const first = (rows as any[])[0];
            const unitId = first?.unitId;
            const unitName = first?.unitName || key;
            const openingBalance =
              typeof first?.openingBalance === 'number'
                ? first.openingBalance
                : undefined;
            const fuelPrice = getUnitFuelPrice(unitId);
            return {
              unitId,
              unitName,
              rows,
              openingBalance,
              fuelPrice,
            };
          });

          await exportSARSReportToExcel({
            groupedData: sarsSheets,
            filename: fileBaseName,
            logoBase64,
            dateRange,
            unitType: reportName.includes('Transfer') ? 'transfer' : 'storage',
            companyName,
          });

          toast.success(`${reportName} exported`);
          return;
        }

        await exportToExcel({
          filename: fileBaseName,
          data: safeReportData,
          columns,
          logoBase64,
        });

        toast.success(`${reportName} exported to Excel`);
        return;
      }

      // ---------- PRINT (PDF VIEWER) ----------
      if (
        reportName === 'Transfer Unit SARS Report' ||
        reportName === 'Storage Unit SARS Report'
      ) {
        const grouped = groupBy(safeReportData, (x) => x.unitId || x.unitName);
        const sarsSheets = Object.entries(grouped).map(([key, rows]) => {
          const first = (rows as any[])[0];
          const unitId = first?.unitId;
          const unitName = first?.unitName || key;
          const openingBalance =
            typeof first?.openingBalance === 'number'
              ? first.openingBalance
              : undefined;
          const fuelPrice = getUnitFuelPrice(unitId);
          return {
            unitId,
            unitName,
            rows: rows as any[],
            openingBalance,
            fuelPrice,
          };
        });

        const pdfBlob = await exportSARSReportToPdf({
          groupedData: sarsSheets,
          title: `${reportName} Report`,
          logoBase64,
          dateRange,
          unitType: reportName.includes('Transfer') ? 'transfer' : 'storage',
          companyName,
        });

        const url = URL.createObjectURL(pdfBlob);
        const pdfFilename = `${fileBaseName}.pdf`;

        const w = window.open('', '_blank');
        if (w) {
          w.document.open();
          w.document.write(`
            <html>
              <head>
                <title>${pdfFilename}</title>
                <style>
                  html, body { margin: 0; padding: 0; height: 100%; }
                  .bar {
                    height: 44px;
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    padding: 0 12px;
                    border-bottom: 1px solid #e5e7eb;
                    font-family: Arial, sans-serif;
                    font-size: 12px;
                  }
                  .bar a {
                    text-decoration: none;
                    color: #111827;
                    border: 1px solid #d1d5db;
                    padding: 6px 10px;
                    border-radius: 6px;
                    background: #fff;
                  }
                  .frame { width: 100%; height: calc(100% - 44px); border: 0; }
                </style>
              </head>
              <body>
                <div class="bar">
                  <div>${reportName}</div>
                  <a href="${url}" download="${pdfFilename}">Download PDF</a>
                </div>
                <iframe class="frame" src="${url}"></iframe>
              </body>
            </html>
          `);
          w.document.close();
        } else {
          window.open(url, '_blank');
        }

        setTimeout(() => URL.revokeObjectURL(url), 60_000);
        return;
      }

      const generateSARSPrintHTML = (
        rows: any[],
        title: string,
        logo: string,
      ) => {
        const grouped = groupBy(rows, (x: any) => x.unitName || '');
        const units = Object.entries(grouped).map(([unitName, unitRows]) => {
          const unitOpeningBalance =
            unitRows.length > 0 &&
            typeof unitRows[0]?.openingBalance === 'number'
              ? unitRows[0].openingBalance
              : 0;

          const unitTotalDispensed = unitRows.reduce(
            (sum: number, r: any) =>
              sum + (r?.dispenses?.totalLitresDispensed || 0),
            0,
          );

          const headers = `
            <tr>
              <th rowspan="2">Date</th>
              <th rowspan="2">Opening Balance</th>
              <th colspan="2">Purchase</th>
              <th>Reading</th>
              <th colspan="8">Dispense</th>
            </tr>
            <tr>
              <th>Invoice No</th>
              <th>Litres Received</th>
              <th>Total</th>
              <th>Litres Dispensed</th>
              <th>Driver</th>
              <th>Vehicle</th>
              <th>Reg</th>
              <th>Reason 1 (Farm)</th>
              <th>Reason 2 (Work Description)</th>
              <th>Reason 3 (Type)</th>
              <th>Total</th>
            </tr>
          `;

          const body = unitRows
            .map((r: any) => {
              const opening = r.openingBalance || 0;
              const received = r.purchases?.litresReceived || 0;
              const dispensed = r.dispenses?.totalLitresDispensed || 0;

              const readingTotalAtTime =
                received > 0 ? opening + received : opening;
              const closingBalance =
                typeof r.closingBalance === 'number'
                  ? r.closingBalance
                  : opening + received - dispensed;

              const vehicleType = r.dispenses?.vehicle || '';
              const regSerial = r.dispenses?.regSerial || '';
              const vehicleDisplay =
                vehicleType === 'Transfer Unit'
                  ? regSerial || vehicleType
                  : vehicleType || '';
              const regDisplay =
                vehicleType === 'Transfer Unit' ? '' : regSerial;

              const reason2 =
                r.dispenses?.reason2Description ||
                r.dispenses?.reasonDescription ||
                r.reason2Description ||
                r.reason2WorkDescription ||
                r.reasonDescription ||
                '';

              const values = [
                formatDate(r.date),
                formatNumber(opening),
                r.purchases?.invoiceNo || '',
                formatNumber(received),
                formatNumber(readingTotalAtTime),
                formatNumber(dispensed),
                r.dispenses?.driver || '',
                vehicleDisplay,
                regDisplay,
                r.dispenses?.reason1Area?.value || '',
                reason2,
                r.dispenses?.reason3Produce || '',
                formatNumber(closingBalance),
              ]
                .map((v) => `<td>${v || ''}</td>`)
                .join('');

              return `<tr>${values}</tr>`;
            })
            .join('');

          return `
            <section style="margin-top: 40px;">
              <h2 style="font-size: 16px; margin: 0 0 8px 0;">${unitName}</h2>

              <table style="width: 320px; margin-top: 0; margin-bottom: 10px;">
                <thead>
                  <tr>
                    <th style="text-transform:none; font-size: 11px;" colspan="2">Opening Balance</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td style="text-align:left; font-weight: bold;"></td>
                    <td style="text-align:right; font-weight: bold;">${formatNumber(unitOpeningBalance)}</td>
                  </tr>
                </tbody>
              </table>

              <table>
                <thead>${headers}</thead>
                <tbody>${body}</tbody>
              </table>

              <table style="width: 320px; margin-top: 10px;">
                <thead>
                  <tr>
                    <th style="text-transform:none; font-size: 11px;" colspan="2">Total Litres Dispensed</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td style="text-align:left; font-weight: bold;"></td>
                    <td style="text-align:right; font-weight: bold;">${formatNumber(unitTotalDispensed)}</td>
                  </tr>
                </tbody>
              </table>
            </section>
          `;
        });

        return `
          <html>
            <head>
              <title>${title}</title>
              <style>
                body { font-family: Arial, sans-serif; padding: 40px; color: #333; }
                .logo { text-align: center; margin-bottom: 20px; }
                .logo img { max-height: 80px; }
                .header { text-align: center; margin-bottom: 20px; }
                .header h1 { margin: 0; font-size: 24px; }
                .header p { margin: 4px 0; font-size: 14px; color: #666; }
                table { width: 100%; border-collapse: collapse; margin-top: 10px; font-size: 11px; }
                th, td { border: 1px solid #ccc; padding: 6px 8px; vertical-align: top; }
                th { background-color: #f0f0f0; text-transform: uppercase; font-size: 10px; }
                tr:nth-child(even) { background-color: #fafafa; }
              </style>
            </head>
            <body>
              <div class="logo">
                <img src="data:image/png;base64,${logo}" alt="FRSM Logo" />
              </div>
              <div class="header">
                <h1>${title}</h1>
                <p>Date Range: ${formatDate(dateRange.startDate)} - ${formatDate(dateRange.endDate)}</p>
              </div>
              ${units.join('')}
            </body>
          </html>
        `;
      };

      // ---------- PRINT ----------
      if (
        reportName === 'Transfer Unit SARS Report' ||
        reportName === 'Storage Unit SARS Report'
      ) {
        const reportHtml = generateSARSPrintHTML(
          safeReportData,
          `${reportName} Report`,
          logoBase64,
        );
        printReport(reportHtml, reportName);
        return;
      }

      const reportHtml = generateReportHTML(
        safeReportData,
        reportName,
        undefined,
        true,
        logoBase64,
      );
      printReport(reportHtml, reportName);
    },
    [
      getReportColumnsByName,
      generateReportHTML,
      dateRange,
      companyName,
      storageUnits,
      transferUnits,
      getExportLogoBase64,
    ],
  );

  const handleExportUnitReports = useCallback(
    async (
      reportName: 'Storage Unit' | 'Transfer Unit',
      format: 'excel' | 'print',
    ) => {
      const columns = getReportColumnsByName(reportName);
      const fileBaseName = `${reportName}_${formatDate(new Date(), 'ISO')}`;

      const unitTypeForFuelPrice: 'storage' | 'transfer' =
        reportName === 'Transfer Unit' ? 'transfer' : 'storage';

      const getUnitFuelPrice = (unitId?: string) => {
        if (!unitId) return undefined;
        const unit =
          unitTypeForFuelPrice === 'transfer'
            ? transferUnits.find((u) => u.id === unitId)
            : storageUnits.find((u) => u.id === unitId);
        if (!unit) return undefined;
        try {
          return getCurrentFuelPrice(unit);
        } catch {
          return undefined;
        }
      };

      const reportsByUnit =
        reportName === 'Storage Unit'
          ? storageUnitReportsByUnit
          : transferUnitReportsByUnit;

      const unitNameCounts = reportsByUnit.reduce((acc, x) => {
        const name = x.report.unitName || reportName;
        acc.set(name, (acc.get(name) || 0) + 1);
        return acc;
      }, new Map<string, number>());

      const getUnitLabel = (x: (typeof reportsByUnit)[number]) => {
        const name = x.report.unitName || reportName;
        const count = unitNameCounts.get(name) || 0;
        return count > 1 ? `${name} (${String(x.unitId).slice(0, 4)})` : name;
      };

      if (format === 'excel') {
        const logoBase64 = await getExportLogoBase64();
        await exportGroupedUnitReportsToExcel({
          groupedData: reportsByUnit
            .map((x) => ({
              unitName: getUnitLabel(x),
              rows: x.report.transactions || [],
              openingBalance:
                typeof x.report.openingBalance === 'number'
                  ? x.report.openingBalance
                  : undefined,
              fuelPrice: getUnitFuelPrice(x.unitId),
            }))
            .filter((x) => Array.isArray(x.rows) && x.rows.length > 0),
          columns,
          filename: fileBaseName,
          logoBase64,
          dateRange,
          companyName,
          unitLabel: reportName,
        });

        toast.success(`${reportName} exported to Excel`);
        return;
      }

      const logoBase64 = await getExportLogoBase64();
      const groupedData = reportsByUnit
        .map((x) => ({
          unitName: getUnitLabel(x),
          rows: x.report.transactions || [],
          openingBalance:
            typeof x.report.openingBalance === 'number'
              ? x.report.openingBalance
              : undefined,
          fuelPrice: getUnitFuelPrice(x.unitId),
        }))
        .filter((x) => Array.isArray(x.rows) && x.rows.length > 0);

      const pdfBlob = await exportGroupedGenericReportToPdf({
        groupedData,
        columns,
        title: `${reportName} Report`,
        logoBase64,
        dateRange,
        companyName,
        unitLabel: reportName,
      });

      const url = URL.createObjectURL(pdfBlob);
      const pdfFilename = `${fileBaseName}.pdf`;
      const w = window.open('', '_blank');

      if (w) {
        w.document.open();
        w.document.write(`
          <html>
            <head>
              <title>${pdfFilename}</title>
              <style>
                html, body { margin: 0; padding: 0; height: 100%; }
                .bar {
                  height: 44px;
                  display: flex;
                  align-items: center;
                  justify-content: space-between;
                  padding: 0 12px;
                  border-bottom: 1px solid #e5e7eb;
                  font-family: Arial, sans-serif;
                  font-size: 12px;
                }
                .bar a {
                  text-decoration: none;
                  color: #111827;
                  border: 1px solid #d1d5db;
                  padding: 6px 10px;
                  border-radius: 6px;
                  background: #fff;
                }
                .frame { width: 100%; height: calc(100% - 44px); border: 0; }
              </style>
            </head>
            <body>
              <div class="bar">
                <div>${reportName}</div>
                <a href="${url}" download="${pdfFilename}">Download PDF</a>
              </div>
              <iframe class="frame" src="${url}"></iframe>
            </body>
          </html>
        `);
        w.document.close();
      } else {
        window.open(url, '_blank');
      }

      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    },
    [
      companyName,
      dateRange,
      exportGroupedGenericReportToPdf,
      exportGroupedUnitReportsToExcel,
      getReportColumnsByName,
      getExportLogoBase64,
      storageUnitReportsByUnit,
      transferUnitReportsByUnit,
      storageUnits,
      transferUnits,
    ],
  );

  //Print al datatables on one pdf
  const handlePrintFullReport = () => {
    void (async () => {
      const storageNameCounts = storageUnitReportsByUnit.reduce((acc, x) => {
        const name = x.report.unitName || 'Storage Unit';
        acc.set(name, (acc.get(name) || 0) + 1);
        return acc;
      }, new Map<string, number>());

      const transferNameCounts = transferUnitReportsByUnit.reduce((acc, x) => {
        const name = x.report.unitName || 'Transfer Unit';
        acc.set(name, (acc.get(name) || 0) + 1);
        return acc;
      }, new Map<string, number>());

      const getStorageUnitLabel = (
        x: (typeof storageUnitReportsByUnit)[number],
      ) => {
        const name = x.report.unitName || 'Storage Unit';
        const count = storageNameCounts.get(name) || 0;
        return count > 1 ? `${name} (${String(x.unitId).slice(0, 4)})` : name;
      };

      const getTransferUnitLabel = (
        x: (typeof transferUnitReportsByUnit)[number],
      ) => {
        const name = x.report.unitName || 'Transfer Unit';
        const count = transferNameCounts.get(name) || 0;
        return count > 1 ? `${name} (${String(x.unitId).slice(0, 4)})` : name;
      };

      const storageSarsRows = storageUnitSARSReports.flatMap(
        (report) => report.transactions,
      );
      const transferSarsRows = transferUnitSARSReports.flatMap(
        (report) => report.transactions,
      );

      const storageSarsGrouped = groupBy(
        storageSarsRows,
        (x: any) => x.unitId || x.unitName,
      );
      const transferSarsGrouped = groupBy(
        transferSarsRows,
        (x: any) => x.unitId || x.unitName,
      );

      const getUnitFuelPrice = (
        unitType: 'storage' | 'transfer',
        unitId?: string,
      ) => {
        if (!unitId) return undefined;
        const unit =
          unitType === 'transfer'
            ? transferUnits.find((u) => u.id === unitId)
            : storageUnits.find((u) => u.id === unitId);
        if (!unit) return undefined;
        try {
          return getCurrentFuelPrice(unit);
        } catch {
          return undefined;
        }
      };

      const allReports: Array<{
        title: string;
        columnsName: string;
        data?: any[];
      }> = [
        ...storageUnitReportsByUnit.map((x) => ({
          title: `Storage Unit - ${getStorageUnitLabel(x)}`,
          columnsName: 'Storage Unit',
          data: x.report.transactions || [],
        })),
        ...transferUnitReportsByUnit.map((x) => ({
          title: `Transfer Unit - ${getTransferUnitLabel(x)}`,
          columnsName: 'Transfer Unit',
          data: x.report.transactions || [],
        })),
        {
          title: 'Driver Usage',
          columnsName: 'Driver Usage',
          data: driverUsageReport?.drivers,
        },
        {
          title: 'Transaction Consumption',
          columnsName: 'Transaction Consumption',
          data: consumptionReport?.vehicles,
        },
        {
          title: 'Purchases',
          columnsName: 'Purchases',
          data: purchaseSummaryReport?.purchases,
        },
        {
          title: 'Dispensed',
          columnsName: 'Dispensed',
          data: dispenseSummaryReport?.dispenses,
        },
        {
          title: 'Reason 1: Area',
          columnsName: 'Reason 1: Area',
          data: areaReport?.data,
        },
        {
          title: 'Reason 2: Work Type',
          columnsName: 'Reason 2: Work Type',
          data: workTypeReport?.data,
        },
        {
          title: 'Reason 3: Produce Type',
          columnsName: 'Reason 3: Produce Type',
          data: produceReport?.data,
        },
        ...Object.entries(storageSarsGrouped).map(([key, rows]) => {
          const first = (rows as any[])[0];
          const unitId = first?.unitId || key;
          const unitName = first?.unitName || key;
          const fuelPrice = getUnitFuelPrice('storage', unitId);
          const safeRows = (rows as any[]).map((r) => ({ ...r, fuelPrice }));
          return {
            title: `Storage Unit SARS Report - ${unitName}`,
            columnsName: 'Storage Unit SARS Report',
            data: safeRows,
          };
        }),
        ...Object.entries(transferSarsGrouped).map(([key, rows]) => {
          const first = (rows as any[])[0];
          const unitId = first?.unitId || key;
          const unitName = first?.unitName || key;
          const fuelPrice = getUnitFuelPrice('transfer', unitId);
          const safeRows = (rows as any[]).map((r) => ({ ...r, fuelPrice }));
          return {
            title: `Transfer Unit SARS Report - ${unitName}`,
            columnsName: 'Transfer Unit SARS Report',
            data: safeRows,
          };
        }),
        {
          title: 'Estimated Rebate Report',
          columnsName: 'Estimated Rebate Report',
          data: Object.values(rebateReport?.breakdown || {}),
        },
      ];

      const reports = allReports
        .filter(
          (r): r is { title: string; columnsName: string; data: any[] } =>
            Array.isArray(r.data) && r.data.length > 0,
        )
        .map((r) => ({
          name: r.title,
          data: r.data,
          columns: getReportColumnsByName(r.columnsName),
        }));

      if (reports.length === 0) {
        toast.error('No report data available to print');
        return;
      }

      const logoBase64 = await getExportLogoBase64();
      const pdfBlob = await exportFullReportsToPdf({
        reports,
        title: 'Full FRSM Report',
        logoBase64,
        dateRange,
        companyName,
      });

      const url = URL.createObjectURL(pdfBlob);
      const pdfFilename = `FRSM_Full_Report_${formatDate(new Date(), 'ISO')}.pdf`;

      const w = window.open('', '_blank');
      if (w) {
        w.document.open();
        w.document.write(`
        <html>
          <head>
            <title>${pdfFilename}</title>
            <style>
              html, body { margin: 0; padding: 0; height: 100%; }
              .bar {
                height: 44px;
                display: flex;
                align-items: center;
                justify-content: space-between;
                padding: 0 12px;
                border-bottom: 1px solid #e5e7eb;
                font-family: Arial, sans-serif;
                font-size: 12px;
              }
              .bar a {
                text-decoration: none;
                color: #111827;
                border: 1px solid #d1d5db;
                padding: 6px 10px;
                border-radius: 6px;
                background: #fff;
              }
              .frame { width: 100%; height: calc(100% - 44px); border: 0; }
            </style>
          </head>
          <body>
            <div class="bar">
              <div>Full FRSM Report</div>
              <a href="${url}" download="${pdfFilename}">Download PDF</a>
            </div>
            <iframe class="frame" src="${url}"></iframe>
          </body>
        </html>
      `);
        w.document.close();
      } else {
        window.open(url, '_blank');
      }

      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    })();
  };

  //Download csv/ excel
  const handleDownloadFullExcel = () => {
    const storageNameCounts = storageUnitReportsByUnit.reduce((acc, x) => {
      const name = x.report.unitName || 'Storage Unit';
      acc.set(name, (acc.get(name) || 0) + 1);
      return acc;
    }, new Map<string, number>());

    const transferNameCounts = transferUnitReportsByUnit.reduce((acc, x) => {
      const name = x.report.unitName || 'Transfer Unit';
      acc.set(name, (acc.get(name) || 0) + 1);
      return acc;
    }, new Map<string, number>());

    const getStorageUnitLabel = (
      x: (typeof storageUnitReportsByUnit)[number],
    ) => {
      const name = x.report.unitName || 'Storage Unit';
      const count = storageNameCounts.get(name) || 0;
      return count > 1 ? `${name} (${String(x.unitId).slice(0, 4)})` : name;
    };

    const getTransferUnitLabel = (
      x: (typeof transferUnitReportsByUnit)[number],
    ) => {
      const name = x.report.unitName || 'Transfer Unit';
      const count = transferNameCounts.get(name) || 0;
      return count > 1 ? `${name} (${String(x.unitId).slice(0, 4)})` : name;
    };

    const getUnitFuelPrice = (
      unitType: 'storage' | 'transfer',
      unitId?: string,
    ) => {
      if (!unitId) return undefined;
      const unit =
        unitType === 'transfer'
          ? transferUnits.find((u) => u.id === unitId)
          : storageUnits.find((u) => u.id === unitId);
      if (!unit) return undefined;
      try {
        return getCurrentFuelPrice(unit);
      } catch {
        return undefined;
      }
    };

    const storageSarsRows = storageUnitSARSReports.flatMap(
      (report) => report.transactions,
    );
    const transferSarsRows = transferUnitSARSReports.flatMap(
      (report) => report.transactions,
    );

    const storageSarsGrouped = groupBy(
      storageSarsRows,
      (x: any) => x.unitId || x.unitName,
    );
    const transferSarsGrouped = groupBy(
      transferSarsRows,
      (x: any) => x.unitId || x.unitName,
    );

    const reports = [
      ...storageUnitReportsByUnit.map((x) => ({
        name: `Storage Unit - ${getStorageUnitLabel(x)}`,
        data: x.report.transactions || [],
        columns: getReportColumnsByName('Storage Unit'),
      })),
      ...transferUnitReportsByUnit.map((x) => ({
        name: `Transfer Unit - ${getTransferUnitLabel(x)}`,
        data: x.report.transactions || [],
        columns: getReportColumnsByName('Transfer Unit'),
      })),
      {
        name: 'Driver Usage',
        data: driverUsageReport?.drivers || [],
        columns: getReportColumnsByName('Driver Usage'),
      },
      {
        name: 'Transaction Consumption',
        data: consumptionReport?.vehicles || [],
        columns: getReportColumnsByName('Transaction Consumption'),
      },
      {
        name: 'Purchases',
        data: purchaseSummaryReport?.purchases || [],
        columns: getReportColumnsByName('Purchases'),
      },
      {
        name: 'Dispensed',
        data: dispenseSummaryReport?.dispenses || [],
        columns: getReportColumnsByName('Dispensed'),
      },
      {
        name: 'Reason 1: Area',
        data: areaReport?.data || [],
        columns: getReportColumnsByName('Reason 1: Area'),
      },
      {
        name: 'Reason 2: Work Type',
        data: workTypeReport?.data || [],
        columns: getReportColumnsByName('Reason 2: Work Type'),
      },
      {
        name: 'Reason 3: Produce Type',
        data: produceReport?.data || [],
        columns: getReportColumnsByName('Reason 3: Produce Type'),
      },
      ...Object.entries(storageSarsGrouped).map(([key, rows]) => {
        const first = (rows as any[])[0];
        const unitId = first?.unitId || key;
        const unitName = first?.unitName || key;
        const fuelPrice = getUnitFuelPrice('storage', unitId);
        const safeRows = (rows as any[]).map((r) => ({ ...r, fuelPrice }));
        return {
          name: `Storage Unit SARS Report - ${unitName}`,
          data: safeRows,
          columns: getReportColumnsByName('Storage Unit SARS Report'),
        };
      }),
      ...Object.entries(transferSarsGrouped).map(([key, rows]) => {
        const first = (rows as any[])[0];
        const unitId = first?.unitId || key;
        const unitName = first?.unitName || key;
        const fuelPrice = getUnitFuelPrice('transfer', unitId);
        const safeRows = (rows as any[]).map((r) => ({ ...r, fuelPrice }));
        return {
          name: `Transfer Unit SARS Report - ${unitName}`,
          data: safeRows,
          columns: getReportColumnsByName('Transfer Unit SARS Report'),
        };
      }),
      {
        name: 'Estimated Rebate Report',
        data: Object.values(rebateReport?.breakdown || {}),
        columns: getReportColumnsByName('Estimated Rebate Report'),
      },
    ];
    void (async () => {
      const logoBase64 = await getExportLogoBase64();
      exportFullReportsToExcel({
        reports: reports,
        filename: `FRSM_Full_Report_${formatDate(new Date(), 'ISO')}`,
        logoBase64,
        dateRange,
        companyName,
      });
      toast.success('Excel file downloaded');
    })();
  };

  // Handle transaction actions
  const handleTransactionSuccess = useCallback(() => {
    setShowForm(false);
    setSelectedTransaction(null);
    toast.success('Transaction saved successfully');
    refreshTable();
    // Refresh company data to update unit balances
    loadCompanyData();
  }, [loadCompanyData]);

  function refreshTable() {
    setDateRange((prev) => ({
      ...prev,
      updatedAt: new Date().getTime(), // Trigger a refresh with random timestamp :)
    }));
  }

  const handleEdit = useCallback(async (transaction: Transaction) => {
    setSelectedTransaction(transaction);
    setShowForm(true);
  }, []);

  const handleDelete = useCallback(
    async (transactionId: string, userId: string) => {
      try {
        await deleteTransaction(companyId, transactionId, userId);
        toast.success('Transaction deleted successfully');
        refreshTable();
        // Refresh company data to update unit balances
        loadCompanyData();
      } catch (error) {
        console.error('Error deleting transaction:', error);
        toast.error('Failed to delete transaction');
      }
    },
    [companyId, loadCompanyData],
  );

  const removeTransaction = (transaction: Transaction) => {
    setConfirmDialog({
      isOpen: true,
      type: 'archive',
      title: 'Archive Transactions',
      message: `Are you sure you want to archive "${transaction.orderNumber}"? This will preserve the data for historical records but remove it from active use.`,
      onConfirm: () => {
        handleDelete(transaction.transactionId, uid?.toString() || '');
      },
    });
  };

  const handleConsumptionRowClick = useCallback(
    (row: ConsumptionAnalysisReport['vehicles'][number]) => {
      setSelectedConsumptionRow(row);
      setConsumptionDetailsOpen(true);
    },
    [],
  );

  return (
    <div className="p-3 sm:p-6 space-y-5 sm:space-y-6">
      <PageHeader
        title="Reports"
        description="Comprehensive fuel management reports and analytics"
        dateRange={dateRange}
      />

      <ReportFilters
        dateRange={dateRange}
        setDateRange={setDateRange}
        onRefresh={loadReports}
      />

      {/* Storage Unit Report - Tabbed */}
      <Card className="overflow-hidden">
        <div className="px-4 py-4 border-b border-gray-200 flex flex-col gap-3 sm:px-6 sm:flex-row sm:justify-between sm:items-center">
          <h3 className="text-lg font-medium text-gray-900">Storage Unit</h3>
          <div className="flex w-full flex-wrap gap-2 sm:w-auto sm:flex-nowrap">
            <FormButton
              label="PRINT"
              onClick={() => handleExportUnitReports('Storage Unit', 'print')}
              className="bg-primary flex items-center justify-center gap-2 w-full sm:w-auto"
            />
            <FormButton
              label="DOWNLOAD"
              onClick={() => handleExportUnitReports('Storage Unit', 'excel')}
              className="bg-primary flex items-center justify-center gap-2 w-full sm:w-auto"
            />
          </div>
        </div>

        <div className="px-4 pt-4 sm:px-6">
          <div className="flex flex-col lg:flex-row lg:items-center border-b border-gray-200">
            {sortedStorageUnits.map((unit) => {
              const isActive = selectedStorageUnitTab === unit.id;
              const sameNameCount = sortedStorageUnits.filter(
                (u) => u.name === unit.name,
              ).length;
              const label =
                sameNameCount > 1
                  ? `${unit.name} (${String(unit.id).slice(0, 4)})`
                  : unit.name;
              return (
                <button
                  key={unit.id}
                  onClick={() => setSelectedStorageUnitTab(unit.id)}
                  className={`w-full lg:w-auto px-4 py-2 font-medium text-sm border-b transition-colors text-left lg:text-center ${
                    isActive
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

        <div className="px-4 pb-4 sm:px-6">
          <DynamicTable
            columns={moveColumnBeforeActions(
              storageUnitColumns(handleEdit, removeTransaction),
              'closingBalance',
            )}
            data={
              storageUnitReportsByUnit.find(
                (x) => x.unitId === selectedStorageUnitTab,
              )?.report.transactions || []
            }
            loading={loading}
            className="border-0 shadow-none py-0"
          />
        </div>
      </Card>

      {/* Transfer Unit Report - Tabbed */}
      <Card className="overflow-hidden">
        <div className="px-4 py-4 border-b border-gray-200 flex flex-col gap-3 sm:px-6 sm:flex-row sm:justify-between sm:items-center">
          <h3 className="text-lg font-medium text-gray-900">Transfer Unit</h3>
          <div className="flex w-full flex-wrap gap-2 sm:w-auto sm:flex-nowrap">
            <FormButton
              label="PRINT"
              onClick={() => handleExportUnitReports('Transfer Unit', 'print')}
              className="bg-primary flex items-center justify-center gap-2 w-full sm:w-auto"
            />
            <FormButton
              label="DOWNLOAD"
              onClick={() => handleExportUnitReports('Transfer Unit', 'excel')}
              className="bg-primary flex items-center justify-center gap-2 w-full sm:w-auto"
            />
          </div>
        </div>

        <div className="px-4 pt-4 sm:px-6">
          <div className="flex flex-col lg:flex-row lg:items-center border-b border-gray-200">
            {sortedTransferUnits.map((unit) => {
              const isActive = selectedTransferUnitTab === unit.id;
              const sameNameCount = sortedTransferUnits.filter(
                (u) => u.name === unit.name,
              ).length;
              const label =
                sameNameCount > 1
                  ? `${unit.name} (${String(unit.id).slice(0, 4)})`
                  : unit.name;
              return (
                <button
                  key={unit.id}
                  onClick={() => setSelectedTransferUnitTab(unit.id)}
                  className={`w-full lg:w-auto px-4 py-2 font-medium text-sm border-b transition-colors text-left lg:text-center ${
                    isActive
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

        <div className="px-4 pb-4 sm:px-6">
          <DynamicTable
            columns={moveColumnBeforeActions(
              transferUnitColumns(handleEdit, removeTransaction),
              'closingBalance',
            )}
            data={
              transferUnitReportsByUnit.find(
                (x) => x.unitId === selectedTransferUnitTab,
              )?.report.transactions || []
            }
            loading={loading}
            className="border-0 shadow-none py-0"
          />
        </div>
      </Card>
      {/* Driver Usage Report */}
      <ReportCard
        title="Driver Usage"
        columns={driverUsageColumns}
        data={driverUsageReport?.drivers || []}
        loading={loading}
        handleExport={handleExport}
      />

      {/* Transaction Consumption Report */}
      <div className="px-1 -mt-2 mb-2 text-xs text-gray-500">
        Tip: Click a row to view the transaction breakdown.
      </div>
      <ReportCard
        title="Transaction Consumption"
        columns={consumptionColumns(handleConsumptionRowClick)}
        data={consumptionReport?.vehicles || []}
        loading={loading}
        handleExport={handleExport}
        onRowClick={(row) => handleConsumptionRowClick(row)}
      />

      {/* Purchases  Report*/}
      <ReportCard
        title="Purchases"
        columns={purchaseColumns}
        data={purchaseSummaryReport?.purchases}
        loading={loading}
        handleExport={handleExport}
        total={{
          header: 'Total Dispense',
          value: dispenseSummaryReport
            ? formatCurrency(purchaseSummaryReport!.summary.totalAmount)
            : 'R0',
        }}
      />

      {/* Dispensed  Report*/}
      <ReportCard
        title="Dispensed"
        columns={dispenseColumns}
        data={dispenseSummaryReport?.dispenses}
        loading={loading}
        handleExport={handleExport}
        total={{
          header: 'Total Dispense',
          value: dispenseSummaryReport
            ? formatCurrency(dispenseSummaryReport.summary.totalAmount)
            : 'R 0',
        }}
      />

      {/* Reason 1: Area*/}
      <ReportCard
        title="Reason 1: Area"
        columns={reason1AreaColumns}
        data={areaReport?.data}
        loading={loading}
        handleExport={handleExport}
        total={{
          header: 'Total Reason 1',
          value: areaReport
            ? formatCurrency(areaReport.summary.totalCost)
            : 'R 0',
        }}
      />

      {/* Reason 2: Work Type*/}
      <ReportCard
        title="Reason 2: Work Type"
        columns={reason2WorkTypeColumns}
        data={workTypeReport?.data}
        loading={loading}
        handleExport={handleExport}
        total={{
          header: 'Total Reason 2',
          value: workTypeReport
            ? formatCurrency(workTypeReport.summary.totalCost)
            : 'R 0',
        }}
      />

      {/* Reason 3: Produce Type */}
      <ReportCard
        title="Reason 3: Produce Type"
        columns={reason3ProduceColumns}
        data={produceReport?.data}
        loading={loading}
        handleExport={handleExport}
        total={{
          header: 'Total Reason 3',
          value: produceReport
            ? formatCurrency(produceReport.summary.totalCost)
            : 'R 0',
        }}
      />

      {/* Storage Unit SARS Report - Tabbed */}
      <div className="bg-white rounded-lg shadow-md p-4 sm:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:justify-between sm:items-center mb-4">
          <h2 className="text-xl font-semibold">Storage Unit SARS Report</h2>
          {storageUnitSARSReports.length > 0 && (
            <div className="flex w-full flex-wrap gap-2 sm:w-auto sm:flex-nowrap">
              <FormButton
                label="PRINT"
                onClick={() =>
                  handleExport2(
                    storageUnitSARSReports[0]?.transactions || [],
                    'Storage Unit SARS Report',
                    'print',
                  )
                }
                className="bg-primary flex items-center justify-center gap-2 w-full sm:w-auto px-5 py-2"
              />
              <FormButton
                label="DOWNLOAD"
                onClick={() =>
                  handleExport2(
                    storageUnitSARSReports[0]?.transactions || [],
                    'Storage Unit SARS Report',
                    'excel',
                  )
                }
                className="bg-primary flex items-center justify-center gap-2 w-full sm:w-auto px-5 py-2"
              />
            </div>
          )}
        </div>
        {storageUnitSARSReports.length > 0 ? (
          <div>
            {/* Tab Navigation */}
            <div className="flex flex-col lg:flex-row lg:items-center border-b border-gray-200 mb-4">
              {(sortedStorageUnits.length > 0
                ? sortedStorageUnits
                : Array.from(
                    new Map(
                      (storageUnitSARSReports[0]?.transactions || []).map(
                        (t) => [
                          t.unitId,
                          { id: t.unitId, name: t.unitName || t.unitId },
                        ],
                      ),
                    ).values(),
                  )
              )
                .filter((u: any) => u.type === 'storage' || !u.type)
                .map((unit: any) => {
                  const isActive = selectedStorageTab === unit.id;
                  const sameNameCount = sortedStorageUnits.filter(
                    (u) => u.name === unit.name,
                  ).length;
                  const label =
                    sameNameCount > 1
                      ? `${unit.name} (${String(unit.id).slice(0, 4)})`
                      : unit.name;
                  return (
                    <button
                      key={unit.id}
                      onClick={() => setSelectedStorageTab(unit.id)}
                      className={`w-full lg:w-auto px-4 py-2 font-medium text-sm border-b transition-colors text-left lg:text-center ${
                        isActive
                          ? 'border-primary text-primary bg-primary/10'
                          : 'border-transparent text-gray-500 hover:text-primary hover:bg-gray-50'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
            </div>

            {/* Tab Content */}
            <div>
              <DynamicTable
                columns={sarsStorageTableColumns}
                data={(storageUnitSARSReports[0]?.transactions || []).filter(
                  (t) => t.unitId === selectedStorageTab,
                )}
                loading={loading}
              />
            </div>
          </div>
        ) : (
          <div className="text-center py-8 text-gray-500">
            No storage unit SARS data available
          </div>
        )}
      </div>

      {/* Transfer Unit SARS Report - Tabbed */}
      <div className="bg-white rounded-lg shadow-md p-4 sm:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:justify-between sm:items-center mb-4">
          <h2 className="text-xl font-semibold">Transfer Unit SARS Report</h2>
          {transferUnitSARSReports.length > 0 && (
            <div className="flex w-full flex-wrap gap-2 sm:w-auto sm:flex-nowrap">
              <FormButton
                label="PRINT"
                onClick={() =>
                  handleExport2(
                    transferUnitSARSReports[0]?.transactions || [],
                    'Transfer Unit SARS Report',
                    'print',
                  )
                }
                className="bg-primary flex items-center justify-center gap-2 w-full sm:w-auto px-5 py-2"
              />
              <FormButton
                label="DOWNLOAD"
                onClick={() =>
                  handleExport2(
                    transferUnitSARSReports[0]?.transactions || [],
                    'Transfer Unit SARS Report',
                    'excel',
                  )
                }
                className="bg-primary flex items-center justify-center gap-2 w-full sm:w-auto px-5 py-2"
              />
            </div>
          )}
        </div>
        {transferUnitSARSReports.length > 0 ? (
          <div>
            {/* Tab Navigation */}
            <div className="flex flex-col lg:flex-row lg:items-center border-b border-gray-200 mb-4">
              {(sortedTransferUnits.length > 0
                ? sortedTransferUnits
                : Array.from(
                    new Map(
                      (transferUnitSARSReports[0]?.transactions || []).map(
                        (t) => [
                          t.unitId,
                          { id: t.unitId, name: t.unitName || t.unitId },
                        ],
                      ),
                    ).values(),
                  )
              )
                .filter((u: any) => u.type === 'transfer' || !u.type)
                .map((unit: any) => {
                  const isActive = selectedTransferTab === unit.id;
                  const sameNameCount = sortedTransferUnits.filter(
                    (u) => u.name === unit.name,
                  ).length;
                  const label =
                    sameNameCount > 1
                      ? `${unit.name} (${String(unit.id).slice(0, 4)})`
                      : unit.name;
                  return (
                    <button
                      key={unit.id}
                      onClick={() => setSelectedTransferTab(unit.id)}
                      className={`w-full lg:w-auto px-4 py-2 font-medium text-sm border-b transition-colors text-left lg:text-center ${
                        isActive
                          ? 'border-primary text-primary bg-primary/10'
                          : 'border-transparent text-gray-500 hover:text-primary hover:bg-gray-50'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
            </div>

            {/* Tab Content */}
            <div>
              <DynamicTable
                columns={sarsTransferTableColumns}
                data={(transferUnitSARSReports[0]?.transactions || []).filter(
                  (t) => t.unitId === selectedTransferTab,
                )}
                loading={loading}
              />
            </div>
          </div>
        ) : (
          <div className="text-center py-8 text-gray-500">
            No transfer unit SARS data available
          </div>
        )}
      </div>

      {/* Estimated Rebate Report */}
      <ReportCard
        title="Estimated Rebate Report"
        columns={rebateReportColumns}
        data={Object.values(rebateReport?.breakdown || {})}
        loading={loading}
        handleExport={handleExport}
        total={{
          header: 'Total Estimated Rebate',
          value: rebateReport
            ? formatCurrency(rebateReport.estimatedRebate)
            : 'R 0',
        }}
      />

      {/* Full Report Action Buttons */}
      <div className="flex flex-col sm:flex-row sm:justify-end gap-3 sm:gap-4 mt-6 sm:mt-8 mb-4 sm:mb-6">
        <FormButton
          label="PRINT FULL REPORT"
          onClick={handlePrintFullReport}
          className="bg-primary flex items-center justify-center gap-2 w-full sm:w-auto px-6 sm:px-8 py-3"
        />
        <FormButton
          label="DOWNLOAD FULL REPORT"
          onClick={handleDownloadFullExcel}
          className="bg-primary flex items-center justify-center gap-2 w-full sm:w-auto px-6 sm:px-8 py-3"
        />
      </div>
      {/* Transaction Form Dialog */}
      <Dialog open={showForm} onOpenChange={setShowForm}>
        <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Plus size={20} />
              Edit Transaction
            </DialogTitle>
          </DialogHeader>
          <div className="mt-4">
            {selectedTransaction?.type === 'dispatch' ? (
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
                onSuccess={handleTransactionSuccess}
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
                onSuccess={handleTransactionSuccess}
                onCancel={() => setShowForm(false)}
                transactionId={selectedTransaction?.transactionId || ''}
              />
            )}
          </div>
        </DialogContent>
      </Dialog>

      <Dialog
        open={consumptionDetailsOpen}
        onOpenChange={setConsumptionDetailsOpen}
      >
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Consumption Details</DialogTitle>
          </DialogHeader>

          {selectedConsumptionRow && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div>
                  <div className="text-gray-500">Driver</div>
                  <div className="font-medium">
                    {selectedConsumptionRow.driverName || 'N/A'}
                  </div>
                </div>
                <div>
                  <div className="text-gray-500">Vehicle</div>
                  <div className="font-medium">
                    {selectedConsumptionRow.vehicleRegistration || 'N/A'}
                  </div>
                </div>
                <div>
                  <div className="text-gray-500">Opening KM</div>
                  <div className="font-medium">
                    {formatNumber(selectedConsumptionRow.openingKm)} km
                  </div>
                </div>
                <div>
                  <div className="text-gray-500">Closing KM</div>
                  <div className="font-medium">
                    {formatNumber(selectedConsumptionRow.closingKm)} km
                  </div>
                </div>
                <div>
                  <div className="text-gray-500">KM Travelled</div>
                  <div className="font-medium">
                    {formatNumber(selectedConsumptionRow.totalKm)} km
                  </div>
                </div>
                <div>
                  <div className="text-gray-500">Fuel Used</div>
                  <div className="font-medium">
                    {formatNumber(selectedConsumptionRow.totalFuel)} L
                  </div>
                </div>
                <div>
                  <div className="text-gray-500">Consumption</div>
                  <div className="font-medium">
                    {(() => {
                      const km =
                        typeof selectedConsumptionRow.totalKm === 'number' &&
                        Number.isFinite(selectedConsumptionRow.totalKm)
                          ? selectedConsumptionRow.totalKm
                          : 0;
                      const litres =
                        typeof selectedConsumptionRow.totalFuel === 'number' &&
                        Number.isFinite(selectedConsumptionRow.totalFuel)
                          ? selectedConsumptionRow.totalFuel
                          : 0;
                      if (km <= 0 || litres <= 0) return 'N/A';
                      return `${(km / litres).toFixed(2)} km/L`;
                    })()}
                  </div>
                </div>
                <div>
                  <div className="text-gray-500">Transactions</div>
                  <div className="font-medium">
                    {(selectedConsumptionRow.segments?.length ?? 0).toString()}
                    {selectedConsumptionRow.transactions !==
                      (selectedConsumptionRow.segments?.length ?? 0) && (
                      <span className="ml-2 text-xs text-gray-500">
                        ({selectedConsumptionRow.transactions} record
                        {selectedConsumptionRow.transactions === 1 ? '' : 's'})
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {Array.isArray(selectedConsumptionRow.segments) &&
                selectedConsumptionRow.segments.length > 0 && (
                  <div>
                    <div className="text-sm font-semibold text-gray-900 mb-2">
                      Transaction Breakdown
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="text-left text-gray-500">
                            <th className="py-2 pr-3">Date</th>
                            <th className="py-2 pr-3 text-right">Opening KM</th>
                            <th className="py-2 pr-3 text-right">Closing KM</th>
                            <th className="py-2 pr-3 text-right">KM</th>
                            <th className="py-2 text-right">Fuel</th>
                          </tr>
                        </thead>
                        <tbody className="text-gray-900">
                          {selectedConsumptionRow.segments.map((s, i) => (
                            <tr key={i} className="border-t border-gray-200">
                              <td className="py-2 pr-3">
                                {formatDate(s.timestamp)}{' '}
                                {s.timestamp.toLocaleTimeString([], {
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })}
                              </td>
                              <td className="py-2 pr-3 text-right">
                                {formatNumber(s.openingKm)}
                              </td>
                              <td className="py-2 pr-3 text-right">
                                {formatNumber(s.closingKm)}
                              </td>
                              <td className="py-2 pr-3 text-right">
                                {formatNumber(s.kmDelta)}
                              </td>
                              <td className="py-2 text-right">
                                {formatNumber(s.fuel)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

              <div>
                <div className="text-sm font-semibold text-gray-900 mb-2">
                  Alerts
                </div>
                {selectedConsumptionRow.alerts?.length ? (
                  <ul className="list-disc pl-5 space-y-1 text-sm text-gray-700">
                    {selectedConsumptionRow.alerts.map((a, i) => (
                      <li key={i}>{a}</li>
                    ))}
                  </ul>
                ) : (
                  <div className="text-sm text-gray-500">
                    No alerts for this row.
                  </div>
                )}
              </div>
            </div>
          )}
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
    </div>
  );
};

export default ReportsPage;
function groupBy<T, K extends string | number>(
  array: T[],
  getKey: (item: T) => K,
): Record<K, T[]> {
  return array.reduce(
    (result, item) => {
      const key = getKey(item);
      if (!result[key]) {
        result[key] = [];
      }
      result[key].push(item);
      return result;
    },
    {} as Record<K, T[]>,
  );
}
