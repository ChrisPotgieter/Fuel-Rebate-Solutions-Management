
import type { TableColumn } from '@/components/ui/data-table/DynamicTable';
import {
  formatCurrency,
  formatNumber,

} from '@/features/reports/services/reportTransformationService';

export const reason3ProduceColumns: TableColumn<any>[] = [
  {
    key: 'reasonCategory',
    header: 'Produce Type',
    render: (value: string) => value || '-',
  },
  {
    key: 'litresReceived',
    header: 'Litres Received',
    render: (value: number) => `${formatNumber(value)}L`,
  },
  {
    key: 'cost',
    header: 'Cost',
    render: (value: number) => formatCurrency(value),
  },
];
