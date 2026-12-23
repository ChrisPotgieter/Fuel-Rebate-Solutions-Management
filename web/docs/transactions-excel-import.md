# Transactions Excel Import (Technical Summary)

## Overview

This document describes the architecture for an Excel/CSV import feature for transactions.

The import is intentionally split into two independent flows to reduce complexity and ambiguity:

- Purchase import (fuel purchases into a unit)
- Dispense import (fuel dispatch/dispense out of a unit)

Key requirements:

- Only company roles with permission to manage transactions (Owner/Admin) can import.
- Import uses a review process (validate  resolve  review  commit).
- Import commit is blocked if required master data (units/vehicles/transfer units) is missing.
- Import supports safe re-runs without creating duplicate transactions.

## Current State (Baseline)

### Transactions

Transactions are created through the existing transaction creation pipeline:

- Forms: `TransactionForm` (purchase + dispatch) and `DispenseForm` (dispatch)
- Business logic: `web/src/lib/transactionService.ts#createTransaction`

Important characteristics:

- Transactions store Firestore IDs for references:
  - `unitId`
  - `vehicleId`
  - `driverId`
- Transactions denormalize some fields for reporting:
  - `unitName`, `unitType`
  - `vehicleRegistration`, `vehicleType`
  - `driverName`
- FIFO inventory logic can create multiple transaction records for a single dispatch
  - Multiple records are created when the dispatch consumes multiple FIFO batches.

### Units (Storage and Transfer)

Units are stored in the top-level Firestore collection:

- `units/{unitId}` where `units.companyId == companyId`

A unit has:

- `id` (document id)
- `name`
- `type: 'storage' | 'transfer'`

The UI distinguishes storage vs transfer by `unit.type`.

### Vehicles

Vehicles are stored in the top-level Firestore collection:

- `vehicles/{vehicleId}` where `vehicles.companyId == companyId`

Key fields used by UI:

- `vehicleNumber` (registration)
- `vehicleType`

Transactions reference vehicles by `vehicleId`.

### Transfer dispatch behavior (important)

In the current dispense UI, dispatching to a transfer unit is represented as:

- `dispatchTo = 'transfer_unit'`
- Destination is chosen from units where `type === 'transfer'`
- The selected transfer unit is mapped into the transaction as a pseudo vehicle:
  - `vehicleId = <transferUnit.id>`
  - `vehicleType = 'Transfer Unit'`

This means an import must support both:

- dispatch to a normal usage vehicle
- dispatch to a transfer unit

## Target Architecture

### High-level data flow

1. User downloads a template (Purchase or Dispense).
2. User uploads the filled spreadsheet.
3. System validates and resolves references without writing transactions.
4. System shows a review screen with:
   - row errors
   - missing master data (units/vehicles/transfer units)
   - a summary of how many rows are ready
5. Only after the user confirms, the system commits the import.
6. The system prevents duplicates on re-run using a deterministic row key.

### Why the review step is required

Imports that automatically create missing entities can silently create duplicates when:

- a vehicle registration number changes
- an area name changes
- a driver name changes

For the MVP, this system avoids silent creation of high-impact master data and blocks commit until the user fixes the environment.

## Firestore Collections (Import-specific)

This feature introduces two new collections under each company:

- `companies/{companyId}/importJobs/{importJobId}`
- `companies/{companyId}/importRowKeys/{importRowKey}`

### `companies/{companyId}/importJobs/{importJobId}`

Represents a single import attempt (uploaded file + validation results + commit status).

Suggested schema:

| Field                  | Type      | Required | Notes                                                                                        |
| ---------------------- | --------- | -------- | -------------------------------------------------------------------------------------------- |
| `importJobId`          | string    | yes      | doc id (also stored for convenience)                                                         |
| `companyId`            | string    | yes      | redundant but helpful                                                                        |
| `type`                 | string    | yes      | `purchase` or `dispense`                                                                     |
| `status`               | string    | yes      | `validating`  `review_required`  `ready_to_commit`  `committing`  `completed`  `failed` |
| `sourceFileName`       | string    | no       | original filename                                                                            |
| `rowCount`             | number    | yes      | total rows parsed                                                                            |
| `readyRowCount`        | number    | yes      | rows eligible to commit                                                                      |
| `errorRowCount`        | number    | yes      | rows with validation errors                                                                  |
| `blockedRowCount`      | number    | yes      | rows blocked by missing master data                                                          |
| `missingUnits`         | string[]  | no       | normalized keys for missing units                                                            |
| `missingVehicles`      | string[]  | no       | registrations missing                                                                        |
| `missingTransferUnits` | string[]  | no       | names missing                                                                                |
| `createdAt`            | Timestamp | yes      |                                                                                              |
| `createdBy`            | string    | yes      | uid                                                                                          |
| `committedAt`          | Timestamp | no       |                                                                                              |
| `committedBy`          | string    | no       | uid                                                                                          |

Row-level details can be stored either:

- as a subcollection: `companies/{companyId}/importJobs/{importJobId}/rows/{rowId}`
- or embedded arrays (only if the row count is small)

