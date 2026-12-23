# Transactions Excel Import  Checklist

This is a step-by-step checklist for implementing the full Excel/CSV transaction import system described in:

- `web/docs/transactions-excel-import.md`

The goal is a robust import flow with validation + review + commit, safe re-runs (idempotent), and consistency with existing transaction business logic.

---

## 0) Pre-flight decisions

- [ ] Decide whether imports will be split into two UI entry points (recommended):
  - [ ] `Import Purchases`
  - [ ] `Import Dispenses`
- [ ] Decide the canonical storage path for transactions going forward:
  - [] Top-level `transactions` only
  - [ ] Company-scoped `companies/{companyId}/transactions` only
  - [ ] Dual-write (temporary) during migration
- [ ] Decide the stable driver lookup key for MVP:
  - [x] Driver name match (selected for MVP)
  - [ ] `driverId` in sheet (not suitable for non-technical users)

Driver name matching guardrails:

- [ ] Enforce (or strongly recommend) unique driver names per company to avoid ambiguity.
- [ ] Normalize input values during import (trim whitespace; consistent casing rules).
- [ ] If multiple drivers match the same name, block import and show an actionable message.
- [ ] Add a simple "export drivers" helper (CSV) so users can copy/paste exact names.

---

## 1) Templates + column contract

### Purchase template

- [ ] Finalize the purchase template headers and required fields.
- [ ] Ensure the example file matches the agreed headers:
  - [ ] `web/public/purchase_transactions.xlsx`

### Dispense/dispatch template

- [ ] Finalize the dispense template headers and required fields.
- [ ] Ensure the example file matches the agreed headers:
  - [ ] `web/public/transactions.xlsx`
- [ ] Fix current mismatch in examples/importer:
  - [ ] Standardize on `quantityLitres` (preferred) or `Quantity`
  - [ ] Avoid having the file use `Dispense` if the importer expects `Quantity`

### Normalization rules

- [ ] Define and document normalization:
  - [ ] Unit name normalization (trim + case rules)
  - [ ] Vehicle registration normalization (trim + case + optional whitespace stripping)
  - [ ] Optional: area / work description / product type normalization

---

## 2) Firestore schemas (import-specific)

- [x] Create schema for import jobs:
  - [x] `companies/{companyId}/importJobs/{importJobId}`
  - [ ] Decide whether to store row details as:
    - [ ] subcollection `.../rows/{rowId}` (recommended)
    - [ ] embedded arrays (only for very small imports)

- [x] Create schema for dedupe ledger:
  - [x] `companies/{companyId}/importRowKeys/{importRowKey}`
  - [ ] Store:
    - [x] `importJobId`
    - [ ] `rowNumber`
    - [x] `createdAt`
    - [x] `transactionIds` (array, to support FIFO multi-transaction dispatch)

---

## 3) Backend APIs (server-side)

All writes should occur server-side.

- [ ] Implement server endpoints/callables:
  - [x] `importValidatePurchases(...)`
  - [x] `importValidateDispenses(...)`
  - [x] `importCommit(importJobId)`

### Permission enforcement

- [x] Enforce on server:
  - [x] authenticated
  - [x] company membership
  - [x] `canManageTransactions` (Owner/Admin)

---

## 4) Validation + resolution (no writes)

- [ ] Parse and validate raw file data per import type.
- [ ] Implement reference resolution:
  - [ ] Units: `(companyId, unitType, normalized(unitName)) -> unitId`
  - [ ] Vehicles (usage vehicle): `(companyId, normalized(vehicleRegistration)) -> vehicleId`
  - [ ] Transfer destination: `(companyId, type='transfer', normalized(toTransferUnitName)) -> destinationUnitId`
  - [ ] Drivers: MVP decision (driverId vs name)
  - [ ] Reasons:
    - [ ] Areas (company-scoped)
    - [ ] Work descriptions (global)
    - [ ] Product types (global)

### Row-based blocking rules

- [ ] Block row if source unit is missing (based on rows `dispenseFrom`).
- [ ] Block row if destination vehicle is missing (`dispatchTo=usage_vehicle`).
- [ ] Block row if destination transfer unit is missing (`dispatchTo=transfer_unit`).
- [ ] Block row if invalid combination exists (e.g. `dispenseFrom=transfer_unit` and `dispatchTo=transfer_unit`).

### Validation output contract

- [ ] Return a review dataset:
  - [ ] `readyRows`
  - [ ] `blockedRows`
  - [ ] `errorRows`
  - [ ] aggregated missing master data lists (units/vehicles/transfer units)

---

## 5) Idempotency (safe re-runs)

- [x] Define deterministic `importRowKey` generation:
  - [x] based on normalized row values AFTER reference resolution
  - [x] stable across re-runs
- [x] In commit, for each row:
  - [x] attempt create `importRowKeys/{importRowKey}` with only-if-not-exists behavior
  - [x] if exists: mark row as duplicate and skip

---

## 6) Commit (writes)

- [ ] Commit flow should:
  - [x] operate in batches (avoid timeouts)
  - [x] call existing transaction creation logic

### Must use existing business logic

- [x] Use `web/src/lib/transactionService.ts#createTransaction` (or server equivalent) for actual transaction writes.
  - [ ] Ensures FIFO behavior, unit updates, audit trail, aggregates, vehicle KM updates

### Transfer-unit destination support

- [x] If `dispatchTo=transfer_unit`:
  - [x] resolve destination transfer unit
  - [x] map `vehicleId = destinationUnitId`
  - [x] map `vehicleType = 'Transfer Unit'`

---

## 7) UI implementation (two modals)

- [ ] Implement two separate modals:
  - [ ] Purchase import modal
  - [ ] Dispense import modal

### Template / example downloads

- [x] Add download links/buttons:
  - [x] Purchase example/template
  - [x] Dispatch example/template

### Upload + validate step

- [ ] File picker (xlsx/csv)
- [ ] Validate action
- [ ] Loading states

### Review step

- [ ] Summary cards:
  - [ ] rows found
  - [ ] ready
  - [ ] blocked
  - [ ] errors
- [ ] Missing master data sections:
  - [ ] missing units
  - [ ] missing vehicles
  - [ ] missing transfer units
- [ ] Row table with status + error messages
- [ ] Download errors CSV

### Commit step

- [ ] Disable Import button unless blocked=0 and errors=0
- [ ] Progress UI while committing
- [ ] Completion summary:
  - [ ] created
  - [ ] skipped duplicates
  - [ ] failed

---

## 8) Consistency with the rest of the app

- [ ] Ensure imported transactions appear consistently in:
  - [ ] list queries
  - [ ] real-time subscriptions
- [ ] Decide/fix any mismatch between:
  - [ ] `getTransactions` collection path
  - [ ] `subscribeToTransactions` collection path

---

## 9) Testing + hardening

- [ ] Happy-path scenarios:
  - [ ] purchase import into storage unit
  - [ ] purchase import into transfer unit (if allowed)
  - [ ] dispatch import to usage vehicle
  - [ ] dispatch import to transfer unit
  - [ ] dispense from transfer unit
- [ ] Error scenarios:
  - [ ] missing unit
  - [ ] missing vehicle
  - [ ] missing transfer destination
  - [ ] invalid combination (transfertransfer)
  - [ ] invalid date formats
- [ ] Large file behavior:
  - [ ] batching
  - [ ] partial failure reporting

---

## 10) Rollout

- [ ] Gate feature behind permissions (Owner/Admin).
- [ ] Add a short in-app help note linking to:
  - [ ] templates/examples
  - [ ] required master data (units/vehicles)
- [ ] Monitor first imports and adjust validation messages for clarity.
