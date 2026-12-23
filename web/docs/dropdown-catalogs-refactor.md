# Global Dropdown Catalogs Refactor (Technical Summary)

## Overview

This document describes the refactor to support global, admin-managed dropdown catalogs for:

- `vehicleTypes`
- `productTypes`
- `workDescriptions`

The catalogs are shared across all companies and are managed only by **global admins**.

Key requirements:

- **Company profile stores IDs**, not names, for selections.
- Admins can rename catalog items without requiring recursive updates across company data.
- The UI should **always display the current catalog name**.
- Some catalog items are **industry-specific** (e.g. Farming vs Mining), similar to the existing grouping logic in `MyProfile`.

## Current State (Baseline)

### Where company selections are stored today

Company-specific work descriptions and product types are currently stored inside the company document:

- `companies/{companyId}.companyProfile.workDescriptions` (currently name-based)
- `companies/{companyId}.companyProfile.productTypes` (currently name-based)

Pages like transactions/reports load these from the company doc and pass lists of strings into forms.

### Catalog collections that previously existed

Top-level collections named `productTypes` and `workDescriptions` existed in Firestore but were **not used by the web app**. They were cleared.

## Target Architecture

### High-level data flow

- Global admin manages catalog items in Firestore collections (`vehicleTypes`, `productTypes`, `workDescriptions`).
- Company stores a subset/selection of catalog item **IDs** in `company.companyProfile`.
- Transactions store selected reason fields by **catalog ID**.
- The UI resolves the display name by looking up the catalog document by ID.

This ensures renames are a single catalog document update.

## Firestore Collections

### Global catalogs (top-level)

- `vehicleTypes`
- `productTypes`
- `workDescriptions`

Each document represents a catalog item. The document ID is the stable identifier.

#### Catalog document schema (shared)

| Field            | Type      | Required | Notes                                  |
| ---------------- | --------- | -------- | -------------------------------------- |
| `name`           | string    | yes      | Display name (can change)              |
| `normalizedName` | string    | yes      | `trim().toLowerCase()` for uniqueness  |
| `industries`     | string[]  | yes      | Values: `Farming`, `Mining`, `General` |
| `isActive`       | boolean   | yes      | Archive/restore instead of delete      |
| `sortOrder`      | number    | no       | Optional stable ordering               |
| `createdAt`      | Timestamp | yes      |                                        |
| `updatedAt`      | Timestamp | no       |                                        |
| `createdBy`      | string    | no       | Admin UID (recommended)                |
| `updatedBy`      | string    | no       | Admin UID (recommended)                |

Example:

```json
{
  "name": "Baol",
  "normalizedName": "baol",
  "industries": ["Farming"],
  "isActive": true,
  "sortOrder": 20,
  "createdAt": "...",
  "updatedAt": "...",
  "createdBy": "uid",
  "updatedBy": "uid"
}
```

### Company profile storage (selection)

Company keeps its “allowed/selected options” as IDs in `companies/{companyId}.companyProfile`.

Recommended structure:

- `companyProfile.workDescriptions: Array<{ id: string; isActive?: boolean }>`
- `companyProfile.productTypes: Array<{ id: string; isActive?: boolean }>`
- `companyProfile.vehicleTypes: Array<{ id: string; isActive?: boolean }>` (optional)

Notes:

- These IDs reference the global catalogs.
- The UI always resolves names from the catalog by ID.

## Transaction and Reporting Implications

### Target transaction fields

Because the UI must always show the **current catalog name**, transactions should store **IDs**.

Add fields (do not immediately remove old string fields):

- `reason2WorkDescriptionId?: string`
- `reason3ProduceId?: string`

If you later globalize other reason fields:

- `reason1AreaId?: string` (only if you introduce a global areas catalog)

### Historical data behavior

- **Renames**: historical transactions will automatically show the new name because they resolve by ID.
- **Archived items**: historical transactions can still display names if the lookup includes archived docs.
- **Hard deletes**: if a catalog doc is deleted, IDs become dangling and the UI should show a fallback like `(deleted item)`.

Recommendation:

- Do not hard delete catalog items.
- Use `isActive=false` and keep resolving archived items for historical display.

### Schema consistency note

The current codebase has inconsistent naming around reason fields (e.g. `reasonArea/reasonDescription/reasonProduce` vs `reason1Area/reason2WorkDescription/reason3Produce`). This refactor is a good opportunity to standardize stored field names.

