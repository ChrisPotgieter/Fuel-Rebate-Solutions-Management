import React, { useState, useEffect } from 'react';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { toast } from 'sonner';
import FormInput from '@/components/ui/forms/FormInput';
import FormSelect from '@/components/ui/forms/FormSelect';
import FormDateInput from '@/components/ui/forms/FormDateInput';
import FormButton from '@/components/ui/forms/FormButton';
import { createTransaction } from '@/features/transactions/services/transactionUtils';
import LabeledFormSelect from '@/components/ui/forms/LabeledFormSelect';
import type {
  TransactionFormData,
  StorageUnit,
  TransactionVehicle,
  TransactionUser,
} from '@/types/transactions';
import { doc, getDoc, updateDoc } from 'firebase/firestore';
import { db } from '@/config/firebase';
import { validateVehicleKmReading } from '@/features/transactions/services/transactionService';

// Zod schema that matches TransactionFormData interface
const transactionSchema = z
  .object({
    type: z.enum(['purchase', 'dispatch'], {
      required_error: 'Transaction type is required',
    }),
    date: z.date({
      required_error: 'Date is required',
    }),
    time: z
      .string()
      .min(1, 'Time is required')
      .regex(
        /^([0-1]?[0-9]|2[0-3]):[0-5][0-9]$/,
        'Invalid time format (HH:MM)',
      ),
    unitId: z.string().min(1, 'Storage/Transfer unit is required'),
    quantity: z.number().positive('Quantity must be greater than 0'),
    orderNumber: z.string().optional(),
    amount: z.number().nonnegative('Amount must be 0 or greater'),

    // Purchase fields (validated conditionally)
    price: z.number().nonnegative('Price must be 0 or greater'),
    invoiceNo: z.string().optional(),

    // Dispatch fields (optional, validated conditionally)
    vehicleId: z.string().optional(),
    driverId: z.string().optional(),
    kmHrReading: z
      .number()
      .nonnegative('KM/HR reading must be 0 or greater')
      .optional(),
    purpose: z.enum(['business', 'private']).optional(),
    reason1Area: z.string().optional(),
    reason2WorkDescription: z.string().optional(),
    reason3Produce: z.string().optional(),
    reason1AreaId: z.string().optional(),
    reason2WorkDescriptionId: z.string().optional(),
    reason3ProduceId: z.string().optional(),
  })
  .refine(
    (data) => {
      // Purchase-specific validation
      if (data.type === 'purchase') {
        return (
          data.price !== undefined &&
          data.price > 0 &&
          data.invoiceNo !== undefined &&
          data.invoiceNo.trim().length > 0
        );
      }

      // Dispatch-specific validation
      if (data.type === 'dispatch') {
        return (
          data.vehicleId !== undefined &&
          data.vehicleId.length > 0 &&
          data.driverId !== undefined &&
          data.driverId.length > 0 &&
          data.kmHrReading !== undefined &&
          data.kmHrReading >= 0 &&
          data.purpose !== undefined &&
          data.reason1AreaId !== undefined &&
          data.reason1AreaId.length > 0 &&
          data.reason2WorkDescriptionId !== undefined &&
          data.reason2WorkDescriptionId.length > 0 &&
          data.reason3ProduceId !== undefined &&
          data.reason3ProduceId.length > 0
        );
      }

      return true;
    },
    {
      message: 'Required fields missing for selected transaction type',
      path: ['type'], // Show error on type field
    },
  );
type ReasonOption = { id: string; name: string };
type TransactionFormProps = {
  companyId: string;
  userId: string;
  companyName: string;
  vatNo?: string;
  storageUnits: StorageUnit[];
  vehicles: TransactionVehicle[];
  drivers: TransactionUser[];
  areas: ReasonOption[];
  workDescriptions: ReasonOption[];
  productTypes: ReasonOption[];
  onSuccess?: (transactionId: string) => void;
  onCancel?: () => void;
  transactionId?: string;
};

