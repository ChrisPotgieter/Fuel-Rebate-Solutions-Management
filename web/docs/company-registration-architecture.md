# Company Registration Architecture Plan

## Executive Summary

This document outlines the architectural redesign for your FRSM web platform to support a hybrid company registration model where:

- **Clients** create companies and become company owners
- **Accountants** can join multiple existing companies
- Company data is shared across multiple users with role-based permissions

## Current State Analysis

Your current registration process stores all company data directly in the user document in the `users` collection:

```javascript
// Current structure in users/{uid}
{
  role: "client" | "accountant",
  industry: string,
  companyName: string,
  contactPerson: string,
  contactNumber: string,
  vatNo?: string,
  taxPractitionerNumber?: string, // for accountants only
  createdAt: timestamp
}
```

**Issues with current approach:**

- Company data is duplicated across users
- No way for multiple users to share company data
- Accountants can't belong to multiple companies
- Company profile data (from MyProfile page) has no clear ownership model

## Optimized Firestore Data Model (Using Subcollections) 🏗️

**Why Subcollections for This Use Case:**

- **Better Performance**: Related data is co-located, reducing query complexity
- **Automatic Scaling**: Firestore handles sharding automatically within subcollections
- **Security**: Easier to write granular security rules
- **Cost Efficiency**: Fewer cross-collection queries = lower read costs
- **Data Locality**: Company-related data stays together

```mermaid
erDiagram
    USERS {
        string uid PK
        string email
        string role
        string displayName
        timestamp createdAt
        string primaryCompanyId
        string taxPractitionerNumber
    }

    COMPANIES {
        string companyId PK
        string companyName
        string industry
        string contactPerson
        string contactNumber
        string vatNo
        string ownerId FK
        timestamp createdAt
        boolean isActive
        object companyProfile
    }

    COMPANY_MEMBERS_SUBCOLLECTION {
        string userId PK
        string role
        string status
        timestamp joinedAt
        string invitedBy
        object permissions
    }

    INVITATIONS_SUBCOLLECTION {
        string invitationId PK
        string email
        string role
        string status
        string invitedBy
        timestamp createdAt
        timestamp expiresAt
        string invitationCode
    }

    USER_COMPANIES_SUBCOLLECTION {
        string companyId PK
        string companyName
        string role
        string status
        timestamp joinedAt
        boolean isPrimary
    }

    USERS ||--o{ USER_COMPANIES_SUBCOLLECTION : "has companies"
    COMPANIES ||--o{ COMPANY_MEMBERS_SUBCOLLECTION : "has members"
    COMPANIES ||--o{ INVITATIONS_SUBCOLLECTION : "has invitations"
```

### Optimized Collection Structure

#### 1. `users/{uid}` - User Master Data

```typescript
interface User {
  uid: string;
  email: string;
  role: 'client' | 'accountant';
  displayName: string;
  createdAt: Timestamp;
  primaryCompanyId?: string; // Default company context
  taxPractitionerNumber?: string; // Only for accountants
  // Removed companyIds array - now handled by subcollection
}
```

#### 2. `users/{uid}/companies/{companyId}` - User's Company Memberships

```typescript
interface UserCompany {
  companyId: string;
  companyName: string; // Denormalized for quick access
  role: 'owner' | 'admin' | 'member' | 'accountant';
  status: 'active' | 'inactive' | 'pending';
  joinedAt: Timestamp;
  isPrimary: boolean; // Only one can be true per user
  permissions?: string[]; // Granular permissions within company
}
```

#### 3. `companies/{companyId}` - Company Master Data

```typescript
interface Company {
  companyId: string;
  companyName: string;
  industry: string;
  contactPerson: string;
  contactNumber: string;
  vatNo?: string;
  ownerId: string; // User ID of company creator
  createdAt: Timestamp;
  updatedAt: Timestamp;
  isActive: boolean;
  memberCount: number; // Denormalized counter for quick access

  // Extended profile data from MyProfile page
  companyProfile: {
    areas?: NameValue[];
    storageUnits?: StorageUnit[];
    transferUnits?: TransferUnit[];
    vehicles?: Vehicle[];
    users?: NameValue[];
    workDescriptions?: NameValue[];
    productTypes?: NameValue[];
    fuelType?: string;
    startingDate?: Timestamp;
  };
}
```

