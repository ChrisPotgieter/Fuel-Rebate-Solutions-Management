import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Check } from 'lucide-react';
import clsx from 'clsx';

type MultiSelectProps = {
  label: string;
  name: string;
  options: string[];
  value: string[];
  onChange: (value: string[]) => void;
  placeholder?: string;
  isMandatory?: boolean;
  error?: string;
  className?: string;
};

const MultiSelect = ({
  label,
  name,
  options,
  value,
  onChange,
  placeholder = 'Select options',
  isMandatory,
  error,
  className,
}: MultiSelectProps) => {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  // Close on outside click
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const toggleOption = (opt: string) => {
    if (value.includes(opt)) {
      onChange(value.filter((v) => v !== opt));
    } else {
      onChange([...value, opt]);
    }
  };

  return (
    <div className="space-y-2" ref={ref}>
      <label htmlFor={name} className="block font-medium text-md">
        {label} {isMandatory && <span className="text-red-500">*</span>}
      </label>

      {/* Trigger */}
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className={clsx(
          'w-full flex justify-between items-center px-4 py-2 bg-white shadow-[5px_4px_15px_rgba(0,0,0,0.2)]',
          'focus:outline-none',
          className,
        )}
      >
        <span className="text-sm text-left truncate">
          {value.length ? value.join(', ') : placeholder}
        </span>
        <ChevronDown className="h-4 w-4 opacity-60" />
      </button>

      {/* Dropdown */}
      {open && (
        <div className="mt-1 bg-white shadow-lg border max-h-60 overflow-y-auto z-50">
          {options.map((opt) => {
            const selected = value.includes(opt);

            return (
              <div
                key={opt}
                onClick={() => toggleOption(opt)}
                className="flex items-center gap-2 px-4 py-2 cursor-pointer hover:bg-gray-100"
              >
                <Check
                  className={clsx(
                    'h-4 w-4',
                    selected ? 'opacity-100' : 'opacity-0',
                  )}
                />
                <span className="text-sm">{opt}</span>
              </div>
            );
          })}
        </div>
      )}

      {error && <p className="text-xs text-red-500 text-end">{error}</p>}
    </div>
  );
};

export default MultiSelect;