Recommendation: use a subcollection for scalability.

### `companies/{companyId}/importRowKeys/{importRowKey}`

This is the dedupe ledger that enables safe re-runs.

The doc id is a deterministic hash computed from normalized row data after references are resolved.

Suggested schema:

| Field            | Type      | Required | Notes                               |
| ---------------- | --------- | -------- | ----------------------------------- |
| `importRowKey`   | string    | yes      | doc id                              |
| `importJobId`    | string    | yes      | which import created it             |
| `rowNumber`      | number    | yes      | row index in sheet                  |
| `createdAt`      | Timestamp | yes      |                                     |
| `transactionIds` | string[]  | no       | for FIFO multi-transaction dispatch |

Write behavior:

- On commit, create this doc with an only-if-not-exists precondition.
- If it already exists, the row is treated as a duplicate and skipped.

## Import Templates (Excel/CSV)

### Purchase Import template

Required columns:

- `date` (YYYY-MM-DD)
- `time` (HH:MM)
- `unitType` (`storage` or `transfer`)
- `unitName` (must match an existing unit for that company + type)
- `quantityLitres` (number)
- `pricePerLitre` (number)
- `invoiceNo` (string)

Optional columns:

- `orderNumber` (string)

Resolution rules:

- Resolve unit by `(companyId, unitType, normalized(unitName)) -> unitId`.
- If unit missing, the import is blocked.

### Dispense Import template

Required columns:

- `date` (YYYY-MM-DD)
- `time` (HH:MM)
- `dispenseFrom` (`storage_unit` or `transfer_unit`)
- `unitName` (source unit name)
- `dispatchTo` (`usage_vehicle` or `transfer_unit`)
- `quantityLitres` (number)
- `kmHrReading` (number)
- `purpose` (`business` or `private`)
- `reason1Area` (string)
- `reason2WorkDescription` (string)
- `reason3Produce` (string)

Notes:

- A company may have no storage units. In that case, dispenses can still be imported by using `dispenseFrom=transfer_unit` and referencing an existing transfer unit as the source.
- The current UI behavior restricts transfer-unit sources: if `dispenseFrom=transfer_unit`, then `dispatchTo` must be `usage_vehicle`.

Destination columns:

- If `dispatchTo=usage_vehicle`:
  - `vehicleRegistration` (must match an existing vehicle)
  - `driverId` (recommended; must match an existing driver)
- If `dispatchTo=transfer_unit` (only allowed when `dispenseFrom=storage_unit`):
  - `toTransferUnitName` (must match an existing transfer unit name)

Resolution rules:

- Resolve source unit by `(companyId, dispenseFrom -> unitType, normalized(unitName)) -> unitId`.
- Resolve usage vehicle by `(companyId, normalized(vehicleRegistration)) -> vehicleId`.
- Resolve transfer destination by `(companyId, type='transfer', normalized(toTransferUnitName)) -> destinationUnitId`.
- If dispatching to transfer unit, map:
  - `vehicleId = destinationUnitId`
  - `vehicleType = 'Transfer Unit'`

Blocking rules:

- Missing source unit blocks (for the rows selected `dispenseFrom`).
- If `dispatchTo=transfer_unit`, missing destination transfer unit blocks.
- If `dispatchTo=usage_vehicle`, missing vehicle blocks.
- Invalid combination blocks (e.g. `dispenseFrom=transfer_unit` and `dispatchTo=transfer_unit`).

## System Flow

### 1) Upload + Parse

- Client parses Excel to JSON rows (or uploads file to storage for server parsing).
- Server receives normalized rows and creates an `importJob` in `status='validating'`.

### 2) Validate + Resolve (no writes)

Server performs:

- Type-specific validation:
  - Purchase: invoiceNo/price required
  - Dispense: dispenseFrom/dispatchTo/purpose/reasons required
- Master data resolution:
  - units, vehicles, drivers, transfer units
- Output a review dataset:
  - ready rows
  - error rows
  - blocked rows (missing master data)

### 3) Review UI

The review UI must show:

- A list of missing units/vehicles/transfer units required for this import
- Row-level validation errors
- Summary counts

The commit button is enabled only when:

- no blocked rows
- no error rows

### 4) Commit

The server commits rows in batches:

For each row:

1. Compute `importRowKey`.
2. Attempt to create `companies/{companyId}/importRowKeys/{importRowKey}`.
3. If it already exists, skip row as duplicate.
4. Otherwise call the existing transaction creation logic (shared service) to create the transaction(s).
5. Store created transaction id(s) on the row key document.

### 5) Post-commit

- Mark `importJob.status='completed'`.
- Provide a summary:
  - created
  - skipped as duplicate
  - failed

## Security and Permissions

- Imports are allowed for Owner/Admin.
- Server must verify:
  - authenticated
  - company membership
  - `canManageTransactions` permission

All writes must occur server-side.

## Optional UI Wireframe Guide (non-concrete)

This section is an optional guide to help with implementation and UX alignment. It is not a strict UI spec.