#### 4. `companies/{companyId}/members/{userId}` - Company Members

```typescript
interface CompanyMember {
  userId: string;
  email: string; // Denormalized for quick access
  displayName: string; // Denormalized for quick access
  role: 'owner' | 'admin' | 'member' | 'accountant';
  status: 'active' | 'inactive' | 'pending';
  joinedAt: Timestamp;
  invitedBy?: string;
  permissions?: string[]; // Granular permissions
  lastActive?: Timestamp;
}
```

#### 5. `companies/{companyId}/invitations/{invitationId}` - Company Invitations

```typescript
interface CompanyInvitation {
  invitationId: string;
  email: string;
  role: 'accountant' | 'member';
  status: 'pending' | 'accepted' | 'declined' | 'expired';
  invitedBy: string; // User ID who sent invitation
  invitedByName: string; // Denormalized for UX
  createdAt: Timestamp;
  expiresAt: Timestamp;
  invitationCode: string; // Secure random code
  acceptedAt?: Timestamp;
}
```

## NoSQL Best Practices Applied 🎯

### 1. **Denormalization for Performance**

- Store `companyName` in user's company subcollection for quick access
- Store `email` and `displayName` in company members for UI rendering
- Store `memberCount` in company document to avoid counting queries

### 2. **Subcollections vs Top-Level Collections**

**Using Subcollections for:**

- `users/{uid}/companies/{companyId}` - User's company memberships
- `companies/{companyId}/members/{userId}` - Company member details
- `companies/{companyId}/invitations/{invitationId}` - Company invitations

**Benefits:**

- **Query Performance**: `db.collection('users').doc(uid).collection('companies')` is faster than filtering a global collection
- **Security Rules**: Easier to write rules like "users can only read their own company memberships"
- **Automatic Sharding**: Firestore distributes subcollection data efficiently
- **Cost Optimization**: Fewer document reads when fetching related data
- **Scalability**: Each company can have unlimited members without affecting other companies

### 3. **When to Use Top-Level Collections**

- `users` - Need to query across all users (admin functions)
- `companies` - Need to search/filter companies globally

### 4. **Query Patterns Optimized**

**Common Queries:**

```typescript
// Get user's companies (fast - subcollection query)
db.collection('users')
  .doc(uid)
  .collection('companies')
  .where('status', '==', 'active')
  .orderBy('isPrimary', 'desc');

// Get company members (fast - subcollection query)
db.collection('companies')
  .doc(companyId)
  .collection('members')
  .where('status', '==', 'active');

// Get pending invitations for company (fast - subcollection query)
db.collection('companies')
  .doc(companyId)
  .collection('invitations')
  .where('status', '==', 'pending')
  .where('expiresAt', '>', new Date());
```

### 5. **Data Consistency Strategy**

- Use **Firestore Transactions** for multi-document updates
- **Cloud Functions** for maintaining denormalized data
- **Batch writes** for related operations

**Example: Adding user to company**

```typescript
// Transaction ensures consistency
await db.runTransaction(async (transaction) => {
  // Add to company members subcollection
  transaction.set(
    db.collection('companies').doc(companyId).collection('members').doc(userId),
    memberData,
  );

  // Add to user companies subcollection
  transaction.set(
    db.collection('users').doc(userId).collection('companies').doc(companyId),
    userCompanyData,
  );

  // Update company member count
  transaction.update(db.collection('companies').doc(companyId), {
    memberCount: FieldValue.increment(1),
  });
});
```

## Registration Flow Changes 🔄

### For Clients (Company Creators)

**Current Flow:**

1. Fill registration form with company details
2. Create user + store company data in user doc

**New Optimized Flow:**