## Admin Model (Global Admin Only)

### Admin identification (Option B)

Global admin is determined from:

- `users/{uid}.role === 'admin'`

### Security approach

Recommended:

- Allow authenticated clients to **read** catalog collections.
- Restrict catalog **writes** to global admins via Cloud Functions.

Rationale:

- Enforces permissions server-side.
- Enables robust uniqueness checks (`normalizedName`).
- Avoids complex Firestore rules for global admin-only writes.

## Cloud Functions (Callable) API or service functions

Implement generic callable functions parameterized by catalog name or service functions.

### Proposed callable functions

- `catalogCreateItem({ catalog, name, industries, sortOrder })`
- `catalogUpdateItem({ catalog, id, name?, industries?, sortOrder?, isActive? })`
- `catalogArchiveItem({ catalog, id })`
- `catalogRestoreItem({ catalog, id })`

Where `catalog` is one of:

- `vehicleTypes`
- `productTypes`
- `workDescriptions`

### Function responsibilities

- Verify caller is authenticated.
- Fetch `users/{uid}` and confirm `role === 'admin'`.
- Compute `normalizedName`.
- Enforce uniqueness (recommended: block duplicates within the same catalog regardless of industry).
- Set timestamps (`createdAt`, `updatedAt`) and optional audit fields (`createdBy`, `updatedBy`).

## Admin UI: Data Manager

### Route

- `Admin > Data Manager`

### Tabs

- Vehicle Types
- Product Types
- Work Descriptions

### List view

Each tab shows:

- Search by name
- Industry filter: `All | Farming | Mining | General`
- Toggle: `Show archived`
- Table:
  - Name
  - Industries
  - Status (Active/Archived)
  - Sort order
  - Actions (Edit, Archive, Restore)

### Add/Edit modal

Fields:

- Name
- Industries (multi-select)
- Sort order (optional)
- Active/Archived

Validation:

- Reject duplicates using `normalizedName`.

## Step-by-Step Implementation Plan

### Phase 1 — Create and seed global catalogs

1. Create Firestore collections:
   - `vehicleTypes`, `productTypes`, `workDescriptions`
2. Seed initial data from the hardcoded lists currently used in the app:
   - `VEHICLE_TYPES`
   - `groupedProductTypes`
   - `groupedWorkDescriptionOptions`
3. Include `industries` tags based on the current grouping.

Status:

- Completed (seeded in Firestore)
- Current document counts:
  - `vehicleTypes`: 10
  - `workDescriptions`: 15
  - `productTypes`: 20
- `sortOrder` has been updated to be alphabetical by `name` (case-insensitive)

### Phase 2 — Build callable functions for admin CRUD

1. Implement callable functions described above.
2. Add admin check using `users/{uid}.role`.
3. Add uniqueness checks.
4. Ensure audit timestamps are written consistently.

### Phase 3 — Build Admin UI (Data Manager)

1. Add `Admin > Data Manager` page.
2. Implement per-tab list + filters.
3. Use callable functions for write operations only.

### Phase 4 — Refactor company profile to store IDs

1. Update TypeScript interfaces (`CompanyProfile`) to store selections by ID.
2. Update MyProfile forms:
   - Replace name-based selection with ID-based selection.
   - Filter catalog options by company industry and remove already selected IDs.
3. Update `CompanyProfileService.saveProfileData` and related mapping.

Backwards compatibility:

- If existing company profile contains names, map `name -> catalogId` during load/save.

### Phase 5 — Refactor transactions and reporting to use IDs

1. Update transaction creation forms to store `reason2WorkDescriptionId` and `reason3ProduceId`.
2. Update reports/UI to resolve catalog names by ID.

Backwards compatibility:

- For historical transactions that only have strings, display the string or attempt runtime mapping to ID.

### Phase 6 — Clean up hardcoded lists

1. Remove hardcoded grouped lists from `WorkDescriptionFieldList` / `ProductTypeFieldList` / legacy vehicle type selects.
2. Ensure archived items are hidden in selection dropdowns by default but resolvable for display.

## Definition of Done

- Global catalogs exist and are managed only by global admins.
- Companies store selected dropdown items as IDs.
- Transactions store reason fields as IDs.
- UI always displays the current catalog name by resolving IDs.
- No hard-delete required for renames; renames are a single catalog update.
