import type { Transaction } from '@/types/transactions';
import type { TableColumn } from '@/components/ui/data-table/DynamicTable';
import React from 'react';
import ExcelJS from 'exceljs';
import { saveAs } from 'file-saver';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

// Report data transformation and export services

export interface ExportOptions {
  format: 'csv' | 'excel' | 'pdf';
  includeHeaders: boolean;
  dateFormat?: 'ISO' | 'local' | 'short';
  numberFormat?: 'decimal' | 'currency';
  companyInfo?: {
    name: string;
    address?: string;
    logo?: string;
  };
}

export interface ReportMetadata {
  title: string;
  dateRange: { startDate: Date; endDate: Date };
  generatedAt: Date;
  generatedBy: string;
  reportType: string;
  filters?: Record<string, any>;
}

export interface ReportSection {
  title: string;
  columns: TableColumn<any>[];
  data: any[];
  total?: {
    header: string;
    value: string | number;
  };
}

// Storage Unit Report transformation
export const transformStorageUnitReportData = (
  data: {
    transactions: Transaction[];
    summary: {
      openingBalance: number;
      totalPurchases: number;
      totalDispenses: number;
      closingBalance: number;
      totalAmount: number;
    };
  },
  metadata: ReportMetadata,
) => {
  const transformedTransactions = data.transactions.map((t) => ({
    Date: formatDate(new Date(t.date.seconds * 1000)),
    Time: t.time || '',
    Type: t.type === 'purchase' ? 'Purchase' : 'Dispatch',
    'Invoice/Order No': t.invoiceNo || t.orderNumber || '',
    'Vehicle Registration': t.vehicleRegistration || '',
    'Driver Name': t.driverName || '',
    'Quantity (L)': formatNumber(t.quantity),
    'Price (R/L)': formatCurrency(t.price),
    'Amount (R)': formatCurrency(t.amount),
    'Opening Balance (L)': formatNumber(t.openingBalance),
    'Closing Balance (L)': formatNumber(t.closingBalance),
    'KM Reading': t.kmHrReading || '',
    Purpose: t.purpose || '',
    Area: t.reasonArea || '',
    'Work Description': t.reasonDescription || '',
    Produce: t.reasonProduce || '',
  }));

  const summaryData = {
    'Opening Balance (L)': formatNumber(data.summary.openingBalance),
    'Total Purchases (L)': formatNumber(data.summary.totalPurchases),
    'Total Dispenses (L)': formatNumber(data.summary.totalDispenses),
    'Closing Balance (L)': formatNumber(data.summary.closingBalance),
    'Total Amount (R)': formatCurrency(data.summary.totalAmount),
  };

  return {
    metadata,
    transactions: transformedTransactions,
    summary: summaryData,
  };
};

// Transfer Unit Report transformation
export const transformTransferUnitReportData = (
  data: {
    transactions: Transaction[];
    consumptionAnalysis: Array<{
      vehicleId: string;
      vehicleRegistration: string;
      averageConsumption: number;
      irregularTransactions: Transaction[];
    }>;
    summary: {
      openingBalance: number;
      totalDispenses: number;
      closingBalance: number;
      totalAmount: number;
    };
  },
  metadata: ReportMetadata,
) => {
  const transformedTransactions = data.transactions.map((t) => ({
    Date: formatDate(new Date(t.date.seconds * 1000)),
    Time: t.time || '',
    'Vehicle Registration': t.vehicleRegistration || '',
    'Driver Name': t.driverName || '',
    'Quantity (L)': formatNumber(t.quantity),
    'Price (R/L)': formatCurrency(t.price),
    'Amount (R)': formatCurrency(t.amount),
    'KM Reading': t.kmHrReading || '',
    'Opening Balance (L)': formatNumber(t.openingBalance),
    'Closing Balance (L)': formatNumber(t.closingBalance),
    Purpose: t.purpose || '',
    Area: t.reasonArea || '',
    'Work Description': t.reasonDescription || '',
    Produce: t.reasonProduce || '',
  }));

  const consumptionAnalysis = data.consumptionAnalysis.map((analysis) => ({
    'Vehicle Registration': analysis.vehicleRegistration,
    'Average Consumption (L)': formatNumber(analysis.averageConsumption),
    'Irregular Transactions': analysis.irregularTransactions.length,
    'Alert Level':
      analysis.irregularTransactions.length > 3
        ? 'High'
        : analysis.irregularTransactions.length > 1
          ? 'Medium'
          : 'Low',
  }));

  const summaryData = {
    'Opening Balance (L)': formatNumber(data.summary.openingBalance),
    'Total Dispenses (L)': formatNumber(data.summary.totalDispenses),
    'Closing Balance (L)': formatNumber(data.summary.closingBalance),
    'Total Amount (R)': formatCurrency(data.summary.totalAmount),
  };

  return {
    metadata,
    transactions: transformedTransactions,
    consumptionAnalysis,
    summary: summaryData,
  };
};

// Driver Usage Report transformation
export const transformDriverUsageReportData = (
  data: Array<{
    driverId: string;
    driverName: string;
    totalFuel: number;
    totalCost: number;
    transactionCount: number;
    averageFuelPerTransaction: number;
  }>,
  metadata: ReportMetadata,
) => {
  const transformedData = data.map((driver) => ({
    'Driver Name': driver.driverName,
    'Total Fuel (L)': formatNumber(driver.totalFuel),
    'Total Cost (R)': formatCurrency(driver.totalCost),
    'Transaction Count': driver.transactionCount,
    'Average Fuel per Transaction (L)': formatNumber(
      driver.averageFuelPerTransaction,
    ),
    'Cost per Litre (R/L)': formatCurrency(driver.totalCost / driver.totalFuel),
  }));

  const totals = data.reduce(
    (acc, driver) => ({
      totalFuel: acc.totalFuel + driver.totalFuel,
      totalCost: acc.totalCost + driver.totalCost,
      totalTransactions: acc.totalTransactions + driver.transactionCount,
    }),
    { totalFuel: 0, totalCost: 0, totalTransactions: 0 },
  );

  const summaryData = {
    'Total Drivers': data.length,
    'Total Fuel Dispensed (L)': formatNumber(totals.totalFuel),
    'Total Cost (R)': formatCurrency(totals.totalCost),
    'Total Transactions': totals.totalTransactions,
    'Average Cost per Driver (R)': formatCurrency(
      totals.totalCost / data.length,
    ),
  };

  return {
    metadata,
    drivers: transformedData,
    summary: summaryData,
  };
};

// Vehicle Consumption Report transformation
export const transformVehicleConsumptionReportData = (
  data: Array<{
    vehicleId: string;
    vehicleRegistration: string;
    totalFuel: number;
    totalKm: number;
    efficiency: number;
    transactionCount: number;
    costPerKm: number;
  }>,
  metadata: ReportMetadata,
) => {
  const transformedData = data.map((vehicle) => ({
    'Vehicle Registration': vehicle.vehicleRegistration,
    'Total Fuel (L)': formatNumber(vehicle.totalFuel),
    'Total KM': formatNumber(vehicle.totalKm),
    'Efficiency (km/L)': formatNumber(
      vehicle.totalFuel > 0 ? vehicle.totalKm / vehicle.totalFuel : 0,
    ),
    'Transaction Count': vehicle.transactionCount,
    'Cost per KM (R/km)': formatCurrency(vehicle.costPerKm),
    'Efficiency Rating': getEfficiencyRating(vehicle.efficiency),
  }));

  const totalFleetFuel = data.reduce((sum, v) => sum + v.totalFuel, 0);
  const totalFleetKm = data.reduce((sum, v) => sum + v.totalKm, 0);

  const summaryData = {
    'Total Vehicles': data.length,
    'Total Fuel Consumed (L)': formatNumber(
      data.reduce((sum, v) => sum + v.totalFuel, 0),
    ),
    'Total Distance (KM)': formatNumber(
      data.reduce((sum, v) => sum + v.totalKm, 0),
    ),
    'Fleet Average Efficiency (km/L)': formatNumber(
      totalFleetFuel > 0 ? totalFleetKm / totalFleetFuel : 0,
    ),
    'Most Efficient Vehicle':
      data.length > 0
        ? data.reduce((best, current) =>
            current.efficiency < best.efficiency ? current : best,
          ).vehicleRegistration
        : 'N/A',
  };

  return {
    metadata,
    vehicles: transformedData,
    summary: summaryData,
  };
};

// Purchase Summary Report transformation
export const transformPurchaseSummaryReportData = (
  data: Array<{
    unitId: string;
    unitName: string;
    unitType: string;
    totalPurchases: number;
    totalQuantity: number;
    totalAmount: number;
    averagePrice: number;
    transactionCount: number;
  }>,
  metadata: ReportMetadata,
) => {
  const transformedData = data.map((unit) => ({
    'Unit Name': unit.unitName,
    'Unit Type': unit.unitType === 'storage' ? 'Storage Unit' : 'Transfer Unit',
    'Total Purchases (L)': formatNumber(unit.totalPurchases),
    'Total Amount (R)': formatCurrency(unit.totalAmount),
    'Average Price (R/L)': formatCurrency(unit.averagePrice),
    'Transaction Count': unit.transactionCount,
    'Average Purchase Size (L)': formatNumber(
      unit.totalPurchases / unit.transactionCount,
    ),
  }));

  const totals = data.reduce(
    (acc, unit) => ({
      totalQuantity: acc.totalQuantity + unit.totalQuantity,
      totalAmount: acc.totalAmount + unit.totalAmount,
      totalTransactions: acc.totalTransactions + unit.transactionCount,
    }),
    { totalQuantity: 0, totalAmount: 0, totalTransactions: 0 },
  );

  const summaryData = {
    'Total Units': data.length,
    'Total Fuel Purchased (L)': formatNumber(totals.totalQuantity),
    'Total Amount (R)': formatCurrency(totals.totalAmount),
    'Average Price (R/L)': formatCurrency(
      totals.totalAmount / totals.totalQuantity,
    ),
    'Total Transactions': totals.totalTransactions,
  };

  return {
    metadata,
    units: transformedData,
    summary: summaryData,
  };
};

// Dispense Summary Report transformation
export const transformDispenseSummaryReportData = (
  data: Array<{
    vehicleId: string;
    vehicleRegistration: string;
    totalDispenses: number;
    totalAmount: number;
    averagePrice: number;
    transactionCount: number;
    primaryDriver: string;
  }>,
  metadata: ReportMetadata,
) => {
  const transformedData = data.map((vehicle) => ({
    'Vehicle Registration': vehicle.vehicleRegistration,
    'Primary Driver': vehicle.primaryDriver,
    'Total Dispenses (L)': formatNumber(vehicle.totalDispenses),
    'Total Amount (R)': formatCurrency(vehicle.totalAmount),
    'Average Price (R/L)': formatCurrency(vehicle.averagePrice),
    'Transaction Count': vehicle.transactionCount,
    'Average Dispense Size (L)': formatNumber(
      vehicle.totalDispenses / vehicle.transactionCount,
    ),
  }));

  const totals = data.reduce(
    (acc, vehicle) => ({
      totalDispenses: acc.totalDispenses + vehicle.totalDispenses,
      totalAmount: acc.totalAmount + vehicle.totalAmount,
      totalTransactions: acc.totalTransactions + vehicle.transactionCount,
    }),
    { totalDispenses: 0, totalAmount: 0, totalTransactions: 0 },
  );

  const summaryData = {
    'Total Vehicles': data.length,
    'Total Fuel Dispensed (L)': formatNumber(totals.totalDispenses),
    'Total Amount (R)': formatCurrency(totals.totalAmount),
    'Average Price (R/L)': formatCurrency(
      totals.totalAmount / totals.totalDispenses,
    ),
    'Total Transactions': totals.totalTransactions,
  };

  return {
    metadata,
    vehicles: transformedData,
    summary: summaryData,
  };
};

