// Common formatting functions for table cells
export const formatCurrency = (amount: number) => {
  return new Intl.NumberFormat('en-ZA', {
    style: 'currency',
    currency: 'ZAR',
  }).format(amount);
};

export const formatNumber = (value: number, decimals: number = 0) => {
  return new Intl.NumberFormat('en-ZA', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(value);
};

export const formatDate = (date: { seconds?: number } | Date | string) => {
  if (date instanceof Date) {
    return date.toLocaleDateString('en-ZA');
  }
  if (typeof date === 'string') {
    return new Date(date).toLocaleDateString('en-ZA');
  }
  if (date && typeof date === 'object' && 'seconds' in date) {
    return new Date(date.seconds ? date.seconds * 1000 : 0).toLocaleDateString(
      'en-ZA',
    );
  }
  return '-';
};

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

// Common cell renderers
export const renderCurrency = (value: number) => (
  <span className="font-medium">{formatCurrency(value)}</span>
);

export const renderNumber = (value: number, suffix?: string) => (
  <span>
    {formatNumber(value)}
    {suffix || ''}
  </span>
);

export const renderDate = (date: any) => (
  <div className="font-medium">{formatDate(date)}</div>
);

export const renderDateTime = (date: any, time?: string) => (
  <div>
    <div className="font-medium">{formatDate(date)}</div>
    {time && <div className="text-xs text-gray-500">{time}</div>}
  </div>
);

export const renderBadge = (
  value: string,
  type: 'success' | 'warning' | 'error' | 'info' | 'neutral' = 'neutral',
) => {
  const colorClasses = {
    success: 'bg-green-100 text-green-800',
    warning: 'bg-yellow-100 text-yellow-800',
    error: 'bg-red-100 text-red-800',
    info: 'bg-blue-100 text-blue-800',
    neutral: 'bg-gray-100 text-gray-800',
  };

  return (
    <span
      className={`inline-flex px-2 py-1 text-xs font-semibold rounded-full ${colorClasses[type]}`}
    >
      {value}
    </span>
  );
};

export const renderTransactionType = (type: string) => {
  if (type === 'purchase') {
    return renderBadge('Purchase', 'success');
  }
  if (type === 'transfer') {
    return renderBadge('Stock Transfer', 'neutral');
  }
  return renderBadge('Dispense', 'info');
};

export const renderUserInfo = (
  name: string,
  email?: string,
  phone?: string,
) => (
  <div>
    <div className="font-medium">{name}</div>
    {email && <div className="text-xs text-gray-500">{email}</div>}
    {phone && <div className="text-xs text-gray-500">{phone}</div>}
  </div>
);

export const renderVehicleInfo = (registration: string, type?: string) => (
  <div>
    <div className="font-medium">{registration}</div>
    {type && <div className="text-xs text-gray-500">{type}</div>}
  </div>
);

export const renderUnitInfo = (name: string, type?: string) => (
  <div>
    <div className="font-medium">{name}</div>
    {type && <div className="text-xs text-gray-500 capitalize">{type}</div>}
  </div>
);

// Common column definitions
export const createDateColumn = (key: string, header: string = 'Date') => ({
  key,
  header,
  render: (value: any) => renderDate(value),
});

export const createDateTimeColumn = (
  dateKey: string,
  timeKey?: string,
  header: string = 'Date/Time',
) => ({
  key: dateKey,
  header,
  render: (value: any, row: any) =>
    renderDateTime(value, timeKey ? row[timeKey] : undefined),
});

export const createCurrencyColumn = (key: string, header: string) => ({
  key,
  header,
  align: 'right' as const,
  render: (value: number) => renderCurrency(value),
});

export const createNumberColumn = (
  key: string,
  header: string,
  suffix?: string,
  decimals: number = 0,
) => ({
  key,
  header,
  align: 'right' as const,
  render: (value: number) => formatNumber(value, decimals) + (suffix || ''),
});

export const createBadgeColumn = (
  key: string,
  header: string,
  getBadgeType?: (
    value: string,
    row: any,
  ) => 'success' | 'warning' | 'error' | 'info' | 'neutral',
) => ({
  key,
  header,
  render: (value: string, row: any) =>
    renderBadge(value, getBadgeType ? getBadgeType(value, row) : 'neutral'),
});

export const createTransactionTypeColumn = (key: string = 'type') => ({
  key,
  header: 'Type',
  render: (value: string) => renderTransactionType(value),
});

// Common action configurations
export const createViewAction = (
  onView: (row: any, index: number) => void,
) => ({
  type: 'view' as const,
  onClick: onView,
  title: 'View Details',
});

export const createEditAction = (
  onEdit: (row: any, index: number) => void,
  canEdit?: (row: any) => boolean,
) => ({
  type: 'edit' as const,
  onClick: onEdit,
  title: 'Edit',
  show: canEdit,
});

export const createDeleteAction = (
  onDelete: (row: any, index: number) => void,
  canDelete?: (row: any) => boolean,
) => ({
  type: 'delete' as const,
  onClick: onDelete,
  title: 'Delete',
  show: canDelete,
});

// Common export actions
export const createPrintAction = (onPrint: () => void) => ({
  type: 'print' as const,
  label: 'PRINT',
  onClick: onPrint,
});

export const createDownloadAction = (onDownload: () => void) => ({
  type: 'download' as const,
  label: 'DOWNLOAD',
  onClick: onDownload,
});