1. Fill registration form with company details (same fields)
2. Backend transaction creates:
   - User account in `users/{uid}`
   - Company document in `companies/{companyId}`
   - Owner membership in `companies/{companyId}/members/{userId}`
   - User's company reference in `users/{uid}/companies/{companyId}`
   - Set user's `primaryCompanyId`

**Backend Implementation:**

```typescript
// RegisterUser.ts - Updated for subcollections
await db.runTransaction(async (transaction) => {
  const companyId = db.collection('companies').doc().id;

  // Create user
  transaction.set(db.collection('users').doc(userRecord.uid), {
    uid: userRecord.uid,
    email,
    role: 'client',
    displayName: contactPerson,
    primaryCompanyId: companyId,
    createdAt: FieldValue.serverTimestamp(),
  });

  // Create company
  transaction.set(db.collection('companies').doc(companyId), {
    companyId,
    companyName,
    industry,
    contactPerson,
    contactNumber,
    vatNo: vatNo || null,
    ownerId: userRecord.uid,
    memberCount: 1,
    isActive: true,
    createdAt: FieldValue.serverTimestamp(),
    companyProfile: {}, // Empty initially
  });

  // Add owner to company members
  transaction.set(
    db
      .collection('companies')
      .doc(companyId)
      .collection('members')
      .doc(userRecord.uid),
    {
      userId: userRecord.uid,
      email,
      displayName: contactPerson,
      role: 'owner',
      status: 'active',
      joinedAt: FieldValue.serverTimestamp(),
    },
  );

  // Add company to user's companies
  transaction.set(
    db
      .collection('users')
      .doc(userRecord.uid)
      .collection('companies')
      .doc(companyId),
    {
      companyId,
      companyName,
      role: 'owner',
      status: 'active',
      isPrimary: true,
      joinedAt: FieldValue.serverTimestamp(),
    },
  );
});
```

### For Accountants (Company Joiners)

**Current Flow:**

1. Fill registration form with company details
2. Create user + store company data in user doc

**New Optimized Flow:**

1. Fill registration form with invitation code (no company fields)
2. Backend transaction:
   - Validates invitation code in `companies/{companyId}/invitations/{invitationId}`
   - Creates user account in `users/{uid}`
   - Updates invitation status to 'accepted'
   - Creates membership in `companies/{companyId}/members/{userId}`
   - Adds company to `users/{uid}/companies/{companyId}`
   - Sets user's `primaryCompanyId`

**Registration Form Changes:**

```typescript
// For Accountants - New form fields
const accountantSchema = z.object({
  // Personal details
  contactPerson: z.string().min(1, 'Contact Person is required'),
  email: z.string().email('Invalid email'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
  confirmPassword: z.string(),
  taxPractitionerNumber: z
    .string()
    .min(1, 'Tax Practitioner Number is required'),

  // Company joining
  invitationCode: z.string().min(1, 'Invitation code is required'),

  // Captcha
  verificationCode: z.string().min(1, 'Verification code is required'),
});
```

## Company Invitation System 📧

### Invitation Process (Optimized with Subcollections)

1. **Company owner** goes to company management page
2. Enters accountant's email and selects role
3. System creates invitation in `companies/{companyId}/invitations/{invitationId}`
4. Email sent with registration link + invitation code
5. Accountant registers using invitation code
6. System validates code and completes registration

### Invitation Creation

```typescript
// Create invitation in company's subcollection
const createInvitation = async (
  companyId: string,
  email: string,
  invitedBy: string,
) => {
  const invitationId = db
    .collection('companies')
    .doc(companyId)
    .collection('invitations')
    .doc().id;

  const invitationCode = generateSecureCode(); // UUID + hash
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000); // 7 days

  await db
    .collection('companies')
    .doc(companyId)
    .collection('invitations')
    .doc(invitationId)
    .set({
      invitationId,
      email,
      role: 'accountant',
      status: 'pending',
      invitedBy,
      invitedByName: 'Company Owner', // Get from user doc
      invitationCode,
      createdAt: FieldValue.serverTimestamp(),
      expiresAt,
    });

  // Send email with invitation code
  await sendInvitationEmail(email, invitationCode, companyName);
};
```