// Reason-based Report transformation
export const transformReasonBasedReportData = (
  data: Array<{
    reason: string;
    totalFuel: number;
    totalAmount: number;
    transactionCount: number;
    averageFuelPerTransaction: number;
  }>,
  metadata: ReportMetadata,
  reasonType: 'area' | 'workDescription' | 'produce',
) => {
  const reasonLabel =
    reasonType === 'area'
      ? 'Area'
      : reasonType === 'workDescription'
        ? 'Work Description'
        : 'Produce Type';

  const transformedData = data.map((item) => ({
    [reasonLabel]: item.reason,
    'Total Fuel (L)': formatNumber(item.totalFuel),
    'Total Amount (R)': formatCurrency(item.totalAmount),
    'Transaction Count': item.transactionCount,
    'Average Fuel per Transaction (L)': formatNumber(
      item.averageFuelPerTransaction,
    ),
    'Percentage of Total': '', // Will be calculated after sorting
  }));

  // Calculate percentages
  const totalFuel = data.reduce((sum, item) => sum + item.totalFuel, 0);
  transformedData.forEach((item) => {
    const fuelAmount = parseFloat(item['Total Fuel (L)'].replace(/,/g, ''));
    item['Percentage of Total'] =
      `${((fuelAmount / totalFuel) * 100).toFixed(1)}%`;
  });

  const summaryData = {
    [`Total ${reasonLabel}s`]: data.length,
    'Total Fuel (L)': formatNumber(totalFuel),
    'Total Amount (R)': formatCurrency(
      data.reduce((sum, item) => sum + item.totalAmount, 0),
    ),
    'Total Transactions': data.reduce(
      (sum, item) => sum + item.transactionCount,
      0,
    ),
    [`Top ${reasonLabel}`]:
      data.length > 0
        ? data.reduce((top, current) =>
            current.totalFuel > top.totalFuel ? current : top,
          ).reason
        : 'N/A',
  };

  return {
    metadata,
    data: transformedData,
    summary: summaryData,
  };
};

// SARS Report transformation
export const transformSARSReportData = (
  data: {
    unitDetails: {
      unitId: string;
      unitName: string;
      unitType: string;
    };
    summary: {
      openingBalance: number;
      totalPurchases: number;
      totalDispenses: number;
      closingBalance: number;
    };
    estimatedRebate: number;
    transactions: Transaction[];
  },
  metadata: ReportMetadata,
) => {
  const transformedTransactions = data.transactions.map((t) => ({
    Date: formatDate(new Date(t.date.seconds * 1000)),
    Type: t.type === 'purchase' ? 'Purchase' : 'Dispatch',
    'Reference No': t.invoiceNo || t.orderNumber || '',
    'Quantity (L)': formatNumber(t.quantity),
    'Price (R/L)': formatCurrency(t.price),
    'Amount (R)': formatCurrency(t.amount),
    'Balance (L)': formatNumber(t.closingBalance),
  }));

  const sarsData = {
    'Unit Name': data.unitDetails.unitName,
    'Unit Type':
      data.unitDetails.unitType === 'storage'
        ? 'Storage Unit'
        : 'Transfer Unit',
    'Opening Balance (L)': formatNumber(data.summary.openingBalance),
    'Total Purchases (L)': formatNumber(data.summary.totalPurchases),
    'Total Dispenses (L)': formatNumber(data.summary.totalDispenses),
    'Closing Balance (L)': formatNumber(data.summary.closingBalance),
    'Estimated Rebate (R)': formatCurrency(data.estimatedRebate),
    'Rebate Calculation': `${formatNumber(data.summary.totalDispenses)} L × 80% × R3.66`,
  };

  return {
    metadata,
    unitDetails: sarsData,
    transactions: transformedTransactions,
  };
};

// Consumption Irregularities Report transformation
export const transformConsumptionIrregularitiesData = (
  data: {
    vehicleAnomalies: Array<{
      vehicleId: string;
      vehicleRegistration: string;
      anomalies: Array<{
        type: string;
        severity: string;
        description: string;
        transactionId: string;
        date: Date;
        value: number;
        threshold: number;
      }>;
    }>;
    driverAnomalies: Array<{
      driverId: string;
      driverName: string;
      anomalies: Array<{
        type: string;
        severity: string;
        description: string;
        transactionIds: string[];
        value: number;
      }>;
    }>;
    systemAnomalies: Array<{
      type: string;
      severity: string;
      description: string;
      affectedTransactions: string[];
      count: number;
    }>;
  },
  metadata: ReportMetadata,
) => {
  const vehicleAnomalies = data.vehicleAnomalies.flatMap((vehicle) =>
    vehicle.anomalies.map((anomaly) => ({
      'Vehicle Registration': vehicle.vehicleRegistration,
      'Anomaly Type': formatAnomalyType(anomaly.type),
      Severity: anomaly.severity.toUpperCase(),
      Description: anomaly.description,
      Date: formatDate(anomaly.date),
      'Transaction ID': anomaly.transactionId,
    })),
  );

  const driverAnomalies = data.driverAnomalies.flatMap((driver) =>
    driver.anomalies.map((anomaly) => ({
      'Driver Name': driver.driverName,
      'Anomaly Type': formatAnomalyType(anomaly.type),
      Severity: anomaly.severity.toUpperCase(),
      Description: anomaly.description,
      'Affected Transactions': anomaly.transactionIds.length,
    })),
  );

  const systemAnomalies = data.systemAnomalies.map((anomaly) => ({
    'Anomaly Type': formatAnomalyType(anomaly.type),
    Severity: anomaly.severity.toUpperCase(),
    Description: anomaly.description,
    'Affected Transactions': anomaly.count,
  }));

  const summaryData = {
    'Vehicle Anomalies': vehicleAnomalies.length,
    'Driver Anomalies': driverAnomalies.length,
    'System Anomalies': systemAnomalies.length,
    'High Severity Issues': [
      ...vehicleAnomalies,
      ...driverAnomalies,
      ...systemAnomalies,
    ].filter((item) => item.Severity === 'HIGH').length,
  };

  return {
    metadata,
    vehicleAnomalies,
    driverAnomalies,
    systemAnomalies,
    summary: summaryData,
  };
};

// Utility functions for formatting
export const formatDate = (
  date: Date | undefined | null,
  format: 'ISO' | 'local' | 'short' = 'local',
): string => {
  if (!date || isNaN(new Date(date).getTime())) {
    return 'Invalid date';
  }

  switch (format) {
    case 'ISO':
      return date.toISOString().split('T')[0];
    case 'short':
      return date.toLocaleDateString('en-ZA', {
        year: '2-digit',
        month: '2-digit',
        day: '2-digit',
      });
    default:
      return date.toLocaleDateString('en-ZA', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      });
  }
};

export const formatNumber = (value?: number, decimals: number = 2): string => {
  if (typeof value !== 'number' || isNaN(value)) {
    return '-';
  }

  return value.toLocaleString('en-ZA', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
};

export const formatCurrency = (value: number): string => {
  return `R${value.toLocaleString('en-ZA', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
};

const normalizeAreaUnitLabel = (raw: unknown): string => {
  if (typeof raw !== 'string') return '';
  const unit = raw.trim();
  if (!unit) return '';
  const lowered = unit.toLowerCase();
  if (lowered === 'l/ha' || lowered === 'ha') return 'Ha';
  if (lowered === 'l/hr' || lowered === 'hr') return 'Hr';
  if (lowered === 'l/km' || lowered === 'km') return 'Km';
  return unit;
};

const getEfficiencyRating = (efficiency: number): string => {
  if (efficiency <= 8) return 'Excellent';
  if (efficiency <= 12) return 'Good';
  if (efficiency <= 16) return 'Average';
  if (efficiency <= 20) return 'Poor';
  return 'Very Poor';
};

const formatAnomalyType = (type: string): string => {
  return type
    .split('_')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
};

// CSV export function
export const exportToCSV = (data: any[], filename: string): void => {
  if (data.length === 0) return;

  const headers = Object.keys(data[0]);
  const csvContent = [
    headers.join(','),
    ...data.map((row) =>
      headers
        .map((header) => {
          const value = row[header]?.toString() || '';
          // Escape commas and quotes in CSV
          return value.includes(',') || value.includes('"')
            ? `"${value.replace(/"/g, '""')}"`
            : value;
        })
        .join(','),
    ),
  ].join('\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const link = document.createElement('a');
  const url = URL.createObjectURL(blob);
  link.setAttribute('href', url);
  link.setAttribute('download', `${filename}.csv`);
  link.style.visibility = 'hidden';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
};

// Print function
export const printReport = (html: string, title: string) => {
  const printWindow = window.open('', '_blank');
  if (!printWindow) return;

  printWindow.document.open();
  printWindow.document.write(html);
  printWindow.document.close();
  printWindow.document.title = title;
  printWindow.focus();
  printWindow.print();
};

const sanitizeSheetName = (name: string) =>
  name
    .replace(/[*?:\\/[\]]/g, '') // remove invalid chars
    .trim()
    .slice(0, 31) || 'Sheet';

const sanitizeTableName = (name: string) => {
  const cleaned = name.replace(/[^A-Za-z0-9_]/g, '_');
  const prefixed = /^[A-Za-z_]/.test(cleaned) ? cleaned : `_${cleaned}`;
  const noCellRef = /^[A-Za-z]{1,3}\d+$/.test(prefixed)
    ? `_${prefixed}`
    : prefixed;
  return noCellRef.slice(0, 255) || '_Table';
};

const normalizePngDataUri = (base64: string) =>
  base64.startsWith('data:image/') ? base64 : `data:image/png;base64,${base64}`;

const getUniqueTableName = (baseName: string, used: Set<string>) => {
  const base = sanitizeTableName(baseName);
  let name = base;
  let i = 2;
  while (used.has(name)) {
    name = sanitizeTableName(`${base}_${i}`);
    i++;
  }
  used.add(name);
  return name;
};

