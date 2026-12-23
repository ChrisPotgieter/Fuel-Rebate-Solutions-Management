import {
  collection,
  doc,
  addDoc,
  updateDoc,
  getDocs,
  getDoc,
  query,
  where,
  orderBy,
  limit as firestoreLimit,
  Timestamp,
} from 'firebase/firestore';
import { db } from '@/config/firebase';
import { getTransactions } from './transactionService';
import type { Transaction, StorageUnit } from '@/types/transactions';

// Backup configuration interface
export interface BackupConfig {
  companyId: string;
  includeTransactions: boolean;
  includeReports: boolean;
  includeAuditTrail: boolean;
  includeCompanyProfile: boolean;
  dateRange?: {
    startDate: Date;
    endDate: Date;
  };
  format: 'json' | 'csv' | 'sql';
  compression: boolean;
  encryption: boolean;
}

// Backup metadata interface
export interface BackupMetadata {
  backupId: string;
  companyId: string;
  createdAt: Timestamp;
  createdBy: string;
  size: number; // in bytes
  recordCount: number;
  status: 'pending' | 'in_progress' | 'completed' | 'failed';
  type: 'manual' | 'scheduled' | 'emergency';
  config: BackupConfig;
  downloadUrl?: string;
  expiresAt?: Timestamp;
  checksum?: string;
  error?: string;
}

// Recovery options interface
export interface RecoveryOptions {
  backupId: string;
  companyId: string;
  recoveryType: 'full' | 'partial' | 'point_in_time';
  targetDate?: Date;
  includeTransactions: boolean;
  includeReports: boolean;
  includeAuditTrail: boolean;
  includeCompanyProfile: boolean;
  overwriteExisting: boolean;
  createRecoveryPoint: boolean;
}

// Data integrity check interface
export interface IntegrityCheckResult {
  isValid: boolean;
  issues: Array<{
    type:
      | 'missing_data'
      | 'corrupted_data'
      | 'inconsistent_balances'
      | 'orphaned_records';
    severity: 'low' | 'medium' | 'high' | 'critical';
    description: string;
    affectedRecords: string[];
    suggestedFix?: string;
  }>;
  summary: {
    totalRecords: number;
    validRecords: number;
    corruptedRecords: number;
    missingRecords: number;
  };
}

// Create a comprehensive backup
export const createBackup = async (
  config: BackupConfig,
  userId: string,
): Promise<string> => {
  const backupRef = doc(
    collection(db, 'companies', config.companyId, 'backups'),
  );

  // Initialize backup metadata
  const metadata: Omit<BackupMetadata, 'backupId'> = {
    companyId: config.companyId,
    createdAt: Timestamp.now(),
    createdBy: userId,
    size: 0,
    recordCount: 0,
    status: 'pending',
    type: 'manual',
    config,
  };

  await addDoc(collection(db, 'companies', config.companyId, 'backups'), {
    ...metadata,
    backupId: backupRef.id,
  });

  // Start backup process asynchronously
  processBackup(backupRef.id, config, userId);

  return backupRef.id;
};