### Invitation Validation & Acceptance

```typescript
// Validate invitation during registration
const validateInvitation = async (invitationCode: string) => {
  // Query across all companies' invitation subcollections
  const companiesSnapshot = await db.collection('companies').get();

  for (const companyDoc of companiesSnapshot.docs) {
    const invitationsSnapshot = await companyDoc.ref
      .collection('invitations')
      .where('invitationCode', '==', invitationCode)
      .where('status', '==', 'pending')
      .where('expiresAt', '>', new Date())
      .limit(1)
      .get();

    if (!invitationsSnapshot.empty) {
      return {
        companyId: companyDoc.id,
        invitation: invitationsSnapshot.docs[0].data(),
      };
    }
  }

  throw new Error('Invalid or expired invitation code');
};
```

### Invitation Security Features

- **Unique invitation codes**: UUID + timestamp hash + company salt
- **Expiration dates**: 7 days default, configurable
- **One-time use**: Status changes to 'accepted' after use
- **Email validation**: Must match invited email during registration
- **Company isolation**: Invitations stored in company subcollections

## Authentication System Updates 🔐

### Current Auth Hook Issues

- Only loads basic user data from single document
- No company context or switching capability
- Can't handle multiple company memberships

### New Auth Architecture

#### Updated Auth Store

```typescript
interface AuthStore {
  // User data
  uid: string | null;
  email: string | null;
  role: 'client' | 'accountant' | null;
  displayName: string | null;

  // Company context
  currentCompanyId: string | null;
  currentCompany: Company | null;
  userCompanies: UserCompany[];

  // Loading states
  loading: boolean;
  companiesLoading: boolean;

  // Actions
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  switchCompany: (companyId: string) => Promise<void>;
  fetchUserProfile: (user: User) => Promise<void>;
  fetchUserCompanies: () => Promise<void>;
  refreshCurrentCompany: () => Promise<void>;
}
```

#### Enhanced Auth Hook

```typescript
// useAuth.tsx - Updated for company relationships
export const useAuth = () => {
  const [user, setUser] = useState<AppUser | null>(null);
  const [currentCompany, setCurrentCompany] = useState<Company | null>(null);
  const [userCompanies, setUserCompanies] = useState<UserCompany[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchUserCompanies = async (uid: string) => {
    const companiesSnapshot = await db
      .collection('users')
      .doc(uid)
      .collection('companies')
      .where('status', '==', 'active')
      .orderBy('isPrimary', 'desc')
      .get();

    return companiesSnapshot.docs.map((doc) => doc.data() as UserCompany);
  };

  const switchCompany = async (companyId: string) => {
    if (!user) return;

    // Update user's primary company
    await db.collection('users').doc(user.uid).update({
      primaryCompanyId: companyId,
    });

    // Update local state
    const updatedCompanies = userCompanies.map((company) => ({
      ...company,
      isPrimary: company.companyId === companyId,
    }));

    setUserCompanies(updatedCompanies);

    // Fetch full company data
    const companyDoc = await db.collection('companies').doc(companyId).get();
    setCurrentCompany(companyDoc.data() as Company);
  };

  // ... rest of auth logic
};
```

## Profile Management Restructure 👤🏢

### Current MyProfile Page Issues

- Mixes user and company data in single form
- No clear ownership model
- Can't handle multiple companies per user
- No role-based permissions

### New Profile Architecture

#### 1. User Profile Page (`/profile/user`)

**Personal Settings Only:**

```typescript
interface UserProfileData {
  displayName: string;
  email: string; // Read-only, managed by Firebase Auth
  taxPractitionerNumber?: string; // For accountants only
  // Password reset handled separately
}
```

#### 2. Company Profile Page (`/profile/company`)

**Company Operational Data:**

```typescript
interface CompanyProfileData {
  // Basic company info (editable by owner/admin only)
  companyName: string;
  industry: string;
  contactPerson: string;
  contactNumber: string;
  vatNo?: string;

  // Operational data (role-based editing)
  areas: NameValue[];
  storageUnits: StorageUnit[];
  transferUnits: TransferUnit[];
  vehicles: Vehicle[];
  users: NameValue[];
  workDescriptions: NameValue[];
  productTypes: NameValue[];
  fuelType?: string;
  startingDate?: Date;
}
```

