import type { TableColumn } from '@/components/ui/data-table/DynamicTable';
import {
  formatNumber,
  formatCurrency,
  formatDate,
} from '@/features/reports/services/reportTransformationService';

const normalizeAreaUnitLabel = (raw: unknown): string => {
  if (typeof raw !== 'string') return '';
  const unit = raw.trim();
  if (!unit) return '';
  const lowered = unit.toLowerCase();
  if (lowered === 'l/ha' || lowered === 'ha') return 'Ha';
  if (lowered === 'l/hr' || lowered === 'hr') return 'Hr';
  if (lowered === 'l/km' || lowered === 'km') return 'Km';
  return unit;
};

const sarsDateColumn: TableColumn<any> = {
  key: 'date',
  header: 'Date',
  render: (value: any) => {
    const date =
      value instanceof Date
        ? value
        : value?.toDate?.() instanceof Date
          ? value.toDate()
          : new Date(value);
    return formatDate(date);
  },
};

const computeSarsReading = (row: any) => {
  const opening =
    typeof row?.openingBalance === 'number' ? row.openingBalance : 0;
  const received = row?.purchases?.litresReceived || 0;
  return received > 0 ? opening + received : opening;
};

const computeSarsClosingBalance = (row: any) => {
  const opening =
    typeof row?.openingBalance === 'number' ? row.openingBalance : 0;
  const received = row?.purchases?.litresReceived || 0;
  const dispensed = row?.dispenses?.totalLitresDispensed || 0;

  if (typeof row?.closingBalance === 'number') return row.closingBalance;
  return opening + received - dispensed;
};

export const sarsStorageColumns: TableColumn<any>[] = [
  sarsDateColumn,
  {
    key: 'openingBalance',
    header: 'Opening Balance',
    render: (value: number) => (value != null ? formatNumber(value) : '-'),
  },
  {
    key: 'closingBalance',
    header: 'Closing Balance',
    render: (value: number) => (value != null ? formatNumber(value) : '-'),
  },
  {
    key: 'invoiceNo',
    header: 'Invoice No',
    render: (_value, row) => {
      return row?.purchases?.invoiceNo || '-';
    },
  },
  {
    key: 'litresReceived',
    header: 'Litres Received',
    render: (_: any, row: any) =>
      row?.purchases?.litresReceived != null
        ? formatNumber(row.purchases.litresReceived)
        : '-',
  },
  {
    key: 'purchaseTotal',
    header: 'Total',
    render: (_: any, row: any) =>
      row?.purchases?.total != null ? formatCurrency(row.purchases.total) : '-',
  },
  {
    key: 'reading',
    header: 'Reading',
    render: (value: number) => (value != null ? formatNumber(value) : '-'),
  },
  {
    key: 'litresDispensed',
    header: 'Total Litres Dispensed',
    render: (_: any, row: any) =>
      row?.dispenses?.totalLitresDispensed != null
        ? formatNumber(row.dispenses.totalLitresDispensed)
        : '-',
  },
  {
    key: 'driver',
    header: 'Driver',
    render: (_: any, row: any) => row?.dispenses?.driver || '-',
  },
  {
    key: 'vehicle',
    header: 'Vehicle',
    render: (_: any, row: any) => {
      const vehicleType = row?.dispenses?.vehicle || '';
      const regSerial = row?.dispenses?.regSerial || '';
      return vehicleType === 'Transfer Unit'
        ? regSerial || vehicleType
        : vehicleType || '-';
    },
  },
  {
    key: 'regSerial',
    header: 'Reg/Serial',
    render: (_: any, row: any) => {
      const vehicleType = row?.dispenses?.vehicle || '';
      const regSerial = row?.dispenses?.regSerial || '';
      return vehicleType === 'Transfer Unit' ? '-' : regSerial || '-';
    },
  },
  {
    key: 'reason1Area',
    header: 'Reason 1 Area',
    render: (
      _: any,
      row: any,
      _rowIndex: number,
      context?: 'print' | 'table',
    ) => {
      const isStockTransfer =
        (row?.purchases?.invoiceNo || '').toString().trim().toLowerCase() ===
        'stock transfer';
      if (isStockTransfer) return 'Stock Transfer';

      const area = row?.dispenses?.reason1Area;
      if (!area || !area.value) return '-';

      const unitLabel = normalizeAreaUnitLabel(area.unit);
      const usageLabel = unitLabel ? `L/${unitLabel}` : 'L/unit';
      const usageValue =
        typeof area.usage === 'number' && Number.isFinite(area.usage)
          ? `${formatNumber(area.usage)} ${usageLabel}`
          : '-';

      // PRINT MODE: plain string
      if (context === 'print') {
        return `Area: ${area.value} | Size: ${area.size} ${unitLabel} | Usage: ${usageValue}`;
      }

      // TABLE UI: JSX layout
      return (
        <div className="flex flex-col text-sm">
          <span>
            <strong>Area:</strong> {area.value}
          </span>
          <span>
            <strong>Size:</strong> {area.size} {area.unit}
          </span>
          <span>
            <strong>Usage:</strong> {usageValue}
          </span>
        </div>
      );
    },
  },
  {
    key: 'reason2Description',
    header: 'Reason 2 Description',
    render: (_: any, row: any) => {
      const isStockTransfer =
        (row?.purchases?.invoiceNo || '').toString().trim().toLowerCase() ===
        'stock transfer';
      return isStockTransfer
        ? 'Stock Transfer'
        : row?.dispenses?.reason2Description || '-';
    },
  },
  {
    key: 'reason3Produce',
    header: 'Reason 3 Produce',
    render: (_: any, row: any) => {
      const isStockTransfer =
        (row?.purchases?.invoiceNo || '').toString().trim().toLowerCase() ===
        'stock transfer';
      return isStockTransfer
        ? 'Stock Transfer'
        : row?.dispenses?.reason3Produce || '-';
    },
  },
  {
    key: 'dispenseTotal',
    header: 'Total',
    render: (_: any, row: any) =>
      row?.dispenses?.total != null ? formatCurrency(row.dispenses.total) : '-',
  },
];

