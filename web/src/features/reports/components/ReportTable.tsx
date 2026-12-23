import React from 'react';

interface Column {
  key: string;
  header: string;
  alignRight?: boolean;
  render?: (value: any, row: any, index: number) => React.ReactNode;
}

interface ReportTableProps {
  columns: Column[];
  data: any[];
  loading: boolean;
  emptyMessage: string;
  total?: { header: string; value: string | number };
  onRowClick?: (row: any, index: number) => void;
}

const ReportTable: React.FC<ReportTableProps> = ({
  columns,
  data,
  loading,
  emptyMessage,
  total,
  onRowClick,
}) => (
  <div className="flex flex-col gap-4 lg:flex-row lg:gap-6">
    <div className="flex-1 overflow-x-auto pb-1">
      <table className="w-full min-w-[680px]">
        <thead className="bg-primary">
          <tr>
            {columns.map((col) => (
              <th
                key={col.key}
                className={`px-3 py-3 text-left text-[11px] sm:px-6 sm:py-4 sm:text-xs font-medium text-white uppercase tracking-wider ${
                  col.alignRight ? 'text-right' : ''
                }`}
              >
                {col.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="bg-white divide-y divide-gray-200">
          {Array.isArray(data) && data.length > 0 ? (
            data.map((row, index) => (
              <tr
                key={index}
                className={`hover:bg-gray-50 ${onRowClick ? 'cursor-pointer' : ''}`}
                onClick={() => onRowClick?.(row, index)}
              >
                {columns.map((col) => (
                  <td
                    key={col.key}
                    className={`px-3 py-3 whitespace-nowrap text-xs sm:px-6 sm:py-4 sm:text-sm text-gray-900 ${
                      col.alignRight ? 'text-right' : ''
                    }`}
                  >
                    {col.render
                      ? col.render(row[col.key], row, index)
                      : row[col.key]}
                  </td>
                ))}
              </tr>
            ))
          ) : (
            <tr>
              <td
                colSpan={columns.length}
                className="px-6 py-8 text-center text-gray-500"
              >
                {loading ? 'Loading...' : emptyMessage}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>

    {/* Optional Total Summary Widget */}
    {total && (
      <div className="w-full lg:w-56 lg:flex-shrink-0 px-3 pb-4 lg:p-6">
        <div className="bg-white border-2 border-gray-300">
          <div className="bg-gray-100 border-b border-gray-300 px-4 py-3">
            <div className="text-sm font-semibold text-gray-700 text-center">
              {total.header}
            </div>
          </div>
          <div className="px-4 py-6 text-center">
            <div className="text-2xl font-bold text-gray-900">
              {total.value}
            </div>
          </div>
        </div>
      </div>
    )}
  </div>
);

export default ReportTable;