#### 3. Role-Based Permissions

```typescript
const getCompanyPermissions = (userRole: string) => {
  switch (userRole) {
    case 'owner':
      return {
        canEditBasicInfo: true,
        canEditOperationalData: true,
        canManageMembers: true,
        canDeleteCompany: true,
      };
    case 'admin':
      return {
        canEditBasicInfo: true,
        canEditOperationalData: true,
        canManageMembers: true,
        canDeleteCompany: false,
      };
    case 'member':
      return {
        canEditBasicInfo: false,
        canEditOperationalData: true,
        canManageMembers: false,
        canDeleteCompany: false,
      };
    case 'accountant':
      return {
        canEditBasicInfo: false,
        canEditOperationalData: false, // Read-only access
        canManageMembers: false,
        canDeleteCompany: false,
      };
  }
};
```

## Company Management Interface 🏢

### New Company Management Page (`/company/manage`)

**For Company Owners/Admins:**

#### 1. Company Overview Section

- Basic company information
- Member count and activity stats
- Recent activity feed

#### 2. Member Management Section

```typescript
interface MemberManagementFeatures {
  viewMembers: boolean; // List all company members
  inviteMembers: boolean; // Send invitations
  editMemberRoles: boolean; // Change member permissions
  removeMembers: boolean; // Remove members from company
  viewInvitations: boolean; // See pending invitations
  resendInvitations: boolean; // Resend expired invitations
}
```

#### 3. Invitation Management

- Send new invitations
- View pending invitations
- Resend/cancel invitations
- Track invitation history

## Firestore Security Rules 🔒

### Optimized Rules for Subcollections

```javascript
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {

    // Users can only access their own user document
    match /users/{userId} {
      allow read, write: if request.auth != null && request.auth.uid == userId;

      // Users can only access their own company memberships
      match /companies/{companyId} {
        allow read, write: if request.auth != null && request.auth.uid == userId;
      }
    }

    // Company access based on membership
    match /companies/{companyId} {
      // Allow read if user is a member of the company
      allow read: if request.auth != null &&
        exists(/databases/$(database)/documents/companies/$(companyId)/members/$(request.auth.uid));

      // Allow write only for owners and admins
      allow write: if request.auth != null &&
        get(/databases/$(database)/documents/companies/$(companyId)/members/$(request.auth.uid)).data.role in ['owner', 'admin'];

      // Company members subcollection
      match /members/{memberId} {
        // Members can read all members, but only owners/admins can write
        allow read: if request.auth != null &&
          exists(/databases/$(database)/documents/companies/$(companyId)/members/$(request.auth.uid));

        allow write: if request.auth != null &&
          get(/databases/$(database)/documents/companies/$(companyId)/members/$(request.auth.uid)).data.role in ['owner', 'admin'];
      }

      // Company invitations subcollection
      match /invitations/{invitationId} {
        // Only owners/admins can manage invitations
        allow read, write: if request.auth != null &&
          get(/databases/$(database)/documents/companies/$(companyId)/members/$(request.auth.uid)).data.role in ['owner', 'admin'];
      }
    }
  }
}
```

## Data Migration Strategy 📦

### Migration Steps

1. **Create new collections structure** (run in staging first)
2. **Migrate existing user data** to new format
3. **Create companies from existing user data**
4. **Set up company memberships** for existing users
5. **Update security rules** gradually
6. **Deploy frontend changes** with feature flags
7. **Cleanup old data** after verification

### Migration Script Example