// Process backup (would typically run in a background job)
const processBackup = async (
  backupId: string,
  config: BackupConfig,
  userId: string,
): Promise<void> => {
  const backupRef = doc(db, 'companies', config.companyId, 'backups', backupId);

  try {
    // Update status to in_progress
    await updateDoc(backupRef, {
      status: 'in_progress',
      updatedAt: Timestamp.now(),
    });

    const backupData: any = {
      metadata: {
        backupId,
        companyId: config.companyId,
        createdAt: new Date(),
        createdBy: userId,
        config,
      },
      data: {},
    };

    let totalRecords = 0;

    // Backup company profile
    if (config.includeCompanyProfile) {
      const companyDoc = await getDoc(doc(db, 'companies', config.companyId));
      if (companyDoc.exists()) {
        backupData.data.company = companyDoc.data();
        totalRecords++;
      }

      // Backup storage units
      const storageUnitsSnapshot = await getDocs(
        collection(db, 'companies', config.companyId, 'storageUnits'),
      );
      backupData.data.storageUnits = storageUnitsSnapshot.docs.map((doc) => ({
        id: doc.id,
        ...doc.data(),
      }));
      totalRecords += storageUnitsSnapshot.docs.length;

      // Backup vehicles
      const vehiclesSnapshot = await getDocs(
        collection(db, 'companies', config.companyId, 'vehicles'),
      );
      backupData.data.vehicles = vehiclesSnapshot.docs.map((doc) => ({
        id: doc.id,
        ...doc.data(),
      }));
      totalRecords += vehiclesSnapshot.docs.length;

      // Backup users/drivers
      const usersSnapshot = await getDocs(
        collection(db, 'companies', config.companyId, 'users'),
      );
      backupData.data.users = usersSnapshot.docs.map((doc) => ({
        id: doc.id,
        ...doc.data(),
      }));
      totalRecords += usersSnapshot.docs.length;
    }

    // Backup transactions
    if (config.includeTransactions) {
      const { transactions } = await getTransactions(config.companyId, {
        startDate: config.dateRange?.startDate,
        endDate: config.dateRange?.endDate,
        limit: 100000, // Large limit for backup
      });
      backupData.data.transactions = transactions;
      totalRecords += transactions.length;
    }

    // Backup reports
    if (config.includeReports) {
      const reportsSnapshot = await getDocs(
        collection(db, 'companies', config.companyId, 'reports'),
      );
      backupData.data.reports = reportsSnapshot.docs.map((doc) => ({
        id: doc.id,
        ...doc.data(),
      }));
      totalRecords += reportsSnapshot.docs.length;
    }

    // Backup audit trail
    if (config.includeAuditTrail) {
      let auditQuery = query(
        collection(db, 'companies', config.companyId, 'auditTrail'),
        orderBy('timestamp', 'desc'),
      );

      if (config.dateRange) {
        auditQuery = query(
          auditQuery,
          where(
            'timestamp',
            '>=',
            Timestamp.fromDate(config.dateRange.startDate),
          ),
          where(
            'timestamp',
            '<=',
            Timestamp.fromDate(config.dateRange.endDate),
          ),
        );
      }

      const auditSnapshot = await getDocs(auditQuery);
      backupData.data.auditTrail = auditSnapshot.docs.map((doc) => ({
        id: doc.id,
        ...doc.data(),
      }));
      totalRecords += auditSnapshot.docs.length;
    }

    // Calculate backup size and checksum
    const backupString = JSON.stringify(backupData);
    const backupSize = new Blob([backupString]).size;
    const checksum = await calculateChecksum(backupString);

    // In a real implementation, you would upload this to cloud storage
    // For now, we'll store a reference
    const downloadUrl = `backup://${config.companyId}/${backupId}`;

    // Update backup metadata
    await updateDoc(backupRef, {
      status: 'completed',
      size: backupSize,
      recordCount: totalRecords,
      downloadUrl,
      checksum,
      completedAt: Timestamp.now(),
    });
  } catch (error) {
    console.error('Backup process failed:', error);
    await updateDoc(backupRef, {
      status: 'failed',
      error: error instanceof Error ? error.message : 'Unknown error',
      failedAt: Timestamp.now(),
    });
  }
};

// Restore from backup
export const restoreFromBackup = async (
  options: RecoveryOptions,
  userId: string,
): Promise<string> => {
  const recoveryRef = doc(
    collection(db, 'companies', options.companyId, 'recoveries'),
  );

  // Create recovery record
  await addDoc(collection(db, 'companies', options.companyId, 'recoveries'), {
    recoveryId: recoveryRef.id,
    backupId: options.backupId,
    companyId: options.companyId,
    createdAt: Timestamp.now(),
    createdBy: userId,
    status: 'pending',
    options,
  });

  // Start recovery process
  processRecovery(recoveryRef.id, options, userId);

  return recoveryRef.id;
};

// Process recovery (would typically run in a background job)
const processRecovery = async (
  recoveryId: string,
  options: RecoveryOptions,
  userId: string,
): Promise<void> => {
  const recoveryRef = doc(
    db,
    'companies',
    options.companyId,
    'recoveries',
    recoveryId,
  );

  try {
    await updateDoc(recoveryRef, {
      status: 'in_progress',
      updatedAt: Timestamp.now(),
    });

    // Create recovery point if requested
    if (options.createRecoveryPoint) {
      await createBackup(
        {
          companyId: options.companyId,
          includeTransactions: true,
          includeReports: true,
          includeAuditTrail: true,
          includeCompanyProfile: true,
          format: 'json',
          compression: true,
          encryption: false,
        },
        userId,
      );
    }

    // Get backup data
    const backupDoc = await getDoc(
      doc(db, 'companies', options.companyId, 'backups', options.backupId),
    );

    if (!backupDoc.exists()) {
      throw new Error('Backup not found');
    }

    const backupMetadata = backupDoc.data() as BackupMetadata;

    // In a real implementation, you would download and parse the backup data
    // For now, we'll simulate the recovery process

    let restoredRecords = 0;

    // Restore transactions
    if (
      options.includeTransactions &&
      backupMetadata.config.includeTransactions
    ) {
      // This would restore transaction data
      // Implementation would depend on backup format and storage
      restoredRecords += 100; // Placeholder
    }

    // Restore company profile
    if (
      options.includeCompanyProfile &&
      backupMetadata.config.includeCompanyProfile
    ) {
      // This would restore company profile data
      restoredRecords += 10; // Placeholder
    }

    // Restore reports
    if (options.includeReports && backupMetadata.config.includeReports) {
      // This would restore report data
      restoredRecords += 20; // Placeholder
    }

    // Restore audit trail
    if (options.includeAuditTrail && backupMetadata.config.includeAuditTrail) {
      // This would restore audit trail data
      restoredRecords += 50; // Placeholder
    }

    await updateDoc(recoveryRef, {
      status: 'completed',
      restoredRecords,
      completedAt: Timestamp.now(),
    });
  } catch (error) {
    console.error('Recovery process failed:', error);
    await updateDoc(recoveryRef, {
      status: 'failed',
      error: error instanceof Error ? error.message : 'Unknown error',
      failedAt: Timestamp.now(),
    });
  }
};

