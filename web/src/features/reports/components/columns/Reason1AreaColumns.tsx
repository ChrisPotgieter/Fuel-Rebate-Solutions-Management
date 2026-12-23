import React from 'react';
import { Eye, Edit, Trash2 } from 'lucide-react';
import type { TableColumn } from '@/components/ui/data-table/DynamicTable';
import {
  formatCurrency,
  formatNumber,
  formatDate,
} from '@/features/reports/services/reportTransformationService';

export const reason1AreaColumns: TableColumn<any>[] = [
  {
    key: 'reasonCategory',
    header: 'Area No', // or 'Reason Category' if you want it more accurate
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