```typescript
const migrateUserData = async () => {
  const usersSnapshot = await db.collection('users').get();

  for (const userDoc of usersSnapshot.docs) {
    const userData = userDoc.data();
    const userId = userDoc.id;

    if (userData.role === 'client' && userData.companyName) {
      // Create company for client users
      const companyId = db.collection('companies').doc().id;

      await db.runTransaction(async (transaction) => {
        // Create company document
        transaction.set(db.collection('companies').doc(companyId), {
          companyId,
          companyName: userData.companyName,
          industry: userData.industry,
          contactPerson: userData.contactPerson,
          contactNumber: userData.contactNumber,
          vatNo: userData.vatNo,
          ownerId: userId,
          memberCount: 1,
          isActive: true,
          createdAt: userData.createdAt,
          companyProfile: {},
        });

        // Add to company members
        transaction.set(
          db
            .collection('companies')
            .doc(companyId)
            .collection('members')
            .doc(userId),
          {
            userId,
            email: userData.email,
            displayName: userData.contactPerson,
            role: 'owner',
            status: 'active',
            joinedAt: userData.createdAt,
          },
        );

        // Add to user's companies
        transaction.set(
          db
            .collection('users')
            .doc(userId)
            .collection('companies')
            .doc(companyId),
          {
            companyId,
            companyName: userData.companyName,
            role: 'owner',
            status: 'active',
            isPrimary: true,
            joinedAt: userData.createdAt,
          },
        );

        // Update user document
        transaction.update(db.collection('users').doc(userId), {
          primaryCompanyId: companyId,
          // Remove company fields from user doc
          companyName: FieldValue.delete(),
          industry: FieldValue.delete(),
          contactPerson: FieldValue.delete(),
          contactNumber: FieldValue.delete(),
          vatNo: FieldValue.delete(),
        });
      });
    }
  }
};
```

## Implementation Phases 🚀

### Phase 1: Backend Foundation ✅

- [x] Design optimized Firestore data model with subcollections
- [x] Plan registration flow for company creation vs joining
- [x] Design invitation system architecture
- [ ] Update Firebase Functions for new registration flow
- [ ] Implement invitation creation and validation
- [ ] Create data migration scripts

### Phase 2: Authentication & Security 🔐

- [ ] Update auth hooks to handle company relationships
- [ ] Implement company switching functionality
- [ ] Update Firestore security rules for new data model
- [ ] Add role-based permission system

### Phase 3: Frontend Restructuring 🎨

- [ ] Split profile management into user/company sections
- [ ] Create company management interface
- [ ] Update registration forms for different user types
- [ ] Implement company switching UI
- [ ] Add member management features

### Phase 4: Testing & Migration 🧪

- [ ] Test new system in staging environment
- [ ] Run data migration scripts
- [ ] Gradual rollout with feature flags
- [ ] Monitor performance and fix issues
- [ ] Cleanup old data structures

## Key Benefits of This Architecture

### Performance Benefits

- **Faster Queries**: Subcollections enable efficient company-specific queries
- **Reduced Read Costs**: Fewer cross-collection queries needed
- **Better Caching**: Related data is co-located for better cache performance
- **Scalable**: Each company can grow independently without affecting others

### Security Benefits

- **Granular Permissions**: Role-based access control at company level
- **Data Isolation**: Company data is properly isolated between organizations
- **Secure Invitations**: Time-limited, one-use invitation codes
- **Audit Trail**: Track all membership changes and invitations

### User Experience Benefits

- **Company Switching**: Accountants can easily switch between companies
- **Role-Based UI**: Different interfaces based on user permissions
- **Invitation Flow**: Smooth onboarding for new company members
- **Profile Separation**: Clear distinction between personal and company data

### Maintenance Benefits

- **Clear Data Model**: Well-defined relationships between entities
- **Easy Migration**: Structured approach to data migration
- **Future-Proof**: Architecture supports additional features like multi-tenancy
- **Monitoring**: Built-in counters and timestamps for analytics

## Next Steps

1. **Review and Approve**: Review this architecture plan and provide feedback
2. **Implementation Planning**: Break down each phase into specific tasks
3. **Staging Environment**: Set up testing environment with new data model
4. **Gradual Migration**: Implement changes incrementally with rollback capability
5. **User Testing**: Test with real users before full deployment

This architecture provides a solid foundation for your hybrid company registration model while following Firestore best practices for performance, security, and scalability.
