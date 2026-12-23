// src/components/features/Dashboard/FuelDashboard.tsx
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Line,
  PieChart,
  Pie,
  Cell,
  Legend,
  ResponsiveContainer,
} from 'recharts';
import { Card, CardContent } from '@/components/ui/primitives/card';
import GaugeChart from './GaugeChart';
import { useState, useEffect } from 'react';
import { DateRangePicker } from '@/components/ui/forms/DateRangePicker';
import type { DashboardData } from '@/features/dashboard/services/dashboardService';
import { RefreshCw } from 'lucide-react';
import { useAuthStore } from '@/stores/useAuthStore';
import TankOverviewPanel from './TankOverviewPanel';

// Professional FRSM color palette
const COLORS = [
  '#006fa9',
  '#64748b',
  '#94a3b8',
  '#cbd5e1',
  '#e2e8f0',
  '#f1f5f9',
];

const fuelDispatchedData = [
  { category: 'Category 1', value: 23, percentage: 60 },
  { category: 'Category 2', value: 18, percentage: 85 },
  { category: 'Category 3', value: 7, percentage: 95 },
  { category: 'Category 4', value: 3, percentage: 100 },
];

interface FuelDashboardProps {
  dashboardData: DashboardData | null;
  dateRange: { startDate: Date; endDate: Date };
  onDateRangeChange: (newDateRange: { startDate: Date; endDate: Date }) => void;
  onRefresh: () => void;
}

