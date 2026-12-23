import React from 'react';
import clsx from 'clsx';

type FormButtonProps = {
  label: string;
  onClick?: () => void;
  className?: string;
  disabled?: boolean;
  type?: 'button' | 'submit' | 'reset';
};

const FormButton: React.FC<FormButtonProps> = ({
  label,
  onClick,
  className,
  disabled = false,
  type = 'button',
}: FormButtonProps) => {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className={clsx(
        'max-h-10 cursor-pointer bg-primary text-white py-2 px-3 rounded-full text-sm font-medium hover:bg-black transition disabled:opacity-50 disabled:cursor-not-allowed',
        className,
      )}
    >
      {label}
    </button>
  );
};

export default FormButton;
