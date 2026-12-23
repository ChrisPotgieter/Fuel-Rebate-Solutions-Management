# FRSM Reporting System - Implementation Plan

## Current Data Structure Analysis

### Existing Firebase Collections

#### `users` Collection

```json
{
  "uid": "string",
  "email": "string",
  "role": "client",
  "displayName": "string",
  "primaryCompanyId": "string",
  "createdAt": "timestamp"
}
```

#### `companies` Collection

```json
{
  "companyId": "string",
  "companyName": "string",
  "industry": "string",
  "ownerId": "string",
  "dashboardData": {
    "totalTransactions": 0,
    "totalVehicles": 0,
    "totalFuelDispensed": 0,
    "totalFuelPurchased": 0,
    "currentStockLevel": 0
  },
  "companyProfile": {
    "drivers": [{ "name": "string", "value": "number", "isActive": "boolean" }],
    "vehicles": [
      {
        "vehicleNumber": "string",
        "vehicleType": { "name": "string", "value": "number" },
        "kmReading": "number"
      }
    ],
    "areas": ["string"],
    "storageUnits": [
      {
        "storageUnit": "string",
        "openingBalance": "number",
        "tankSize": "number"
      }
    ],
    "transferUnits": [
      {
        "transferUnit": "string",
        "openingBalance": "number",
        "tankSize": "number"
      }
    ],
    "workDescriptions": [{ "name": "string", "value": "number" }],
    "productTypes": [{ "name": "string", "value": "number" }],
    "fuelType": "string"
  }
}
```

#### Missing Collections

- `transactions` - Empty (needs creation)
- `vehicles` - Empty (needs creation)
- `drivers` - Empty (needs creation)
- `units` - Empty (needs creation)

## Required Data Structure Changes

### 1. Create `transactions` Collection

```json
{
  "id": "string",
  "companyId": "string",
  "date": "timestamp",
  "unitId": "string",
  "unitName": "string",
  "unitType": "storage" | "transfer",
  "transactionType": "purchase" | "dispense",
  "quantity": "number",
  "pricePerLitre": "number",
  "totalAmount": "number",
  "driverId": "string",
  "driverName": "string",
  "vehicleId": "string",
  "vehicleNumber": "string",
  "kmReading": "number",
  "invoiceNumber": "string",
  "reasonArea": "string",
  "reasonDescription": "string",
  "reasonProduce": "string",
  "openingBalance": "number",
  "closingBalance": "number",
  "stockPrice": "number",
  "createdAt": "timestamp",
  "updatedAt": "timestamp"
}
```

### 2. Create `fuelStock` Collection (for FIFO tracking)

```json
{
  "id": "string",
  "companyId": "string",
  "unitId": "string",
  "purchaseDate": "timestamp",
  "purchasePrice": "number",
  "originalQuantity": "number",
  "remainingQuantity": "number",
  "transactionId": "string",
  "createdAt": "timestamp"
}
```

### 3. Normalize `drivers` Collection

```json
{
  "id": "string",
  "companyId": "string",
  "name": "string",
  "isActive": "boolean",
  "createdAt": "timestamp"
}
```

### 4. Normalize `vehicles` Collection

```json
{
  "id": "string",
  "companyId": "string",
  "vehicleNumber": "string",
  "vehicleType": "string",
  "currentKmReading": "number",
  "isActive": "boolean",
  "createdAt": "timestamp"
}
```

### 5. Normalize `units` Collection

```json
{
  "id": "string",
  "companyId": "string",
  "name": "string",
  "type": "storage" | "transfer",
  "openingBalance": "number",
  "tankSize": "number",
  "currentBalance": "number",
  "isActive": "boolean",
  "createdAt": "timestamp"
}
```

## Implementation Plan - Phase by Phase

### Phase 1: Data Migration & Normalization (Week 1-2)

#### Step 1.1: Create Migration Scripts

- **Task**: Extract nested data from `companyProfile` into separate collections
- **Priority**: Critical
- **Dependencies**: None

```typescript
// Migration script pseudocode
async function migrateCompanyData() {
  // 1. Extract drivers from companyProfile.drivers → drivers collection
  // 2. Extract vehicles from companyProfile.vehicles → vehicles collection
  // 3. Extract storage/transfer units → units collection
  // 4. Update company references to use new collection IDs
}
```

#### Step 1.2: Create Database Indexes

- **Task**: Add performance indexes for reporting queries
- **Priority**: High
- **Dependencies**: Collections created

```typescript
// Required indexes
const indexes = [
  { collection: 'transactions', fields: ['companyId', 'date'] },
  { collection: 'transactions', fields: ['companyId', 'unitId', 'date'] },
  { collection: 'transactions', fields: ['companyId', 'driverId', 'date'] },
  { collection: 'transactions', fields: ['companyId', 'vehicleId', 'date'] },
  { collection: 'fuelStock', fields: ['companyId', 'unitId', 'purchaseDate'] },
];
```

#### Step 1.3: Update Existing Services

