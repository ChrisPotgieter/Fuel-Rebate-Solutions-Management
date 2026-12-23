import { Controller, useWatch } from 'react-hook-form';
import { useEffect, useState } from 'react';
import type {
  Control,
  FieldErrors,
  UseFieldArrayRemove,
  UseFieldArrayAppend,
} from 'react-hook-form';
import type { MyProfileFormData } from '@/features/profile/components/formSchema';
import { productTypeService } from '@/features/catalog/services/productTypeService';
import FormButton from '@/components/ui/forms/FormButton';
import FormDeleteButton from '@/components/ui/forms/FormDeleteButton';
import ConfirmationDialog from '@/components/ui/forms/ConfirmationDialog';
import LabeledFormSelect from '@/components/ui/forms/LabeledFormSelect';

type ProductTypeOption = { id: string; name: string; industries?: string[] };

type Props = {
  fields: { id: string }[];
  control: Control<MyProfileFormData>;
  append: UseFieldArrayAppend<MyProfileFormData, 'productTypes'>;
  remove: UseFieldArrayRemove;
  errors: FieldErrors<MyProfileFormData>;
  industry?: string;
  selectedValues?: string[];
};

const ProductTypeFieldList: React.FC<Props> = ({
  fields,
  control,
  append,
  remove,
  errors,
  industry,
  selectedValues = [],
}: Props) => {
  const productTypes = useWatch({ control, name: 'productTypes' }) || [];
  const [options, setOptions] = useState<ProductTypeOption[]>([]);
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
        const items = await productTypeService.getAll(true);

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
            name={`productTypes.${index}`}
            render={({ field }) => (
              <LabeledFormSelect
                label={`Product Type ${index + 1}`}
                name={field.name}
                value={field.value?.id || ''}
                error={(errors.productTypes as any)?.[index]?.id?.message}
                options={buildSelectOptions(field.value?.id || undefined)}
                onChange={(value) => field.onChange({ id: value || '' })}
                placeholder="Select product type"
              />
            )}
          />

          <div className={`flex items-center justify-start gap-2`}>
            {/* Product types can be deleted */}
            <FormDeleteButton
              onClick={() => {
                const currentId = (productTypes as any)?.[index]?.id;
                const hasValue = Boolean((currentId || '').trim());
                if (!hasValue) {
                  remove(index);
                  return;
                }

                setConfirmDialog({
                  isOpen: true,
                  type: 'delete',
                  title: 'Delete Product Type',
                  message: 'Are you sure you want to delete this product type?',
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

export default ProductTypeFieldList;