//Export Function
export const exportFullReportsToExcel = async ({
  reports,
  filename,
  logoBase64,
  dateRange,
  companyName,
}: {
  reports: { name: string; data: any[]; columns: any[] }[];
  filename: string;
  logoBase64: string;
  dateRange?: {
    startDate: Date;
    endDate: Date;
  };
  companyName?: string;
}) => {
  if (!reports || reports.length === 0) return;

  // Clean filename (remove everything after underscore)
  const cleanFilename = filename.split('_')[0].trim();

  const workbook = new ExcelJS.Workbook();
  const usedTableNames = new Set<string>();
  const normalizedLogoBase64 = normalizePngDataUri(logoBase64);

  const formatDateShort = (date: Date) =>
    new Intl.DateTimeFormat('en-ZA', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    }).format(date);

  const normalizeAreaUnitLabel = (raw: unknown): string => {
    if (typeof raw !== 'string') return '';
    const unit = raw.trim();
    if (!unit) return '';
    const lowered = unit.toLowerCase();
    if (lowered === 'l/ha' || lowered === 'ha') return 'Ha';
    if (lowered === 'l/hr' || lowered === 'hr') return 'Hr';
    if (lowered === 'l/km' || lowered === 'km') return 'Km';
    return unit;
  };

  for (const { name, data, columns } of reports) {
    if (!data || data.length === 0) continue;

    const rawName = name.split('_')[0];
    const sheetName = sanitizeSheetName(rawName);

    const isSarsSheet = /sars/i.test(rawName);

    if (isSarsSheet && dateRange) {
      const unitType: 'storage' | 'transfer' = /transfer/i.test(rawName)
        ? 'transfer'
        : 'storage';

      const ws = workbook.addWorksheet(sheetName, {
        pageSetup: {
          orientation: 'landscape',
          fitToPage: true,
          fitToWidth: 1,
        },
        views: [{ showGridLines: false }],
      });

      const blackBorder: Partial<ExcelJS.Borders> = {
        top: { style: 'thin', color: { argb: 'FF000000' } },
        bottom: { style: 'thin', color: { argb: 'FF000000' } },
        left: { style: 'thin', color: { argb: 'FF000000' } },
        right: { style: 'thin', color: { argb: 'FF000000' } },
      };

      const headerBorder: Partial<ExcelJS.Borders> = {
        top: { style: 'medium', color: { argb: 'FFF5F5F5' } },
        bottom: { style: 'medium', color: { argb: 'FFF5F5F5' } },
        left: { style: 'medium', color: { argb: 'FFF5F5F5' } },
        right: { style: 'medium', color: { argb: 'FFF5F5F5' } },
      };

      ws.getColumn(1).width = 3;
      const startCol = 2;

      const logoId = workbook.addImage({
        base64: normalizedLogoBase64,
        extension: 'png',
      });

      ws.addImage(logoId, {
        tl: { col: startCol - 1, row: 0 },
        ext: { width: 220, height: 110 },
      });

      ws.mergeCells(1, startCol + 2, 1, startCol + 14);
      ws.getCell(1, startCol + 2).value =
        `SARS Fuel Usage Report – ${sheetName}`;
      ws.getCell(1, startCol + 2).font = { bold: true, size: 18 };
      ws.getCell(1, startCol + 2).alignment = {
        horizontal: 'center',
        vertical: 'middle',
      };

      const detailsStartRow = 7;
      const detailLabelCol = startCol;
      const detailValueStartCol = startCol + 2;
      const detailValueEndCol = startCol + 7;

      const farmValue = companyName || '';
      const unitLabel =
        unitType === 'transfer' ? 'Transfer Unit' : 'Storage Unit';
      const periodValue = `${formatDateShort(dateRange.startDate)} - ${formatDateShort(dateRange.endDate)}`;

      ws.getCell(detailsStartRow, detailLabelCol).value = 'Farm';
      ws.getCell(detailsStartRow, detailLabelCol).font = {
        bold: true,
        size: 11,
      };
      ws.mergeCells(
        detailsStartRow,
        detailValueStartCol,
        detailsStartRow,
        detailValueEndCol,
      );
      ws.getCell(detailsStartRow, detailValueStartCol).value = farmValue;
      ws.getCell(detailsStartRow, detailValueStartCol).font = { size: 11 };

      ws.getCell(detailsStartRow + 1, detailLabelCol).value = unitLabel;
      ws.getCell(detailsStartRow + 1, detailLabelCol).font = {
        bold: true,
        size: 11,
      };
      ws.mergeCells(
        detailsStartRow + 1,
        detailValueStartCol,
        detailsStartRow + 1,
        detailValueEndCol,
      );
      ws.getCell(detailsStartRow + 1, detailValueStartCol).value =
        (data as any[])?.[0]?.unitName || sheetName;
      ws.getCell(detailsStartRow + 1, detailValueStartCol).font = { size: 11 };

      ws.getCell(detailsStartRow + 2, detailLabelCol).value = 'Period';
      ws.getCell(detailsStartRow + 2, detailLabelCol).font = {
        bold: true,
        size: 11,
      };
      ws.mergeCells(
        detailsStartRow + 2,
        detailValueStartCol,
        detailsStartRow + 2,
        detailValueEndCol,
      );
      ws.getCell(detailsStartRow + 2, detailValueStartCol).value = periodValue;
      ws.getCell(detailsStartRow + 2, detailValueStartCol).font = { size: 11 };

      const openingBalanceValueRaw = (data as any[])?.[0]?.openingBalance;
      const openingBalanceValue =
        typeof openingBalanceValueRaw === 'number' &&
        Number.isFinite(openingBalanceValueRaw)
          ? openingBalanceValueRaw
          : 0;

      const fuelPriceValueRaw = (data as any[])?.[0]?.fuelPrice;
      const fuelPriceValue =
        typeof fuelPriceValueRaw === 'number' &&
        Number.isFinite(fuelPriceValueRaw)
          ? fuelPriceValueRaw
          : undefined;

      const infoLabelRow = detailsStartRow + 3;
      const infoValueRow = detailsStartRow + 4;

      const openingStartCol = startCol;
      const openingEndCol = startCol + 2;
      const priceStartCol = startCol + 3;
      const priceEndCol = startCol + 5;

      ws.mergeCells(infoLabelRow, openingStartCol, infoLabelRow, openingEndCol);
      ws.getCell(infoLabelRow, openingStartCol).value = 'Opening Balance';
      ws.getCell(infoLabelRow, openingStartCol).font = { bold: true, size: 11 };
      ws.getCell(infoLabelRow, openingStartCol).alignment = {
        horizontal: 'center',
        vertical: 'middle',
      };

      ws.mergeCells(infoValueRow, openingStartCol, infoValueRow, openingEndCol);
      ws.getCell(infoValueRow, openingStartCol).value =
        formatNumber(openingBalanceValue);
      ws.getCell(infoValueRow, openingStartCol).font = { bold: true, size: 11 };
      ws.getCell(infoValueRow, openingStartCol).alignment = {
        horizontal: 'center',
        vertical: 'middle',
      };

      ws.mergeCells(infoLabelRow, priceStartCol, infoLabelRow, priceEndCol);
      ws.getCell(infoLabelRow, priceStartCol).value = 'Fuel Price';
      ws.getCell(infoLabelRow, priceStartCol).font = { bold: true, size: 11 };
      ws.getCell(infoLabelRow, priceStartCol).alignment = {
        horizontal: 'center',
        vertical: 'middle',
      };

      ws.mergeCells(infoValueRow, priceStartCol, infoValueRow, priceEndCol);
      ws.getCell(infoValueRow, priceStartCol).value =
        typeof fuelPriceValue === 'number'
          ? formatCurrency(fuelPriceValue)
          : '-';
      ws.getCell(infoValueRow, priceStartCol).font = { bold: true, size: 11 };
      ws.getCell(infoValueRow, priceStartCol).alignment = {
        horizontal: 'center',
        vertical: 'middle',
      };

      for (let c = openingStartCol; c <= priceEndCol; c++) {
        const labelCell = ws.getCell(infoLabelRow, c);
        labelCell.border = blackBorder;
        labelCell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: 'FFD9D9D9' },
        };

        const valueCell = ws.getCell(infoValueRow, c);
        valueCell.border = blackBorder;
      }

      const groupHeaderRow = infoValueRow + 3;
      const columnHeaderRow = groupHeaderRow + 1;
      const tableStartRow = columnHeaderRow + 1;

      ws.mergeCells(groupHeaderRow, startCol, columnHeaderRow, startCol); // Date
      ws.mergeCells(
        groupHeaderRow,
        startCol + 1,
        columnHeaderRow,
        startCol + 1,
      ); // Opening
      ws.mergeCells(groupHeaderRow, startCol + 2, groupHeaderRow, startCol + 3); // Purchase

      const totalDispenseColumns = 11 + (unitType === 'transfer' ? 1 : 0);
      ws.mergeCells(
        groupHeaderRow,
        startCol + 5,
        groupHeaderRow,
        startCol + 4 + totalDispenseColumns,
      ); // Dispense

      ws.getCell(groupHeaderRow, startCol).value = 'Date';
      ws.getCell(groupHeaderRow, startCol + 1).value = 'Opening Balance';
      ws.getCell(groupHeaderRow, startCol + 2).value = 'Purchase';
      ws.getCell(groupHeaderRow, startCol + 4).value = 'Reading';
      ws.getCell(columnHeaderRow, startCol + 4).value = 'Total';
      ws.getCell(groupHeaderRow, startCol + 5).value = 'Dispense';

      const groupHeaderCells = [
        ws.getCell(groupHeaderRow, startCol),
        ws.getCell(groupHeaderRow, startCol + 1),
        ws.getCell(groupHeaderRow, startCol + 2),
        ws.getCell(groupHeaderRow, startCol + 4),
        ws.getCell(groupHeaderRow, startCol + 5),
      ];

      groupHeaderCells.forEach((cell) => {
        cell.alignment = {
          horizontal: 'center',
          vertical: 'middle',
          wrapText: true,
        };
      });

      ws.getCell(columnHeaderRow, startCol + 2).value = 'Invoice No';
      ws.getCell(columnHeaderRow, startCol + 3).value = 'Litres Received';

      const dispenseHeaders = [
        'Litres Dispensed',
        'Driver',
        'Vehicle',
        'Reg',
        ...(unitType === 'transfer' ? ['Odometer'] : []),
        'Reason 1 (Farm)',
        'Area Size',
        'Area Unit',
        'Area Usage',
        'Reason 2 (Work Description)',
        'Reason 3 (Type)',
        'Total',
      ];

      dispenseHeaders.forEach((label, i) => {
        ws.getCell(columnHeaderRow, startCol + 5 + i).value = label;
      });

      for (let r = groupHeaderRow; r <= columnHeaderRow; r++) {
        for (let c = startCol; c <= startCol + 4 + totalDispenseColumns; c++) {
          const cell = ws.getCell(r, c);
          cell.font = { bold: true };
          cell.alignment = {
            horizontal: 'center',
            vertical: 'middle',
            wrapText: true,
          };
          cell.fill = {
            type: 'pattern',
            pattern: 'solid',
            fgColor: { argb: 'FFD9D9D9' },
          };
          cell.border = headerBorder;
        }
      }

      (data as any[]).forEach((r, idx) => {
        const rowNumber = tableStartRow + idx;

        const opening = r.openingBalance || 0;
        const received = r.purchases?.litresReceived || 0;
        const dispensed = r.dispenses?.totalLitresDispensed || 0;
        const readingTotalAtTime = received > 0 ? opening + received : opening;
        const closingBalance =
          typeof r.closingBalance === 'number'
            ? r.closingBalance
            : opening + received - dispensed;

        const reason2 =
          r.dispenses?.reason2Description ||
          r.dispenses?.reasonDescription ||
          r.reason2Description ||
          r.reason2WorkDescription ||
          r.reasonDescription ||
          '';

        const area = r.dispenses?.reason1Area;
        const isStockTransfer =
          (r?.purchases?.invoiceNo || '').toString().trim().toLowerCase() ===
          'stock transfer';

        const areaUnitLabel = normalizeAreaUnitLabel(area?.unit);
        const areaUsageLabel = areaUnitLabel ? `L/${areaUnitLabel}` : 'L/unit';
        const areaUsageValue =
          typeof area?.usage === 'number' && Number.isFinite(area.usage)
            ? `${formatNumber(area.usage)} ${areaUsageLabel}`
            : '';

        const values = [
          (() => {
  const d = r.date instanceof Date
    ? r.date
    : r.date?.toDate?.() instanceof Date
      ? r.date.toDate()
      : new Date(r.date);
  return isNaN(d.getTime()) ? '' : new Intl.DateTimeFormat('en-ZA', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(d);
})(),
          formatNumber(opening),
          r.purchases?.invoiceNo || '',
          formatNumber(received),
          formatNumber(readingTotalAtTime),
          formatNumber(dispensed),
          r.dispenses?.driver || '',
          r.dispenses?.vehicle || '',
          r.dispenses?.regSerial || '',
          ...(unitType === 'transfer'
            ? [r.reading ? Math.round(r.reading).toString() : '']
            : []),
          isStockTransfer ? 'Stock Transfer' : area?.value || '',
          area?.size ? formatNumber(area.size) : '',
          areaUnitLabel || '',
          areaUsageValue,
          isStockTransfer ? 'Stock Transfer' : reason2,
          isStockTransfer
            ? 'Stock Transfer'
            : r.dispenses?.reason3Produce || '',
          formatNumber(closingBalance),
        ];

        values.forEach((value, i) => {
          const cell = ws.getCell(rowNumber, startCol + i);
          cell.value = value;
          cell.border = blackBorder;
          cell.alignment = {
            vertical: 'middle',
            horizontal: 'center',
            wrapText: true,
          };
        });
      });

      getUniqueTableName(`SARS_${sheetName}`, usedTableNames);

      const widths = [
        14,
        18,
        18,
        20,
        18,
        20,
        16,
        16,
        20,
        ...(unitType === 'transfer' ? [18] : []),
        24,
        14,
        12,
        18,
        36,
        22,
        18,
      ];

      widths.forEach((w, i) => {
        ws.getColumn(startCol + i).width = w;
      });

      ws.views = [{ state: 'frozen', ySplit: tableStartRow - 1 }];
      continue;
    }

    const worksheet = workbook.addWorksheet(sheetName, {
      pageSetup: {
        orientation: 'landscape',
        horizontalCentered: true,
      },
      views: [{ showGridLines: false }],
    });

    worksheet.properties.defaultRowHeight = 20;

    const visibleColumns = columns.filter((c) => c.key !== 'actions');

    /**
     * ===== Left margin =====
     */
    worksheet.getColumn(1).width = 4;
    const contentStartCol = 2;

    /**
     * ===== Logo =====
     */
    const logoId = workbook.addImage({
      base64: normalizedLogoBase64,
      extension: 'png',
    });

    worksheet.addImage(logoId, {
      tl: { col: contentStartCol - 1, row: 0 },
      ext: { width: 200, height: 95 },
    });

    worksheet.getRow(1).height = 40;
    worksheet.getRow(2).height = 40;

    /**
     * ===== Title (next to logo) =====
     */
    const titleStartCol = contentStartCol + 2;

    const titleCell = worksheet.getCell(1, titleStartCol);
    titleCell.value = sheetName;
    titleCell.font = { size: 22, bold: true };
    titleCell.alignment = {
      horizontal: 'left',
      vertical: 'middle',
    };

    /**
     * ===== White background header area =====
     */
    for (let r = 1; r <= 8; r++) {
      worksheet.getRow(r).eachCell((cell) => {
        cell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: 'FFFFFFFF' },
        };
      });
    }

    /**
     * ===== Table =====
     */
    const tableStartRow = 10;

    worksheet.addTable({
      name: getUniqueTableName(`ReportTable_${sheetName}`, usedTableNames),
      ref: `${worksheet.getColumn(contentStartCol).letter}${tableStartRow}`,
      headerRow: true,
      style: {
        theme: 'TableStyleLight9',
        showRowStripes: true,
      },
      columns: visibleColumns.map((col) => ({
        name: col.header,
      })),
      rows: data.map((row, rowIndex) =>
        visibleColumns.map((col) => {
          let value = col.render
            ? col.render(row[col.key], row, rowIndex)
            : row[col.key];

          if (React.isValidElement(value)) {
            value =
              col.key === 'reason1Area'
                ? row?.dispenses?.reason1Area?.value || ''
                : col.key === 'type'
                  ? row[col.key] === 'purchase'
                    ? 'Purchase'
                    : row[col.key] === 'stock_transfer'
                      ? 'Stock Transfer'
                      : 'Dispense'
                  : (row[col.key] ?? '');
          }

          if (typeof value === 'object' && value !== null) {
            value = JSON.stringify(value);
          }

          return value ?? '';
        }),
      ),
    });

    /**
     * ===== Header styling =====
     */
    const headerRow = worksheet.getRow(tableStartRow);
    headerRow.height = 24;

    headerRow.eachCell((cell) => {
      cell.font = { bold: true };
      cell.alignment = { horizontal: 'center', vertical: 'middle' };
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FFD9D9D9' },
      };
      cell.border = {
        top: { style: 'thin' },
        left: { style: 'thin' },
        bottom: { style: 'thin' },
        right: { style: 'thin' },
      };
    });

    /**
     * ===== Body borders =====
     */
    worksheet.eachRow((row, rowNumber) => {
      if (rowNumber > tableStartRow) {
        row.eachCell((cell) => {
          cell.border = {
            top: { style: 'thin' },
            left: { style: 'thin' },
            bottom: { style: 'thin' },
            right: { style: 'thin' },
          };
        });
      }
    });

    /**
     * ===== Column widths =====
     */
    visibleColumns.forEach((col, i) => {
      const column = worksheet.getColumn(i + contentStartCol);
      column.width = Math.max(col.header.length + 4, 16);

      if (col.align === 'right') {
        column.alignment = { horizontal: 'right' };
      }
    });
  }

  /**
   * ===== Export =====
   */
  const buffer = await workbook.xlsx.writeBuffer();
  saveAs(
    new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
    `${cleanFilename}.xlsx`,
  );
};

