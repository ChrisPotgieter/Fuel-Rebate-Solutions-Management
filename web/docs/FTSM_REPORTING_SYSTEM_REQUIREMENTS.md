# FRSM Fuel Management System - Reporting Requirements Specification

## Table of Contents

1. [Overview](#overview)
2. [Report Types](#report-types)
3. [Business Logic & Calculations](#business-logic--calculations)
4. [UI/UX Requirements](#uiux-requirements)
5. [Data Flow & Integration](#data-flow--integration)
6. [Export & Print Functionality](#export--print-functionality)
7. [Technical Implementation Notes](#technical-implementation-notes)

## Overview

The FRSM reporting system provides comprehensive fuel management reports for accountants and business owners. The system tracks fuel flow from Storage Units → Transfer Units → Usage Vehicles, with detailed transaction tracking, consumption analysis, and SARS compliance reporting.

### Key Principles

- **FIFO Inventory Management**: First-in-first-out pricing for fuel stock calculations
- **Real-time Balance Updates**: All balances recalculate when historical data changes
- **Multi-level Categorization**: Transactions categorized by Area, Work Type, and Produce Type
- **Consumption Monitoring**: Automated alerts for irregular fuel consumption patterns
- **Compliance Ready**: SARS-compliant reporting with audit trails

## Report Types

### 1. Storage Unit Report

**Purpose**: Track all transactions between Storage Units and Transfer Vehicles

#### Data Fields

| Field                      | Description             | Source                   | Calculation                   |
| -------------------------- | ----------------------- | ------------------------ | ----------------------------- |
| Date                       | Transaction date        | Transaction upload       | Direct                        |
| Storage Unit/Transfer Unit | Unit name               | Profile setup            | Display selected name         |
| Opening Balance            | Fuel stock at start     | Previous closing balance | Carried forward               |
| Purchase/Dispense          | Transaction type        | Transaction upload       | Direct                        |
| Quantity                   | Fuel amount (litres)    | Transaction upload       | Direct                        |
| Driver                     | Driver name             | Transaction upload       | Display name                  |
| Vehicle                    | Vehicle registration    | Transaction upload       | Display name                  |
| KM/HR Reading              | Odometer reading        | Transaction upload       | Direct                        |
| Price                      | Fuel price per litre    | Stock pricing            | FIFO calculation              |
| Amount                     | Total transaction value | Calculated               | Quantity × Price              |
| Closing Balance            | Remaining fuel stock    | Calculated               | Opening + Purchase - Dispense |
| Reason 1 (Area)            | Area classification     | Transaction upload       | Display area name             |
| Reason 2 (Description)     | Work type description   | Transaction upload       | Display description           |
| Reason 3 (Produce)         | Produce type            | Transaction upload       | Display produce type          |
| View/Edit/Delete           | Action buttons          | UI controls              | Transaction management        |

#### Business Rules

- **Opening Balance Recalculation**: If user changes opening balance in profile, recalculate ALL subsequent transaction balances
- **Auto-Reason Assignment**: Automatically add "Fuel Transfer" reason for Storage Unit → Transfer Unit transactions (unless usage vehicle involved)
- **FIFO Pricing**: Dispense transactions use price from oldest available stock
- **Purchase Pricing**: Purchase transactions use actual purchase price from invoice

#### Calculations

```
Opening Balance = Previous Closing Balance
Purchase Amount = Purchase Quantity × Purchase Price
Dispense Amount = Dispense Quantity × Stock Price (FIFO)
Closing Balance = Opening Balance + Purchase Quantity - Dispense Quantity
```

### 2. Transfer Unit Report

**Purpose**: Track transactions from Transfer Vehicles to Usage Vehicles with consumption analysis

#### Additional Data Fields (beyond Storage Unit fields)

| Field               | Description              | Calculation                   |
| ------------------- | ------------------------ | ----------------------------- |
| KM Usage            | Distance traveled        | Current KM - Previous KM      |
| Consumption Flag    | Irregularity indicator   | Algorithm-based alert         |
| Average Consumption | Vehicle consumption rate | Rolling 4-transaction average |

#### Consumption Analysis Algorithm

1. **Baseline Calculation**: Use 4 consecutive transactions per vehicle with same reason
2. **Average Consumption**: Calculate KM traveled ÷ fuel dispensed for each pair
3. **Irregularity Detection**: Flag transactions where consumption deviates significantly from average
4. **Alert Display**: Show warning icon next to flagged transactions

#### Consumption Formula

```
Consumption Rate = KM Traveled ÷ Fuel Dispensed
Example: 500km ÷ 65L = 7.69 km/L or (65 × 100) ÷ 500 = 13L/100km
```

### 3. Driver Usage Report

**Purpose**: Summarize total fuel dispensed and costs per driver

#### Data Structure

| Field           | Calculation                                 |
| --------------- | ------------------------------------------- |
| Driver          | Driver name from transactions               |
| Total Dispensed | Sum of all quantities where driver selected |
| Cost            | Sum of all amounts for driver within period |

#### Business Rules

- Aggregate all transactions within selected date range
- Include transactions from both Storage and Transfer units
- Calculate costs using actual transaction amounts (FIFO pricing)

### 4. Transaction Consumption Report

**Purpose**: Detailed consumption analysis per driver-vehicle combination

#### Data Fields

| Field               | Description          | Calculation                 |
| ------------------- | -------------------- | --------------------------- |
| Starting Date       | Period start         | User selected               |
| Driver              | Driver name          | From transactions           |
| Vehicle             | Vehicle registration | From transactions           |
| Opening KM/HR       | Period start reading | First transaction in period |
| Closing KM/HR       | Period end reading   | Last transaction in period  |
| Total KM            | Distance traveled    | Closing KM - Opening KM     |
| Dispensed           | Total fuel           | Sum of quantities           |
| Average Consumption | Efficiency rate      | Total KM ÷ Dispensed        |

#### Business Rules

- Display all Driver-Vehicle combinations (drivers can use multiple vehicles)
- Calculate consumption for each unique combination
- Use period-based KM readings for accuracy

### 5. Purchase Summary Report

**Purpose**: Aggregate all purchases by Storage/Transfer Unit and fuel price

#### Data Structure

| Field                 | Source             | Calculation           |
| --------------------- | ------------------ | --------------------- |
| Storage/Transfer Unit | Transaction data   | Group by unit         |
| Invoice No            | Transaction upload | Direct                |
| Quantity              | Transaction data   | Direct                |
| Fuel Price            | Transaction data   | Direct                |
| Amount                | Calculated         | Quantity × Fuel Price |
| Total Purchases       | Aggregated         | Sum of all amounts    |

### 6. Dispense Summary Report

**Purpose**: Aggregate all dispenses by vehicle and fuel price

#### Data Structure

| Field              | Source           | Calculation        |
| ------------------ | ---------------- | ------------------ |
| Vehicle Reg        | Transaction data | Group by vehicle   |
| Quantity Dispensed | Transaction data | Sum per vehicle    |
| Total Fuel Price   | Calculated       | Weighted average   |
| Amount             | Calculated       | Using FIFO pricing |
| Total Dispense     | Aggregated       | Sum of all amounts |

### 7. Reason Reports (Area, Work Type, Produce Type)

**Purpose**: Three separate reports categorizing fuel usage by different reason types

#### Common Structure

| Field              | Calculation                   |
| ------------------ | ----------------------------- |
| Reason Category    | Group by reason type          |
| Litres Received    | Sum of quantities with reason |
| Cost               | Sum of amounts with reason    |
| Total of All Costs | Grand total                   |

#### Report Variations

- **Reason 1 (Area)**: Group by Area field, calculate per area
- **Reason 2 (Work Type)**: Group by Description field
- **Reason 3 (Produce Type)**: Group by Produce field

## SARS Compliance Reports

### 1. Storage Unit SARS Report

**Purpose**: Regulatory compliance reporting for storage units

#### Data Structure

| Section   | Fields                                                           | Business Rules          |
| --------- | ---------------------------------------------------------------- | ----------------------- |
| Purchases | Opening Balance, Invoice No, Litres Received, Total              | Track fuel acquisitions |
| Reading   | Total Litres Dispensed                                           | Calculate total outflow |
| Dispense  | Driver, Vehicle, Reg/Serial, Reason 1, Reason 2, Reason 3, Total | Detail all dispenses    |

#### Calculations

```
Opening Balance = Period start balance
Total Fuel Available = Opening Balance + Purchases
Closing Balance = Total Available - Total Dispensed
```

### 2. Transfer Unit SARS Report

**Purpose**: Regulatory compliance for transfer vehicles

#### Enhanced Fields

- Driver details for all dispenses
- Vehicle type and registration
- Detailed reason categorization
- KM readings for audit trail

### 3. Estimated Rebate Report

**Purpose**: Calculate potential SARS fuel rebate

#### Calculation Formula

```
Fuel Used Total = Sum of dispenses to usage vehicles only
80% of Fuel Used = Fuel Used Total × 0.8
Rebate Amount = 80% of Fuel Used × R3.66
```

#### Business Rules

- Only count fuel dispensed to actual usage vehicles
- Exclude transfers between storage/transfer units
- Use fixed rebate rate of R3.66 per litre

## Business Logic & Calculations

### FIFO Inventory Management

#### Stock Tracking

```typescript
interface FuelStock {
  purchaseDate: Date;
  quantity: number;
  pricePerLitre: number;
  remainingQuantity: number;
}

function calculateDispenseAmount(
  dispenseQuantity: number,
  stockLevels: FuelStock[],
): number {
  let remainingToDispense = dispenseQuantity;
  let totalAmount = 0;

  for (const stock of stockLevels.sort((by) => by.purchaseDate)) {
    if (remainingToDispense <= 0) break;

    const quantityFromThisStock = Math.min(
      remainingToDispense,
      stock.remainingQuantity,
    );
    totalAmount += quantityFromThisStock * stock.pricePerLitre;
    remainingToDispense -= quantityFromThisStock;
    stock.remainingQuantity -= quantityFromThisStock;
  }

  return totalAmount;
}
```

### Balance Recalculation Logic

#### When Opening Balance Changes

```typescript
function recalculateAllBalances(
  newOpeningBalance: number,
  transactions: Transaction[],
): Transaction[] {
  let runningBalance = newOpeningBalance;

  return transactions.map((transaction) => {
    transaction.openingBalance = runningBalance;

    if (transaction.type === 'purchase') {
      runningBalance += transaction.quantity;
    } else if (transaction.type === 'dispense') {
      runningBalance -= transaction.quantity;
    }

    transaction.closingBalance = runningBalance;
    return transaction;
  });
}
```

### Consumption Analysis

#### Irregularity Detection

```typescript
function detectConsumptionIrregularities(
  vehicleTransactions: Transaction[],
): Transaction[] {
  const consumptionRates = calculateRollingAverage(vehicleTransactions, 4);
  const averageConsumption =
    consumptionRates.reduce((a, b) => a + b) / consumptionRates.length;
  const threshold = averageConsumption * 0.3; // 30% deviation threshold

  return vehicleTransactions.map((transaction) => {
    const currentRate = transaction.kmTraveled / transaction.fuelDispensed;
    transaction.irregularityFlag =
      Math.abs(currentRate - averageConsumption) > threshold;
    return transaction;
  });
}
```

## UI/UX Requirements

### Layout Standards

#### Report Header

- **Title**: Report name (e.g., "Storage Unit", "Transfer Unit")
- **Date Range**: "From [date] To [date]" selector
- **Action Buttons**: "PRINT" and "DOWNLOAD" buttons (blue, rounded)

#### Table Design

- **Headers**: Gray background, bold text
- **Rows**: Alternating white/light gray
- **Action Icons**: View (👁), Edit (✏️), Delete (🗑️) icons
- **Totals**: Highlighted boxes with totals (right-aligned)

#### Color Scheme

- **Primary Blue**: #1976D2 (buttons, headers)
- **Secondary Blue**: #E3F2FD (backgrounds)
- **Text**: #333333 (primary), #666666 (secondary)
- **Borders**: #E0E0E0

### Responsive Design

- **Desktop**: Full table layout with all columns
- **Tablet**: Scrollable tables with fixed action columns
- **Mobile**: Card-based layout for complex reports

### Interactive Elements

#### Transaction Management

```typescript
interface TransactionActions {
  onView: (transactionId: string) => void;
  onEdit: (transactionId: string) => void;
  onDelete: (transactionId: string) => void;
}
```

#### Export Options

```typescript
interface ExportOptions {
  format: 'pdf' | 'excel' | 'csv';
  includeCharts: boolean;
  dateRange: { from: Date; to: Date };
}
```

## Data Flow & Integration

### Data Sources

1. **Transaction Uploads**: CSV/Excel imports with validation
2. **Profile Settings**: Opening balances, unit names, vehicle details
3. **Master Data**: Drivers, vehicles, areas, reasons

### Real-time Updates

- **Balance Changes**: Immediate recalculation of all affected transactions
- **New Transactions**: Auto-update relevant reports
- **Profile Updates**: Cascade changes through historical data

### Database Schema Considerations

```sql
-- Core transaction table
CREATE TABLE transactions (
  id UUID PRIMARY KEY,
  date DATE NOT NULL,
  unit_id UUID REFERENCES units(id),
  transaction_type ENUM('purchase', 'dispense'),
  quantity DECIMAL(10,2),
  price_per_litre DECIMAL(10,2),
  driver_id UUID REFERENCES drivers(id),
  vehicle_id UUID REFERENCES vehicles(id),
  km_reading INTEGER,
  reason_area VARCHAR(255),
  reason_description VARCHAR(255),
  reason_produce VARCHAR(255),
  opening_balance DECIMAL(10,2),
  closing_balance DECIMAL(10,2),
  created_at TIMESTAMP DEFAULT NOW()
);

-- Fuel stock tracking for FIFO
CREATE TABLE fuel_stock (
  id UUID PRIMARY KEY,
  unit_id UUID REFERENCES units(id),
  purchase_date DATE,
  purchase_price DECIMAL(10,2),
  original_quantity DECIMAL(10,2),
  remaining_quantity DECIMAL(10,2),
  created_at TIMESTAMP DEFAULT NOW()
);
```

## Export & Print Functionality

### PDF Generation

- **Layout**: Professional formatting with company branding
- **Headers/Footers**: Report title, date range, page numbers
- **Tables**: Properly formatted with borders and alignment
- **Charts**: Include consumption graphs where applicable

### Excel Export

- **Multiple Sheets**: Separate sheets for different data views
- **Formulas**: Include Excel formulas for calculations
- **Formatting**: Conditional formatting for alerts/flags
- **Data Validation**: Dropdown lists for categories

### CSV Export

- **Clean Data**: Raw data without formatting
- **Headers**: Clear column names
- **Encoding**: UTF-8 for international characters

## Technical Implementation Notes

### Performance Considerations

- **Indexing**: Database indexes on date, unit_id, vehicle_id for fast queries
- **Caching**: Cache frequently accessed calculations
- **Pagination**: Large reports should support pagination
- **Background Processing**: Complex calculations run asynchronously

### Error Handling

- **Data Validation**: Validate all inputs before processing
- **Graceful Degradation**: Handle missing data gracefully
- **User Feedback**: Clear error messages for data issues
- **Audit Trail**: Log all changes for debugging

### Security

- **Access Control**: Role-based access to different reports
- **Data Privacy**: Client data isolation
- **Audit Logging**: Track all report access and exports

### Integration Points

- **Transaction Service**: Real-time transaction processing
- **Profile Service**: User settings and configurations
- **Export Service**: PDF/Excel generation
- **Notification Service**: Consumption alerts and warnings

## Future Enhancements

### Advanced Analytics

- **Predictive Analysis**: Forecast fuel consumption patterns
- **Cost Optimization**: Suggest optimal purchasing strategies
- **Efficiency Tracking**: Long-term efficiency trends

### Mobile App

- **Field Reporting**: Mobile transaction entry
- **Offline Sync**: Work without internet connection
- **Push Notifications**: Real-time alerts

### API Integration

- **Fuel Price APIs**: Automatic price updates
- **Accounting Software**: Direct export to accounting systems
- **Fleet Management**: Integration with existing fleet systems

---

_This document serves as the comprehensive specification for the FRSM reporting system. All development should reference this document for accurate implementation of business requirements._