### Modal  Import Purchases

Title:

- `Import Purchases (Excel/CSV)`

Header content:

- Short explanation: imports purchase transactions only.
- Notes: requires referenced unit to already exist.
- Notes: safe re-run (duplicates skipped).

Template downloads:

- `Download Purchase Template (.xlsx)`
- `Download Purchase Template (.csv)`

Format hints (collapsible):

- Required columns: `date`, `time`, `unitType`, `unitName`, `quantityLitres`, `pricePerLitre`, `invoiceNo`
- Optional columns: `orderNumber`

Upload area:

- Drag/drop zone + file picker
- Supported: `.xlsx`, `.csv`
- Primary action: `Validate File`

Review state (after validation):

- Summary cards:
  - `Rows found`
  - `Ready to import`
  - `Blocked`
  - `Errors`
- Blocking lists:
  - Missing units (grouped, show affected row counts)
- Row table:
  - `Row #`, `Date`, `Unit`, `Litres`, `Invoice`, `Status`, `Message`
- Actions:
  - `Download Errors (.csv)`
  - `Re-validate`
  - `Clear file`

Footer actions:

- Primary: `Import` (disabled unless Blocked=0 and Errors=0)
- Secondary: `Cancel`

Commit/progress state:

- Progress bar + counters
- Completion summary:
  - imported
  - skipped as duplicate

### Modal  Import Dispenses/Dispatch

Title:

- `Import Dispenses (Excel/CSV)`

Header content:

- Short explanation: imports dispatch/dispense transactions only.
- Notes: `dispenseFrom` can be `storage_unit` or `transfer_unit`.
- Notes: commit is blocked if required master data is missing.

Template downloads:

- `Download Dispense Template (.xlsx)`
- `Download Dispense Template (.csv)`

Format hints (collapsible):

- Required columns:
  - `date`, `time`, `dispenseFrom`, `unitName`, `dispatchTo`, `quantityLitres`, `kmHrReading`, `purpose`, `reason1Area`, `reason2WorkDescription`, `reason3Produce`
- Conditional columns:
  - if `dispatchTo=usage_vehicle`: `vehicleRegistration`, `driverId`
  - if `dispatchTo=transfer_unit`: `toTransferUnitName`
- Validation note:
  - if `dispenseFrom=transfer_unit`, then `dispatchTo` must be `usage_vehicle`

Upload area:

- Drag/drop zone + file picker
- Supported: `.xlsx`, `.csv`
- Primary action: `Validate File`

Review state (after validation):

- Summary cards:
  - `Rows found`
  - `Ready to import`
  - `Blocked`
  - `Errors`
- Blocking lists:
  - Missing source units
  - Missing vehicles (usage vehicle rows)
  - Missing destination transfer units (transfer destination rows)
  - Invalid combinations (e.g. transfer_unit  transfer_unit)
- Row table:
  - `Row #`, `Source`, `Destination`, `Litres`, `KM/HR`, `Status`, `Message`
- Actions:
  - `Download Errors (.csv)`
  - `Re-validate`
  - `Clear file`

Footer actions:

- Primary: `Import` (disabled unless Blocked=0 and Errors=0)
- Secondary: `Cancel`

### Shared modal states

- `idle`
- `file_selected`
- `validating`
- `review_required`
- `ready_to_import`
- `committing`
- `completed`
- `failed`

## Step-by-Step Implementation Plan

### Phase 1  Define templates and validation contract

1. Finalize the Purchase template columns.
2. Finalize the Dispense template columns.
3. Define normalization rules (trim/lowercase, registration normalization).
4. Define the exact blocking rules (units/vehicles/transfer units).

### Phase 2  Build backend import APIs

1. Create import job schema and collection paths.
2. Implement server endpoints/functions:
   - `importValidatePurchases(...)`
   - `importValidateDispenses(...)`
   - `importCommit(importJobId)`
3. Implement reference resolution queries:
   - units by `(companyId, type, name)`
   - vehicles by `(companyId, vehicleNumber)`
   - drivers by `driverId` (MVP)
4. Implement dedupe ledger (`importRowKeys`).

### Phase 3  Build Import UI

1. Add UI entry points:
   - `Transactions > Import Purchases`
   - `Transactions > Import Dispenses`
2. Add upload component + template download.
3. Build review screen:
   - missing master data list
   - row errors table
   - summary counts
4. Enable commit only when ready.

### Phase 4  Hardening and quality improvements

1. Add better driver lookup keys (email/employee number) if desired.
2. Add Export reference data to assist users (units list, vehicles list).
3. Add partial-commit mode (optional, not MVP).
4. Add audit trail entries for import job creation and commit.

## Definition of Done

- Purchase and Dispense imports are separate flows with separate templates.
- Owner/Admin can import; others cannot.
- Import uses validate  review  commit flow.
- Import commit is blocked if required units/vehicles/transfer units are missing.
- Re-running the same file does not create duplicates due to `importRowKeys` ledger.
- Successful imports create transactions using the existing transaction creation logic.
