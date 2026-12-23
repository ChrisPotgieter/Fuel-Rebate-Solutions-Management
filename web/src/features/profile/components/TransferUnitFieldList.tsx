import { Controller } from 'react-hook-form';
import { useState } from 'react';
import type {
  Control,
  FieldErrors,
  UseFieldArrayRemove,
  UseFieldArrayAppend,
  UseFormSetValue,
} from 'react-hook-form';
import type {
  MyProfileFormData,
  TransferUnitItem,
} from '@/features/profile/components/formSchema';
import FormInput from '@/components/ui/forms/FormInput';
import FormButton from '@/components/ui/forms/FormButton';
import FormArchiveButton from '@/components/ui/forms/FormArchiveButton';
import FormDeleteButton from '@/components/ui/forms/FormDeleteButton';
import ConfirmationDialog from '@/components/ui/forms/ConfirmationDialog';

type Props = {
  fields: ({ id: string } & TransferUnitItem)[];
  control: Control<MyProfileFormData>;
  append: UseFieldArrayAppend<MyProfileFormData>;
  remove: UseFieldArrayRemove;
  errors: FieldErrors<MyProfileFormData>;
  setValue: UseFormSetValue<MyProfileFormData>;
};

const TransferUnitFieldsList: React.FC<Props> = ({
  fields,
  control,
  append,
  remove,
  errors,
  setValue,
}: Props) => {
  const [confirmDialog, setConfirmDialog] = useState<{
    isOpen: boolean;
    type: 'delete' | 'archive';
    onConfirm: () => void;
    title: string;
    message: string;
  }>({
    isOpen: false,
    type: 'delete',
    onConfirm: () => {},
    title: '',
    message: ''
  });
  return (
    <div>
      {fields.map((field, index) => (
        <div key={field.id} className={field.is_active === false ? 'opacity-50' : ''}>
          <p className="font-semibold text-gray-400 mb-2">
            Transfer Unit {index + 1} {field.is_active === false && <span className="text-yellow-600 text-sm">(Archived)</span>}
          </p>
          <div className="grid grid-cols-1 lg:grid-cols-5 gap-4 xl:gap-8 mb-4 xl:mb-0">
            <Controller
              control={control}
              name={`transferUnits.${index}.transferUnit`}
              render={({ field }) => (
                <FormInput
                  type="text"
                  label={`Transfer Unit`}
                  name={field.name}
                  value={field.value}
                  onChange={field.onChange}
                  error={
                    errors.transferUnits?.[index]?.transferUnit?.message
                  }
                />
              )}
            />

            <Controller
              control={control}
              name={`transferUnits.${index}.openingBalance`}
              render={({ field }) => (
                <FormInput
                  type="text"
                  label="Opening Balance"
                  name={field.name}
                  value={field.value}
                  onChange={field.onChange}
                  error={
                    errors.transferUnits?.[index]?.openingBalance?.message
                  }
                />
              )}
            />

            <Controller
              control={control}
              name={`transferUnits.${index}.currentPrice`}
              render={({ field }) => (
                <FormInput
                  type="text"
                  label="Price"
                  name={field.name}
                  value={field.value}
                  onChange={field.onChange}
                  error={
                    errors.transferUnits?.[index]?.currentPrice?.message
                  }
                />
              )}
            />

            <Controller
              control={control}
              name={`transferUnits.${index}.tankSize`}
              render={({ field }) => (
                <FormInput
                  type="text"
                  label="Tank Size"
                  name={field.name}
                  value={field.value}
                  onChange={field.onChange}
                  error={
                    errors.transferUnits?.[index]?.tankSize?.message
                  }
                />
              )}
            />

            <div
              className={`flex items-center justify-start gap-2`}
            >
              {/* Always show remove/archive button */}
              {(!field.transferUnit || field.transferUnit.trim() === '') ? (
                <FormDeleteButton 
                  onClick={() => remove(index)}
                />
              ) : field.is_active === false ? (
                <FormButton
                  label="Restore"
                  onClick={() => {
                    const updatedTransferUnits = [...fields];
                    updatedTransferUnits[index] = { ...updatedTransferUnits[index], is_active: true };
                    setValue('transferUnits', updatedTransferUnits, { shouldDirty: true });
                  }}
                />
              ) : (
                <FormArchiveButton 
                  onClick={() => {
                    setConfirmDialog({
                      isOpen: true,
                      type: 'archive',
                      title: 'Archive Transfer Unit',
                      message: `Are you sure you want to archive "${field.transferUnit}"? This will preserve the data for historical records but remove it from active use.`,
                      onConfirm: () => {
                        const updatedTransferUnits = [...fields];
                        updatedTransferUnits[index] = { ...updatedTransferUnits[index], is_active: false };
                        setValue('transferUnits', updatedTransferUnits, { shouldDirty: true });
                      }
                    });
                  }}
                />
              )}
              {index === fields.length - 1 && (
                <FormButton
                  label="Add"
                  onClick={() =>
                    append({
                      transferUnit: '',
                      openingBalance: 0,
                      tankSize: 0,
                      currentPrice:0,
                      is_active: true,
                    })
                  }
                />
              )}
            </div>
          </div>
        </div>
      ))}
      
      <ConfirmationDialog
        isOpen={confirmDialog.isOpen}
        onClose={() => setConfirmDialog(prev => ({ ...prev, isOpen: false }))}
        onConfirm={confirmDialog.onConfirm}
        title={confirmDialog.title}
        message={confirmDialog.message}
        type={confirmDialog.type}
        confirmText={confirmDialog.type === 'archive' ? 'Archive' : 'Delete'}
      />
    </div>
  );
};

export default TransferUnitFieldsList;
