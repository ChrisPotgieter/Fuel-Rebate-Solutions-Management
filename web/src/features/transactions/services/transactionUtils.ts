// Re-export comprehensive transaction services
export {
  createTransaction as createTransactionNew,
  getTransactions,
  updateTransaction,
  deleteTransaction,
  subscribeToTransactions,
  calculateTransaction,
  createBatchTransactions,
  getTransactionStats,
  checkDuplicateTransaction,
  convertCurrency,
  reconcileTransactions,
} from './transactionService';

// Re-export reporting services
export {
  generateStorageUnitReport,
  generateRebateEstimateReport,
  generateConsumptionAnalysisReport,
  generateDriverUsageReport,
  saveReport,
  getSavedReports,
  exportReport,
  scheduleAutomatedReport,
} from '@/features/reports/services/reportingService';

// Re-export permission services
export {
  getUserPermissions,
  checkPermission,
  checkMultiplePermissions,
  getUserRole,
  getCompaniesWithPermission,
  requirePermission,
  canUserAccessTransaction,
  canUserAccessReport,
  getDataAccessFilters,
  logPermissionAction,
  withPermissionCheck,
  checkRateLimit,
  validateUserSession,
} from '@/services/permissionsService';

// Re-export backup services
export {
  createBackup,
  restoreFromBackup,
  performIntegrityCheck,
  getBackupHistory,
  scheduleAutomatedBackup,
  createEmergencyBackup,
} from '@/features/transactions/services/backupService';

// Legacy compatibility functions for existing code
import { createTransaction as createTransactionService } from './transactionService';
import type { TransactionFormData } from '@/types/transactions';

// Wrapper for backward compatibility
export const createTransaction = async (
  companyId: string,
  formData: TransactionFormData,
  userId: string,
): Promise<string | string[]> => {
  return createTransactionService(companyId, formData, userId);
};

// Dashboard data helper (enhanced version)
export const getCompanyDashboardData = async (companyId: string) => {
  const { getTransactions: getTransactionsNew, getTransactionStats } =
    await import('./transactionService');

  // Get recent transactions
  const { transactions: recentTransactions } = await getTransactionsNew(
    companyId,
    {
      limit: 50,
      orderBy: 'date',
      orderDirection: 'desc',
    },
  );

  // Get transaction statistics
  const stats = await getTransactionStats(companyId, {
    startDate: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000), // Last 30 days
    endDate: new Date(),
  });

  // Calculate current balances from recent transactions
  const currentBalances: { [unitId: string]: any } = {};
  const unitBalances = new Map<
    string,
    { balance: number; price: number; unitName: string; unitType: string }
  >();

  recentTransactions.forEach((t) => {
    if (
      !unitBalances.has(t.unitId) ||
      t.date.seconds > (unitBalances.get(t.unitId) as any)?.lastUpdate
    ) {
      unitBalances.set(t.unitId, {
        balance: t.closingBalance,
        price: t.price,
        unitName: t.unitName,
        unitType: t.unitType,
      });
    }
  });

  unitBalances.forEach((data, unitId) => {
    currentBalances[unitId] = {
      unitId,
      unitName: data.unitName,
      unitType: data.unitType,
      balance: data.balance,
      price: data.price,
      lastUpdated: new Date(),
    };
  });

  return {
    currentBalances,
    monthlyAggregates: stats.monthlyTrends,
    transactionSummary: {
      totalTransactions: stats.totalTransactions,
      totalPurchases: stats.totalPurchases,
      totalDispenses: stats.totalDispenses,
      totalAmount: stats.totalAmount,
      averageFuelPrice: stats.averageTransactionAmount,
      lastTransactionAt: recentTransactions[0]?.date || null,
    },
    recentTransactions: recentTransactions.slice(0, 10),
    fuelEfficiency: stats.fuelEfficiency,
  };
};
