import FormDateInput from './FormDateInput';

interface DateRangePickerProps {
  startDate: Date | undefined;
  endDate: Date | undefined;
  onChange: (range: {
    startDate: Date | undefined;
    endDate: Date | undefined;
  }) => void;
}

export function DateRangePicker({
  startDate,
  endDate,
  onChange,
}: DateRangePickerProps) {
  const handleStartChange = (date: Date | undefined) => {
    onChange({ startDate: date, endDate });
  };

  const handleEndChange = (date: Date | undefined) => {
    onChange({ startDate, endDate: date });
  };

  return (
    <div className="flex w-full flex-col gap-2 sm:pl-2">
      <div className="flex flex-col gap-2 md:flex-row md:items-center md:gap-4">
        <p className="font-semibold">Date Range:</p>
        <div className="flex w-full flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
          <div className="flex items-center gap-2">
            <span>From</span>
            <FormDateInput
              name="startDate"
              value={startDate}
              onChange={handleStartChange}
            />
          </div>

          <div className="flex items-center gap-2">
            <span>To</span>
            <FormDateInput
              name="endDate"
              value={endDate}
              onChange={handleEndChange}
              fromDate={startDate ?? undefined}
            />
          </div>
        </div>
      </div>

      {startDate && endDate && endDate < startDate && (
        <p className="text-red-500 text-sm">
          End date must be after start date.
        </p>
      )}
    </div>
  );
}
