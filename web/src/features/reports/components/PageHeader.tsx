import React from 'react';
import { Calendar } from 'lucide-react'; // or wherever your icon is from

export const formatDateTime = (date: { seconds?: number } | Date | string) => {
  if (date instanceof Date) {
    return date.toLocaleString('en-ZA');
  }
  if (typeof date === 'string') {
    return new Date(date).toLocaleString('en-ZA');
  }
  if (date && typeof date === 'object' && 'seconds' in date) {
    return new Date(date.seconds ? date.seconds * 1000 : 0).toLocaleString(
      'en-ZA',
    );
  }
  return '-';
};

interface PageHeaderProps {
  title: string;
  description: string;
  dateRange: { startDate: Date; endDate: Date };
}

const PageHeader: React.FC<PageHeaderProps> = ({
  title,
  description,
  dateRange,
}) => (
  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
    <div>
      <h1 className="text-2xl font-bold text-gray-900">{title}</h1>
      <p className="text-gray-600">{description}</p>
    </div>
    <div className="flex w-full items-start gap-2 text-sm text-gray-500 sm:w-auto sm:items-center">
      <Calendar size={16} />
      <span className="break-words">
        {formatDateTime(dateRange.startDate)} -{' '}
        {formatDateTime(dateRange.endDate)}
      </span>
    </div>
  </div>
);

export default PageHeader;