export const TransactionForm: React.FC<TransactionFormProps> = ({
  companyId,
  userId,
  companyName,
  vatNo,
  storageUnits,
  vehicles,
  drivers,
  areas,
  workDescriptions,
  productTypes,
  onSuccess,
  onCancel,
  transactionId,
}) => {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [selectedUnit, setSelectedUnit] = useState<StorageUnit | null>(null);
  const [validationWarnings, setValidationWarnings] = useState<string[]>([]);
  const [openingBalanceInput, setOpeningBalanceInput] = useState<string>('');
  const [kmHrReadingInput, setKmHrReadingInput] = useState<string>('');
  const [priceInput, setPriceInput] = useState<string>('');

  const {
    control,
    handleSubmit,
    watch,
    reset,
    formState: { errors },
    setValue,
    clearErrors,
  } = useForm<TransactionFormData>({
    resolver: zodResolver(transactionSchema),
    defaultValues: {
      type: 'purchase',
      date: new Date(),
      time: new Date().toTimeString().slice(0, 5),
      unitId: '',
      quantity: 0,
      price: 0,
      amount: 0,
      invoiceNo: '',
    },
    mode: 'onChange', // Validate on change for better UX
  });

  const watchedType = watch('type');
  const watchedUnitId = watch('unitId');
  const watchedQuantity = watch('quantity');
  const watchedDate = watch('date');

  const isToday = (d: Date) => {
    const now = new Date();
    return (
      d.getFullYear() === now.getFullYear() &&
      d.getMonth() === now.getMonth() &&
      d.getDate() === now.getDate()
    );
  };

  const isBackdatedPurchase =
    watchedType === 'purchase' &&
    watchedDate instanceof Date &&
    !isToday(watchedDate);

useEffect(() => {
  if (!watchedUnitId) return;
  
  const fetchFreshUnitBalance = async () => {
    try {
      const unitDoc = await getDoc(doc(db, 'units', watchedUnitId));
      if (unitDoc.exists()) {
        const freshUnit = unitDoc.data() as StorageUnit;
        setSelectedUnit(freshUnit);
        setOpeningBalanceInput(String(freshUnit.currentBalance ?? 0));
      }
    } catch (err) {
      console.error('Failed to refresh unit balance:', err);
    }
  };

  fetchFreshUnitBalance();
}, [watchedUnitId]);


  useEffect(() => {
  if (watchedType !== 'purchase') return;
  if (!selectedUnit) {
    setOpeningBalanceInput('');
    return;
  }
  // Don't override the fresh fetch result here - only set on type/date change
}, [watchedType, watchedDate]); 

  // Clear type-specific fields when transaction type changes
  useEffect(() => {
    if (watchedType === 'purchase') {
      setValue('vehicleId', undefined);
      setValue('driverId', undefined);
      setValue('kmHrReading', undefined);
      setKmHrReadingInput('');
      setValue('purpose', undefined);
      setValue('reason1Area', undefined);
      setValue('reason2WorkDescription', undefined);
      setValue('reason3Produce', undefined);
      setValue('reason1AreaId', undefined);
      setValue('reason2WorkDescriptionId', undefined);
      setValue('reason3ProduceId', undefined);
      clearErrors([
        'vehicleId',
        'driverId',
        'kmHrReading',
        'purpose',
        'reason1Area',
        'reason2WorkDescription',
        'reason3Produce',
        'reason1AreaId',
        'reason2WorkDescriptionId',
        'reason3ProduceId',
      ]);
    } else {
      setValue('price', 0);
      setPriceInput('');
      setValue('invoiceNo', '');
      clearErrors(['price', 'invoiceNo']);
    }
  }, [watchedType, setValue, clearErrors]);

  // Business logic validation (stock levels, consumption warnings)
  useEffect(() => {
    if (watchedQuantity && selectedUnit) {
      const warnings: string[] = [];

      if (watchedType === 'dispatch') {
        // Stock validation for dispatch
        if (watchedQuantity > selectedUnit.currentBalance) {
          warnings.push(
            `Insufficient fuel. Available: ${selectedUnit.currentBalance}L, Requested: ${watchedQuantity}L`,
          );
        }

        if (watchedQuantity > selectedUnit.currentBalance * 0.8) {
          warnings.push(
            'This dispatch will use more than 80% of available fuel',
          );
        }
      } else if (watchedType === 'purchase') {
        // Tank capacity validation for purchase
        if (selectedUnit.tankSize) {
          const closingBalance = selectedUnit.currentBalance + watchedQuantity;
          const availableCapacity =
            selectedUnit.tankSize - selectedUnit.currentBalance;

          if (closingBalance > selectedUnit.tankSize) {
            warnings.push(
              `Tank capacity exceeded! Tank size: ${selectedUnit.tankSize}L, Current: ${selectedUnit.currentBalance}L, Available capacity: ${availableCapacity}L`,
            );
          } else if (closingBalance > selectedUnit.tankSize * 0.9) {
            warnings.push(
              `Warning: This purchase will fill the tank to ${((closingBalance / selectedUnit.tankSize) * 100).toFixed(1)}% capacity`,
            );
          }
        }
      }

      setValidationWarnings(warnings);
    } else {
      setValidationWarnings([]);
    }
  }, [watchedQuantity, selectedUnit, watchedType]);

  //When editing update form value
  useEffect(() => {
    if (!transactionId) return;

    const fetchTransaction = async () => {
      try {
        const docRef = doc(db, 'transactions', transactionId);
        const docSnap = await getDoc(docRef);

        if (docSnap.exists()) {
          const data = docSnap.data();

          const resolvedType =
            (data.type as TransactionFormData['type']) || 'purchase';

          const resolveReasonIdByName = (
            options: ReasonOption[],
            name: unknown,
          ): string => {
            if (typeof name !== 'string') return '';
            const trimmed = name.trim();
            if (!trimmed) return '';
            const match = options.find(
              (o) => o.name.trim().toLowerCase() === trimmed.toLowerCase(),
            );
            return match?.id || '';
          };

          const formData: TransactionFormData = {
            type: resolvedType,
            date: data.date?.toDate?.() ?? new Date(),
            time: data.time || '', // optional
            unitId: data.unitId || '',
            quantity: data.quantity || 0,
            orderNumber: data.orderNumber || '',
            price: data.price ?? 0,
            amount: data.amount ?? 0,
            isActive: data.isActive ?? true,
          };

          if (resolvedType === 'purchase') {
            setOpeningBalanceInput(String(data.openingBalance ?? 0));
            setKmHrReadingInput('');
            const p = typeof data.price === 'number' ? data.price : 0;
            setPriceInput(p > 0 ? p.toFixed(2) : '');
          }

          if (resolvedType === 'purchase') {
            formData.invoiceNo = data.invoiceNo || '';
          } else {
            formData.vehicleId = data.vehicleId || '';
            formData.driverId = data.driverId || '';
            formData.kmHrReading =
              typeof data.kmHrReading === 'number'
                ? data.kmHrReading
                : undefined;
            setKmHrReadingInput(
              typeof data.kmHrReading === 'number'
                ? String(data.kmHrReading)
                : '',
            );
            formData.purpose = data.purpose || 'business';

            // Reason names (stored in new schema as reasonArea/reasonDescription/reasonProduce)
            formData.reason1Area = data.reasonArea || data.reason1Area || '';
            formData.reason2WorkDescription =
              data.reasonDescription || data.reason2WorkDescription || '';
            formData.reason3Produce =
              data.reasonProduce || data.reason3Produce || '';

            // Reason IDs (preferred); fallback by matching names
            formData.reason1AreaId =
              data.reason1AreaId ||
              resolveReasonIdByName(areas, formData.reason1Area) ||
              '';
            formData.reason2WorkDescriptionId =
              data.reason2WorkDescriptionId ||
              resolveReasonIdByName(
                workDescriptions,
                formData.reason2WorkDescription,
              ) ||
              '';
            formData.reason3ProduceId =
              data.reason3ProduceId ||
              resolveReasonIdByName(productTypes, formData.reason3Produce) ||
              '';
          }

          reset(formData); // Populate the form with this data
        } else {
          console.warn('Transaction not found');
        }
      } catch (error) {
        console.error('Error loading transaction:', error);
      }
    };

    fetchTransaction();
  }, [transactionId, reset, areas, workDescriptions, productTypes]);

  const onSubmit = async (data: TransactionFormData) => {
    setIsSubmitting(true);

    try {
      if (data.type === 'dispatch') {
        if (data.reason1AreaId && !data.reason1Area) {
          const selected = areas.find((a) => a.id === data.reason1AreaId);
          if (selected) data.reason1Area = selected.name;
        }
        if (data.reason2WorkDescriptionId && !data.reason2WorkDescription) {
          const selected = workDescriptions.find(
            (w) => w.id === data.reason2WorkDescriptionId,
          );
          if (selected) data.reason2WorkDescription = selected.name;
        }
        if (data.reason3ProduceId && !data.reason3Produce) {
          const selected = productTypes.find(
            (p) => p.id === data.reason3ProduceId,
          );
          if (selected) data.reason3Produce = selected.name;
        }
      }
      // Validation for dispatch type
      if (
        data.type === 'dispatch' &&
        selectedUnit &&
        data.quantity > selectedUnit.currentBalance
      ) {
        toast.error(
          `Insufficient fuel. Available: ${selectedUnit.currentBalance}L, Requested: ${data.quantity}L`,
        );
        return;
      }

      let transactionRefId: string | string[] | undefined = transactionId;

      if (transactionId) {
        //Update existing transaction
        const docRef = doc(db, 'transactions', transactionId);
        await validateVehicleKmReading({
          companyId,
          vehicleId: data.vehicleId || '',
          txDate: data.date,
          txTime: data.time,
          kmReading: data.kmHrReading ?? 0,
          excludeTransactionId: transactionId,
        });
        const updateData = Object.fromEntries(
          Object.entries({
            ...data,
            updatedBy: userId,
          }).filter(([, v]) => v !== undefined),
        );

        await updateDoc(docRef, updateData);

        toast.success('Transaction updated successfully');
      } else {
        transactionRefId = await createTransaction(companyId, data, userId);

        toast.success('Transaction created successfully');
      }

      reset(); // Clear form after submission
      setKmHrReadingInput('');
      setPriceInput('');

      const firstTransactionId = Array.isArray(transactionRefId)
        ? transactionRefId[0]
        : transactionRefId;

      if (firstTransactionId) {
        onSuccess!(firstTransactionId);
      }
    } catch (error) {
      console.error('Error submitting transaction:', error);
      toast.error(
        error instanceof Error ? error.message : 'Failed to submit transaction',
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="bg-white">
      {/* Keep the current header - as requested */}
      <div className="flex justify-between items-center mb-4 sm:mb-6">
        <h2 className="text-xl font-semibold">
          {watchedType === 'purchase' ? 'New Purchase' : 'New Dispatch'}
        </h2>
      </div>

      <form
        onSubmit={handleSubmit(onSubmit)}
        className="space-y-5 sm:space-y-6"
      >
        {/* Transaction Type - Only show for dispatch or when not in purchase mode */}
        {watchedType !== 'purchase' && (
          <Controller
            name="type"
            control={control}
            render={({ field }) => (
              <FormSelect
                label="Transaction Type"
                name="type"
                options={['purchase', 'dispatch']}
                value={field.value}
                onChange={field.onChange}
                error={errors.type?.message}
                isMandatory
              />
            )}
          />
        )}

        {/* Purchase-specific layout */}
        {watchedType === 'purchase' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 md:gap-6">
            {/* Left Column */}
            <div className="space-y-3 sm:space-y-4">
              {/* Company */}
              <FormInput
                label="Company"
                type="text"
                value={companyName}
                readOnly
                className="bg-gray-50 text-gray-600"
              />

              {/* Order Number */}
              <Controller
                name="orderNumber"
                control={control}
                render={({ field }) => (
                  <FormInput
                    label="Order Number"
                    type="text"
                    value={field.value || ''}
                    onChange={(e) => field.onChange(e.target.value)}
                    error={errors.orderNumber?.message}
                  />
                )}
              />

              {/* Unit */}
              <Controller
                name="unitId"
                control={control}
                render={({ field }) => (
                  <FormSelect
                    label="Unit"
                    name="unitId"
                    options={storageUnits.map((unit) => unit.name)}
                    value={selectedUnit ? selectedUnit.name : ''}
                    onChange={(value) => {
                      const unit = storageUnits.find((u) => u.name === value);
                      if (unit) field.onChange(unit.id);
                    }}
                    error={errors.unitId?.message}
                    placeholder="Select"
                    isMandatory
                  />
                )}
              />

              {/* Litres (Quantity) */}
              <Controller
                name="quantity"
                control={control}
                render={({ field }) => (
                  <FormInput
                    label="Litres"
                    type="text"
                    value={field.value.toString()}
                    onChange={(e) =>
                      field.onChange(parseFloat(e.target.value) || 0)
                    }
                    error={errors.quantity?.message}
                    isMandatory
                  />
                )}
              />

              {/* Invoice Number */}
              <Controller
                name="invoiceNo"
                control={control}
                render={({ field }) => (
                  <FormInput
                    label="Invoice Number"
                    type="text"
                    value={field.value || ''}
                    onChange={(e) => field.onChange(e.target.value)}
                    error={errors.invoiceNo?.message}
                    isMandatory
                  />
                )}
              />
            </div>

            {/* Right Column */}
            <div className="space-y-3 sm:space-y-4">
              {/* VAT No */}
              <FormInput
                label="VAT No"
                type="text"
                value={vatNo || 'Not specified'}
                readOnly
                className="bg-gray-50 text-gray-600"
              />

              {/* Date */}
              <Controller
                name="date"
                control={control}
                render={({ field }) => (
                  <FormDateInput
                    label="Date"
                    name="date"
                    value={field.value}
                    onChange={field.onChange}
                    error={errors.date?.message}
                    isMandatory
                  />
                )}
              />

              {/* Opening Balance */}
              <FormInput
                label="Opening Balance"
                type="text"
                value={
                  selectedUnit
                    ? isBackdatedPurchase
                      ? openingBalanceInput
                      : `${selectedUnit.currentBalance}L`
                    : ''
                }
                onChange={(e) => {
                  if (!isBackdatedPurchase) return;
                  const value = e.target.value;
                  if (value === '' || /^\d*\.?\d*$/.test(value)) {
                    setOpeningBalanceInput(value);
                  }
                }}
                readOnly={!isBackdatedPurchase}
                className={
                  !isBackdatedPurchase ? 'bg-gray-50 text-gray-600' : ''
                }
                isMandatory
              />

              {/* Price */}
              <Controller
                name="price"
                control={control}
                render={({ field }) => (
                  <FormInput
                    label="Price (per litre)"
                    type="text"
                    inputMode="decimal"
                    value={priceInput}
                    onChange={(e) => {
                      const value = e.target.value;
                      // Allow empty, digits, and a single decimal point, max 2 decimals
                      if (value === '' || /^\d*\.?\d{0,2}$/.test(value)) {
                        setPriceInput(value);

                        if (value === '' || value === '.') {
                          field.onChange(0);
                          return;
                        }

                        const num = parseFloat(value);
                        field.onChange(Number.isFinite(num) ? num : 0);
                      }
                    }}
                    onBlur={() => {
                      if (priceInput === '' || priceInput === '.') {
                        setPriceInput('');
                        field.onChange(0);
                        return;
                      }

                      const num = parseFloat(priceInput);
                      if (!Number.isFinite(num)) {
                        setPriceInput('');
                        field.onChange(0);
                        return;
                      }

                      const fixed = num.toFixed(2);
                      setPriceInput(fixed);
                      field.onChange(Number(fixed));
                    }}
                    error={errors.price?.message}
                    placeholder="24.34"
                    isMandatory
                  />
                )}
              />
            </div>
          </div>
        )}

        {/* Non-purchase fields (for dispatch) */}
        {watchedType !== 'purchase' && (
          <>
            {/* Date */}
            <Controller
              name="date"
              control={control}
              render={({ field }) => (
                <FormDateInput
                  label="Date"
                  name="date"
                  value={field.value}
                  onChange={field.onChange}
                  error={errors.date?.message}
                  isMandatory
                />
              )}
            />

            {/* Time */}
            <Controller
              name="time"
              control={control}
              render={({ field }) => (
                <FormInput
                  label="Time"
                  type="text"
                  value={field.value}
                  onChange={(e) => field.onChange(e.target.value)}
                  error={errors.time?.message}
                  placeholder="HH:MM"
                  isMandatory
                />
              )}
            />

            {/* Storage/Transfer Unit */}
            <Controller
              name="unitId"
              control={control}
              render={({ field }) => (
                <FormSelect
                  label="Storage/Transfer Unit"
                  name="unitId"
                  options={storageUnits.map(
                    (unit) =>
                      `${unit.name} (${unit.currentBalance}L available)`,
                  )}
                  value={
                    selectedUnit
                      ? `${selectedUnit.name} (${selectedUnit.currentBalance}L available)`
                      : ''
                  }
                  onChange={(value) => {
                    const unit = storageUnits.find((u) =>
                      value.includes(u.name),
                    );
                    if (unit) field.onChange(unit.id);
                  }}
                  error={errors.unitId?.message}
                  placeholder="Select unit"
                  isMandatory
                />
              )}
            />

            {/* Current Balance Display */}
            {selectedUnit && (
              <div className="p-3 bg-blue-50 rounded-md">
                <p className="text-sm text-blue-800">
                  Current Balance:{' '}
                  <strong>{selectedUnit.currentBalance}L</strong> at{' '}
                  <strong>R{selectedUnit.currentPrice?.toFixed(2)}/L</strong>
                </p>
                {selectedUnit.tankSize && (
                  <p className="text-sm text-blue-600">
                    Tank Level:{' '}
                    {(
                      (selectedUnit.currentBalance / selectedUnit.tankSize) *
                      100
                    ).toFixed(1)}
                    %
                  </p>
                )}
              </div>
            )}

            {/* Quantity */}
            <Controller
              name="quantity"
              control={control}
              render={({ field }) => (
                <FormInput
                  label="Quantity (Litres)"
                  type="text"
                  value={field.value.toString()}
                  onChange={(e) =>
                    field.onChange(parseFloat(e.target.value) || 0)
                  }
                  error={errors.quantity?.message}
                  placeholder="0.00"
                  isMandatory
                />
              )}
            />
          </>
        )}

        {/* Validation Warnings */}
        {validationWarnings.length > 0 && (
          <div className="p-3 bg-yellow-50 border border-yellow-200 rounded-md">
            <h4 className="text-sm font-medium text-yellow-800 mb-1">
              Warnings:
            </h4>
            <ul className="text-sm text-yellow-700 list-disc list-inside">
              {validationWarnings.map((warning, index) => (
                <li key={index}>{warning}</li>
              ))}
            </ul>
          </div>
        )}

        {/* Dispatch-specific fields */}
        {watchedType === 'dispatch' && (
          <>
            <Controller
              name="vehicleId"
              control={control}
              render={({ field }) => (
                <FormSelect
                  label="Vehicle"
                  name="vehicleId"
                  options={vehicles.map(
                    (vehicle) =>
                      `${vehicle.registration} (${vehicle.vehicleType})`,
                  )}
                  value={
                    field.value
                      ? vehicles.find((v) => v.vehicleId === field.value)
                          ?.registration || ''
                      : ''
                  }
                  onChange={(value) => {
                    const vehicle = vehicles.find((v) =>
                      value.includes(v.registration),
                    );
                    if (vehicle) field.onChange(vehicle.vehicleId);
                  }}
                  error={errors.vehicleId?.message}
                  placeholder="Select vehicle"
                  isMandatory
                />
              )}
            />

            <Controller
              name="driverId"
              control={control}
              render={({ field }) => (
                <FormSelect
                  label="Driver"
                  name="driverId"
                  options={drivers.map((driver) => driver.name)}
                  value={
                    field.value
                      ? drivers.find((d) => d.userId === field.value)?.name ||
                        ''
                      : ''
                  }
                  onChange={(value) => {
                    const driver = drivers.find((d) => d.name === value);
                    if (driver) field.onChange(driver.userId);
                  }}
                  error={errors.driverId?.message}
                  placeholder="Select driver"
                  isMandatory
                />
              )}
            />

            <Controller
              name="kmHrReading"
              control={control}
              render={({ field }) => (
                <FormInput
                  label="KM/HR Reading"
                  type="text"
                  inputMode="decimal"
                  value={kmHrReadingInput}
                  onChange={(e) => {
                    const value = e.target.value;
                    if (value === '' || /^\d*\.?\d*$/.test(value)) {
                      setKmHrReadingInput(value);
                      if (value === '' || value === '.') {
                        field.onChange(undefined);
                      } else {
                        const num = parseFloat(value);
                        field.onChange(Number.isFinite(num) ? num : undefined);
                      }
                    }
                  }}
                  onBlur={() => {
                    if (kmHrReadingInput === '' || kmHrReadingInput === '.') {
                      setKmHrReadingInput('');
                      field.onChange(undefined);
                      return;
                    }
                    const num = parseFloat(kmHrReadingInput);
                    if (!Number.isFinite(num)) {
                      setKmHrReadingInput('');
                      field.onChange(undefined);
                      return;
                    }
                    setKmHrReadingInput(String(num));
                    field.onChange(num);
                  }}
                  error={errors.kmHrReading?.message}
                  placeholder="0"
                  isMandatory
                />
              )}
            />

            <Controller
              name="purpose"
              control={control}
              render={({ field }) => (
                <FormSelect
                  label="Purpose"
                  name="purpose"
                  options={['business', 'private']}
                  value={field.value || ''}
                  onChange={field.onChange}
                  error={errors.purpose?.message}
                  placeholder="Select purpose"
                  isMandatory
                />
              )}
            />

            <Controller
              name="reason1AreaId"
              control={control}
              render={({ field }) => (
                <LabeledFormSelect
                  label="Area (Reason 1)"
                  name="reason1AreaId"
                  options={areas.map((area) => ({
                    label: area.name,
                    value: area.id,
                  }))}
                  value={field.value || ''}
                  onChange={(selectedId) => {
                    field.onChange(selectedId);
                    const selected = areas.find((a) => a.id === selectedId);
                    setValue('reason1Area', selected?.name || '');
                  }}
                  error={errors.reason1AreaId?.message}
                  placeholder="Select area"
                  isMandatory
                />
              )}
            />

            <Controller
              name="reason2WorkDescriptionId"
              control={control}
              render={({ field }) => (
                <LabeledFormSelect
                  label="Work Description (Reason 2)"
                  name="reason2WorkDescriptionId"
                  options={workDescriptions.map((w) => ({
                    label: w.name,
                    value: w.id,
                  }))}
                  value={field.value || ''}
                  onChange={(selectedId) => {
                    field.onChange(selectedId);
                    const selected = workDescriptions.find(
                      (w) => w.id === selectedId,
                    );
                    setValue('reason2WorkDescription', selected?.name || '');
                  }}
                  error={errors.reason2WorkDescriptionId?.message}
                  placeholder="Select work description"
                  isMandatory
                />
              )}
            />

            <Controller
              name="reason3ProduceId"
              control={control}
              render={({ field }) => (
                <LabeledFormSelect
                  label="Produce (Reason 3)"
                  name="reason3ProduceId"
                  options={productTypes.map((p) => ({
                    label: p.name,
                    value: p.id,
                  }))}
                  value={field.value || ''}
                  onChange={(selectedId) => {
                    field.onChange(selectedId);
                    const selected = productTypes.find(
                      (p) => p.id === selectedId,
                    );
                    setValue('reason3Produce', selected?.name || '');
                  }}
                  error={errors.reason3ProduceId?.message}
                  placeholder="Select produce"
                  isMandatory
                />
              )}
            />
          </>
        )}

        {/* Form Actions */}
        <div className="flex justify-end pt-4 sm:pt-6">
          {watchedType === 'purchase' ? (
            <FormButton
              type="submit"
              label={isSubmitting ? 'SUBMITTING...' : 'SUBMIT'}
              disabled={isSubmitting}
              className="w-full sm:w-auto px-6 sm:px-8"
            />
          ) : (
            <div className="flex w-full sm:w-auto flex-col sm:flex-row gap-3">
              <FormButton
                label={isSubmitting ? 'Creating...' : 'Create Dispatch'}
                onClick={handleSubmit(onSubmit)}
                disabled={isSubmitting}
                className="w-full sm:flex-1"
              />

              {onCancel && (
                <FormButton
                  label="Cancel"
                  onClick={onCancel}
                  className="w-full sm:w-auto bg-gray-500 hover:bg-gray-600"
                />
              )}
            </div>
          )}
        </div>
      </form>
    </div>
  );
};
