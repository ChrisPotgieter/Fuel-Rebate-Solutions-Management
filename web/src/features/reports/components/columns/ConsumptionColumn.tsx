import type { TableColumn } from '@/components/ui/data-table/DynamicTable';
import { formatNumber } from '@/features/reports/services/reportTransformationService';
import { renderBadge } from '@/components/ui/data-table/DynamicTableHelpers';

export const consumptionColumns = (
  onIrregularityClick?: (row: any) => void,
): TableColumn[] => [
  {
    key: 'driverName',
    header: 'Driver',
    render: (value: string) => value || 'N/A',
  },
  {
    key: 'vehicleRegistration',
    header: 'Vehicle',
    render: (value: string) => value || 'N/A',
  },
  {
    key: 'totalKm',
    header: 'KM Travelled',
    align: 'right',
    render: (value: number) => `${formatNumber(value)} km`,
  },
  {
    key: 'totalFuel',
    header: 'Fuel Dispensed',
    align: 'right',
    render: (value: number) => `${formatNumber(value)} L`,
  },
  {
    key: 'averageConsumption',
    header: 'Consumption (km/L)',
    align: 'right',
    render: (_value: number, row: any) => {
      const totalKm =
        typeof row?.totalKm === 'number' && Number.isFinite(row.totalKm)
          ? row.totalKm
          : 0;
      const totalFuel =
        typeof row?.totalFuel === 'number' && Number.isFinite(row.totalFuel)
          ? row.totalFuel
          : 0;

      if (totalKm <= 0 || totalFuel <= 0) return 'N/A';

      const kmPerLitre = totalKm / totalFuel;
      return `${kmPerLitre.toFixed(2)} km/L`;
    },
  },
  {
    key: 'efficiency',
    header: 'Irregularity',
    render: (value: string, row: any) => {
      const getIrregularityStatus = (
        efficiency: string,
        alerts: string[] = [],
      ) => {
        if (alerts.length > 0) {
          return { label: 'Irregular', type: 'error' as const };
        }
        switch (efficiency) {
          case 'excellent':
            return { label: 'Excellent', type: 'success' as const };
          case 'good':
            return { label: 'Good', type: 'info' as const };
          case 'average':
            return { label: 'Normal', type: 'warning' as const };
          case 'poor':
            return { label: 'Poor', type: 'error' as const };
          default:
            return { label: 'Unknown', type: 'neutral' as const };
        }
      };

      const alerts = row?.alerts ?? [];
      const status = getIrregularityStatus(value, alerts);
      const isClickable =
        alerts.length > 0 && typeof onIrregularityClick === 'function';

      return (
        <div
          className={isClickable ? 'cursor-pointer select-none' : undefined}
          onClick={(e) => {
            if (!isClickable) return;
            e.stopPropagation();
            onIrregularityClick(row);
          }}
          title={isClickable ? 'Click to view irregularity details' : undefined}
          role={isClickable ? 'button' : undefined}
          tabIndex={isClickable ? 0 : undefined}
          onKeyDown={(e) => {
            if (!isClickable) return;
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onIrregularityClick(row);
            }
          }}
        >
          {renderBadge(status.label, status.type)}
          {alerts.length > 0 && (
            <div className="mt-1">
              <span className="text-xs text-gray-500" title={alerts.join(', ')}>
                {alerts.length} alert{alerts.length > 1 ? 's' : ''}
              </span>
            </div>
          )}
        </div>
      );
    },
  },
];