- **Task**: Modify transaction upload service to use new schema
- **Priority**: Critical
- **Dependencies**: New collections created

### Phase 2: Core Calculation Engine (Week 3-4)

#### Step 2.1: FIFO Inventory Service

- **Task**: Implement FIFO fuel stock tracking
- **Priority**: Critical
- **Dependencies**: fuelStock collection

```typescript
class FIFOInventoryService {
  async addPurchase(
    unitId: string,
    quantity: number,
    price: number,
  ): Promise<void>;
  async processDispense(unitId: string, quantity: number): Promise<number>;
  async getCurrentStockLevels(unitId: string): Promise<FuelStock[]>;
  async recalculateAllBalances(
    unitId: string,
    newOpeningBalance: number,
  ): Promise<void>;
}
```

#### Step 2.2: Balance Calculation Service

- **Task**: Real-time balance updates and recalculation
- **Priority**: Critical
- **Dependencies**: FIFO service

```typescript
class BalanceCalculationService {
  async updateTransactionBalances(
    companyId: string,
    fromDate: Date,
  ): Promise<void>;
  async recalculateFromOpeningBalance(
    unitId: string,
    newBalance: number,
  ): Promise<void>;
  async validateBalanceConsistency(unitId: string): Promise<ValidationResult>;
}
```

#### Step 2.3: Consumption Analysis Service

- **Task**: Vehicle consumption monitoring and alerts
- **Priority**: High
- **Dependencies**: Transaction data

```typescript
class ConsumptionAnalysisService {
  async calculateVehicleConsumption(
    vehicleId: string,
    dateRange: DateRange,
  ): Promise<ConsumptionData>;
  async detectIrregularities(vehicleId: string): Promise<IrregularityAlert[]>;
  async getConsumptionTrends(companyId: string): Promise<ConsumptionTrend[]>;
}
```

### Phase 3: Report Generation Engine (Week 5-6)

#### Step 3.1: Base Report Service

- **Task**: Common reporting functionality
- **Priority**: High
- **Dependencies**: Calculation services

```typescript
abstract class BaseReportService {
  abstract generateReport(
    companyId: string,
    dateRange: DateRange,
  ): Promise<ReportData>;
  async exportToPDF(reportData: ReportData): Promise<Buffer>;
  async exportToExcel(reportData: ReportData): Promise<Buffer>;
  async exportToCSV(reportData: ReportData): Promise<string>;
}
```

#### Step 3.2: Individual Report Services

- **Task**: Implement each report type
- **Priority**: High
- **Dependencies**: Base report service

```typescript
class StorageUnitReportService extends BaseReportService
class TransferUnitReportService extends BaseReportService
class DriverUsageReportService extends BaseReportService
class TransactionConsumptionReportService extends BaseReportService
class PurchaseSummaryReportService extends BaseReportService
class DispenseSummaryReportService extends BaseReportService
class ReasonReportService extends BaseReportService
class SARSReportService extends BaseReportService
```

#### Step 3.3: Report Caching System

- **Task**: Cache frequently accessed reports
- **Priority**: Medium
- **Dependencies**: Report services

### Phase 4: Firebase Integration & Cloud Functions (Week 7)

#### Step 4.1: Client-Side Firebase Services

- **Task**: Create Firebase SDK services for direct Firestore queries
- **Priority**: High
- **Dependencies**: Report calculation logic

```typescript
// Client-side Firebase services
class FirebaseReportService {
  async getStorageUnitReport(
    companyId: string,
    dateRange: DateRange,
  ): Promise<StorageUnitReport>;
  async getTransferUnitReport(
    companyId: string,
    dateRange: DateRange,
  ): Promise<TransferUnitReport>;
  async getDriverUsageReport(
    companyId: string,
    dateRange: DateRange,
  ): Promise<DriverUsageReport>;
  // ... other report methods using direct Firestore queries
}
```

#### Step 4.2: Firebase Functions (Only for Complex Operations)

- **Task**: Create Cloud Functions only for heavy calculations and exports
- **Priority**: Medium
- **Dependencies**: Report services

```typescript
// Firebase Functions (only where needed)
exports.recalculateAllBalances = functions.https.onCall(
  async (data, context) => {
    // Heavy calculation that shouldn't run on client
  },
);

exports.generatePDFReport = functions.https.onCall(async (data, context) => {
  // PDF generation on server-side
});

exports.bulkTransactionImport = functions.https.onCall(
  async (data, context) => {
    // Process large CSV uploads
  },
);
```

#### Step 4.3: Real-time Updates with Firestore Listeners

- **Task**: Use Firestore real-time listeners for live updates
- **Priority**: High
- **Dependencies**: Client-side services

```typescript
// Real-time listeners instead of WebSockets
const unsubscribe = onSnapshot(
  query(collection(db, 'transactions'), where('companyId', '==', companyId)),
  (snapshot) => {
    // Update reports in real-time
  },
);
```

### Phase 5: Frontend Components (Week 8-10)

#### Step 5.1: Base Report Components

