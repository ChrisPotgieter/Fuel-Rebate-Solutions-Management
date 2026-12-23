import { doc, getDoc } from 'firebase/firestore';
import { db } from '@/config/firebase';
import { unitService } from '@/features/catalog/services/unitService';
import type { Company } from '@/types/company';
import type { LegacyStorageUnit, LegacyTransferUnit } from '@/types/unit';

interface MigrationResult {
  companyId: string;
  companyName: string;
  storageUnits: number;
  transferUnits: number;
  errors: string[];
}

export async function migrateUnitsForCompany(companyId: string): Promise<MigrationResult> {
  const result: MigrationResult = {
    companyId,
    companyName: '',
    storageUnits: 0,
    transferUnits: 0,
    errors: [],
  };

  try {
    // Get company data
    const companyDoc = await getDoc(doc(db, 'companies', companyId));
    
    if (!companyDoc.exists()) {
      result.errors.push('Company not found');
      return result;
    }

    const companyData = companyDoc.data() as Company;
    result.companyName = companyData.companyName || 'Unknown';

    // Extract legacy units from company profile
    const storageUnits: LegacyStorageUnit[] = companyData.companyProfile?.storageUnits || [];
    const transferUnits: LegacyTransferUnit[] = companyData.companyProfile?.transferUnits || [];

    console.log(`Migrating units for ${result.companyName}:`);
    console.log(`- Storage units: ${storageUnits.length}`);
    console.log(`- Transfer units: ${transferUnits.length}`);

    // Migrate using the service
    const migrationResult = await unitService.migrateLegacyUnits(
      companyId,
      storageUnits,
      transferUnits,
      'migration-script'
    );

    result.storageUnits = migrationResult.storageCount;
    result.transferUnits = migrationResult.transferCount;

    console.log(`Migration completed for ${result.companyName}:`);
    console.log(`- Migrated ${result.storageUnits} storage units`);
    console.log(`- Migrated ${result.transferUnits} transfer units`);

  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    result.errors.push(errorMessage);
    console.error(`Error migrating units for company ${companyId}:`, error);
  }

  return result;
}

export async function migrateAllUnits(companyIds: string[]): Promise<MigrationResult[]> {
  const results: MigrationResult[] = [];

  console.log(`Starting unit migration for ${companyIds.length} companies...`);

  for (const companyId of companyIds) {
    const result = await migrateUnitsForCompany(companyId);
    results.push(result);
  }

  // Summary
  const totalStorage = results.reduce((sum, r) => sum + r.storageUnits, 0);
  const totalTransfer = results.reduce((sum, r) => sum + r.transferUnits, 0);
  const totalErrors = results.reduce((sum, r) => sum + r.errors.length, 0);

  console.log('\n=== MIGRATION SUMMARY ===');
  console.log(`Total storage units migrated: ${totalStorage}`);
  console.log(`Total transfer units migrated: ${totalTransfer}`);
  console.log(`Total errors: ${totalErrors}`);

  if (totalErrors > 0) {
    console.log('\nErrors:');
    results.forEach(result => {
      if (result.errors.length > 0) {
        console.log(`${result.companyName} (${result.companyId}):`, result.errors);
      }
    });
  }

  return results;
}

// Helper function to run migration for all companies found in Firebase
export async function runUnitMigration(): Promise<void> {
  const companyIds = [
    'OpIRG2Myd8sEy6saPd1k', // SyberGrupe
    'QDdU3m7vfakVq0y9OFuY', // marco test
    'XT1q4DS2sdJ2NjXS9JiM', // Test Company
  ];

  await migrateAllUnits(companyIds);
}
