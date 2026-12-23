import React from 'react';
import { X } from 'lucide-react';
import clsx from 'clsx';

type FormDeleteButtonProps = {
  onClick: () => void;
  className?: string;
};

const FormDeleteButton: React.FC<FormDeleteButtonProps> = ({
  onClick,
  className,
}: FormDeleteButtonProps) => {
  return (
    <button
      type="button"
      onClick={onClick}
      className={clsx(
        'cursor-pointer border border-gray-200 py-1 px-1 rounded-full text-sm font-medium hover:bg-primary hover:text-white hover:border-primary transition',
        className,
      )}
    >
      <X className="w-4 h-4" />
    </button>
  );
};

export default FormDeleteButton;