export const exportGroupedUnitReportsToExcel = async ({
  groupedData,
  columns,
  filename,
  logoBase64,
  dateRange,
  companyName,
  unitLabel,
}: {
  groupedData: {
    unitName: string;
    rows: any[];
    openingBalance?: number;
    fuelPrice?: number;
  }[];
  columns: any[];
  filename: string;
  logoBase64: string;
  dateRange: {
    startDate: Date;
    endDate: Date;
  };
  companyName?: string;
  unitLabel: string;
}) => {
  if (!groupedData || groupedData.length === 0) return;

  const cleanFilename = filename.split('_')[0].trim();
  const workbook = new ExcelJS.Workbook();
  const usedTableNames = new Set<string>();
  const normalizedLogoBase64 = normalizePngDataUri(logoBase64);

  const formatDateShort = (date: Date) =>
    new Intl.DateTimeFormat('en-ZA', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    }).format(date);

  const visibleColumns = (columns || []).filter(
    (c: any) => c.key !== 'actions',
  );

  groupedData.forEach((unit) => {
    if (!unit.rows || unit.rows.length === 0) return;

    const sheetName = sanitizeSheetName(unit.unitName);
    const ws = workbook.addWorksheet(sheetName, {
      pageSetup: {
        orientation: 'landscape',
        fitToPage: true,
        fitToWidth: 1,
      },
      views: [{ showGridLines: false }],
    });

    ws.properties.defaultRowHeight = 20;
    ws.getColumn(1).width = 3;
    const startCol = 2;

    const logoId = workbook.addImage({
      base64: normalizedLogoBase64,
      extension: 'png',
    });

    ws.addImage(logoId, {
      tl: { col: startCol - 1, row: 0 },
      ext: { width: 200, height: 95 },
    });

    ws.getRow(1).height = 40;
    ws.getRow(2).height = 40;

    ws.mergeCells(1, startCol + 2, 1, startCol + 10);
    ws.getCell(1, startCol + 2).value = `${unitLabel} Report – ${sheetName}`;
    ws.getCell(1, startCol + 2).font = { bold: true, size: 18 };
    ws.getCell(1, startCol + 2).alignment = {
      horizontal: 'center',
      vertical: 'middle',
    };

    const detailsStartRow = 7;
    const detailLabelCol = startCol;
    const detailValueStartCol = startCol + 1;
    const detailValueEndCol = startCol + 3;

    const periodValue = `${formatDateShort(dateRange.startDate)} - ${formatDateShort(dateRange.endDate)}`;

    ws.getCell(detailsStartRow, detailLabelCol).value = 'Farm';
    ws.getCell(detailsStartRow, detailLabelCol).font = { bold: true, size: 11 };
    ws.mergeCells(
      detailsStartRow,
      detailValueStartCol,
      detailsStartRow,
      detailValueEndCol,
    );
    ws.getCell(detailsStartRow, detailValueStartCol).value = companyName || '';
    ws.getCell(detailsStartRow, detailValueStartCol).alignment = {
      horizontal: 'left',
      vertical: 'middle',
      wrapText: true,
    };

    ws.getCell(detailsStartRow + 1, detailLabelCol).value = unitLabel;
    ws.getCell(detailsStartRow + 1, detailLabelCol).font = {
      bold: true,
      size: 11,
    };
    ws.mergeCells(
      detailsStartRow + 1,
      detailValueStartCol,
      detailsStartRow + 1,
      detailValueEndCol,
    );
    ws.getCell(detailsStartRow + 1, detailValueStartCol).value = sheetName;
    ws.getCell(detailsStartRow + 1, detailValueStartCol).alignment = {
      horizontal: 'left',
      vertical: 'middle',
      wrapText: true,
    };

    ws.getCell(detailsStartRow + 2, detailLabelCol).value = 'Period';
    ws.getCell(detailsStartRow + 2, detailLabelCol).font = {
      bold: true,
      size: 11,
    };
    ws.mergeCells(
      detailsStartRow + 2,
      detailValueStartCol,
      detailsStartRow + 2,
      detailValueEndCol,
    );
    ws.getCell(detailsStartRow + 2, detailValueStartCol).value = periodValue;
    ws.getCell(detailsStartRow + 2, detailValueStartCol).alignment = {
      horizontal: 'left',
      vertical: 'middle',
      wrapText: true,
    };

    const openingBalanceValue =
      typeof unit.openingBalance === 'number' ? unit.openingBalance : 0;

    const fuelPriceValue =
      typeof unit.fuelPrice === 'number' ? unit.fuelPrice : undefined;

    const infoLabelRow = detailsStartRow + 3;
    const infoValueRow = detailsStartRow + 4;

    const openingStartCol = startCol;
    const openingEndCol = startCol + 2;
    const priceStartCol = startCol + 3;
    const priceEndCol = startCol + 5;

    ws.mergeCells(infoLabelRow, openingStartCol, infoLabelRow, openingEndCol);
    ws.getCell(infoLabelRow, openingStartCol).value = 'Opening Balance';
    ws.getCell(infoLabelRow, openingStartCol).font = { bold: true, size: 11 };
    ws.getCell(infoLabelRow, openingStartCol).alignment = {
      horizontal: 'center',
      vertical: 'middle',
    };

    ws.mergeCells(infoValueRow, openingStartCol, infoValueRow, openingEndCol);
    ws.getCell(infoValueRow, openingStartCol).value =
      formatNumber(openingBalanceValue);
    ws.getCell(infoValueRow, openingStartCol).font = { bold: true, size: 11 };
    ws.getCell(infoValueRow, openingStartCol).alignment = {
      horizontal: 'center',
      vertical: 'middle',
    };

    ws.mergeCells(infoLabelRow, priceStartCol, infoLabelRow, priceEndCol);
    ws.getCell(infoLabelRow, priceStartCol).value = 'Fuel Price';
    ws.getCell(infoLabelRow, priceStartCol).font = { bold: true, size: 11 };
    ws.getCell(infoLabelRow, priceStartCol).alignment = {
      horizontal: 'center',
      vertical: 'middle',
    };

    ws.mergeCells(infoValueRow, priceStartCol, infoValueRow, priceEndCol);
    ws.getCell(infoValueRow, priceStartCol).value =
      typeof fuelPriceValue === 'number' && Number.isFinite(fuelPriceValue)
        ? formatCurrency(fuelPriceValue)
        : '-';
    ws.getCell(infoValueRow, priceStartCol).font = { bold: true, size: 11 };
    ws.getCell(infoValueRow, priceStartCol).alignment = {
      horizontal: 'center',
      vertical: 'middle',
    };

    for (let c = openingStartCol; c <= priceEndCol; c++) {
      const labelCell = ws.getCell(infoLabelRow, c);
      labelCell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FFD9D9D9' },
      };

      const valueCell = ws.getCell(infoValueRow, c);
      valueCell.border = {
        top: { style: 'thin' },
        left: { style: 'thin' },
        bottom: { style: 'thin' },
        right: { style: 'thin' },
      };
      labelCell.border = valueCell.border;
    }

    const tableStartRow = infoValueRow + 3;

    ws.addTable({
      name: getUniqueTableName(`ReportTable_${sheetName}`, usedTableNames),
      ref: `${ws.getColumn(startCol).letter}${tableStartRow}`,
      headerRow: true,
      style: {
        theme: 'TableStyleLight9',
        showRowStripes: true,
      },
      columns: visibleColumns.map((col: any) => ({
        name: col.header,
      })),
      rows: unit.rows.map((row: any, rowIndex: number) =>
        visibleColumns.map((col: any) => {
          let value = col.render
            ? col.render(row[col.key], row, rowIndex)
            : row[col.key];

          if (React.isValidElement(value)) {
            value =
              col.key === 'type'
                ? row[col.key] === 'purchase'
                  ? 'Purchase'
                  : row[col.key] === 'stock_transfer'
                    ? 'Stock Transfer'
                    : 'Dispense'
                : (row[col.key] ?? '');
          }

          if (typeof value === 'object' && value !== null) {
            value = JSON.stringify(value);
          }

          return value ?? '';
        }),
      ),
    });

    const headerRow = ws.getRow(tableStartRow);
    headerRow.height = 24;
    headerRow.eachCell((cell) => {
      cell.font = { bold: true };
      cell.alignment = { horizontal: 'center', vertical: 'middle' };
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FFD9D9D9' },
      };
      cell.border = {
        top: { style: 'thin' },
        left: { style: 'thin' },
        bottom: { style: 'thin' },
        right: { style: 'thin' },
      };
    });

    ws.eachRow((row, rowNumber) => {
      if (rowNumber > tableStartRow) {
        row.eachCell((cell) => {
          cell.border = {
            top: { style: 'thin' },
            left: { style: 'thin' },
            bottom: { style: 'thin' },
            right: { style: 'thin' },
          };
        });
      }
    });

    visibleColumns.forEach((col: any, i: number) => {
      const column = ws.getColumn(i + startCol);
      const headerLen = typeof col.header === 'string' ? col.header.length : 12;
      const width = Math.min(Math.max(headerLen + 2, 10), 18);
      column.width = width;
      if (col.align === 'right') {
        column.alignment = { horizontal: 'right' };
      }
    });
  });

  const buffer = await workbook.xlsx.writeBuffer();
  saveAs(
    new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
    `${cleanFilename}.xlsx`,
  );
};

