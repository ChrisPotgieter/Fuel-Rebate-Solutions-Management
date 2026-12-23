import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/primitives/select';
import clsx from 'clsx';
import { forwardRef } from 'react';

type Option = {
  label: string;
  value: string;
};

type LabeledFormSelectProps = {
  label: string;
  name: string;
  options: Option[];
  value?: string;
  placeholder?: string;
  isMandatory?: boolean;
  onChange: (value: string) => void;
  error?: string;
  className?: string;
};

const LabeledFormSelect = forwardRef<HTMLDivElement, LabeledFormSelectProps>(
  (
    {
      label,
      error,
      className,
      name,
      options,
      value,
      placeholder,
      isMandatory,
      onChange,
    },
    ref,
  ) => {

const selectedOption = options.find(opt => opt.value === value);
    return (
      <div>
        <div
          className="grid grid-cols-[0.5fr_1fr] xl:grid-cols-[0.7fr_1fr] gap-2"
          ref={ref}
        >
          <label htmlFor={name} className="block font-medium text-md">
            {label} {isMandatory && <span className="text-red-500"> *</span>}
          </label>

          <div>
            <Select onValueChange={onChange} value={value ?? ''}>
              <SelectTrigger
                id={name}
                className={clsx(
                  'w-full pl-4 py-2 rounded-none shadow-[5px_4px_15px_rgba(0,0,0,0.2)] border outline-none border-none bg-white',
                  className,
                )}
              >
                <SelectValue placeholder={placeholder}>
                  {selectedOption?.label ?? placeholder}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {options.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value} className="text-sm">
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        <div className="w-full text-end mt-2">
          {error && <p className="mt-1 text-xs text-red-500">{error}</p>}
        </div>
      </div>
    );
  },
);

LabeledFormSelect.displayName = 'LabeledFormSelect';
export default LabeledFormSelect;
