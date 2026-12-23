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
  StorageUnitItem,
} from '@/features/profile/components/formSchema';
import FormInput from '@/components/ui/forms/FormInput';
import FormButton from '@/components/ui/forms/FormButton';
import FormArchiveButton from '@/components/ui/forms/FormArchiveButton';
import FormDeleteButton from '@/components/ui/forms/FormDeleteButton';
import ConfirmationDialog from '@/components/ui/forms/ConfirmationDialog';

type Props = {
  fields: ({ id: string } & StorageUnitItem)[];
  control: Control<MyProfileFormData>;
  append: UseFieldArrayAppend<MyProfileFormData>;
  remove: UseFieldArrayRemove;
  errors: FieldErrors<MyProfileFormData>;
  setValue: UseFormSetValue<MyProfileFormData>;
};

const StorageUnitFieldsList: React.FC<Props> = ({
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
            Storage Unit {index + 1} {field.is_active === false && <span className="text-yellow-600 text-sm">(Archived)</span>}
          </p>
          <div className="grid grid-cols-1 lg:grid-cols-5 gap-4 xl:gap-8 mb-4 xl:mb-0">
            <Controller
              control={control}
              name={`storageUnits.${index}.storageUnit`}
              render={({ field }) => (
                <FormInput
                  type="text"
                  label={`Storage Unit`}
                  name={field.name}
                  value={field.value}
                  onChange={field.onChange}
                  error={
                    errors.storageUnits?.[index]?.storageUnit?.message
                  }
                />
              )}
            />

            <Controller
              control={control}
              name={`storageUnits.${index}.openingBalance`}
              render={({ field }) => (
                <FormInput
                  type="text"
                  label="Opening Balance"
                  name={field.name}
                  value={field.value}
                  onChange={field.onChange}
                  error={
                    errors.storageUnits?.[index]?.openingBalance?.message
                  }
                />
              )}
            />

            <Controller
              control={control}
              name={`storageUnits.${index}.currentPrice`}
              render={({ field }) => (
                <FormInput
                  type="text"
                  label="Price"
                  name={field.name}
                  value={field.value}
                  onChange={field.onChange}
                  error={errors.storageUnits?.[index]?.currentPrice?.message}
                />
              )}
            />

            <Controller
              control={control}
              name={`storageUnits.${index}.tankSize`}
              render={({ field }) => (
                <FormInput
                  type="text"
                  label="Tank Size"
                  name={field.name}
                  value={field.value}
                  onChange={field.onChange}
                  error={errors.storageUnits?.[index]?.tankSize?.message}
                />
              )}
            />

            <div
              className={`flex items-center justify-start gap-2`}
            >
              {/* Always show remove/archive button */}
              {(!field.storageUnit || field.storageUnit.trim() === '') ? (
                <FormDeleteButton 
                  onClick={() => remove(index)}
                />
              ) : field.is_active === false ? (
                <FormButton
                  label="Restore"
                  onClick={() => {
                    const updatedStorageUnits = [...fields];
                    updatedStorageUnits[index] = { ...updatedStorageUnits[index], is_active: true };
                    setValue('storageUnits', updatedStorageUnits, { shouldDirty: true });
                  }}
                />
              ) : (
                <FormArchiveButton 
                  onClick={() => {
                    setConfirmDialog({
                      isOpen: true,
                      type: 'archive',
                      title: 'Archive Storage Unit',
                      message: `Are you sure you want to archive "${field.storageUnit}"? This will preserve the data for historical records but remove it from active use.`,
                      onConfirm: () => {
                        // Set is_active to false instead of removing
                        const updatedStorageUnits = [...fields];
                        updatedStorageUnits[index] = { ...updatedStorageUnits[index], is_active: false };
                        setValue('storageUnits', updatedStorageUnits, { shouldDirty: true });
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
                      storageUnit: '',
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

export default StorageUnitFieldsList;