export const exportToExcel = async ({
  filename,
  data,
  columns,
  logoBase64,
}: {
  filename: string;
  data: any[];
  columns: any[];
  logoBase64: string;
}) => {
  if (!data || data.length === 0) return;

  // Clean filename (remove everything after first dot or dash)
  const cleanFilename = filename.split('_')[0].trim();

  const workbook = new ExcelJS.Workbook();
  const usedTableNames = new Set<string>();
  const normalizedLogoBase64 = normalizePngDataUri(logoBase64);
  const worksheet = workbook.addWorksheet(cleanFilename, {
    pageSetup: {
      orientation: 'landscape',
      horizontalCentered: true,
    },
    views: [{ showGridLines: false }],
  });

  worksheet.properties.defaultRowHeight = 20;

  const visibleColumns = columns.filter((c) => c.key !== 'actions');

  /**
   * ===== Add left margin (space) =====
   */
  worksheet.getColumn(1).width = 4; // visual margin
  const contentStartCol = 2;

  /**
   * ===== Logo =====
   */
  const logoId = workbook.addImage({
    base64: normalizedLogoBase64,
    extension: 'png',
  });

  worksheet.addImage(logoId, {
    tl: { col: contentStartCol - 1, row: 0 },
    ext: { width: 200, height: 95 },
  });

  worksheet.getRow(1).height = 40;
  worksheet.getRow(2).height = 40;

  /**
   * ===== Title (centered next to logo) =====
   */
  const titleStartCol = contentStartCol + 2; // immediately after logo

  const titleCell = worksheet.getCell(1, titleStartCol);
  titleCell.value = cleanFilename;
  titleCell.font = { size: 22, bold: true };
  titleCell.alignment = {
    horizontal: 'left',
    vertical: 'middle',
  };

  /**
   * ===== Force white background for header area =====
   */
  for (let r = 1; r <= 8; r++) {
    worksheet.getRow(r).eachCell((cell) => {
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FFFFFFFF' },
      };
    });
  }

  /**
   * ===== Table =====
   */
  const tableStartRow = 10;

  worksheet.addTable({
    name: getUniqueTableName(`ReportTable_${cleanFilename}`, usedTableNames),
    ref: `${worksheet.getColumn(contentStartCol).letter}${tableStartRow}`,
    headerRow: true,
    style: {
      theme: 'TableStyleLight9',
      showRowStripes: true,
    },
    columns: visibleColumns.map((col) => ({
      name: col.header,
    })),
    rows: data.map((row, rowIndex) =>
      visibleColumns.map((col) => {
        let value = col.render
          ? col.render(row[col.key], row, rowIndex)
          : row[col.key];

        if (React.isValidElement(value)) {
          value =
            col.key === 'type'
              ? row[col.key] === 'purchase'
                ? 'Purchase'
                : row[col.key] === 'stock_transfer'
                  ? 'Stock Transfer'
                  : 'Dispense'
              : (row[col.key] ?? '');
        }

        if (typeof value === 'object' && value !== null) {
          value = JSON.stringify(value);
        }

        return value ?? '';
      }),
    ),
  });

  /**
   * ===== Header styling =====
   */
  const headerRow = worksheet.getRow(tableStartRow);
  headerRow.height = 24;

  headerRow.eachCell((cell) => {
    cell.font = { bold: true };
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FFD9D9D9' },
    };
    cell.border = {
      top: { style: 'thin' },
      left: { style: 'thin' },
      bottom: { style: 'thin' },
      right: { style: 'thin' },
    };
  });

  /**
   * ===== Body borders =====
   */
  worksheet.eachRow((row, rowNumber) => {
    if (rowNumber > tableStartRow) {
      row.eachCell((cell) => {
        cell.border = {
          top: { style: 'thin' },
          left: { style: 'thin' },
          bottom: { style: 'thin' },
          right: { style: 'thin' },
        };
      });
    }
  });

  /**
   * ===== Column widths =====
   */
  visibleColumns.forEach((col, i) => {
    const column = worksheet.getColumn(i + contentStartCol);
    column.width = Math.max(col.header.length + 4, 16);

    if (col.align === 'right') {
      column.alignment = { horizontal: 'right' };
    }
  });

  /**
   * ===== Export =====
   */
  const buffer = await workbook.xlsx.writeBuffer();
  saveAs(
    new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
    `${cleanFilename}.xlsx`,
  );
};