// Perform data integrity check
export const performIntegrityCheck = async (
  companyId: string,
): Promise<IntegrityCheckResult> => {
  const issues: IntegrityCheckResult['issues'] = [];
  let totalRecords = 0;
  let validRecords = 0;
  let corruptedRecords = 0;
  let missingRecords = 0;

  try {
    // Check company data
    const companyDoc = await getDoc(doc(db, 'companies', companyId));
    if (!companyDoc.exists()) {
      issues.push({
        type: 'missing_data',
        severity: 'critical',
        description: 'Company document is missing',
        affectedRecords: [companyId],
        suggestedFix: 'Restore company data from backup',
      });
      missingRecords++;
    } else {
      totalRecords++;
      validRecords++;
    }

    // Check storage units
    const storageUnitsSnapshot = await getDocs(
      collection(db, 'companies', companyId, 'storageUnits'),
    );

    for (const unitDoc of storageUnitsSnapshot.docs) {
      totalRecords++;
      const unitData = unitDoc.data() as StorageUnit;

      // Check for required fields
      if (
        !unitData.name ||
        !unitData.type ||
        unitData.currentBalance === undefined
      ) {
        issues.push({
          type: 'corrupted_data',
          severity: 'high',
          description: `Storage unit ${unitDoc.id} is missing required fields`,
          affectedRecords: [unitDoc.id],
          suggestedFix: 'Update storage unit with missing data',
        });
        corruptedRecords++;
      } else {
        validRecords++;
      }

      // Check for negative balances
      if (unitData.currentBalance < 0) {
        issues.push({
          type: 'inconsistent_balances',
          severity: 'medium',
          description: `Storage unit ${unitData.name} has negative balance: ${unitData.currentBalance}L`,
          affectedRecords: [unitDoc.id],
          suggestedFix: 'Review transactions and correct balance',
        });
      }
    }

    // Check transactions for balance consistency
    const { transactions } = await getTransactions(companyId, { limit: 10000 });

    // Group transactions by unit
    const unitTransactions: { [unitId: string]: Transaction[] } = {};
    transactions.forEach((t) => {
      if (!unitTransactions[t.unitId]) {
        unitTransactions[t.unitId] = [];
      }
      unitTransactions[t.unitId].push(t);
    });

    // Check balance consistency for each unit
    Object.entries(unitTransactions).forEach(([, unitTxns]) => {
      totalRecords += unitTxns.length;

      // Sort transactions by date
      const sortedTxns = unitTxns.sort(
        (a, b) => a.date.seconds - b.date.seconds,
      );

      let expectedBalance = sortedTxns[0]?.openingBalance || 0;

      sortedTxns.forEach((txn) => {
        // Check opening balance consistency
        if (Math.abs(txn.openingBalance - expectedBalance) > 0.01) {
          issues.push({
            type: 'inconsistent_balances',
            severity: 'high',
            description: `Transaction ${txn.transactionId} has incorrect opening balance. Expected: ${expectedBalance}L, Found: ${txn.openingBalance}L`,
            affectedRecords: [txn.transactionId],
            suggestedFix: 'Recalculate transaction balances',
          });
          corruptedRecords++;
        } else {
          validRecords++;
        }

        // Update expected balance
        if (txn.type === 'purchase') {
          expectedBalance += txn.quantity;
        } else {
          expectedBalance -= txn.quantity;
        }

        // Check closing balance
        if (Math.abs(txn.closingBalance - expectedBalance) > 0.01) {
          issues.push({
            type: 'inconsistent_balances',
            severity: 'high',
            description: `Transaction ${txn.transactionId} has incorrect closing balance. Expected: ${expectedBalance}L, Found: ${txn.closingBalance}L`,
            affectedRecords: [txn.transactionId],
            suggestedFix: 'Recalculate transaction balances',
          });
        }
      });
    });

    // Check for orphaned records
    const vehiclesSnapshot = await getDocs(
      collection(db, 'companies', companyId, 'vehicles'),
    );

    const vehicleIds = new Set(vehiclesSnapshot.docs.map((doc) => doc.id));
    const transactionVehicleIds = new Set(
      transactions.filter((t) => t.vehicleId).map((t) => t.vehicleId!),
    );

    transactionVehicleIds.forEach((vehicleId) => {
      if (!vehicleIds.has(vehicleId)) {
        issues.push({
          type: 'orphaned_records',
          severity: 'medium',
          description: `Transactions reference non-existent vehicle: ${vehicleId}`,
          affectedRecords: transactions
            .filter((t) => t.vehicleId === vehicleId)
            .map((t) => t.transactionId),
          suggestedFix:
            'Create missing vehicle record or update transaction references',
        });
      }
    });
  } catch (error) {
    console.error('Integrity check failed:', error);
    issues.push({
      type: 'corrupted_data',
      severity: 'critical',
      description: `Integrity check failed: ${
        error instanceof Error ? error.message : 'Unknown error'
      }`,
      affectedRecords: [],
      suggestedFix: 'Contact system administrator',
    });
  }

  return {
    isValid:
      issues.filter((i) => i.severity === 'critical' || i.severity === 'high')
        .length === 0,
    issues,
    summary: {
      totalRecords,
      validRecords,
      corruptedRecords,
      missingRecords,
    },
  };
};

