import { forwardRef, useState } from 'react';
import type { InputHTMLAttributes } from 'react';
import { Eye, EyeOff, CircleAlert } from 'lucide-react';
import clsx from 'clsx';

interface FormInputProps extends InputHTMLAttributes<HTMLInputElement> {
  type: 'text' | 'email' | 'password';
  label?: string;
  error?: string;
  className?: string;
  showToggle?: boolean; // only used for password inputs
  isMandatory?: boolean;
  icon?: React.ReactNode;
}

const FormInput = forwardRef<HTMLInputElement, FormInputProps>(
  (
    { label, error, className, type, showToggle, icon, isMandatory, ...props },
    ref,
  ) => {
    const [showPassword, setShowPassword] = useState(false);
    const isPassword = type === 'password';

    const hasLabel = Boolean(label && label.trim() !== "");

    return (
      <div className="w-full">
        {hasLabel ? (

          <div className="w-full grid grid-cols-[0.5fr_1fr] xl:grid-cols-[0.7fr_1fr] gap-2">
            <label className="block mb-1 font-medium">
              {label}
              {isMandatory && <span className="text-red-500"> *</span>}
            </label>

            <InputField
              ref={ref}
              error={error}
              className={className}
              type={type}
              showToggle={showToggle}
              icon={icon}
              {...props}
            />
          </div>
        ) : (
          <InputField
            ref={ref}
            error={error}
            className={className}
            type={type}
            showToggle={showToggle}
            icon={icon}
            {...props}
          />
        )}

        {error && <p className="mt-1 text-xs text-red-500 text-end">{error}</p>}
      </div>
    );
  },
);

// Extracted the input UI so it can be reused
const InputField = forwardRef(
  ({ error, className, type, showToggle, icon, ...props }: any, ref: any) => {
    const [showPassword, setShowPassword] = useState(false);
    const isPassword = type === "password";

    return (
      <div className="w-full relative">
        <input
          ref={ref}
          {...props}
          type={
            isPassword && showToggle
              ? showPassword
                ? "text"
                : "password"
              : type
          }
          className={clsx(
            "w-full pl-4 py-2 border outline-none shadow-[5px_4px_15px_rgba(0,0,0,0.2)] bg-white",
            isPassword && showToggle ? "pr-14" : error ? "pr-10" : "pr-4",
            className,
          )}
        />

        {icon && (
          <div className="absolute inset-y-0 right-0 flex items-center pr-4 pl-4 text-gray-400 bg-[#F3F6F9] max-h-5">
            {icon}
          </div>
        )}
      </div>
    );
  }
);


export default FormInput;
