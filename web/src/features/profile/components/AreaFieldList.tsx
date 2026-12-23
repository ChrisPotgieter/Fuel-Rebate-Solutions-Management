import { Controller } from 'react-hook-form';
import { useState } from 'react';
import type { Control, FieldErrors, UseFormSetValue } from 'react-hook-form';
import type { MyProfileFormData } from '@/features/profile/components/formSchema';
import FormInput from '@/components/ui/forms/FormInput';
import FormSelectField from '@/components/ui/forms/FormSelect';
import FormButton from '@/components/ui/forms/FormButton';
import FormArchiveButton from '@/components/ui/forms/FormArchiveButton';
import FormDeleteButton from '@/components/ui/forms/FormDeleteButton';
import ConfirmationDialog from '@/components/ui/forms/ConfirmationDialog';

type Props = {
  fields: {
    id: string;
    value: string;
    size: number;
    unit: string;
    is_active: boolean;
  }[];
  control: Control<MyProfileFormData>;
  append: () => void;
  remove: (index: number) => void;
  errors: FieldErrors<MyProfileFormData>;
  setValue: UseFormSetValue<MyProfileFormData>;
};

const AreaFieldList: React.FC<Props> = ({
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
    message: '',
  });

  return (
    <div className=" mb-20">
      {fields.map((field, index) => (
        <div
          key={field.id}
          className={`grid grid-cols-1 gap-3 mb-4 
    xl:grid-cols-[1fr_1fr_1fr_1fr_auto] 
    xl:items-end xl:gap-4
    border-b border-gray-100 pb-4
    ${field.is_active === false ? 'opacity-50' : ''}`}
        >
          {/* Area Name */}
          <Controller
            control={control}
            name={`areas.${index}.value`}
            render={({ field }) => (
              <FormInput
                type="text"
                label="Area Name"
                value={field.value}
                onChange={field.onChange}
                error={errors.areas?.[index]?.value?.message}
              />
            )}
          />

          {/* Size */}
          <Controller
            control={control}
            name={`areas.${index}.size`}
            render={({ field }) => (
              <FormInput
                type="text"
                label="Size"
                value={field.value}
                onChange={field.onChange}
                error={errors.areas?.[index]?.size?.message}
              />
            )}
          />

          {/* Unit */}
          <Controller
            control={control}
            name={`areas.${index}.unit`}
            render={({ field }) => (
              <FormSelectField
                label="Unit"
                name={field.name}
                value={field.value}
                onChange={(value) => field.onChange(value)}
                options={['Hr', 'Ha', 'Km']}
                error={errors.areas?.[index]?.unit?.message}
              />
            )}
          />

          {/* Actions */}
          <div className="flex items-center gap-2 pb-1">
            {!field.value || field.value.trim() === '' ? (
              <FormDeleteButton onClick={() => remove(index)} />
            ) : field.is_active === false ? (
              <FormButton
                label="Restore"
                onClick={() =>
                  setValue(`areas.${index}.is_active`, true, {
                    shouldDirty: true,
                  })
                }
              />
            ) : (
              <FormArchiveButton
                onClick={() =>
                  setConfirmDialog({
                    isOpen: true,
                    type: 'archive',
                    title: 'Archive Area',
                    message: `Are you sure you want to archive "${field.value}"?`,
                    onConfirm: () =>
                      setValue(`areas.${index}.is_active`, false, {
                        shouldDirty: true,
                      }),
                  })
                }
              />
            )}

            {index === fields.length - 1 && (
              <FormButton label="Add" onClick={() => append()} />
            )}
          </div>
        </div>
      ))}

      <ConfirmationDialog
        isOpen={confirmDialog.isOpen}
        onClose={() => setConfirmDialog((prev) => ({ ...prev, isOpen: false }))}
        onConfirm={confirmDialog.onConfirm}
        title={confirmDialog.title}
        message={confirmDialog.message}
        type={confirmDialog.type}
        confirmText={confirmDialog.type === 'archive' ? 'Archive' : 'Delete'}
      />
    </div>
  );
};

export default AreaFieldList;
