
import type { TableColumn } from '@/components/ui/data-table/DynamicTable';
import {
  formatCurrency,
  formatNumber,

} from '@/features/reports/services/reportTransformationService';

export const rebateReportColumns: TableColumn<any>[] = [
  {
    key: 'vehicleRegistration',
    header: 'Vehicle Reg',
  },
  {
    key: 'vehicleType',
    header: 'Vehicle Type',
  },
  {
    key: 'totalFuel',
    header: 'Total Fuel Use',
    render: (value: number) => `${formatNumber(value)}L`,
  },
  {
    key: 'businessFuel',
    header: 'Business Fuel',
    render: (value: number) => `${formatNumber(value)}L`,
  },
  {
    key: 'privateFuel',
    header: 'Private Fuel',
    render: (value: number) => `${formatNumber(value)}L`,
  },
  {
    key: 'rebateAmount',
    header: 'Estimated Rebate (R3.66)',
    render: (value: number) => formatCurrency(value),
  },
];
