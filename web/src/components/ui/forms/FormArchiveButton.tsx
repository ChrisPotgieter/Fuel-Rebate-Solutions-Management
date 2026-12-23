import React from 'react';
import { Archive } from 'lucide-react';

interface FormArchiveButtonProps {
  onClick: () => void;
  disabled?: boolean;
  className?: string;
}

const FormArchiveButton: React.FC<FormArchiveButtonProps> = ({
  onClick,
  disabled = false,
  className = '',
}) => {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`
        inline-flex items-center justify-center
        w-8 h-8 rounded-md
        text-gray-500 hover:text-yellow-600
        hover:bg-yellow-50
        transition-colors duration-200
        disabled:opacity-50 disabled:cursor-not-allowed
        ${className}
      `}
      title="Archive item (preserves historical data)"
    >
      <Archive size={16} />
    </button>
  );
};

export default FormArchiveButton;
