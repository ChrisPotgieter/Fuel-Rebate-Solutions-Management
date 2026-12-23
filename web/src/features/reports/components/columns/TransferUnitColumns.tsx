import type { TableColumn } from '@/components/ui/data-table/DynamicTable';
import {
  formatCurrency,
  formatNumber,
  formatDate,
} from '@/features/reports/services/reportTransformationService';
import { Edit, Trash2 } from 'lucide-react';

export const transferUnitColumns = (
  onEdit: (row: any) => void,
  onDelete: (row: any) => void,
): TableColumn<any>[] => [
  {
    key: 'date',
    header: 'Date',
    render: (value: Date) => formatDate(value),
  },
  {
    key: 'unitName',
    header: 'Transfer Unit',
    render: (value: string) => value || '-',
  },
  {
    key: 'driverName',
    header: 'Driver',
    render: (value: string) => value || '-',
  },
  {
    key: 'vehicleRegistration',
    header: 'Vehicle',
    render: (value: string) => value || '-',
  },
  {
    key: 'kmReading',
    header: 'KM Reading',
    render: (value: number | undefined) => (value !== undefined ? value : '-'),
  },
  {
    key: 'openingBalance',
    header: 'Opening Balance',
    render: (value: number) => `${formatNumber(value)}`,
    align: 'right',
  },
  {
    key: 'type',
    header: 'Purchase/Dispense',
    render: (value: 'purchase' | 'dispense' | 'stock_transfer') => (
      <span
        className={`inline-flex px-2 py-1 text-xs font-semibold rounded-full ${
          value === 'purchase'
            ? 'bg-green-100 text-green-800'
            : value === 'stock_transfer'
              ? 'bg-gray-100 text-gray-800'
              : 'bg-blue-100 text-blue-800'
        }`}
      >
        {value === 'purchase'
          ? 'Purchase'
          : value === 'stock_transfer'
            ? 'Stock Transfer'
            : 'Dispense'}
      </span>
    ),
  },
  {
    key: 'quantity',
    header: 'Quantity',
    render: (value: number) => `${formatNumber(value)}L`,
    align: 'right',
  },
  {
    key: 'price',
    header: 'Price',
    render: (value: number) => formatCurrency(value),
    align: 'right',
  },
  {
    key: 'amount',
    header: 'Amount',
    render: (value: number) => formatCurrency(value),
    align: 'right',
  },
  {
    key: 'closingBalance',
    header: 'Closing Balance',
    render: (value: number) => `${formatNumber(value)}L`,
    align: 'right',
  },
  {
    key: 'kmUsage',
    header: 'KM Usage',
    render: (value: number | undefined) =>
      value !== undefined ? `${formatNumber(value)}` : '-',
  },
  {
    key: 'irregularity',
    header: 'Irregularity',
    render: (value: boolean | undefined) =>
      value ? (
        <span className="inline-flex px-2 py-1 text-xs font-semibold rounded-full bg-red-100 text-red-800">
          Flag
        </span>
      ) : (
        '-'
      ),
  },
  {
    key: 'reason1Area',
    header: 'Reason 1 Area',
    render: (
      area:
        | string
        | {
            value: string;
            size: number;
            unit: string;
            usage: number;
            isActive: boolean;
          }
        | undefined,
    ) => {
      if (!area) return ' - ';
      if (typeof area === 'string') return area || ' - ';
      if (!area.value) return ' - ';
      return (
        <div className="flex flex-col text-sm">
          <span>
            <strong>Area:</strong> {area.value}
          </span>
          <span>
            <strong>Size:</strong> {area.size} {area.unit}
          </span>
          <span>
            <strong>Usage:</strong> {area.usage}
          </span>
        </div>
      );
    },
  },
  {
    key: 'reason2WorkDescription',
    header: 'Reason 2 Description',
    render: (value: string) => value || ' - ',
  },
  {
    key: 'reason3Produce',
    header: 'Reason 3 Produce',
    render: (value: string) => value || ' - ',
  },
  {
    key: 'actions',
    header: 'View/Edit/Delete',
    align: 'right',
    render: (_value, row) => (
      <div className="flex items-center justify-end gap-2">
        <button
          className="text-gray-600 hover:text-yellow-900 p-1"
          title="Edit Transaction"
          onClick={() => onEdit(row)}
        >
          <Edit size={18} />
        </button>
        <button
          className="text-gray-600 hover:text-red-900 p-1"
          title="Delete Transaction"
          onClick={() => onDelete(row)}
        >
          <Trash2 size={18} />
        </button>
      </div>
    ),
  },
];