export const exportSARSReportToExcel = async ({
  groupedData,
  filename,
  logoBase64,
  dateRange,
  unitType = 'storage',
  companyName,
}: {
  groupedData: {
    unitId?: string;
    unitName: string;
    rows: any[];
    openingBalance?: number;
    fuelPrice?: number;
  }[];
  filename: string;
  logoBase64: string;
  dateRange: {
    startDate: Date;
    endDate: Date;
  };
  unitType?: 'storage' | 'transfer';
  companyName?: string;
}) => {
  const formatDate = (date: Date) =>
    new Intl.DateTimeFormat('en-ZA', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    }).format(date);

  const blackBorder: Partial<ExcelJS.Borders> = {
    top: { style: 'thin', color: { argb: 'FF000000' } },
    bottom: { style: 'thin', color: { argb: 'FF000000' } },
    left: { style: 'thin', color: { argb: 'FF000000' } },
    right: { style: 'thin', color: { argb: 'FF000000' } },
  };

  const headerBorder: Partial<ExcelJS.Borders> = {
    top: { style: 'medium', color: { argb: 'FFF5F5F5' } },
    bottom: { style: 'medium', color: { argb: 'FFF5F5F5' } },
    left: { style: 'medium', color: { argb: 'FFF5F5F5' } },
    right: { style: 'medium', color: { argb: 'FFF5F5F5' } },
  };

  const workbook = new ExcelJS.Workbook();
  const usedTableNames = new Set<string>();
  const normalizedLogoBase64 = normalizePngDataUri(logoBase64);

  for (const unit of groupedData) {
    const sheetName = sanitizeSheetName(unit.unitName);

    const ws = workbook.addWorksheet(sheetName, {
      pageSetup: {
        orientation: 'landscape',
        fitToPage: true,
        fitToWidth: 1,
      },
      views: [{ showGridLines: false }],
    });

    /** LEFT MARGIN */
    ws.getColumn(1).width = 3;
    const startCol = 2;

    /** LOGO */
    const logoId = workbook.addImage({
      base64: normalizedLogoBase64,
      extension: 'png',
    });

    ws.addImage(logoId, {
      tl: { col: startCol - 1, row: 0 },
      ext: { width: 220, height: 110 },
    });

    /** TITLE */
    ws.mergeCells(1, startCol + 2, 1, startCol + 14);
    ws.getCell(1, startCol + 2).value = `SARS Fuel Usage Report – ${sheetName}`;
    ws.getCell(1, startCol + 2).font = { bold: true, size: 18 };
    ws.getCell(1, startCol + 2).alignment = {
      horizontal: 'center',
      vertical: 'middle',
    };

    const detailsStartRow = 7;
    const detailLabelCol = startCol;
    const detailValueStartCol = startCol + 2;
    const detailValueEndCol = startCol + 7;

    const farmValue = companyName || '';
    const unitLabel =
      unitType === 'transfer' ? 'Transfer Unit' : 'Storage Unit';
    const periodValue = `${formatDate(dateRange.startDate)} - ${formatDate(dateRange.endDate)}`;

    ws.getCell(detailsStartRow, detailLabelCol).value = 'Farm';
    ws.getCell(detailsStartRow, detailLabelCol).font = { bold: true, size: 11 };
    ws.mergeCells(
      detailsStartRow,
      detailValueStartCol,
      detailsStartRow,
      detailValueEndCol,
    );
    ws.getCell(detailsStartRow, detailValueStartCol).value = farmValue;
    ws.getCell(detailsStartRow, detailValueStartCol).font = { size: 11 };

    ws.getCell(detailsStartRow + 1, detailLabelCol).value = unitLabel;
    ws.getCell(detailsStartRow + 1, detailLabelCol).font = {
      bold: true,
      size: 11,
    };
    ws.mergeCells(
      detailsStartRow + 1,
      detailValueStartCol,
      detailsStartRow + 1,
      detailValueEndCol,
    );
    ws.getCell(detailsStartRow + 1, detailValueStartCol).value = sheetName;
    ws.getCell(detailsStartRow + 1, detailValueStartCol).font = { size: 11 };

    ws.getCell(detailsStartRow + 2, detailLabelCol).value = 'Period';
    ws.getCell(detailsStartRow + 2, detailLabelCol).font = {
      bold: true,
      size: 11,
    };
    ws.mergeCells(
      detailsStartRow + 2,
      detailValueStartCol,
      detailsStartRow + 2,
      detailValueEndCol,
    );
    ws.getCell(detailsStartRow + 2, detailValueStartCol).value = periodValue;
    ws.getCell(detailsStartRow + 2, detailValueStartCol).font = { size: 11 };

    const openingBalanceValue =
      typeof unit.openingBalance === 'number'
        ? unit.openingBalance
        : unit.rows.length > 0 &&
            typeof unit.rows[0]?.openingBalance === 'number'
          ? unit.rows[0].openingBalance
          : 0;

    const fuelPriceValue =
      typeof unit.fuelPrice === 'number' ? unit.fuelPrice : undefined;

    const infoLabelRow = detailsStartRow + 3;
    const infoValueRow = detailsStartRow + 4;

    const openingStartCol = startCol;
    const openingEndCol = startCol + 2;
    const priceStartCol = startCol + 3;
    const priceEndCol = startCol + 5;

    ws.mergeCells(infoLabelRow, openingStartCol, infoLabelRow, openingEndCol);
    ws.getCell(infoLabelRow, openingStartCol).value = 'Opening Balance';
    ws.getCell(infoLabelRow, openingStartCol).font = { bold: true, size: 11 };
    ws.getCell(infoLabelRow, openingStartCol).alignment = {
      horizontal: 'center',
      vertical: 'middle',
    };

    ws.mergeCells(infoValueRow, openingStartCol, infoValueRow, openingEndCol);
    ws.getCell(infoValueRow, openingStartCol).value =
      formatNumber(openingBalanceValue);
    ws.getCell(infoValueRow, openingStartCol).font = { bold: true, size: 11 };
    ws.getCell(infoValueRow, openingStartCol).alignment = {
      horizontal: 'center',
      vertical: 'middle',
    };

    ws.mergeCells(infoLabelRow, priceStartCol, infoLabelRow, priceEndCol);
    ws.getCell(infoLabelRow, priceStartCol).value = 'Fuel Price';
    ws.getCell(infoLabelRow, priceStartCol).font = { bold: true, size: 11 };
    ws.getCell(infoLabelRow, priceStartCol).alignment = {
      horizontal: 'center',
      vertical: 'middle',
    };

    ws.mergeCells(infoValueRow, priceStartCol, infoValueRow, priceEndCol);
    ws.getCell(infoValueRow, priceStartCol).value =
      typeof fuelPriceValue === 'number' && Number.isFinite(fuelPriceValue)
        ? formatCurrency(fuelPriceValue)
        : '-';
    ws.getCell(infoValueRow, priceStartCol).font = { bold: true, size: 11 };
    ws.getCell(infoValueRow, priceStartCol).alignment = {
      horizontal: 'center',
      vertical: 'middle',
    };

    for (let c = openingStartCol; c <= priceEndCol; c++) {
      const labelCell = ws.getCell(infoLabelRow, c);
      labelCell.border = blackBorder;
      labelCell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FFD9D9D9' },
      };

      const valueCell = ws.getCell(infoValueRow, c);
      valueCell.border = blackBorder;
    }

    /** HEADER ROWS */
    const groupHeaderRow = infoValueRow + 3;
    const columnHeaderRow = groupHeaderRow + 1;
    const tableStartRow = columnHeaderRow + 1;

    /** GROUP HEADERS */
    ws.mergeCells(groupHeaderRow, startCol, columnHeaderRow, startCol); // Date
    ws.mergeCells(groupHeaderRow, startCol + 1, columnHeaderRow, startCol + 1); // Opening
    ws.mergeCells(groupHeaderRow, startCol + 2, groupHeaderRow, startCol + 3); // Purchase
    // Calculate total columns including optional odometer
    const totalDispenseColumns = 11 + (unitType === 'transfer' ? 1 : 0);

    // Running/Total header is split across the two header rows
    ws.mergeCells(
      groupHeaderRow,
      startCol + 5,
      groupHeaderRow,
      startCol + 4 + totalDispenseColumns,
    ); // Dispense

    ws.getCell(groupHeaderRow, startCol).value = 'Date';
    ws.getCell(groupHeaderRow, startCol + 1).value = 'Opening Balance';
    ws.getCell(groupHeaderRow, startCol + 2).value = 'Purchase';
    ws.getCell(groupHeaderRow, startCol + 4).value = 'Reading';
    ws.getCell(columnHeaderRow, startCol + 4).value = 'Total';
    ws.getCell(groupHeaderRow, startCol + 5).value = 'Dispense';

    // Make umbrella/group headers visually clear by forcing center alignment
    // on the top-left cell of each merged region (Excel uses the master cell's style).
    const groupHeaderCells = [
      ws.getCell(groupHeaderRow, startCol),
      ws.getCell(groupHeaderRow, startCol + 1),
      ws.getCell(groupHeaderRow, startCol + 2),
      ws.getCell(groupHeaderRow, startCol + 4),
      ws.getCell(groupHeaderRow, startCol + 5),
    ];

    groupHeaderCells.forEach((cell) => {
      cell.alignment = {
        horizontal: 'center',
        vertical: 'middle',
        wrapText: true,
      };
    });

    /** COLUMN HEADERS */
    ws.getCell(columnHeaderRow, startCol + 2).value = 'Invoice No';
    ws.getCell(columnHeaderRow, startCol + 3).value = 'Litres Received';

    const dispenseHeaders = [
      'Litres Dispensed',
      'Driver',
      'Vehicle',
      'Reg',
      ...(unitType === 'transfer' ? ['Odometer'] : []),
      'Reason 1 (Farm)',
      'Area Size',
      'Area Unit',
      'Area Usage',
      'Reason 2 (Work Description)',
      'Reason 3 (Type)',
      'Total',
    ];

    dispenseHeaders.forEach((label, i) => {
      ws.getCell(columnHeaderRow, startCol + 5 + i).value = label;
    });

    /** HEADER STYLING */
    for (let r = groupHeaderRow; r <= columnHeaderRow; r++) {
      for (let c = startCol; c <= startCol + 4 + totalDispenseColumns; c++) {
        const cell = ws.getCell(r, c);

        cell.font = { bold: true };
        cell.alignment = {
          horizontal: 'center',
          vertical: 'middle',
          wrapText: true,
        };
        cell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: 'FFD9D9D9' },
        };
        cell.border = headerBorder;
      }
    }

    /** TABLE DATA (written manually to avoid invalid Excel table/autofilter records) */
    unit.rows.forEach((r, idx) => {
      const rowNumber = tableStartRow + idx;

      const opening = r.openingBalance || 0;
      const received = r.purchases?.litresReceived || 0;
      const dispensed = r.dispenses?.totalLitresDispensed || 0;
      const readingTotalAtTime = received > 0 ? opening + received : opening;
      const closingBalance =
        typeof r.closingBalance === 'number'
          ? r.closingBalance
          : opening + received - dispensed;

      const reason2 =
        r.dispenses?.reason2Description ||
        r.dispenses?.reasonDescription ||
        r.reason2Description ||
        r.reason2WorkDescription ||
        r.reasonDescription ||
        '';

      const area = r.dispenses?.reason1Area;
      const isStockTransfer =
        (r?.purchases?.invoiceNo || '').toString().trim().toLowerCase() ===
        'stock transfer';

      const unitLabel = normalizeAreaUnitLabel(area?.unit);
      const usageLabel = unitLabel ? `L/${unitLabel}` : 'L/unit';
      const usageValue =
        typeof area?.usage === 'number' && Number.isFinite(area.usage)
          ? `${formatNumber(area.usage)} ${usageLabel}`
          : '';
      const values = [
        (() => {
  const d = r.date instanceof Date
    ? r.date
    : r.date?.toDate?.() instanceof Date
      ? r.date.toDate()
      : new Date(r.date);
  return isNaN(d.getTime()) ? '' : new Intl.DateTimeFormat('en-ZA', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(d);
})(),
        formatNumber(opening),
        r.purchases?.invoiceNo || '',
        formatNumber(received),
        formatNumber(readingTotalAtTime),
        formatNumber(dispensed),
        r.dispenses?.driver || '',
        r.dispenses?.vehicle || '',
        r.dispenses?.regSerial || '',
        ...(unitType === 'transfer'
          ? [r.reading ? Math.round(r.reading).toString() : '']
          : []),
        isStockTransfer ? 'Stock Transfer' : area?.value || '',
        area?.size ? formatNumber(area.size) : '',
        unitLabel || '',
        usageValue,
        isStockTransfer ? 'Stock Transfer' : reason2,
        isStockTransfer ? 'Stock Transfer' : r.dispenses?.reason3Produce || '',
        formatNumber(closingBalance),
      ];

      values.forEach((value, i) => {
        const cell = ws.getCell(rowNumber, startCol + i);
        cell.value = value;
        cell.border = blackBorder;
        cell.alignment = {
          vertical: 'middle',
          horizontal: 'center',
          wrapText: true,
        };
      });
    });

    // Keep track of table name usage even though SARS no longer creates Excel "tables"
    // (prevents future collisions if tables are reintroduced).
    getUniqueTableName(`SARS_${sheetName}`, usedTableNames);

    /** TOTAL LITRES DISPENSED (REFERENCE SHEET REQUIREMENT) */
    const totalDispensed = unit.rows.reduce(
      (sum, r) => sum + (r.dispenses?.totalLitresDispensed || 0),
      0,
    );

    const totalRow = tableStartRow + unit.rows.length + 1;

    ws.mergeCells(totalRow, startCol, totalRow, startCol + 4);
    ws.getCell(totalRow, startCol).value = 'Total Litres Dispensed';
    ws.getCell(totalRow, startCol).font = { bold: true };
    ws.getCell(totalRow, startCol).alignment = { horizontal: 'right' };

    ws.getCell(totalRow, startCol + 5).value = formatNumber(totalDispensed);
    ws.getCell(totalRow, startCol + 5).font = { bold: true };

    /** COLUMN WIDTHS – MORE SPACE */
    const widths = [
      14, // Date
      18, // Opening Balance
      18, // Invoice No
      20, // Litres Received
      18, // Running Balance
      20, // Litres Dispensed
      16, // Driver
      16, // Vehicle
      20, // Reg
      24, // Reason 1
      36, // Reason 2
      22, // Reason 3
      18, // Dispense Total
    ];

    widths.forEach((w, i) => {
      ws.getColumn(startCol + i).width = w;
    });

    /** FREEZE HEADERS */
    ws.views = [{ state: 'frozen', ySplit: tableStartRow - 1 }];
  }

  const buffer = await workbook.xlsx.writeBuffer();

  saveAs(
    new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
    `${filename}.xlsx`,
  );
};

