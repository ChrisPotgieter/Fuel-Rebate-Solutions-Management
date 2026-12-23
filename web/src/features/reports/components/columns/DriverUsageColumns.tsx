import type { TableColumn } from '@/components/ui/data-table/DynamicTable';
import {
  formatNumber,
} from '@/features/reports/services/reportTransformationService';
import {
  createCurrencyColumn,
} from '@/components/ui/data-table/DynamicTableHelpers';

  export const driverUsageColumns: TableColumn[] = [
    {
      key: 'driverName',
      header: 'Driver',
      render: (value: string) => <span className="font-medium">{value}</span>,
    },
    {
      key: 'totalFuel',
      header: 'Total Dispensed',
      align: 'right',
      render: (value: number) => `${formatNumber(value)}L`,
    },
    createCurrencyColumn('costToCompany', 'Cost'),
  ];