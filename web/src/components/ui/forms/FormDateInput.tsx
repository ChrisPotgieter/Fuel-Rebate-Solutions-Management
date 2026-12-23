import { CalendarDays } from 'lucide-react';
import { Button } from '@/components/ui/primitives/button';
import { Calendar } from '@/components/ui/primitives/calendar';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/primitives/popover';
import React, { useState } from 'react';
import clsx from 'clsx';

type Props = {
  label?: string;
  value?: Date | undefined;
  error?: string;
  name: string;
  onChange: (value: any) => void;
  fromDate?: Date | undefined;
  isMandatory?: boolean;
};

const FormDateInput: React.FC<Props> = ({
  label,
  value,
  isMandatory,
  onChange,
  fromDate,
}: Props) => {
  const [open, setOpen] = useState(false);

  return (
    <div>
      <div className="w-full grid grid-cols-[0.5fr_1fr] xl:grid-cols-[0.7fr_1fr] gap-2">
        {label && (
          <label className="block mb-1 font-medium">
            {label}
            {isMandatory ? <span className="text-red-500"> *</span> : ''}
          </label>
        )}
        <div className="w-full relative">
          <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger asChild>
              <Button
  variant="outline"
  id="date"
  className={clsx(
    'rounded-none w-full min-w-32 pl-4 py-2 shadow-[5px_4px_15px_rgba(0,0,0,0.1)] border outline-none border-none',
  )}
>
  {value instanceof Date
    ? value.toLocaleDateString('en-GB')
    : 'Select date'}
</Button>
            </PopoverTrigger>
            <PopoverContent
              className="w-auto overflow-hidden p-0"
              align="start"
            >
              <Calendar
                mode="single"
                selected={value}
                captionLayout="dropdown"
                onSelect={(date) => {
                  if (date) onChange(date); // sends back to setFieldValue
                  setOpen(false);
                }}
                disabled={fromDate ? { before: fromDate } : undefined}
              />
            </PopoverContent>
          </Popover>
          <CalendarDays className="absolute top-2 right-2 w-4 h-4" />
        </div>
      </div>
    </div>
  );
};

export default FormDateInput;
