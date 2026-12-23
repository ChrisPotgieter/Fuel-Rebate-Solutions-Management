import type { TableColumn } from '@/components/ui/data-table/DynamicTable';
import {
  formatCurrency,
  formatNumber,
} from '@/features/reports/services/reportTransformationService';


export const purchaseColumns: TableColumn<any>[] = [
  {
    key: 'unitName',
    header: 'Storage/Transfer Unit',
    render: (value: string) => value || '-',
  },
  {
    key: 'invoiceNo',
    header: 'Invoice No',
    render: (value: string) => value || '-',
  },
  {
    key: 'quantity',
    header: 'Quantity',
    render: (value: number) => `${formatNumber(value)}L`,
  },
  {
    key: 'price',
    header: 'Fuel Price',
    render: (value: number) => formatCurrency(value),
  },
  {
    key: 'amount',
    header: 'Amount',
    render: (value: number) => formatCurrency(value),
  },
];