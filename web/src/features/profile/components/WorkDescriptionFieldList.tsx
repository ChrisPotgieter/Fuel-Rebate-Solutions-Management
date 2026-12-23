import { Controller, useWatch } from 'react-hook-form';
import { useEffect, useState } from 'react';
import type {
  Control,
  FieldErrors,
  UseFieldArrayRemove,
  UseFieldArrayAppend,
} from 'react-hook-form';
import type { MyProfileFormData } from '@/features/profile/components/formSchema';
import { workDescriptionService } from '@/features/catalog/services/workDescriptionService';
import FormButton from '@/components/ui/forms/FormButton';
import FormDeleteButton from '@/components/ui/forms/FormDeleteButton';
import ConfirmationDialog from '@/components/ui/forms/ConfirmationDialog';
import LabeledFormSelect from '@/components/ui/forms/LabeledFormSelect';

type Props = {
  fields: { id: string }[];
  control: Control<MyProfileFormData>;
  append: UseFieldArrayAppend<MyProfileFormData, 'workDescriptions'>;
  remove: UseFieldArrayRemove;
  errors: FieldErrors<MyProfileFormData>;
  industry?: string;
  selectedValues?: string[];
};

type WorkDescriptionOption = {
  id: string;
  name: string;
  industries?: string[];
};

const WorkDescriptionFieldList: React.FC<Props> = ({
  fields,
  control,
  append,
  remove,
  errors,
  industry,
  selectedValues,
}: Props) => {
  const workDescriptions =
    useWatch({ control, name: 'workDescriptions' }) || [];
  const [options, setOptions] = useState<WorkDescriptionOption[]>([]);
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

  useEffect(() => {
    let cancelled = false;

    const resolveIndustry = (value?: string) => {
      const normalized = (value ?? '').toLowerCase();
      if (
        normalized.includes('farming') ||
        normalized.includes('agriculture')
      ) {
        return 'Farming';
      }
      if (normalized.includes('mining')) return 'Mining';
      return undefined;
    };

    const loadOptions = async () => {
      try {
        const resolvedIndustry = resolveIndustry(industry);
        const items = await workDescriptionService.getAll(true);

        const filtered = resolvedIndustry
          ? items.filter(
              (i) =>
                i.industries?.includes(resolvedIndustry) ||
                i.industries?.includes('General'),
            )
          : items;

        if (!cancelled) {
          setOptions(
            filtered.map((i) => ({
              id: i.id,
              name: i.name,
              industries: i.industries,
            })),
          );
        }
      } catch (e) {
        if (!cancelled) setOptions([]);
      }
    };

    loadOptions();
    return () => {
      cancelled = true;
    };
  }, [industry]);

  const buildSelectOptions = (currentId?: string) => {
    const selected = new Set((selectedValues || []).filter(Boolean));
    if (currentId) selected.delete(currentId);
    return options
      .filter((o) => !selected.has(o.id))
      .map((o) => ({ label: o.name, value: o.id }));
  };
  return (
    <div>
      {fields.map((field, index) => (
        <div
          key={field.id}
          className="grid grid-cols-1 gap-2 mb-4 xl:mb-0 xl:grid-cols-[1fr_0.4fr] xl:gap-6"
        >
          <Controller
            control={control}
            name={`workDescriptions.${index}`}
            render={({ field }) => (
              <LabeledFormSelect
                label={`Work Description ${index + 1}`}
                name={field.name}
                value={field.value?.id || ''}
                error={(errors.workDescriptions as any)?.[index]?.id?.message}
                options={buildSelectOptions(field.value?.id || undefined)}
                onChange={(value) => field.onChange({ id: value || '' })}
                placeholder="Select work description"
              />
            )}
          />

          <div className={`flex items-center justify-start gap-2`}>
            {/* Work descriptions can be deleted */}
            <FormDeleteButton
              onClick={() => {
                const currentId = (workDescriptions as any)?.[index]?.id;
                const hasValue = Boolean((currentId || '').trim());
                if (!hasValue) {
                  remove(index);
                  return;
                }

                setConfirmDialog({
                  isOpen: true,
                  type: 'delete',
                  title: 'Delete Work Description',
                  message:
                    'Are you sure you want to delete this work description?',
                  onConfirm: () => remove(index),
                });
              }}
            />
            {index === fields.length - 1 && (
              <FormButton label="Add" onClick={() => append({ id: '' })} />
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

export default WorkDescriptionFieldList;