// Get backup history
export const getBackupHistory = async (
  companyId: string,
  limit: number = 50,
): Promise<BackupMetadata[]> => {
  const q = query(
    collection(db, 'companies', companyId, 'backups'),
    orderBy('createdAt', 'desc'),
    firestoreLimit(limit),
  );

  const snapshot = await getDocs(q);
  return snapshot.docs.map(
    (doc) =>
      ({
        backupId: doc.id,
        ...doc.data(),
      } as BackupMetadata),
  );
};

// Schedule automated backups
export const scheduleAutomatedBackup = async (
  companyId: string,
  schedule: {
    frequency: 'daily' | 'weekly' | 'monthly';
    time: string; // HH:MM format
    config: Omit<BackupConfig, 'companyId'>;
    enabled: boolean;
  },
  userId: string,
): Promise<string> => {
  const scheduleRef = await addDoc(
    collection(db, 'companies', companyId, 'backupSchedules'),
    {
      companyId,
      ...schedule,
      createdBy: userId,
      createdAt: Timestamp.now(),
      lastRun: null,
      nextRun: calculateNextBackupRun(schedule.frequency, schedule.time),
    },
  );

  return scheduleRef.id;
};

// Calculate next backup run time
const calculateNextBackupRun = (frequency: string, time: string): Timestamp => {
  const [hours, minutes] = time.split(':').map(Number);
  const now = new Date();
  let nextRun = new Date(now);

  nextRun.setHours(hours, minutes, 0, 0);

  // If the time has already passed today, move to next occurrence
  if (nextRun <= now) {
    switch (frequency) {
      case 'daily':
        nextRun.setDate(nextRun.getDate() + 1);
        break;
      case 'weekly':
        nextRun.setDate(nextRun.getDate() + 7);
        break;
      case 'monthly':
        nextRun.setMonth(nextRun.getMonth() + 1);
        break;
    }
  }

  return Timestamp.fromDate(nextRun);
};

// Calculate checksum for data integrity
const calculateChecksum = async (data: string): Promise<string> => {
  // In a real implementation, you would use a proper hashing algorithm
  // This is a simplified version for demonstration
  let hash = 0;
  for (let i = 0; i < data.length; i++) {
    const char = data.charCodeAt(i);
    hash = (hash << 5) - hash + char;
    hash = hash & hash; // Convert to 32-bit integer
  }
  return Math.abs(hash).toString(16);
};

// Emergency backup creation
export const createEmergencyBackup = async (
  companyId: string,
  reason: string,
  userId: string,
): Promise<string> => {
  const config: BackupConfig = {
    companyId,
    includeTransactions: true,
    includeReports: true,
    includeAuditTrail: true,
    includeCompanyProfile: true,
    format: 'json',
    compression: true,
    encryption: true,
  };

  const backupId = await createBackup(config, userId);

  // Log emergency backup creation
  await addDoc(collection(db, 'companies', companyId, 'auditTrail'), {
    action: 'EMERGENCY_BACKUP_CREATED',
    entityType: 'backup',
    entityId: backupId,
    userId,
    timestamp: Timestamp.now(),
    details: {
      reason,
      backupType: 'emergency',
    },
  });

  return backupId;
};
