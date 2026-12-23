import React from 'react';

import ReportActions from './ReportActions';
import ReportTable from './ReportTable';

import { Card } from '@/components/ui/primitives/card';

interface ReportCardProps {
  title: string;
  columns: any[];
  data: any;
  loading: boolean;
  handleExport: (data: any, title: string, format: 'print' | 'excel') => void;
  total?: { header: string; value: string };
  onRowClick?: (row: any, index: number) => void;
}

const ReportCard: React.FC<ReportCardProps> = ({
  title,
  columns,
  data,
  loading,
  handleExport,
  total,
  onRowClick,
}) => (
  <Card className="overflow-hidden">
    <div className="px-4 py-4 border-b border-gray-200 flex flex-col gap-3 sm:px-6 sm:flex-row sm:justify-between sm:items-center">
      <h3 className="text-lg font-medium text-gray-900">{title}</h3>
      <ReportActions
        reportData={data}
        title={title}
        handleExport={handleExport}
      />
    </div>

    <ReportTable
      columns={columns}
      data={data || []}
      loading={loading}
      emptyMessage={`No ${title.toLowerCase()} transactions found for the selected period.`}
      total={total}
      onRowClick={onRowClick}
    />
  </Card>
);

export default ReportCard;