export const sarsStorageTableColumns: TableColumn<any>[] = [
  sarsDateColumn,
  {
    key: 'openingBalance',
    header: 'Opening Balance',
    render: (value: number) => (value != null ? formatNumber(value) : '-'),
  },
  {
    key: 'invoiceNo',
    header: 'Invoice No',
    render: (_value, row) => row?.purchases?.invoiceNo || '-',
  },
  {
    key: 'litresReceived',
    header: 'Litres Received',
    render: (_: any, row: any) =>
      row?.purchases?.litresReceived != null
        ? formatNumber(row.purchases.litresReceived)
        : '-',
  },
  {
    key: 'purchaseTotal',
    header: 'Total',
    render: (_: any, row: any) =>
      row?.purchases?.total != null ? formatCurrency(row.purchases.total) : '-',
  },
  {
    key: 'reading',
    header: 'Reading',
    render: (_: any, row: any) => formatNumber(computeSarsReading(row)),
  },
  {
    key: 'litresDispensed',
    header: 'Total Litres Dispensed',
    render: (_: any, row: any) =>
      row?.dispenses?.totalLitresDispensed != null
        ? formatNumber(row.dispenses.totalLitresDispensed)
        : '-',
  },
  {
    key: 'driver',
    header: 'Driver',
    render: (_: any, row: any) => row?.dispenses?.driver || '-',
  },
  {
    key: 'vehicle',
    header: 'Vehicle',
    render: (_: any, row: any) => {
      const vehicleType = row?.dispenses?.vehicle || '';
      const regSerial = row?.dispenses?.regSerial || '';
      return vehicleType === 'Transfer Unit'
        ? regSerial || vehicleType
        : vehicleType || '-';
    },
  },
  {
    key: 'regSerial',
    header: 'Reg/Serial',
    render: (_: any, row: any) => {
      const vehicleType = row?.dispenses?.vehicle || '';
      const regSerial = row?.dispenses?.regSerial || '';
      return vehicleType === 'Transfer Unit' ? '-' : regSerial || '-';
    },
  },
  {
    key: 'reason1Area',
    header: 'Reason 1 Area',
    render: (
      _: any,
      row: any,
      _rowIndex: number,
      context?: 'print' | 'table',
    ) => {
      const isStockTransfer =
        (row?.purchases?.invoiceNo || '').toString().trim().toLowerCase() ===
        'stock transfer';
      if (isStockTransfer) return 'Stock Transfer';

      const area = row?.dispenses?.reason1Area;
      if (!area || !area.value) return '-';

      const unitLabel = normalizeAreaUnitLabel(area.unit);
      const usageLabel = unitLabel ? `L/${unitLabel}` : 'L/unit';
      const usageValue =
        typeof area.usage === 'number' && Number.isFinite(area.usage)
          ? `${formatNumber(area.usage)} ${usageLabel}`
          : '-';

      if (context === 'print') {
        return `Area: ${area.value} | Size: ${area.size} ${unitLabel} | Usage: ${usageValue}`;
      }

      return (
        <div className="flex flex-col text-sm">
          <span>
            <strong>Area:</strong> {area.value}
          </span>
          <span>
            <strong>Size:</strong> {area.size} {area.unit}
          </span>
          <span>
            <strong>Usage:</strong> {usageValue}
          </span>
        </div>
      );
    },
  },
  {
    key: 'reason2Description',
    header: 'Reason 2 Description',
    render: (_: any, row: any) => {
      const isStockTransfer =
        (row?.purchases?.invoiceNo || '').toString().trim().toLowerCase() ===
        'stock transfer';
      return isStockTransfer
        ? 'Stock Transfer'
        : row?.dispenses?.reason2Description || '-';
    },
  },
  {
    key: 'reason3Produce',
    header: 'Reason 3 Produce',
    render: (_: any, row: any) => {
      const isStockTransfer =
        (row?.purchases?.invoiceNo || '').toString().trim().toLowerCase() ===
        'stock transfer';
      return isStockTransfer
        ? 'Stock Transfer'
        : row?.dispenses?.reason3Produce || '-';
    },
  },
  {
    key: 'dispenseTotal',
    header: 'Total',
    render: (_: any, row: any) => formatNumber(computeSarsClosingBalance(row)),
  },
];