export const exportSARSReportToPdf = async ({
  groupedData,
  title,
  logoBase64,
  dateRange,
  unitType = 'storage',
  companyName,
}: {
  groupedData: {
    unitId?: string;
    unitName: string;
    rows: any[];
    openingBalance?: number;
    fuelPrice?: number;
  }[];
  title: string;
  logoBase64: string;
  dateRange: {
    startDate: Date;
    endDate: Date;
  };
  unitType?: 'storage' | 'transfer';
  companyName?: string;
}): Promise<Blob> => {
  const toDateValue = (value: any): Date => {
    if (value instanceof Date) return value;
    if (value?.toDate?.() instanceof Date) return value.toDate();
    const d = new Date(value);
    return isNaN(d.getTime()) ? new Date() : d;
  };

  const formatDateShort = (value: any) =>
    new Intl.DateTimeFormat('en-ZA', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    }).format(toDateValue(value));

  const normalizedLogoBase64 = normalizePngDataUri(logoBase64);

  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'pt',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const leftMargin = 40;

  const drawHeader = () => {
    try {
      doc.addImage(normalizedLogoBase64, 'PNG', leftMargin, 20, 120, 60);
    } catch {}

    doc.setFontSize(16);
    doc.text(title, pageWidth / 2, 40, { align: 'center' });
  };

  const totalDispenseColumns = 11 + (unitType === 'transfer' ? 1 : 0);

  const headerRow1 = [
    { content: 'Date', rowSpan: 2 },
    { content: 'Opening Balance', rowSpan: 2 },
    { content: 'Purchase', colSpan: 2 },
    { content: 'Reading' },
    { content: 'Dispense', colSpan: totalDispenseColumns },
  ];

  const headerRow2 = [
    'Invoice No',
    'Litres Received',
    'Total',
    'Litres Dispensed',
    'Driver',
    'Vehicle',
    'Reg',
    ...(unitType === 'transfer' ? ['Odometer'] : []),
    'Reason 1 (Farm)',
    'Area Size',
    'Area Unit',
    'Area Usage',
    'Reason 2 (Work Description)',
    'Reason 3 (Type)',
    'Total',
  ];

  groupedData.forEach((unit, unitIndex) => {
    const unitRows = Array.isArray(unit.rows) ? unit.rows : [];

    if (unitIndex > 0) {
      doc.addPage();
    }

    drawHeader();
    let cursorY = 95;

    const unitTotalDispensed = unitRows.reduce(
      (sum, r) => sum + (r?.dispenses?.totalLitresDispensed || 0),
      0,
    );

    doc.setFontSize(10);
    const farmLabel = 'Farm';
    const unitLabel =
      unitType === 'transfer' ? 'Transfer Unit' : 'Storage Unit';
    const periodLabel = 'Period';
    const farmValue = companyName || '';
    const periodValue = `${formatDateShort(dateRange.startDate)} - ${formatDateShort(dateRange.endDate)}`;

    const openingBalanceValue =
      typeof unit.openingBalance === 'number'
        ? unit.openingBalance
        : unitRows.length > 0 && typeof unitRows[0]?.openingBalance === 'number'
          ? unitRows[0].openingBalance
          : 0;

    const fuelPriceValue =
      typeof unit.fuelPrice === 'number' ? unit.fuelPrice : undefined;

    const labelX = leftMargin;
    const valueX = leftMargin + 110;

    doc.text(farmLabel, labelX, cursorY);
    doc.text(farmValue, valueX, cursorY);
    cursorY += 16;

    doc.text(unitLabel, labelX, cursorY);
    doc.text(unit.unitName || '', valueX, cursorY);
    cursorY += 16;

    doc.text(periodLabel, labelX, cursorY);
    doc.text(periodValue, valueX, cursorY);
    cursorY += 18;

    const openingLabel = 'Opening Balance';
    const fuelPriceLabel = 'Fuel Price';
    const fuelPriceText =
      typeof fuelPriceValue === 'number' && Number.isFinite(fuelPriceValue)
        ? formatCurrency(fuelPriceValue)
        : '-';

    const secondLabelX = leftMargin + 260;
    const secondValueX = secondLabelX + 110;

    doc.text(openingLabel, labelX, cursorY);
    doc.text(formatNumber(openingBalanceValue), valueX, cursorY);
    doc.text(fuelPriceLabel, secondLabelX, cursorY);
    doc.text(fuelPriceText, secondValueX, cursorY);
    cursorY += 18;

    const body = unitRows.map((r: any) => {
      const opening = r.openingBalance || 0;
      const received = r.purchases?.litresReceived || 0;
      const dispensed = r.dispenses?.totalLitresDispensed || 0;
      const readingTotalAtTime = received > 0 ? opening + received : opening;
      const closingBalance =
        typeof r.closingBalance === 'number'
          ? r.closingBalance
          : opening + received - dispensed;

      const vehicleType = r.dispenses?.vehicle || '';
      const regSerial = r.dispenses?.regSerial || '';
      const vehicleDisplay =
        vehicleType === 'Transfer Unit'
          ? regSerial || vehicleType
          : vehicleType;
      const regDisplay = vehicleType === 'Transfer Unit' ? '' : regSerial;

      const reason2 =
        r.dispenses?.reason2Description ||
        r.dispenses?.reasonDescription ||
        r.reason2Description ||
        r.reason2WorkDescription ||
        r.reasonDescription ||
        '';

      const area = r.dispenses?.reason1Area;
      const isStockTransfer =
        (r?.purchases?.invoiceNo || '').toString().trim().toLowerCase() ===
        'stock transfer';

      const areaUnitLabel = normalizeAreaUnitLabel(area?.unit);
      const areaUsageLabel = areaUnitLabel ? `L/${areaUnitLabel}` : 'L/unit';
      const areaUsageValue =
        typeof area?.usage === 'number' && Number.isFinite(area.usage)
          ? `${formatNumber(area.usage)} ${areaUsageLabel}`
          : '';

      return [
        formatDateShort(r.date),
        formatNumber(opening),
        r.purchases?.invoiceNo || '',
        formatNumber(received),
        formatNumber(readingTotalAtTime),
        formatNumber(dispensed),
        r.dispenses?.driver || '',
        vehicleDisplay || '',
        regDisplay || '',
        ...(unitType === 'transfer'
          ? [r.reading ? Math.round(r.reading).toString() : '']
          : []),
        isStockTransfer ? 'Stock Transfer' : area?.value || '',
        area?.size ? formatNumber(area.size) : '',
        areaUnitLabel || '',
        areaUsageValue,
        isStockTransfer ? 'Stock Transfer' : reason2,
        isStockTransfer ? 'Stock Transfer' : r.dispenses?.reason3Produce || '',
        formatNumber(closingBalance),
      ];
    });

    autoTable(doc, {
      startY: cursorY,
      theme: 'grid',
      head: [headerRow1 as any, headerRow2],
      body,
      styles: { fontSize: 7, cellPadding: 3 },
      headStyles: {
        fillColor: [217, 217, 217],
        halign: 'center',
        valign: 'middle',
        lineWidth: 0.8,
        lineColor: [245, 245, 245],
      },
      margin: { left: leftMargin, right: leftMargin },
      tableWidth: 'auto',
    });

    cursorY = ((doc as any).lastAutoTable?.finalY ?? cursorY) + 10;

    autoTable(doc, {
      startY: cursorY,
      theme: 'grid',
      head: [['Total Litres Dispensed', '']],
      body: [['', formatNumber(unitTotalDispensed)]],
      styles: { fontSize: 9 },
      headStyles: { fillColor: [217, 217, 217] },
      tableWidth: 240,
      margin: { left: leftMargin },
    });

    cursorY = ((doc as any).lastAutoTable?.finalY ?? cursorY) + 22;
  });

  return doc.output('blob');
};

export const exportGroupedGenericReportToPdf = async ({
  groupedData,
  columns,
  title,
  logoBase64,
  dateRange,
  companyName,
  unitLabel,
}: {
  groupedData: {
    unitName: string;
    rows: any[];
    openingBalance?: number;
    fuelPrice?: number;
  }[];
  columns: TableColumn<any>[];
  title: string;
  logoBase64: string;
  dateRange: {
    startDate: Date;
    endDate: Date;
  };
  companyName?: string;
  unitLabel: string;
}): Promise<Blob> => {
  const safeColumns = Array.isArray(columns) ? columns : [];
  const printableColumns = safeColumns.filter((c) => c.key !== 'actions');
  const normalizedLogoBase64 = normalizePngDataUri(logoBase64);

  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'pt',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const leftMargin = 40;

  const formatDateShort = (value: any) => {
    const d = value instanceof Date ? value : new Date(value);
    return new Intl.DateTimeFormat('en-ZA', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    }).format(d);
  };

  const drawHeader = () => {
    try {
      doc.addImage(normalizedLogoBase64, 'PNG', leftMargin, 20, 120, 60);
    } catch {}

    doc.setFontSize(16);
    doc.text(title, pageWidth / 2, 40, { align: 'center' });
  };

  const toPlainText = (value: any) => {
    if (value === null || value === undefined) return '';
    if (typeof value === 'string') return value;
    if (typeof value === 'number') return String(value);
    if (typeof value === 'boolean') return value ? 'Yes' : 'No';
    if (value instanceof Date) return formatDate(value);
    return String(value);
  };

  const head = [printableColumns.map((c) => c.header)];

  const rowToCells = (row: any, rowIndex: number) =>
    printableColumns.map((col) => {
      let value = col.render
        ? col.render((row as any)?.[col.key], row, rowIndex)
        : (row as any)?.[col.key];

      if (React.isValidElement(value)) {
        if (col.key === 'reason1Area') {
          const area = (row as any)?.reason1Area;
          value = typeof area === 'string' ? area : area?.value || '-';
        } else if (col.key === 'irregularity') {
          value = (row as any)?.irregularity ? 'Flag' : '-';
        } else if (col.key === 'type') {
          const t = (row as any)?.type;
          value =
            t === 'purchase'
              ? 'Purchase'
              : t === 'stock_transfer'
                ? 'Stock Transfer'
                : 'Dispense';
        } else if (
          typeof (row as any)?.[col.key] === 'string' ||
          typeof (row as any)?.[col.key] === 'number' ||
          typeof (row as any)?.[col.key] === 'boolean'
        ) {
          value = (row as any)?.[col.key];
        } else {
          value = '-';
        }
      }

      return toPlainText(value);
    });

  groupedData.forEach((unit, unitIndex) => {
    const unitRows = Array.isArray(unit.rows) ? unit.rows : [];
    if (unitIndex > 0) doc.addPage();
    drawHeader();

    let cursorY = 95;
    doc.setFontSize(10);
    const labelX = leftMargin;
    const valueX = leftMargin + 110;

    doc.text('Farm', labelX, cursorY);
    doc.text(companyName || '', valueX, cursorY);
    cursorY += 16;

    doc.text(unitLabel, labelX, cursorY);
    doc.text(unit.unitName || '', valueX, cursorY);
    cursorY += 16;

    doc.text('Period', labelX, cursorY);
    doc.text(
      `${formatDateShort(dateRange.startDate)} - ${formatDateShort(dateRange.endDate)}`,
      valueX,
      cursorY,
    );
    cursorY += 18;

    const openingBalanceValue =
      typeof unit.openingBalance === 'number' ? unit.openingBalance : 0;
    const fuelPriceValue =
      typeof unit.fuelPrice === 'number' ? unit.fuelPrice : undefined;

    const secondLabelX = leftMargin + 260;
    const secondValueX = secondLabelX + 110;
    doc.text('Opening Balance', labelX, cursorY);
    doc.text(formatNumber(openingBalanceValue), valueX, cursorY);
    doc.text('Fuel Price', secondLabelX, cursorY);
    doc.text(
      typeof fuelPriceValue === 'number' && Number.isFinite(fuelPriceValue)
        ? formatCurrency(fuelPriceValue)
        : '-',
      secondValueX,
      cursorY,
    );
    cursorY += 18;

    autoTable(doc, {
      startY: cursorY,
      theme: 'grid',
      head,
      body: unitRows.map((r, idx) => rowToCells(r, idx)),
      styles: { fontSize: 7, cellPadding: 3, overflow: 'linebreak' },
      headStyles: { fillColor: [217, 217, 217] },
      margin: { left: leftMargin, right: leftMargin },
      tableWidth: 'auto',
    });
  });

  return doc.output('blob');
};

export const exportGenericReportToPdf = async ({
  data,
  columns,
  title,
  logoBase64,
  dateRange,
}: {
  data: any[];
  columns: TableColumn<any>[];
  title: string;
  logoBase64: string;
  dateRange: {
    startDate: Date;
    endDate: Date;
  };
}): Promise<Blob> => {
  const safeData = Array.isArray(data) ? data : [];
  const safeColumns = Array.isArray(columns) ? columns : [];
  const printableColumns = safeColumns.filter((c) => c.key !== 'actions');
  const normalizedLogoBase64 = normalizePngDataUri(logoBase64);

  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'pt',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const leftMargin = 40;

  try {
    doc.addImage(normalizedLogoBase64, 'PNG', leftMargin, 20, 120, 60);
  } catch {}

  doc.setFontSize(16);
  doc.text(title, pageWidth / 2, 40, { align: 'center' });
  doc.setFontSize(10);
  doc.text(
    `Period ${formatDate(dateRange.startDate)} - ${formatDate(dateRange.endDate)}`,
    pageWidth / 2,
    58,
    { align: 'center' },
  );

  const toPlainText = (value: any) => {
    if (value === null || value === undefined) return '';
    if (typeof value === 'string') return value;
    if (typeof value === 'number') return String(value);
    if (typeof value === 'boolean') return value ? 'Yes' : 'No';
    if (value instanceof Date) return formatDate(value);
    return String(value);
  };

  const head = [printableColumns.map((c) => c.header)];

  const body = safeData.map((row, rowIndex) =>
    printableColumns.map((col) => {
      let value = col.render
        ? col.render((row as any)?.[col.key], row, rowIndex)
        : (row as any)?.[col.key];

      if (React.isValidElement(value)) {
        if (col.key === 'reason1Area') {
          const area = (row as any)?.reason1Area;
          value = typeof area === 'string' ? area : area?.value || '-';
        } else if (col.key === 'efficiency') {
          const alerts = (row as any)?.alerts ?? [];
          const efficiency = (row as any)?.efficiency ?? '';
          if (Array.isArray(alerts) && alerts.length > 0) {
            value = 'Irregular';
          } else {
            switch (String(efficiency)) {
              case 'excellent':
                value = 'Excellent';
                break;
              case 'good':
                value = 'Good';
                break;
              case 'average':
                value = 'Normal';
                break;
              case 'poor':
                value = 'Poor';
                break;
              default:
                value = String(efficiency || 'Unknown');
                break;
            }
          }
        } else if (col.key === 'irregularity') {
          value = (row as any)?.irregularity ? 'Flag' : '-';
        } else if (col.key === 'type') {
          const t = (row as any)?.type;
          value =
            t === 'purchase'
              ? 'Purchase'
              : t === 'stock_transfer'
                ? 'Stock Transfer'
                : 'Dispense';
        } else if (
          typeof (row as any)?.[col.key] === 'string' ||
          typeof (row as any)?.[col.key] === 'number' ||
          typeof (row as any)?.[col.key] === 'boolean'
        ) {
          value = (row as any)?.[col.key];
        } else {
          value = '-';
        }
      }

      return toPlainText(value);
    }),
  );

  autoTable(doc, {
    startY: 90,
    theme: 'grid',
    head,
    body,
    styles: { fontSize: 7, cellPadding: 3, overflow: 'linebreak' },
    headStyles: { fillColor: [217, 217, 217] },
    margin: { left: leftMargin, right: leftMargin },
    tableWidth: 'auto',
  });

  return doc.output('blob');
};