export default function FuelDashboard({
  dashboardData,
  dateRange,
  onDateRangeChange,
  onRefresh,
}: FuelDashboardProps) {
  const [startDate, setStartDate] = useState<Date | undefined>(
    dateRange.startDate,
  );
  const [endDate, setEndDate] = useState<Date | undefined>(dateRange.endDate);
  const { companyId, loading: authLoading } = useAuthStore();
  
  useEffect(() => {
    setStartDate(dateRange.startDate);
    setEndDate(dateRange.endDate);
  }, [dateRange]);

  const handleDateRangeChange = ({
    startDate,
    endDate,
  }: {
    startDate?: Date;
    endDate?: Date;
  }) => {
    if (startDate && endDate) {
      setStartDate(startDate);
      setEndDate(endDate);
      onDateRangeChange({ startDate, endDate });
    }
  };

  // Use real data if available, otherwise fall back to mock data
  const fuelDispatchedByUserData =
    dashboardData?.fuelDispatchedByUser?.map((item) => ({
      category: item.driverName,
      value: Math.round(item.totalFuel),
      percentage: Math.round(item.percentage),
    })) || fuelDispatchedData;

  const fuelPurchaseByTransferUnitData =
    dashboardData?.fuelPurchaseByTransferUnit?.map((item) => ({
      name: item.unitName,
      value: Math.round(item.totalFuel),
    })) || [];

  const fuelPurchaseByStorageUnitData =
    dashboardData?.fuelPurchaseByStorageUnit?.map((item) => ({
      name: item.unitName,
      value: Math.round(item.totalFuel),
    })) || [];

  const fuelUsageByVehicleData =
    dashboardData?.fuelUsageByVehicle?.map((item) => ({
      name: item.vehicleRegistration,
      value: Math.round(item.totalFuel),
    })) || [];

  // Separate data for each reason type
  const fuelUsageByAreaData =
    dashboardData?.fuelUsageByArea?.map((item) => ({
      name: item.area,
      value: Math.round(item.totalFuel),
      percentage: Math.round(item.percentage),
    })) || [];

  const fuelUsageByWorkTypeData =
    dashboardData?.fuelUsageByWorkType?.map((item) => ({
      name: item.workType,
      value: Math.round(item.totalFuel),
      percentage: Math.round(item.percentage),
    })) || [];

  const fuelUsageByProduceData =
    dashboardData?.fuelUsageByProduce?.map((item) => ({
      name: item.produce,
      value: Math.round(item.totalFuel),
      percentage: Math.round(item.percentage),
    })) || [];

  return (
    <>
      <div className="flex justify-between items-center mb-4">
        <DateRangePicker
          startDate={startDate}
          endDate={endDate}
          onChange={handleDateRangeChange}
        />
        <button
          onClick={onRefresh}
          className="flex items-center gap-2 px-4 py-2 bg-[#006fa9] text-white rounded-md hover:bg-[#005a8a] transition-colors"
        >
          <RefreshCw className="h-4 w-4" />
          Refresh
        </button>
      </div>

      {/* Key Metrics - All in one row */}
      {dashboardData?.metrics && (
        <div className="grid grid-cols-1 md:grid-cols-5 gap-4 mb-6">
          <Card>
            <CardContent className="p-4">
              <div className="text-xs text-gray-600">Total Fuel Purchased</div>
              <div className="text-xl font-bold text-[#006fa9]">
                {dashboardData.metrics.totalFuelPurchased.toLocaleString()} L
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <div className="text-xs text-gray-600">Total Fuel Dispensed</div>
              <div className="text-xl font-bold text-green-600">
                {dashboardData.metrics.totalFuelDispensed.toLocaleString()} L
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <div className="text-xs text-gray-600">Total Transactions</div>
              <div className="text-xl font-bold text-slate-600">
                {dashboardData.metrics.totalTransactions.toLocaleString()}
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <div className="text-xs text-gray-600">Top Driver</div>
              <div className="text-lg font-semibold text-[#006fa9]">
                {dashboardData.metrics.topDriver}
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <div className="text-xs text-gray-600">Most Active Vehicle</div>
              <div className="text-lg font-semibold text-slate-700">
                {dashboardData.metrics.mostActiveVehicle}
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      <TankOverviewPanel companyId={companyId!} />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 py-4 md:p-4">
        {/* Fuel dispatched */}
        <Card>
          <CardContent className="h-72 flex flex-col items-center">
            <h2 className="text-lg font-semibold mb-2">
              Fuel dispatched | Fuel amount per user
            </h2>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={fuelDispatchedByUserData}
                barSize={60}
                barCategoryGap="10%"
              >
                <XAxis dataKey="category" />
                <YAxis />
                <Tooltip />
                <Bar dataKey="value" fill="#006fa9" maxBarSize={80} />
                <Line
                  type="monotone"
                  dataKey="percentage"
                  stroke="#64748b"
                  strokeWidth={2}
                />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        {/* Fuel purchase by transfer units pie */}
        <Card>
          <CardContent className="h-72 flex flex-col items-center">
            <h2 className="text-lg font-semibold mb-2">
              Fuel Purchases by Transfer Units
            </h2>
            {fuelPurchaseByTransferUnitData.length === 0 ? (
              <div className="flex-1 flex items-center justify-center text-sm text-gray-500">
                No data
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={fuelPurchaseByTransferUnitData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    outerRadius={60}
                    label
                  >
                    {fuelPurchaseByTransferUnitData.map((entry, index) => (
                      <Cell
                        key={`cell-${index}-${entry.name}`}
                        fill={COLORS[index % COLORS.length]}
                      />
                    ))}
                  </Pie>
                  <Legend />
                  <Tooltip
                    formatter={(value: number) => `${value.toLocaleString()} L`}
                  />
                </PieChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        {/* Fuel purchase by storage units pie - only show if user has storage units */}
        <Card>
          <CardContent className="h-72 flex flex-col items-center">
            <h2 className="text-lg font-semibold mb-2">
              Fuel Purchases by Storage Units
            </h2>
            {fuelPurchaseByStorageUnitData.length === 0 ? (
              <div className="flex-1 flex items-center justify-center text-sm text-gray-500">
                No data
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={fuelPurchaseByStorageUnitData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    outerRadius={60}
                    label
                  >
                    {fuelPurchaseByStorageUnitData.map((entry, index) => (
                      <Cell
                        key={`cell-${index}-${entry.name}`}
                        fill={COLORS[index % COLORS.length]}
                      />
                    ))}
                  </Pie>
                  <Legend />
                  <Tooltip
                    formatter={(value: number) => `${value.toLocaleString()} L`}
                  />
                </PieChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        {/* Fuel usage per vehicle donut */}
        <Card>
          <CardContent className="h-72 flex flex-col items-center">
            <h2 className="text-lg font-semibold mb-2">
              Fuel usage per vehicle | Average Consumption
            </h2>
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={fuelUsageByVehicleData}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={40}
                  outerRadius={60}
                >
                  {fuelUsageByVehicleData.map((entry, index) => (
                    <Cell
                      key={`cell-${index}-${entry.name}`}
                      fill={COLORS[index % COLORS.length]}
                    />
                  ))}
                </Pie>
                <Legend />
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        {/* Fuel usage by Area */}
        <Card>
          <CardContent className="h-96 flex flex-col items-center">
            <h2 className="text-lg font-semibold mb-2">
              Fuel Consumption by Area
            </h2>
            <p className="text-xs text-gray-500 mb-2">
              Top 10 areas by fuel usage (Litres)
            </p>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={fuelUsageByAreaData}
                margin={{ top: 5, right: 20, left: 0, bottom: 60 }}
                barSize={60}
                barCategoryGap="10%"
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                <XAxis
                  dataKey="name"
                  angle={-45}
                  textAnchor="end"
                  height={80}
                  tick={{ fontSize: 11 }}
                />
                <YAxis
                  label={{
                    value: 'Fuel (Litres)',
                    angle: -90,
                    position: 'insideLeft',
                  }}
                  tick={{ fontSize: 11 }}
                />
                <Tooltip
                  formatter={(value: number) => `${value.toLocaleString()} L`}
                  labelStyle={{ fontWeight: 'bold' }}
                  contentStyle={{
                    backgroundColor: 'rgba(255, 255, 255, 0.95)',
                    border: '1px solid #ccc',
                  }}
                />
                <Bar
                  dataKey="value"
                  fill="#006fa9"
                  radius={[4, 4, 0, 0]}
                  maxBarSize={80}
                />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        {/* Fuel usage by Work Type */}
        <Card>
          <CardContent className="h-96 flex flex-col items-center">
            <h2 className="text-lg font-semibold mb-2">
              Fuel Consumption by Work Type
            </h2>
            <p className="text-xs text-gray-500 mb-2">
              Top 10 work activities by fuel usage (Litres)
            </p>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={fuelUsageByWorkTypeData}
                margin={{ top: 5, right: 20, left: 0, bottom: 60 }}
                barSize={60}
                barCategoryGap="10%"
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                <XAxis
                  dataKey="name"
                  angle={-45}
                  textAnchor="end"
                  height={80}
                  tick={{ fontSize: 11 }}
                />
                <YAxis
                  label={{
                    value: 'Fuel (Litres)',
                    angle: -90,
                    position: 'insideLeft',
                  }}
                  tick={{ fontSize: 11 }}
                />
                <Tooltip
                  formatter={(value: number) => `${value.toLocaleString()} L`}
                  labelStyle={{ fontWeight: 'bold' }}
                  contentStyle={{
                    backgroundColor: 'rgba(255, 255, 255, 0.95)',
                    border: '1px solid #ccc',
                  }}
                />
                <Bar
                  dataKey="value"
                  fill="#64748b"
                  radius={[4, 4, 0, 0]}
                  maxBarSize={80}
                />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        {/* Fuel usage by Produce Type */}
        <Card>
          <CardContent className="h-96 flex flex-col items-center">
            <h2 className="text-lg font-semibold mb-2">
              Fuel Consumption by Produce Type
            </h2>
            <p className="text-xs text-gray-500 mb-2">
              Top 10 produce types by fuel usage (Litres)
            </p>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={fuelUsageByProduceData}
                margin={{ top: 5, right: 20, left: 0, bottom: 60 }}
                barSize={60}
                barCategoryGap="10%"
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                <XAxis
                  dataKey="name"
                  angle={-45}
                  textAnchor="end"
                  height={80}
                  tick={{ fontSize: 11 }}
                />
                <YAxis
                  label={{
                    value: 'Fuel (Litres)',
                    angle: -90,
                    position: 'insideLeft',
                  }}
                  tick={{ fontSize: 11 }}
                />
                <Tooltip
                  formatter={(value: number) => `${value.toLocaleString()} L`}
                  labelStyle={{ fontWeight: 'bold' }}
                  contentStyle={{
                    backgroundColor: 'rgba(255, 255, 255, 0.95)',
                    border: '1px solid #ccc',
                  }}
                />
                <Bar
                  dataKey="value"
                  fill="#94a3b8"
                  radius={[4, 4, 0, 0]}
                  maxBarSize={80}
                />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
        {/* Fuel Gauge Chart */}
        <Card>
          <CardContent className="h-72 flex flex-col items-center justify-center">
            <h2 className="text-lg font-semibold mb-2">Tank Information</h2>
            <ResponsiveContainer width="100%" height="100%">
              <div className="flex flex-col justify-evenly items-center">
                <GaugeChart
                  percentage={dashboardData?.tankInformation?.percentage}
                />
                <div className="space-y-1 text-sm">
                  <div className="text-gray-600">
                    Tank Size:{' '}
                    <span className="font-semibold text-black">
                      {dashboardData?.tankInformation?.tankSize?.toLocaleString() ||
                        '0'}{' '}
                      L
                    </span>
                  </div>
                  <div className="text-gray-600">
                    Fuel Level:{' '}
                    <span className="font-semibold text-black">
                      {dashboardData?.tankInformation?.currentLevel?.toLocaleString() ||
                        '0'}{' '}
                      L (
                      {Math.round(
                        dashboardData?.tankInformation?.percentage || 0,
                      )}
                      %)
                    </span>
                  </div>
                  {dashboardData?.tankInformation?.lastUpdated && (
                    <div className="text-gray-500 text-xs">
                      Last updated:{' '}
                      {new Date(
                        dashboardData.tankInformation.lastUpdated,
                      ).toLocaleString()}
                    </div>
                  )}
                </div>
              </div>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
