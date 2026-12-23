import React from 'react';
import { FileText } from 'lucide-react';

import FormButton from '@/components/ui/forms/FormButton'; // Adjust import
import { DateRangePicker } from '@/components/ui/forms/DateRangePicker';
import { Card } from '@/components/ui/primitives/card';

interface ReportFiltersProps {
  dateRange: { startDate: Date; endDate: Date };
  setDateRange: (range: { startDate: Date; endDate: Date }) => void;
  onRefresh: () => void;
}

const ReportFilters: React.FC<ReportFiltersProps> = ({
  dateRange,
  setDateRange,
  onRefresh,
}) => (
  <Card className="p-4">
    <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:gap-5 flex-1">
        <div className="flex items-center gap-2">
          <FileText size={16} />
          <span className="font-medium">Report Filters:</span>
        </div>

        <div className="w-full lg:w-auto">
          <DateRangePicker
            startDate={dateRange.startDate}
            endDate={dateRange.endDate}
            onChange={(range) => {
              if (range.startDate && range.endDate) {
                setDateRange({
                  startDate: range.startDate,
                  endDate: range.endDate,
                });
              }
            }}
          />
        </div>
      </div>

      <FormButton
        label="Refresh Reports"
        onClick={onRefresh}
        className="bg-primary w-full lg:w-auto"
      />
    </div>
  </Card>
);

export default ReportFilters;
