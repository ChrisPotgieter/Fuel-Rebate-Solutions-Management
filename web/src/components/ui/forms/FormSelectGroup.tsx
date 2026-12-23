import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/primitives/select';
import { SelectGroup } from '@radix-ui/react-select';
import clsx from 'clsx';
import { forwardRef } from 'react';

type GroupedOption = {
  label: string;
  options: string[];
};

type FormSelectInputProps = {
  label: string;
  name: string;
  groupedOptions: GroupedOption[];
  value?: string;
  placeholder?: string;
  isMandatory?: boolean;
  onChange: (value: string) => void;
  error?: string;
  className?: string;
};

const FormSelectGroupField = forwardRef<HTMLDivElement, FormSelectInputProps>(
  (
    {
      label,
      error,
      className,
      name,
      groupedOptions,
      value,
      placeholder,
      isMandatory,
      onChange,
    },
    ref,
  ) => {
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
            <Select onValueChange={onChange} value={value}>
              <SelectTrigger
                id={name}
                className={clsx(
                  'w-full pl-4 py-2 rounded-none shadow-[5px_4px_15px_rgba(0,0,0,0.2)] border outline-none border-none bg-white',
                  className,
                )}
              >
                <SelectValue placeholder={placeholder} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem
                  key={'placeholder'}
                  value="EMPTY"
                  className="text-sm"
                >
                  None
                </SelectItem>
                {groupedOptions.map((group) => (
                  <SelectGroup key={group.label}>
                    <div className="px-3 py-1 text-xs text-muted-foreground uppercase tracking-wide">
                      {group.label}
                    </div>
                    {group.options.map((opt) => (
                      <SelectItem key={opt} value={opt} className="text-sm">
                        {opt}
                      </SelectItem>
                    ))}
                  </SelectGroup>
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

FormSelectGroupField.displayName = 'FormSelectGroupField';
export default FormSelectGroupField;
