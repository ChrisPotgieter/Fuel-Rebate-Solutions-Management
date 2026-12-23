import {
  collection,
  doc,
  addDoc,
  getDoc,
  getDocs,
  Timestamp,
} from 'firebase/firestore';
import { db } from '@/config/firebase';
import type { CompanyPermissions } from '@/types/company';

// User roles and their default permissions (aligned with Firebase Functions)
export const DEFAULT_PERMISSIONS: Record<string, CompanyPermissions> = {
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

// Permission check interface
export interface PermissionCheck {
  hasPermission: boolean;
  reason?: string;
  userRole?: string;
  companyId?: string;
}

// Helper to check if user has admin role in the users collection
const isGlobalAdmin = async (userId: string): Promise<boolean> => {
  try {
    const userDoc = await getDoc(doc(db, 'users', userId));
    if (userDoc.exists()) {
      const data = userDoc.data();
      return data?.role === 'admin';
    }
    return false;
  } catch (error) {
    console.error('Error checking admin role:', error);
    return false;
  }
};

// Get user's permissions for a specific company
export const getUserPermissions = async (
  userId: string,
  companyId: string,
): Promise<CompanyPermissions | null> => {
  try {
    if (await isGlobalAdmin(userId)) {
      return DEFAULT_PERMISSIONS.Admin;
    }
    // Get user permissions from the new structure
    const userPermissionsDoc = await getDoc(
      doc(db, 'companies', companyId, 'userPermissions', userId),
    );

    if (userPermissionsDoc.exists()) {
      const permissionData = userPermissionsDoc.data();
      return permissionData.permissions || null;
    }

    return null; // User is not a member of this company
  } catch (error) {
    console.error('Error getting user permissions:', error);
    return null;
  }
};

// Check if user has a specific permission
export const checkPermission = async (
  userId: string,
  companyId: string,
  permission: keyof CompanyPermissions,
): Promise<PermissionCheck> => {
  try {
    if (await isGlobalAdmin(userId)) {
      return {
        hasPermission: true,
        userRole: 'admin',
        companyId,
      };
    }
    const permissions = await getUserPermissions(userId, companyId);

    if (!permissions) {
      return {
        hasPermission: false,
        reason: 'User is not a member of this company',
      };
    }

    const hasPermission = permissions[permission];

    return {
      hasPermission,
      reason: hasPermission
        ? undefined
        : `User does not have ${permission} permission`,
      companyId,
    };
  } catch (error) {
    console.error('Error checking permission:', error);
    return {
      hasPermission: false,
      reason: 'Error checking permissions',
    };
  }
};

// Check multiple permissions at once
export const checkMultiplePermissions = async (
  userId: string,
  companyId: string,
  permissions: Array<keyof CompanyPermissions>,
): Promise<Record<keyof CompanyPermissions, boolean>> => {
  const userPermissions = await getUserPermissions(userId, companyId);

  if (!userPermissions) {
    return permissions.reduce((acc, perm) => {
      acc[perm] = false;
      return acc;
    }, {} as Record<keyof CompanyPermissions, boolean>);
  }

  return permissions.reduce((acc, perm) => {
    acc[perm] = userPermissions[perm];
    return acc;
  }, {} as Record<keyof CompanyPermissions, boolean>);
};

// Get user's role in a company
export const getUserRole = async (
  userId: string,
  companyId: string,
): Promise<string | null> => {
  try {
    if (await isGlobalAdmin(userId)) {
      return 'Admin';
    }
    console.log(
      `[DEBUG] Getting role for user ${userId} in company ${companyId}`,
    );

    // Get user role from the new structure
    const userPermissionsDoc = await getDoc(
      doc(db, 'companies', companyId, 'userPermissions', userId),
    );

    console.log(
      `[DEBUG] userPermissions doc exists for role: ${userPermissionsDoc.exists()}`,
    );

    if (userPermissionsDoc.exists()) {
      const role = userPermissionsDoc.data().role || null;
      console.log(`[DEBUG] Found role in userPermissions: ${role}`);
      return role;
    }

    console.log(
      `[DEBUG] No role found for user ${userId} in company ${companyId}`,
    );
    return null;
  } catch (error) {
    console.error('Error getting user role:', error);
    return null;
  }
};

// Get all companies where user has a specific permission
export const getCompaniesWithPermission = async (
  userId: string,
  permission: keyof CompanyPermissions,
): Promise<string[]> => {
  try {
    // Get all user's company memberships
    const userCompaniesSnapshot = await getDocs(
      collection(db, 'users', userId, 'companies'),
    );

    const companiesWithPermission: string[] = [];

    for (const companyDoc of userCompaniesSnapshot.docs) {
      const companyData = companyDoc.data();
      const companyId = companyData.companyId;

      const hasPermission = await checkPermission(
        userId,
        companyId,
        permission,
      );
      if (hasPermission.hasPermission) {
        companiesWithPermission.push(companyId);
      }
    }

    return companiesWithPermission;
  } catch (error) {
    console.error('Error getting companies with permission:', error);
    return [];
  }
};

// Permission middleware for API calls
export const requirePermission = (permission: keyof CompanyPermissions) => {
  return async (
    userId: string,
    companyId: string,
  ): Promise<PermissionCheck> => {
    return await checkPermission(userId, companyId, permission);
  };
};

// Transaction-specific permission checks
export const canUserAccessTransaction = async (
  userId: string,
  companyId: string,
  transactionId: string,
  action: 'view' | 'edit' | 'delete',
): Promise<PermissionCheck> => {
  // First check basic transaction permissions
  let requiredPermission: keyof CompanyPermissions;

  switch (action) {
    case 'view':
      requiredPermission = 'canViewTransactions';
      break;
    case 'edit':
      requiredPermission = 'canEditTransactions';
      break;
    case 'delete':
      requiredPermission = 'canDeleteTransactions';
      break;
  }

  const basicCheck = await checkPermission(
    userId,
    companyId,
    requiredPermission,
  );
  if (!basicCheck.hasPermission) {
    return basicCheck;
  }

  // Additional checks for edit/delete actions
  if (action === 'edit' || action === 'delete') {
    try {
      // Get transaction details
      const transactionDoc = await getDoc(
        doc(db, 'companies', companyId, 'transactions', transactionId),
      );

      if (!transactionDoc.exists()) {
        return {
          hasPermission: false,
          reason: 'Transaction not found',
        };
      }

      const transactionData = transactionDoc.data();

      // Check if transaction is too old (e.g., more than 30 days)
      const transactionDate = transactionData.date.toDate();
      const daysSinceTransaction = Math.floor(
        (Date.now() - transactionDate.getTime()) / (1000 * 60 * 60 * 24),
      );

      if (daysSinceTransaction > 30) {
        const userRole = await getUserRole(userId, companyId);
        if (userRole !== 'Owner' && userRole !== 'Admin') {
          return {
            hasPermission: false,
            reason: 'Cannot modify transactions older than 30 days',
          };
        }
      }

      // Check if user created the transaction (for members)
      const userRole = await getUserRole(userId, companyId);
      if (userRole === 'Member' && transactionData.createdBy !== userId) {
        return {
          hasPermission: false,
          reason: 'Members can only modify their own transactions',
        };
      }
    } catch (error) {
      console.error('Error checking transaction access:', error);
      return {
        hasPermission: false,
        reason: 'Error validating transaction access',
      };
    }
  }

  return { hasPermission: true };
};

// Report-specific permission checks
export const canUserAccessReport = async (
  userId: string,
  companyId: string,
  reportType: string,
  action: 'view' | 'generate',
): Promise<PermissionCheck> => {
  const requiredPermission: keyof CompanyPermissions =
    action === 'view' ? 'canViewReports' : 'canGenerateReports';

  const basicCheck = await checkPermission(
    userId,
    companyId,
    requiredPermission,
  );
  if (!basicCheck.hasPermission) {
    return basicCheck;
  }

  // Additional checks for sensitive reports
  const sensitiveReports = [
    'rebate_estimate',
    'financial_summary',
    'audit_trail',
  ];
  if (sensitiveReports.includes(reportType)) {
    const userRole = await getUserRole(userId, companyId);
    if (userRole === 'Member') {
      return {
        hasPermission: false,
        reason: 'Members cannot access sensitive financial reports',
      };
    }
  }

  return { hasPermission: true };
};

// Data access control for filtering
export const getDataAccessFilters = async (
  userId: string,
  companyId: string,
): Promise<{
  canViewAllTransactions: boolean;
  canViewAllReports: boolean;
  restrictToOwnData: boolean;
  allowedUnits?: string[];
  allowedVehicles?: string[];
}> => {
  const userRole = await getUserRole(userId, companyId);
  const permissions = await getUserPermissions(userId, companyId);

  if (!userRole || !permissions) {
    return {
      canViewAllTransactions: false,
      canViewAllReports: false,
      restrictToOwnData: true,
    };
  }

  // Owners and admins can see everything
  if (userRole === 'Owner' || userRole === 'Admin') {
    return {
      canViewAllTransactions: true,
      canViewAllReports: true,
      restrictToOwnData: false,
    };
  }

  // Accountants can view all transactions but limited reports
  if (userRole === 'Accountant') {
    return {
      canViewAllTransactions: true,
      canViewAllReports: false,
      restrictToOwnData: false,
    };
  }

  // Members have restricted access
  return {
    canViewAllTransactions: false,
    canViewAllReports: false,
    restrictToOwnData: true,
  };
};

// Audit logging for permission-sensitive actions
export const logPermissionAction = async (
  userId: string,
  companyId: string,
  action: string,
  resource: string,
  resourceId?: string,
  success: boolean = true,
  details?: any,
): Promise<void> => {
  try {
    await addDoc(collection(db, 'companies', companyId, 'auditTrail'), {
      userId,
      action,
      resource,
      resourceId,
      success,
      details,
      timestamp: Timestamp.now(),
      userAgent:
        typeof navigator !== 'undefined' ? navigator.userAgent : 'Unknown',
      ipAddress: 'Unknown', // Would need to be passed from backend
    });
  } catch (error) {
    console.error('Error logging permission action:', error);
  }
};

// Permission validation decorator for service functions
export const withPermissionCheck = <T extends any[], R>(
  permission: keyof CompanyPermissions,
  fn: (userId: string, companyId: string, ...args: T) => Promise<R>,
) => {
  return async (userId: string, companyId: string, ...args: T): Promise<R> => {
    const permissionCheck = await checkPermission(
      userId,
      companyId,
      permission,
    );

    if (!permissionCheck.hasPermission) {
      await logPermissionAction(
        userId,
        companyId,
        'PERMISSION_DENIED',
        permission,
        undefined,
        false,
        { reason: permissionCheck.reason },
      );
      throw new Error(`Permission denied: ${permissionCheck.reason}`);
    }

    try {
      const result = await fn(userId, companyId, ...args);

      await logPermissionAction(
        userId,
        companyId,
        'PERMISSION_GRANTED',
        permission,
        undefined,
        true,
      );

      return result;
    } catch (error) {
      await logPermissionAction(
        userId,
        companyId,
        'ACTION_FAILED',
        permission,
        undefined,
        false,
        { error: error instanceof Error ? error.message : 'Unknown error' },
      );
      throw error;
    }
  };
};

// Rate limiting for sensitive operations
const rateLimitStore = new Map<string, { count: number; resetTime: number }>();

export const checkRateLimit = (
  userId: string,
  action: string,
  maxAttempts: number = 10,
  windowMs: number = 60000, // 1 minute
): boolean => {
  const key = `${userId}:${action}`;
  const now = Date.now();
  const record = rateLimitStore.get(key);

  if (!record || now > record.resetTime) {
    rateLimitStore.set(key, { count: 1, resetTime: now + windowMs });
    return true;
  }

  if (record.count >= maxAttempts) {
    return false;
  }

  record.count++;
  return true;
};

// Session validation
export const validateUserSession = async (
  userId: string,
  companyId: string,
): Promise<{
  isValid: boolean;
  reason?: string;
  userStatus?: string;
  companyStatus?: string;
}> => {
  try {
    // Check if user exists and is active
    const userDoc = await getDoc(doc(db, 'users', userId));
    if (!userDoc.exists()) {
      return { isValid: false, reason: 'User not found' };
    }

    const userData = userDoc.data();
    if (userData.status === 'inactive' || userData.status === 'suspended') {
      return {
        isValid: false,
        reason: 'User account is inactive',
        userStatus: userData.status,
      };
    }

    // Check if company exists and is active
    const companyDoc = await getDoc(doc(db, 'companies', companyId));
    if (!companyDoc.exists()) {
      return { isValid: false, reason: 'Company not found' };
    }

    const companyData = companyDoc.data();
    if (!companyData.isActive) {
      return {
        isValid: false,
        reason: 'Company is inactive',
        companyStatus: 'inactive',
      };
    }

    // Check if user is still a member of the company (new structure only)
    const userPermissionsDoc = await getDoc(
      doc(db, 'companies', companyId, 'userPermissions', userId),
    );

    if (!userPermissionsDoc.exists()) {
      return { isValid: false, reason: 'User is not a member of this company' };
    }

    const memberData = userPermissionsDoc.data();
    if (memberData.isActive === false) {
      return {
        isValid: false,
        reason: 'User membership is not active',
        userStatus: 'inactive',
      };
    }

    return { isValid: true };
  } catch (error) {
    console.error('Error validating user session:', error);
    return { isValid: false, reason: 'Session validation error' };
  }
};
