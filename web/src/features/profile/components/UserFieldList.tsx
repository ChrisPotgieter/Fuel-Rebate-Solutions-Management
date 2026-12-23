import { Controller, useWatch } from 'react-hook-form';
import { useState } from 'react';
import type { Control, FieldErrors, UseFormSetValue } from 'react-hook-form';
import type { MyProfileFormData } from '@/features/profile/components/formSchema';
import FormInput from '@/components/ui/forms/FormInput';
import FormButton from '@/components/ui/forms/FormButton';
import FormArchiveButton from '@/components/ui/forms/FormArchiveButton';
import FormDeleteButton from '@/components/ui/forms/FormDeleteButton';
import ConfirmationDialog from '@/components/ui/forms/ConfirmationDialog';

type Props = {
  control: Control<MyProfileFormData>;
  errors: FieldErrors<MyProfileFormData>;
  setValue: UseFormSetValue<MyProfileFormData>;
};

const UserFieldList: React.FC<Props> = ({
  control,
  errors,
  setValue,
}: Props) => {
  const users = useWatch({ control, name: 'users' }) || [];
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

  const addUser = () => {
    const newUsers = [...users, { value: '', is_active: true }];
    setValue('users', newUsers);
  };

  const removeUser = (index: number) => {
    const newUsers = users.filter((_: any, i: number) => i !== index);
    setValue('users', newUsers, { shouldDirty: true });
  };

  return (
    <div>
      {users.length === 0 && (
        <div className="flex justify-start mb-4">
          <FormButton label="Add" onClick={addUser} />
        </div>
      )}
      {users.map((user: any, index: number) => (
        <div
          key={index}
          className={`grid grid-cols-1 lg:grid-cols-2 gap-2 xl:gap-6 mb-4 xl:mb-0 ${user.is_active === false ? 'opacity-50' : ''}`}
        >
          <Controller
            control={control}
            name={`users.${index}.value`}
            render={({ field }) => (
              <FormInput
                type="text"
                label={`User ${index + 1}${user.is_active === false ? ' (Archived)' : ''}`}
                name={field.name}
                value={field.value || ''}
                onChange={(e) => field.onChange(e.target.value)}
                error={errors.users?.[index]?.value?.message}
              />
            )}
          />

          <div className={`flex items-center justify-start gap-2`}>
            {/* Always show remove/archive button */}
            {!user.value || user.value.trim() === '' ? (
              <FormDeleteButton onClick={() => removeUser(index)} />
            ) : user.is_active === false ? (
              <FormButton
                label="Restore"
                onClick={() => {
                  const updatedUsers = [...users];
                  updatedUsers[index] = {
                    ...updatedUsers[index],
                    is_active: true,
                  };
                  setValue('users', updatedUsers, { shouldDirty: true });
                }}
              />
            ) : (
              <FormArchiveButton
                onClick={() => {
                  setConfirmDialog({
                    isOpen: true,
                    type: 'archive',
                    title: 'Archive Driver',
                    message: `Are you sure you want to archive "${user.value}"? This will preserve the data for historical records but remove it from active use.`,
                    onConfirm: () => {
                      const updatedUsers = [...users];
                      updatedUsers[index] = {
                        ...updatedUsers[index],
                        is_active: false,
                      };
                      setValue('users', updatedUsers, { shouldDirty: true });
                    },
                  });
                }}
              />
            )}
            {index === users.length - 1 && (
              <FormButton label="Add" onClick={addUser} />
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

export default UserFieldList;