export const exportFullReportsToPdf = async ({
  reports,
  title,
  logoBase64,
  dateRange,
  companyName,
}: {
  reports: { name: string; data: any[]; columns: TableColumn<any>[] }[];
  title: string;
  logoBase64: string;
  dateRange: {
    startDate: Date;
    endDate: Date;
  };
  companyName?: string;
}): Promise<Blob> => {
  const safeReports = Array.isArray(reports) ? reports : [];
  const normalizedLogoBase64 = normalizePngDataUri(logoBase64);

  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'pt',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const leftMargin = 40;

  const toDateValue = (value: any): Date => {
    if (value instanceof Date) return value;
    if (value?.toDate?.() instanceof Date) return value.toDate();
    const d = new Date(value);
    return isNaN(d.getTime()) ? new Date() : d;
  };

  const formatDateShort = (value: any) =>
    new Intl.DateTimeFormat('en-ZA', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    }).format(toDateValue(value));

  const drawSectionHeader = (sectionTitle: string) => {
    try {
      doc.addImage(normalizedLogoBase64, 'PNG', leftMargin, 20, 120, 60);
    } catch {}

    doc.setFontSize(16);
    doc.text(title, pageWidth / 2, 36, { align: 'center' });
    doc.setFontSize(11);
    doc.text(sectionTitle, pageWidth / 2, 54, { align: 'center' });
    doc.setFontSize(9);
    doc.text(
      `Period ${formatDateShort(dateRange.startDate)} - ${formatDateShort(dateRange.endDate)}`,
      pageWidth / 2,
      70,
      { align: 'center' },
    );
  };

  const toPlainText = (value: any) => {
    if (value === null || value === undefined) return '';
    if (typeof value === 'string') return value;
    if (typeof value === 'number') return String(value);
    if (typeof value === 'boolean') return value ? 'Yes' : 'No';
    if (value instanceof Date) return formatDate(value);
    return String(value);
  };

  let started = false;

  for (const report of safeReports) {
    const data = Array.isArray(report.data) ? report.data : [];
    if (data.length === 0) continue;

    if (started) doc.addPage();
    started = true;

    drawSectionHeader(report.name);

    const isSarsReport = /sars/i.test(report.name);
    if (isSarsReport) {
      const unitType: 'storage' | 'transfer' = /transfer/i.test(report.name)
        ? 'transfer'
        : 'storage';

      let cursorY = 95;

      const first = data[0] || {};
      const unitNameFromTitle = report.name.includes(' - ')
        ? report.name.split(' - ').slice(1).join(' - ')
        : '';

      const unitName = first?.unitName || unitNameFromTitle || '';
      const openingBalanceValueRaw = first?.openingBalance;
      const openingBalanceValue =
        typeof openingBalanceValueRaw === 'number' &&
        Number.isFinite(openingBalanceValueRaw)
          ? openingBalanceValueRaw
          : 0;

      const fuelPriceValueRaw = first?.fuelPrice;
      const fuelPriceText =
        typeof fuelPriceValueRaw === 'number' &&
        Number.isFinite(fuelPriceValueRaw)
          ? formatCurrency(fuelPriceValueRaw)
          : '-';

      doc.setFontSize(10);
      doc.text('Farm', leftMargin, cursorY);
      doc.text(companyName || '', leftMargin + 110, cursorY);
      cursorY += 16;

      doc.text(
        unitType === 'transfer' ? 'Transfer Unit' : 'Storage Unit',
        leftMargin,
        cursorY,
      );
      doc.text(String(unitName), leftMargin + 110, cursorY);
      cursorY += 16;

      doc.text('Opening Balance', leftMargin, cursorY);
      doc.text(formatNumber(openingBalanceValue), leftMargin + 110, cursorY);
      doc.text('Fuel Price', leftMargin + 260, cursorY);
      doc.text(fuelPriceText, leftMargin + 370, cursorY);
      cursorY += 18;

      const totalDispenseColumns = 11 + (unitType === 'transfer' ? 1 : 0);
      const headerRow1 = [
        { content: 'Date', rowSpan: 2 },
        { content: 'Opening Balance', rowSpan: 2 },
        { content: 'Purchase', colSpan: 2 },
        { content: 'Reading' },
        { content: 'Dispense', colSpan: totalDispenseColumns },
      ];

      const headerRow2 = [
        'Invoice No',
        'Litres Received',
        'Total',
        'Litres Dispensed',
        'Driver',
        'Vehicle',
        'Reg',
        ...(unitType === 'transfer' ? ['Odometer'] : []),
        'Reason 1 (Farm)',
        'Area Size',
        'Area Unit',
        'Area Usage',
        'Reason 2 (Work Description)',
        'Reason 3 (Type)',
        'Total',
      ];

      const body = data.map((r: any) => {
        const opening = r.openingBalance || 0;
        const received = r.purchases?.litresReceived || 0;
        const dispensed = r.dispenses?.totalLitresDispensed || 0;
        const readingTotalAtTime = received > 0 ? opening + received : opening;
        const closingBalance =
          typeof r.closingBalance === 'number'
            ? r.closingBalance
            : opening + received - dispensed;

        const vehicleType = r.dispenses?.vehicle || '';
        const regSerial = r.dispenses?.regSerial || '';
        const vehicleDisplay =
          vehicleType === 'Transfer Unit'
            ? regSerial || vehicleType
            : vehicleType;
        const regDisplay = vehicleType === 'Transfer Unit' ? '' : regSerial;

        const reason2 =
          r.dispenses?.reason2Description ||
          r.dispenses?.reasonDescription ||
          r.reason2Description ||
          r.reason2WorkDescription ||
          r.reasonDescription ||
          '';

        const area = r.dispenses?.reason1Area;
        const isStockTransfer =
          (r?.purchases?.invoiceNo || '').toString().trim().toLowerCase() ===
          'stock transfer';

        const areaUnitLabel = normalizeAreaUnitLabel(area?.unit);
        const areaUsageLabel = areaUnitLabel ? `L/${areaUnitLabel}` : 'L/unit';
        const areaUsageValue =
          typeof area?.usage === 'number' && Number.isFinite(area.usage)
            ? `${formatNumber(area.usage)} ${areaUsageLabel}`
            : '';

        return [
          formatDateShort(r.date),
          formatNumber(opening),
          r.purchases?.invoiceNo || '',
          formatNumber(received),
          formatNumber(readingTotalAtTime),
          formatNumber(dispensed),
          r.dispenses?.driver || '',
          vehicleDisplay || '',
          regDisplay || '',
          ...(unitType === 'transfer'
            ? [r.reading ? Math.round(r.reading).toString() : '']
            : []),
          isStockTransfer ? 'Stock Transfer' : area?.value || '',
          area?.size ? formatNumber(area.size) : '',
          areaUnitLabel || '',
          areaUsageValue,
          isStockTransfer ? 'Stock Transfer' : reason2,
          isStockTransfer
            ? 'Stock Transfer'
            : r.dispenses?.reason3Produce || '',
          formatNumber(closingBalance),
        ];
      });

      autoTable(doc, {
        startY: cursorY,
        theme: 'grid',
        head: [headerRow1 as any, headerRow2],
        body,
        styles: { fontSize: 7, cellPadding: 3 },
        headStyles: {
          fillColor: [217, 217, 217],
          halign: 'center',
          valign: 'middle',
          lineWidth: 0.8,
          lineColor: [245, 245, 245],
        },
        margin: { left: leftMargin, right: leftMargin },
        tableWidth: 'auto',
      });

      const unitTotalDispensed = data.reduce(
        (sum, row) => sum + (row?.dispenses?.totalLitresDispensed || 0),
        0,
      );

      const totalsY = ((doc as any).lastAutoTable?.finalY ?? cursorY) + 10;
      autoTable(doc, {
        startY: totalsY,
        theme: 'grid',
        head: [['Total Litres Dispensed', '']],
        body: [['', formatNumber(unitTotalDispensed)]],
        styles: { fontSize: 9 },
        headStyles: { fillColor: [217, 217, 217] },
        tableWidth: 240,
        margin: { left: leftMargin },
      });

      continue;
    }

    const printableColumns = (report.columns || []).filter(
      (c) => c.key !== 'actions',
    );

    const head = [printableColumns.map((c) => c.header)];
    const body = data.map((row, rowIndex) =>
      printableColumns.map((col) => {
        let value = col.render
          ? col.render((row as any)?.[col.key], row, rowIndex)
          : (row as any)?.[col.key];

        if (React.isValidElement(value)) {
          if (col.key === 'reason1Area') {
            const area = (row as any)?.dispenses?.reason1Area;
            if (area && typeof area === 'object') {
              const unitLabel = normalizeAreaUnitLabel((area as any).unit);
              const usageLabel = unitLabel ? `L/${unitLabel}` : 'L/unit';
              const usageValue =
                typeof (area as any).usage === 'number' &&
                Number.isFinite((area as any).usage)
                  ? `${formatNumber((area as any).usage)} ${usageLabel}`
                  : '-';
              const sizeValue =
                typeof (area as any).size === 'number' &&
                Number.isFinite((area as any).size)
                  ? `${formatNumber((area as any).size)} ${unitLabel || ''}`.trim()
                  : '-';
              value = `Area: ${(area as any).value || '-'} | Size: ${sizeValue} | Usage: ${usageValue}`;
            } else {
              value = '-';
            }
          } else if (col.key === 'efficiency') {
            const alerts = (row as any)?.alerts ?? [];
            const efficiency = (row as any)?.efficiency ?? '';
            if (Array.isArray(alerts) && alerts.length > 0) {
              value = 'Irregular';
            } else {
              switch (String(efficiency)) {
                case 'excellent':
                  value = 'Excellent';
                  break;
                case 'good':
                  value = 'Good';
                  break;
                case 'average':
                  value = 'Normal';
                  break;
                case 'poor':
                  value = 'Poor';
                  break;
                default:
                  value = String(efficiency || 'Unknown');
                  break;
              }
            }
          } else if (col.key === 'irregularity') {
            value = (row as any)?.irregularity ? 'Flag' : '-';
          } else if (col.key === 'type') {
            const t = (row as any)?.type;
            value =
              t === 'purchase'
                ? 'Purchase'
                : t === 'stock_transfer'
                  ? 'Stock Transfer'
                  : 'Dispense';
          } else if (
            typeof (row as any)?.[col.key] === 'string' ||
            typeof (row as any)?.[col.key] === 'number' ||
            typeof (row as any)?.[col.key] === 'boolean'
          ) {
            value = (row as any)?.[col.key];
          } else {
            value = '-';
          }
        }

        return toPlainText(value);
      }),
    );

    autoTable(doc, {
      startY: 90,
      theme: 'grid',
      head,
      body,
      styles: { fontSize: 7, cellPadding: 3, overflow: 'linebreak' },
      headStyles: { fillColor: [217, 217, 217] },
      margin: { left: leftMargin, right: leftMargin },
      tableWidth: 'auto',
    });
  }

  return doc.output('blob');
};

export async function getBase64FromUrl(url: string): Promise<string> {
  const res = await fetch(url);
  const blob = await res.blob();

  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const base64 = reader.result as string;
      resolve(base64.split(',')[1]); // strip "data:image/png;base64,"
    };
    reader.readAsDataURL(blob);
  });
}