- **Task**: Reusable reporting UI components
- **Priority**: High
- **Dependencies**: API layer

```typescript
// Component Structure
components/
├── reports/
│   ├── ReportLayout.tsx           // Common layout with date picker, export buttons
│   ├── ReportTable.tsx            // Reusable data table with sorting/filtering
│   ├── ExportButtons.tsx          // Print/Download functionality
│   ├── TransactionActions.tsx     // View/Edit/Delete icons
│   └── ReportSummaryBox.tsx       // Total calculation displays
```

#### Step 5.2: Individual Report Pages

- **Task**: Create page for each report type
- **Priority**: High
- **Dependencies**: Base components

```typescript
pages/
├── reports/
│   ├── StorageUnitReport.tsx
│   ├── TransferUnitReport.tsx
│   ├── DriverUsageReport.tsx
│   ├── TransactionConsumptionReport.tsx
│   ├── PurchaseSummaryReport.tsx
│   ├── DispenseSummaryReport.tsx
│   ├── ReasonReports.tsx
│   └── SARSReports.tsx
```

#### Step 5.3: Report Navigation

- **Task**: Main reports dashboard and navigation
- **Priority**: Medium
- **Dependencies**: Individual report pages

### Phase 6: Export & Print System (Week 11)

#### Step 6.1: PDF Generation

- **Task**: Professional PDF reports with branding
- **Priority**: High
- **Dependencies**: Report data

```typescript
class PDFGenerationService {
  async generateStorageUnitPDF(reportData: StorageUnitReport): Promise<Buffer>;
  async generateTransferUnitPDF(
    reportData: TransferUnitReport,
  ): Promise<Buffer>;
  // ... other report types
}
```

#### Step 6.2: Excel Export

- **Task**: Excel files with formulas and formatting
- **Priority**: High
- **Dependencies**: Report data

#### Step 6.3: Print Optimization

- **Task**: Print-friendly CSS and layouts
- **Priority**: Medium
- **Dependencies**: Frontend components

### Phase 7: Testing & Validation (Week 12)

#### Step 7.1: Unit Tests

- **Task**: Test all calculation services
- **Priority**: Critical
- **Dependencies**: All services

#### Step 7.2: Integration Tests

- **Task**: End-to-end report generation tests
- **Priority**: High
- **Dependencies**: Complete system

#### Step 7.3: Performance Testing

- **Task**: Load testing with large datasets
- **Priority**: Medium
- **Dependencies**: Complete system

## Development Priorities

### Critical Path Items

1. **Data Migration** - Must complete before any development
2. **FIFO Inventory Service** - Core business logic dependency
3. **Balance Calculation Service** - Required for all reports
4. **Transaction Upload Integration** - Must work with new schema

### High Priority Features

1. **Storage Unit Reports** - Most frequently used
2. **Transfer Unit Reports** - Core functionality
3. **SARS Compliance Reports** - Regulatory requirement
4. **PDF Export** - Essential for client deliverables

### Medium Priority Features

1. **Consumption Analysis** - Value-add feature
2. **Real-time Updates** - Performance enhancement
3. **Advanced Caching** - Optimization
4. **Mobile Responsiveness** - User experience

## Risk Mitigation

### Data Migration Risks

- **Risk**: Data loss during migration
- **Mitigation**: Full backup before migration, rollback plan
- **Testing**: Migrate test data first, validate all records

### Performance Risks

- **Risk**: Slow report generation with large datasets
- **Mitigation**: Implement pagination, caching, background processing
- **Testing**: Load test with 10,000+ transactions

### Business Logic Risks

- **Risk**: Incorrect FIFO calculations
- **Mitigation**: Extensive unit testing, manual validation
- **Testing**: Compare with existing spreadsheet calculations

## Success Metrics

### Technical Metrics

- Report generation time < 3 seconds for 1000 transactions
- 99.9% calculation accuracy vs manual verification
- Zero data loss during migration
- All reports exportable in < 5 seconds

### Business Metrics

- 100% SARS compliance validation
- Client approval of all report formats
- Successful migration of existing client data
- Positive user acceptance testing results

## Timeline Summary

| Phase | Duration | Key Deliverables                       |
| ----- | -------- | -------------------------------------- |
| 1     | 2 weeks  | Data migration, normalized collections |
| 2     | 2 weeks  | FIFO service, balance calculations     |
| 3     | 2 weeks  | All report generation services         |
| 4     | 1 week   | Complete API layer                     |
| 5     | 3 weeks  | Frontend components and pages          |
| 6     | 1 week   | Export and print functionality         |
| 7     | 1 week   | Testing and validation                 |

**Total Duration**: 12 weeks

## Next Steps

1. **Immediate**: Begin Phase 1 data migration planning
2. **Week 1**: Create migration scripts and test with sample data
3. **Week 2**: Execute full data migration in staging environment
4. **Week 3**: Begin FIFO inventory service development

This implementation plan provides a systematic approach to building the complete FRSM reporting system while minimizing risks and ensuring business continuity.
