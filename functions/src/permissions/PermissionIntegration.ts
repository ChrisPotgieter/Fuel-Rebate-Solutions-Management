import * as admin from "firebase-admin";
import { FieldValue } from "firebase-admin/firestore";

// Don't initialize at module level - let the calling functions handle initialization
const getDb = () => {
  if (!admin.apps.length) {
    admin.initializeApp();
  }
  return admin.firestore();
};

// Role mapping from registration system to permission system
const ROLE_MAPPING = {
  client: 'Owner', // Company registrant becomes Owner
  accountant: 'Accountant', // Invited accountants remain Accountants
  owner: 'Owner', // Existing owner role
} as const;

// Default company permissions structure
const DEFAULT_COMPANY_PERMISSIONS = {
  // Owner permissions (full access)
  Owner: {
    canViewTransactions: true,
    canCreateTransactions: true,
    canEditTransactions: true,
    canDeleteTransactions: true,
    canViewReports: true,
    canGenerateReports: true,
    canExportData: true,
    canManageUsers: true,
    canEditOperationalData: true,
    canManageCompanySettings: true,
    canViewAuditTrail: true,
    canManageBackups: true,
    canAccessAllData: true,
    canDeleteCompany: true,
    canManageInvitations: true,
    canManageRoles: true,
    canManageStorageUnits: true,
    canManageTransactions: true,
    canManageVehicles: true,
  },
  // Admin permissions (operational management)
  Admin: {
    canViewTransactions: true,
    canCreateTransactions: true,
    canEditTransactions: true,
    canDeleteTransactions: false,
    canViewReports: true,
    canGenerateReports: true,
    canExportData: true,
    canManageUsers: true,
    canEditOperationalData: true,
    canManageCompanySettings: false,
    canViewAuditTrail: true,
    canManageBackups: false,
    canAccessAllData: true,
    canDeleteCompany: false,
    canManageInvitations: true,
    canManageRoles: false,
    canManageStorageUnits: true,
    canManageTransactions: true,
    canManageVehicles: true,
  },
  // Member permissions (basic operations)
  Member: {
    canViewTransactions: true,
    canCreateTransactions: true,
    canEditTransactions: false,
    canDeleteTransactions: false,
    canViewReports: true,
    canGenerateReports: false,
    canExportData: false,
    canManageUsers: false,
    canEditOperationalData: true,
    canManageCompanySettings: false,
    canViewAuditTrail: false,
    canManageBackups: false,
    canAccessAllData: false,
    canDeleteCompany: false,
    canManageInvitations: false,
    canManageRoles: false,
    canManageStorageUnits: false,
    canManageTransactions: false,
    canManageVehicles: false,
  },
  // Accountant permissions (financial focus)
  Accountant: {
    canViewTransactions: true,
    canCreateTransactions: false,
    canEditTransactions: false,
    canDeleteTransactions: false,
    canViewReports: true,
    canGenerateReports: true,
    canExportData: true,
    canManageUsers: false,
    canEditOperationalData: false,
    canManageCompanySettings: false,
    canViewAuditTrail: true,
    canManageBackups: false,
    canAccessAllData: true,
    canDeleteCompany: false,
    canManageInvitations: false,
    canManageRoles: false,
    canManageStorageUnits: false,
    canManageTransactions: false,
    canManageVehicles: false,
  },
};

// Initialize company permissions and user permissions after registration
export const initializeUserPermissions = async (
  transaction: admin.firestore.Transaction,
  userId: string,
  companyId: string,
  registrationRole: 'client' | 'accountant' | 'owner',
  companyData?: {
    companyName: string;
    industry?: string;
    contactPerson: string;
    email: string;
  }
): Promise<void> => {
  const permissionRole = ROLE_MAPPING[registrationRole];

  const db = getDb();
  
  // 1. Create/Update company permissions structure
  const companyPermissionsRef = db.collection('companies').doc(companyId).collection('settings').doc('permissions');
  transaction.set(companyPermissionsRef, {
    roles: DEFAULT_COMPANY_PERMISSIONS,
    createdAt: admin.firestore.FieldValue.serverTimestamp(),
    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
  });

  // 2. Create user permissions document
  const userPermissionsRef = db.collection('companies').doc(companyId).collection('userPermissions').doc(userId);
  transaction.set(userPermissionsRef, {
    userId,
    role: permissionRole,
    permissions: DEFAULT_COMPANY_PERMISSIONS[permissionRole],
    isActive: true,
    createdAt: admin.firestore.FieldValue.serverTimestamp(),
    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    createdBy: registrationRole === 'client' ? userId : 'system',
  });

  // 3. Create user profile in company users subcollection
  const companyUserRef = db.collection('companies').doc(companyId).collection('users').doc(userId);
  transaction.set(companyUserRef, {
    userId,
    name: companyData?.contactPerson || 'User',
    email: companyData?.email || '',
    role: permissionRole,
    isActive: true,
    createdAt: admin.firestore.FieldValue.serverTimestamp(),
    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    totalTransactions: 0,
    totalFuelDispensed: 0,
  });

  // 4. Note: Dashboard data is already set in RegisterUser.ts during company creation
  // No need to update here as it would conflict with the initial creation

  // 5. Create initial audit trail entry
  const auditRef = db.collection('companies').doc(companyId).collection('auditTrail').doc();
  transaction.set(auditRef, {
    action: registrationRole === 'client' ? 'COMPANY_CREATED' : 'ACCOUNTANT_REGISTERED',
    entityType: 'user',
    entityId: userId,
    userId,
    timestamp: admin.firestore.FieldValue.serverTimestamp(),
    details: {
      role: permissionRole,
      registrationType: registrationRole,
      companyName: companyData?.companyName,
    },
  });
};

// Function to create invitation with proper permission structure
export const createAccountantInvitation = async (
  companyId: string,
  invitedByUserId: string,
  accountantEmail: string,
  invitationCode: string,
  invitedByName: string,
): Promise<void> => {
  const db = getDb();
  const invitationRef = db.collection('companies').doc(companyId).collection('invitations').doc();
  
  await invitationRef.set({
    invitationCode,
    email: accountantEmail,
    role: 'Accountant',
    invitedBy: invitedByUserId,
    invitedByName,
    status: 'pending',
    createdAt: FieldValue.serverTimestamp(),
    expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000), // 7 days
  });

  // Create audit trail for invitation
  const auditRef = db.collection('companies').doc(companyId).collection('auditTrail').doc();
  await auditRef.set({
    action: 'ACCOUNTANT_INVITED',
    entityType: 'invitation',
    entityId: invitationRef.id,
    userId: invitedByUserId,
    timestamp: FieldValue.serverTimestamp(),
    details: {
      invitedEmail: accountantEmail,
      role: 'Accountant',
      invitationCode,
    },
  });
};

// Function to validate user has permission to perform actions
export const validateUserPermissions = async (
  userId: string,
  companyId: string,
  requiredPermission: keyof typeof DEFAULT_COMPANY_PERMISSIONS.Owner
): Promise<boolean> => {
  try {
    const db = getDb();
    const userPermissionsRef = db.collection('companies').doc(companyId).collection('userPermissions').doc(userId);
    const userPermissionsDoc = await userPermissionsRef.get();
    
    if (!userPermissionsDoc.exists) {
      return false;
    }

    const userData = userPermissionsDoc.data();
    const permissions = userData?.permissions;
    
    return permissions?.[requiredPermission] === true;
  } catch (error) {
    console.error('Error validating user permissions:', error);
    return false;
  }
};

// Export constants for use in other functions
export { ROLE_MAPPING, DEFAULT_COMPANY_PERMISSIONS };