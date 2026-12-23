import React from 'react';
import FormButton from '@/components/ui/forms/FormButton';

interface ReportActionsProps {
  reportData: any;
  title: string;
  handleExport: (data: any, title: string, format: 'print' | 'excel') => void;
}

const ReportActions: React.FC<ReportActionsProps> = ({
  reportData,
  title,
  handleExport,
}) => (
  <div className="flex w-full flex-wrap gap-2 sm:w-auto sm:flex-nowrap">
    <FormButton
      label="PRINT"
      onClick={() => handleExport(reportData, title, 'print')}
      className="bg-primary flex items-center justify-center gap-2 w-full sm:w-auto"
    />
    <FormButton
      label="DOWNLOAD"
      onClick={() => handleExport(reportData, title, 'excel')}
      className="bg-primary flex items-center justify-center gap-2 w-full sm:w-auto"
    />
  </div>
);

export default ReportActions;
