import React, { useState, useEffect } from 'react';
import FuelDashboard from '@/features/dashboard/components/FuelDashboard';
import { getDashboardData, type DashboardData } from '@/features/dashboard/services/dashboardService';
import { useAuthStore } from '@/stores/useAuthStore';
import { Card, CardContent } from '@/components/ui/primitives/card';

const DashboardPage: React.FC = () => {
  const { companyId, loading: authLoading } = useAuthStore();
  const [dashboardData, setDashboardData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [dateRange, setDateRange] = useState<{ startDate: Date; endDate: Date }>(() => {
    const endDate = new Date();
    const startDate = new Date();
    startDate.setMonth(startDate.getMonth() - 1); // Default to last month
    return { startDate, endDate };
  });

  const fetchDashboardData = async () => {
    if (!companyId) return;
    
    try {
      setLoading(true);
      setError(null);
      const data = await getDashboardData(companyId, dateRange);
      setDashboardData(data);
    } catch (err) {
      console.error('Error fetching dashboard data:', err);
      const errorMessage = err instanceof Error ? err.message : 'Unknown error occurred';
      if (errorMessage.includes('Limit value')) {
        setError('Too many transactions to display. Please select a shorter date range.');
      } else {
        setError(`Failed to load dashboard data: ${errorMessage}`);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleDateRangeChange = (newDateRange: { startDate: Date; endDate: Date }) => {
    setDateRange(newDateRange);
  };

  useEffect(() => {
    if (!authLoading && companyId) {
      fetchDashboardData();
    }
  }, [companyId, authLoading, dateRange]);

  // Show loading state while auth is loading or dashboard data is loading
  if (authLoading || loading) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <div className="p-6 text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary mx-auto mb-4"></div>
          <p className="text-gray-600">Loading dashboard data...</p>
        </div>
      </div>
    );
  }

  // Show error state
  if (error) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <Card className="w-full max-w-md">
          <CardContent className="flex flex-col items-center justify-center p-8">
            <div className="text-red-500 mb-4">
              <svg className="h-8 w-8" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            </div>
            <p className="text-gray-600 text-center mb-4">{error}</p>
            <button
              onClick={fetchDashboardData}
              className="px-4 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700 transition-colors"
            >
              Try Again
            </button>
          </CardContent>
        </Card>
      </div>
    );
  }

  // Show message if no company ID
  if (!companyId) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <Card className="w-full max-w-md">
          <CardContent className="flex flex-col items-center justify-center p-8">
            <p className="text-gray-600 text-center">
              No company selected. Please contact your administrator.
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <FuelDashboard 
      dashboardData={dashboardData}
      dateRange={dateRange}
      onDateRangeChange={handleDateRangeChange}
      onRefresh={fetchDashboardData}
    />
  );
};

export default DashboardPage;
