import { Controller } from 'react-hook-form';
import { useEffect, useState } from 'react';
import type {
  Control,
  FieldErrors,
  UseFieldArrayRemove,
  UseFieldArrayAppend,
  UseFormSetValue,
} from 'react-hook-form';
import type {
  MyProfileFormData,
  VehicleItem,
} from '@/features/profile/components/formSchema';
import { vehicleTypeService } from '@/features/catalog/services/vehicleTypeService';
import FormInput from '@/components/ui/forms/FormInput';
import FormSelectField from '@/components/ui/forms/FormSelect';
import FormButton from '@/components/ui/forms/FormButton';
import FormArchiveButton from '@/components/ui/forms/FormArchiveButton';
import FormDeleteButton from '@/components/ui/forms/FormDeleteButton';
import ConfirmationDialog from '@/components/ui/forms/ConfirmationDialog';

type Props = {
  fields: ({ fieldId: string } & VehicleItem)[];
  control: Control<MyProfileFormData>;
  append: UseFieldArrayAppend<MyProfileFormData>;
  remove: UseFieldArrayRemove;
  errors: FieldErrors<MyProfileFormData>;
  setValue: UseFormSetValue<MyProfileFormData>;
  industry?: string;
};

const VehicleFieldList: React.FC<Props> = ({
  fields,
  control,
  append,
  remove,
  errors,
  setValue,
  industry,
}: Props) => {
  const fallbackVehicleTypes = [
    'Tractor',
    'Bakkie',
    'Stoper',
    'TLB',
    'Truck',
    'Genset',
  ];

  const [vehicleTypes, setVehicleTypes] =
    useState<string[]>(fallbackVehicleTypes);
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

    console.debug('[VehicleFieldList] loading vehicle types', {
      industry,
    });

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

    const loadVehicleTypes = async () => {
      try {
        const resolvedIndustry = resolveIndustry(industry);
        console.debug('[VehicleFieldList] resolved industry', {
          inputIndustry: industry,
          resolvedIndustry,
        });
        const items = await vehicleTypeService.getAll(true);

        console.debug('[VehicleFieldList] vehicleTypes fetched', {
          count: items.length,
          first: items.slice(0, 5).map((i) => ({
            id: i.id,
            name: i.name,
            industries: i.industries,
            isActive: i.isActive,
            sortOrder: i.sortOrder,
          })),
        });

        const filtered = resolvedIndustry
          ? items.filter(
              (i) =>
                i.industries?.includes(resolvedIndustry) ||
                i.industries?.includes('General'),
            )
          : items;

        console.debug('[VehicleFieldList] vehicleTypes filtered', {
          resolvedIndustry,
          filteredCount: filtered.length,
        });

        const next = filtered.map((i) => i.name).filter((n) => n.trim());

        console.debug('[VehicleFieldList] vehicleTypes options computed', {
          optionsCount: next.length,
          options: next,
        });

        if (!cancelled && next.length > 0) {
          setVehicleTypes(Array.from(new Set(next)));
        } else if (!cancelled) {
          console.debug(
            '[VehicleFieldList] vehicleTypes empty -> using fallback options',
            {
              fallbackVehicleTypes,
            },
          );
        }
      } catch (e) {
        console.error('[VehicleFieldList] failed to load vehicle types', e);
        if (!cancelled) {
          setVehicleTypes(fallbackVehicleTypes);
        }
      }
    };

    loadVehicleTypes();
    return () => {
      cancelled = true;
    };
  }, [industry]);

  return (
    <div>
      {fields.map((field, index) => (
        <div
          key={field.fieldId}
          className={field.is_active === false ? 'opacity-50' : ''}
        >
          <p className="font-semibold text-gray-400 mb-2">
            Vehicle {index + 1}{' '}
            {field.is_active === false && (
              <span className="text-yellow-600 text-sm">(Archived)</span>
            )}
          </p>
          <div className="grid grid-cols-1 lg:grid-cols-[1fr_1fr_1fr_130px] gap-2 xl:gap-6 mb-4 xl:mb-0">
            <Controller
              control={control}
              name={`vehicles.${index}.vehicleNumber`}
              render={({ field }) => (
                <FormInput
                  type="text"
                  label={`Vehicle Number`}
                  name={field.name}
                  value={field.value || ''}
                  onChange={(e) => field.onChange(e.target.value)}
                  error={errors.vehicles?.[index]?.vehicleNumber?.message}
                />
              )}
            />

            <Controller
              control={control}
              name={`vehicles.${index}.vehicleType`}
              render={({ field }) => (
                <FormSelectField
                  value={field.value?.name || ''}
                  onChange={(value) =>
                    field.onChange({ ...field.value, name: value })
                  }
                  options={vehicleTypes}
                  label="Vehicle Type"
                  name={field.name}
                  error={errors.vehicles?.[index]?.vehicleType?.value?.message}
                />
              )}
            />

            <Controller
              control={control}
              name={`vehicles.${index}.kmReading`}
              render={({ field }) => (
                <FormInput
                  type="text"
                  label="km Reading"
                  name={field.name}
                  value={field.value || 0}
                  onChange={(e) => field.onChange(Number(e.target.value))}
                  disabled={Boolean(fields[index]?.id)}
                  readOnly={Boolean(fields[index]?.id)}
                  className={
                    Boolean(fields[index]?.id)
                      ? 'bg-gray-100 text-gray-600 cursor-not-allowed'
                      : undefined
                  }
                  error={errors.vehicles?.[index]?.kmReading?.message}
                />
              )}
            />

            <div className={`flex items-center justify-start gap-2`}>
              {/* Always show remove/archive button */}
              {!field.vehicleNumber || field.vehicleNumber.trim() === '' ? (
                <FormDeleteButton onClick={() => remove(index)} />
              ) : field.is_active === false ? (
                <FormButton
                  label="Restore"
                  onClick={() => {
                    const updatedVehicles = fields.map(
                      ({ fieldId, ...rest }) => rest,
                    );
                    updatedVehicles[index] = {
                      ...updatedVehicles[index],
                      is_active: true,
                    };
                    setValue('vehicles', updatedVehicles, {
                      shouldDirty: true,
                    });
                  }}
                />
              ) : (
                <FormArchiveButton
                  onClick={() => {
                    setConfirmDialog({
                      isOpen: true,
                      type: 'archive',
                      title: 'Archive Vehicle',
                      message: `Are you sure you want to archive "${field.vehicleNumber}"? This will preserve the data for historical records but remove it from active use.`,
                      onConfirm: () => {
                        const updatedVehicles = fields.map(
                          ({ fieldId, ...rest }) => rest,
                        );
                        updatedVehicles[index] = {
                          ...updatedVehicles[index],
                          is_active: false,
                        };
                        setValue('vehicles', updatedVehicles, {
                          shouldDirty: true,
                        });
                      },
                    });
                  }}
                />
              )}
              {index === fields.length - 1 && (
                <FormButton
                  label="Add"
                  onClick={() =>
                    append({
                      vehicleNumber: '',
                      vehicleType: { name: '', value: 0 },
                      kmReading: 0,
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

export default VehicleFieldList;
