import type { TableColumn } from '@/components/ui/data-table/DynamicTable';
import {
  formatCurrency,
  formatNumber,
  formatDate,
} from '@/features/reports/services/reportTransformationService';


export const dispenseColumns: TableColumn<any>[] = [
  {
    key: 'date',
    header: 'Date',
    render: (value: Date) => formatDate(value),
  },
  {
    key: 'vehicleRegistration',
    header: 'Vehicle',
    render: (value: string) => value || '-',
  },
  {
    key: 'quantity',
    header: 'Quantity Dispensed',
    render: (value: number) => `${formatNumber(value)}L`,
  },
  {
    key: 'price',
    header: 'Fuel Price',
    render: (value: number) => formatCurrency(value),
  },
  {
    key: 'amount',
    header: 'Total Amount',
    render: (value: number) => formatCurrency(value),
  },
];