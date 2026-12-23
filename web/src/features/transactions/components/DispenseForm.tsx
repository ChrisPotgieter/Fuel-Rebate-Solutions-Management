import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useForm, Controller, type SubmitHandler } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { toast } from 'sonner';
import FormInput from '@/components/ui/forms/FormInput';
import FormSelect from '@/components/ui/forms/FormSelect';
import FormDateInput from '@/components/ui/forms/FormDateInput';
import FormButton from '@/components/ui/forms/FormButton';
import { createTransaction } from '@/features/transactions/services/transactionUtils';
import type {
  StorageUnit,
  TransactionVehicle,
  TransactionUser,
} from '@/types/transactions';
import {
  Timestamp,
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db } from '@/config/firebase';
import LabeledFormSelect from '@/components/ui/forms/LabeledFormSelect';
import { validateVehicleKmReading } from '@/features/transactions/services/transactionService';

const STOCK_TRANSFER_LABEL = 'Stock Transfer';
const STOCK_TRANSFER_WORK_DESCRIPTION_ID = 'stock-transfer';
const STOCK_TRANSFER_PRODUCT_TYPE_ID = 'stock-transfer';
const buildStockTransferAreaId = (companyId: string) =>
  `${companyId}_stock-transfer`;

// Zod schema for dispense form validation
const dispenseSchema = z
  .object({
    date: z.date({
      required_error: 'Date is required',
    }),
    orderNumber: z.string().optional(),
    dispenseFrom: z.enum(['storage_unit', 'transfer_unit'], {
      required_error: 'Dispense from is required',
    }),
    unitId: z.string().min(1, 'Unit is required'),
    dispatchTo: z.enum(['transfer_unit', 'usage_vehicle'], {
      required_error: 'Dispatch destination is required',
    }),
    openingBalance: z
      .number()
      .nonnegative('Opening balance must be 0 or greater'),
    purpose: z.enum(['Business', 'Private'], {
      required_error: 'Purpose is required',
    }),
    vehicleType: z.string().min(1, 'Vehicle type is required'),
    vehicleId: z.string().min(1, 'Vehicle registration is required'),
    driverId: z.string().optional(),
    kmHrReading: z.number().nonnegative('KM/HR reading must be 0 or greater'),
    quantity: z.number().positive('Dispense quantity must be greater than 0'),
    fuelType: z.enum(['Diesel', 'Petrol'], {
      required_error: 'Fuel type is required',
    }),
    reason1AreaId: z.string().min(1, 'Reason 1 Area is required'),
    reason2WorkDescriptionId: z
      .string()
      .min(1, 'Reason 2 Description is required'),
    reason3ProduceId: z.string().min(1, 'Reason 3 Produce is required'),
    isActive: z.boolean().default(true),

    price: z.number().nonnegative().optional(),
    amount: z.number().nonnegative().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.dispatchTo === 'usage_vehicle' && (data.kmHrReading ?? 0) <= 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['kmHrReading'],
        message: 'KM/HR reading is required',
      });
    }
  });

// TypeScript interface matching the Zod schema
export interface DispenseFormData {
  date: Date;
  orderNumber?: string;
  dispenseFrom: 'storage_unit' | 'transfer_unit';
  unitId: string;
  dispatchTo: 'transfer_unit' | 'usage_vehicle';
  openingBalance: number;
  purpose: 'Business' | 'Private';
  vehicleType: string;
  vehicleId: string;
  driverId?: string;
  driverName?: string;
  kmHrReading: number;
  quantity: number;
  fuelType: 'Diesel' | 'Petrol';
  reason1AreaId: string;
  reason2WorkDescriptionId: string;
  reason3ProduceId: string;
  isActive?: boolean;
  price?: number;
  amount?: number;
}

type ReasonOption = { id: string; name: string };

type DispenseFormProps = {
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

export const DispenseForm: React.FC<DispenseFormProps> = ({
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
  transactionId,
}) => {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [selectedUnit, setSelectedUnit] = useState<StorageUnit | null>(null);
  const [selectedVehicle, setSelectedVehicle] =
    useState<TransactionVehicle | null>(null);
  const lastAutoKmHrReadingRef = useRef<number | null>(null);
  const [kmHrReadingInput, setKmHrReadingInput] = useState<string>('0');
  const userTouchedKmRef = useRef(false);
  const editTxTimeRef = useRef<string | null>(null);
  const [editOriginalQuantity, setEditOriginalQuantity] = useState<number>(0);
  const [editOriginalUnitId, setEditOriginalUnitId] = useState<string>('');
  const [editOriginalVehicleId, setEditOriginalVehicleId] =
    useState<string>('');
  const [validationWarnings, setValidationWarnings] = useState<string[]>([]);
  const [availableVehicles, setAvailableVehicles] = useState<
    TransactionVehicle[]
  >([]);
  const [transferUnits, setTransferUnits] = useState<StorageUnit[]>([]);
  const [filteredUnits, setFilteredUnits] = useState<StorageUnit[]>([]);
  const [driverName, setDriverName] = useState<string>('');
  const prevVehicleIdRef = useRef<string>('');

  const stockTransferAreaId = useMemo(() => {
    const existing = areas.find(
      (a) => a.name.trim().toLowerCase() === STOCK_TRANSFER_LABEL.toLowerCase(),
    );
    return existing?.id || buildStockTransferAreaId(companyId);
  }, [areas, companyId]);

  const stockTransferWorkDescriptionId = useMemo(() => {
    const existing = workDescriptions.find(
      (w) => w.name.trim().toLowerCase() === STOCK_TRANSFER_LABEL.toLowerCase(),
    );
    return existing?.id || STOCK_TRANSFER_WORK_DESCRIPTION_ID;
  }, [workDescriptions]);

  const stockTransferProductTypeId = useMemo(() => {
    const existing = productTypes.find(
      (p) => p.name.trim().toLowerCase() === STOCK_TRANSFER_LABEL.toLowerCase(),
    );
    return existing?.id || STOCK_TRANSFER_PRODUCT_TYPE_ID;
  }, [productTypes]);

  const areasWithStockTransfer = useMemo(() => {
    const exists = areas.some(
      (a) =>
        a.id === stockTransferAreaId ||
        a.name.trim().toLowerCase() === STOCK_TRANSFER_LABEL.toLowerCase(),
    );
    return exists
      ? areas
      : [...areas, { id: stockTransferAreaId, name: STOCK_TRANSFER_LABEL }];
  }, [areas, stockTransferAreaId]);

  const workDescriptionsWithStockTransfer = useMemo(() => {
    const exists = workDescriptions.some(
      (w) =>
        w.id === stockTransferWorkDescriptionId ||
        w.name.trim().toLowerCase() === STOCK_TRANSFER_LABEL.toLowerCase(),
    );
    return exists
      ? workDescriptions
      : [
          ...workDescriptions,
          {
            id: stockTransferWorkDescriptionId,
            name: STOCK_TRANSFER_LABEL,
          },
        ];
  }, [workDescriptions, stockTransferWorkDescriptionId]);

  const productTypesWithStockTransfer = useMemo(() => {
    const exists = productTypes.some(
      (p) =>
        p.id === stockTransferProductTypeId ||
        p.name.trim().toLowerCase() === STOCK_TRANSFER_LABEL.toLowerCase(),
    );
    return exists
      ? productTypes
      : [
          ...productTypes,
          { id: stockTransferProductTypeId, name: STOCK_TRANSFER_LABEL },
        ];
  }, [productTypes, stockTransferProductTypeId]);

  const didEnsureStockTransferLookupsRef = useRef(false);
  const {
    control,
    handleSubmit,
    watch,
    reset,
    formState: { errors, dirtyFields },
    setValue,
  } = useForm<DispenseFormData>({
    resolver: zodResolver(dispenseSchema),
    defaultValues: {
      date: new Date(),
      orderNumber: '',
      dispenseFrom: 'storage_unit',
      unitId: '',
      dispatchTo: 'usage_vehicle',
      openingBalance: 0,
      purpose: 'Business',
      vehicleType: '',
      vehicleId: '',
      driverId: undefined,
      kmHrReading: 0,
      quantity: 0,
      fuelType: 'Diesel',
      reason1AreaId: '',
      reason2WorkDescriptionId: '',
      reason3ProduceId: '',
    },
    mode: 'onChange',
  });

  const watchedUnitId = watch('unitId');
  const watchedVehicleId = watch('vehicleId');
  const watchedQuantity = watch('quantity');
  const watchedDispenseFrom = watch('dispenseFrom');
  const watchedDispatchTo = watch('dispatchTo');
  const watchedOpeningBalance = watch('openingBalance');

  const isStockTransferDispense =
    watchedDispenseFrom === 'storage_unit' &&
    watchedDispatchTo === 'transfer_unit';

  useEffect(() => {
    const shouldDefaultReasons = isStockTransferDispense;
    if (!shouldDefaultReasons) return;

    setValue('reason1AreaId', stockTransferAreaId, {
      shouldValidate: true,
      shouldDirty: false,
    });
    setValue('reason2WorkDescriptionId', stockTransferWorkDescriptionId, {
      shouldValidate: true,
      shouldDirty: false,
    });
    setValue('reason3ProduceId', stockTransferProductTypeId, {
      shouldValidate: true,
      shouldDirty: false,
    });

    if (didEnsureStockTransferLookupsRef.current) return;
    didEnsureStockTransferLookupsRef.current = true;

    const ensureLookups = async () => {
      const now = Timestamp.now();

      const ensureDoc = async (
        collectionName: string,
        id: string,
        data: Record<string, unknown>,
      ) => {
        const ref = doc(db, collectionName, id);
        const snap = await getDoc(ref);
        if (!snap.exists()) {
          await setDoc(ref, data);
        }
      };

      try {
        const shouldSeedArea = !areas.some(
          (a) =>
            a.name.trim().toLowerCase() === STOCK_TRANSFER_LABEL.toLowerCase(),
        );
        if (shouldSeedArea) {
          await ensureDoc('areas', stockTransferAreaId, {
            companyId,
            name: STOCK_TRANSFER_LABEL,
            nameLower: STOCK_TRANSFER_LABEL.toLowerCase(),
            size: 0,
            unit: '',
            usage: 0,
            isActive: true,
            createdAt: now,
            updatedAt: now,
          });
        }

        const shouldSeedWorkDescription = !workDescriptions.some(
          (w) =>
            w.name.trim().toLowerCase() === STOCK_TRANSFER_LABEL.toLowerCase(),
        );
        if (shouldSeedWorkDescription) {
          await ensureDoc('workDescriptions', stockTransferWorkDescriptionId, {
            name: STOCK_TRANSFER_LABEL,
            normalizedName: 'stock-transfer',
            industries: ['Farming'],
            sortOrder: 0,
            isActive: true,
            createdAt: now,
            updatedAt: now,
            updatedBy: userId,
          });
        }

        const shouldSeedProductType = !productTypes.some(
          (p) =>
            p.name.trim().toLowerCase() === STOCK_TRANSFER_LABEL.toLowerCase(),
        );
        if (shouldSeedProductType) {
          await ensureDoc('productTypes', stockTransferProductTypeId, {
            name: STOCK_TRANSFER_LABEL,
            normalizedName: 'stock-transfer',
            industries: ['Farming'],
            sortOrder: 0,
            isActive: true,
            createdAt: now,
            updatedAt: now,
            updatedBy: userId,
          });
        }
      } catch (err) {
        console.error('Failed to ensure Stock Transfer lookups', err);
      }
    };

    void ensureLookups();
  }, [
    watchedDispenseFrom,
    watchedDispatchTo,
    isStockTransferDispense,
    setValue,
    stockTransferAreaId,
    stockTransferWorkDescriptionId,
    stockTransferProductTypeId,
    companyId,
    userId,
    areas,
    workDescriptions,
    productTypes,
  ]);

  // Load transfer units (units that can receive fuel from storage units)
  useEffect(() => {
    // Filter storage units that can act as transfer units
    // Assuming transfer units are storage units with 'transfer' in their name
    const transferUnitsList = storageUnits.filter(
      (unit) =>
        unit.type === 'transfer' ||
        unit.name?.toLowerCase().includes('transfer'),
    );
    setTransferUnits(transferUnitsList);
  }, [storageUnits]);

  // Filter units based on dispense from selection
  useEffect(() => {
    if (watchedDispenseFrom === 'storage_unit') {
      // Show only storage units (not transfer units)
      const storageUnitsList = storageUnits.filter(
        (unit) =>
          unit.type !== 'transfer' &&
          !unit.name?.toLowerCase().includes('transfer'),
      );
      setFilteredUnits(storageUnitsList);
    } else {
      // Show only transfer units
      setFilteredUnits(transferUnits);
    }

    // Reset unit selection when dispense from changes
    if (!watch('unitId')) {
      setValue('unitId', '');
      setSelectedUnit(null);
    }
  }, [watchedDispenseFrom, storageUnits, transferUnits, setValue]);
useEffect(() => {
  if (!watchedUnitId) return;

  const fetchFreshUnit = async () => {
    try {
      const unitDoc = await getDoc(doc(db, 'units', watchedUnitId));
      if (unitDoc.exists()) {
        const freshUnit = unitDoc.data() as StorageUnit;
        setSelectedUnit(freshUnit);
        
        if (!dirtyFields.openingBalance) {
          const isEditingSameUnit = !!transactionId && editOriginalUnitId === watchedUnitId;
          const effectiveBalance = isEditingSameUnit
            ? (freshUnit.currentBalance || 0) + (editOriginalQuantity || 0)
            : freshUnit.currentBalance || 0;
          setValue('openingBalance', effectiveBalance);
        }
      }
    } catch (err) {
      console.error('Failed to refresh unit balance:', err);
      // Fallback to prop data
      const unit = storageUnits.find((u) => u.id === watchedUnitId);
      if (unit) setSelectedUnit(unit);
    }
  };

  fetchFreshUnit();
}, [watchedUnitId]);
  

  // Validation for opening balance vs current balance
  useEffect(() => {
    if (selectedUnit && watchedOpeningBalance > 0) {
      const warnings: string[] = [];

      const isEditingSameUnit =
        !!transactionId && editOriginalUnitId === watchedUnitId;

      if (isEditingSameUnit && !dirtyFields.openingBalance) {
        setValidationWarnings((prev) => [
          ...prev.filter((w) => !w.includes('Opening balance')),
        ]);
        return;
      }

      const expectedEditOpeningBalance = isEditingSameUnit
        ? (selectedUnit.currentBalance || 0) + (editOriginalQuantity || 0)
        : null;
      const isExpectedEditOpeningBalance =
        typeof expectedEditOpeningBalance === 'number' &&
        Math.abs(watchedOpeningBalance - expectedEditOpeningBalance) <= 0.1;

      if (
        !isExpectedEditOpeningBalance &&
        Math.abs(watchedOpeningBalance - selectedUnit.currentBalance) > 0.1
      ) {
        warnings.push(
          `Opening balance (${watchedOpeningBalance}L) differs from current balance (${selectedUnit.currentBalance}L)`,
        );
      }

      setValidationWarnings((prev) => [
        ...prev.filter((w) => !w.includes('Opening balance')),
        ...warnings,
      ]);
    }
  }, [
    watchedOpeningBalance,
    selectedUnit,
    transactionId,
    watchedUnitId,
    editOriginalUnitId,
    editOriginalQuantity,
    dirtyFields.openingBalance,
  ]);

  // Update available vehicles based on dispatch type and dispense from logic
  useEffect(() => {
    if (watchedDispatchTo === 'transfer_unit') {
      // When dispatching to transfer unit, show transfer units as "vehicles"
      // But exclude the selected unit to prevent self-dispatch
      const availableTransferUnits = transferUnits.filter(
        (unit) => unit.id !== watchedUnitId,
      );

      const transferVehicles: TransactionVehicle[] = availableTransferUnits.map(
        (unit) => ({
          vehicleId: unit.id,
          registration: unit.name || `Transfer-${unit.id}`,
          vehicleType: 'Transfer Unit',
          currentKmReading: 0,
          openingKmReading: 0,
          isActive: true,
          createdAt: unit.createdAt,
          updatedAt: unit.updatedAt || unit.createdAt,
        }),
      );
      setAvailableVehicles(transferVehicles);
    } else {
      // When dispatching to usage vehicle, show regular vehicles
      setAvailableVehicles(vehicles);
    }
  }, [watchedDispatchTo, transferUnits, vehicles, watchedUnitId]);

  // Update selected vehicle when vehicle changes
  useEffect(() => {
  if (watchedVehicleId) {
    const vehicle = availableVehicles.find(
      (v) => v.vehicleId === watchedVehicleId,
    );
    if (!vehicle) return;
    setSelectedVehicle(vehicle);
    setValue('vehicleType', vehicle.vehicleType);
    
    // Only reset the touched flag when the vehicle actually changes
    const vehicleActuallyChanged = prevVehicleIdRef.current !== watchedVehicleId;
    if (vehicleActuallyChanged) {
      prevVehicleIdRef.current = watchedVehicleId;
      userTouchedKmRef.current = false;
    }

    if (!userTouchedKmRef.current) {
      const nextValue = vehicle.currentKmReading || 0;
      setValue('kmHrReading', nextValue);
      setKmHrReadingInput(String(nextValue));
      lastAutoKmHrReadingRef.current = nextValue;
    }

    if (vehicle.vehicleType === 'Transfer Unit') {
      setValue('driverId', undefined);
      setDriverName('');
    }
  }
}, [watchedVehicleId, availableVehicles, setValue]);

  useEffect(() => {
    if (watchedDispatchTo === 'transfer_unit') {
      setValue('driverId', undefined);
      setDriverName('');
      if (!userTouchedKmRef.current) {
        setValue('kmHrReading', 0);
        setKmHrReadingInput('0');
        lastAutoKmHrReadingRef.current = 0;
      }
    }
  }, [watchedDispatchTo, setValue]);

  // Business logic validation (stock levels, consumption warnings)
  useEffect(() => {
    if (watchedQuantity && selectedUnit) {
      const warnings: string[] = [];

      // Stock validation for dispatch using opening balance
      if (watchedQuantity > watchedOpeningBalance) {
        warnings.push(
          `Insufficient fuel. Available: ${watchedOpeningBalance}L, Requested: ${watchedQuantity}L`,
        );
      }

      if (watchedQuantity > watchedOpeningBalance * 0.8) {
        warnings.push('This dispatch will use more than 80% of available fuel');
      }

      setValidationWarnings((prev) => [
        ...prev.filter(
          (w) => !w.includes('Insufficient fuel') && !w.includes('80%'),
        ),
        ...warnings,
      ]);
    }
  }, [watchedQuantity, selectedUnit, watchedOpeningBalance]);

  //When editing update form value
  useEffect(() => {
    if (!transactionId || drivers.length === 0) return;
    const fetchTransaction = async () => {
      try {
        const docRef = doc(db, 'transactions', transactionId);
        const docSnap = await getDoc(docRef);

        if (docSnap.exists()) {
          const data = docSnap.data();
          editTxTimeRef.current =
            typeof data.time === 'string' ? data.time : null;
          const originalQuantity = Number(data.quantity || 0);
          const originalUnitId = String(data.unitId || '');
          const originalVehicleId = String(data.vehicleId || '');
          setEditOriginalQuantity(originalQuantity);
          setEditOriginalUnitId(originalUnitId);
          setEditOriginalVehicleId(originalVehicleId);
          setDriverName(data.driverName);
          // MapData
          const formData: DispenseFormData = {
            date: data.date?.toDate?.() ?? new Date(),
            orderNumber: data.orderNumber || '',
            dispenseFrom:
              data.unitType === 'storage' ? 'storage_unit' : 'transfer_unit',
            unitId: data.unitId || '',
            dispatchTo:
              data.vehicleType === 'Transfer Unit'
                ? 'transfer_unit'
                : 'usage_vehicle',
            openingBalance: 0,
            purpose:
              (data.purpose || 'business').charAt(0).toUpperCase() +
              data.purpose.slice(1),
            vehicleType: data.vehicleType || '',
            vehicleId: data.vehicleId || '',
            driverId: data.driverId || '',
            kmHrReading: data.kmHrReading || 0,
            quantity: data.quantity || 0,
            fuelType:
              (data.fuelType || 'diesel').charAt(0).toUpperCase() +
              data.fuelType.slice(1),
            reason1AreaId: data.reason1AreaId || '',
            reason2WorkDescriptionId: data.reason2WorkDescriptionId || '',
            reason3ProduceId: data.reason3ProduceId || '',
            isActive: data.isActive,
          };

          setKmHrReadingInput(String(data.kmHrReading || 0));

          const unit = storageUnits.find((u) => u.id === formData.unitId);
          if (unit) {
            const baseBalance = unit.currentBalance || 0;
            const effectiveOpeningBalance =
              baseBalance + (originalQuantity || 0);
            formData.openingBalance = effectiveOpeningBalance;
          }

          reset(formData); // reset form with loaded values
        } else {
          console.warn('Transaction not found');
        }
      } catch (error) {
        console.error('Error loading transaction:', error);
      }
    };

    fetchTransaction();
  }, [transactionId, reset, storageUnits, drivers.length]);

  const parseTimeString = (time: string): number => {
    const [h, m] = time.split(':').map((x) => Number(x));
    const hh = Number.isFinite(h) ? h : 0;
    const mm = Number.isFinite(m) ? m : 0;
    return (hh * 60 + mm) * 60 * 1000;
  };

  const recomputeVehicleCurrentKmReading = async (vehicleId: string) => {
    if (!vehicleId) return;

    const q = query(
      collection(db, 'transactions'),
      where('companyId', '==', companyId),
      where('vehicleId', '==', vehicleId),
      where('type', '==', 'dispatch'),
      where('isActive', '==', true),
    );

    const snapshot = await getDocs(q);

    let latestMillis = -Infinity;
    let latestKm = 0;

    snapshot.docs.forEach((d) => {
      const tx = d.data() as any;
      const km = Number(tx.kmHrReading || 0);
      if (!km || km <= 0) return;

      const txMillis =
        tx.transactionAt?.toMillis?.() ??
        (tx.date?.toMillis?.() ??
          (typeof tx.date?.seconds === 'number' ? tx.date.seconds * 1000 : 0)) +
          parseTimeString(typeof tx.time === 'string' ? tx.time : '00:00');

      if (txMillis > latestMillis) {
        latestMillis = txMillis;
        latestKm = km;
      }
    });

    await updateDoc(doc(db, 'vehicles', vehicleId), {
      currentKmReading: latestKm,
      updatedAt: Timestamp.now(),
    });
  };

  const onSubmit: SubmitHandler<DispenseFormData> = async (data) => {
    console.log(data);
    setIsSubmitting(true);
    try {
      if (data.quantity > data.openingBalance) {
        toast.error(
          `Insufficient fuel. Available: ${data.openingBalance}L, Requested: ${data.quantity}L`,
        );
        return;
      }

      if (data.dispatchTo === 'transfer_unit') {
        const destinationUnit = storageUnits.find(
          (u) => u.id === data.vehicleId,
        );
        if (!destinationUnit) {
          toast.error('Transfer unit not found');
          return;
        }

        const destinationCurrentBalance = destinationUnit.currentBalance || 0;
        const projectedDestinationBalance =
          destinationCurrentBalance + (data.quantity || 0);

        if (
          destinationUnit.tankSize &&
          projectedDestinationBalance > destinationUnit.tankSize
        ) {
          const availableCapacity =
            destinationUnit.tankSize - destinationCurrentBalance;
          toast.error(
            `Tank capacity exceeded. Tank size: ${destinationUnit.tankSize}L, Current: ${destinationCurrentBalance}L, Available capacity: ${availableCapacity}L, Requested: ${data.quantity}L`,
          );
          return;
        }
      }

      const txTime = transactionId
        ? (editTxTimeRef.current ?? new Date().toTimeString().slice(0, 5))
        : new Date().toTimeString().slice(0, 5);

      const selectedDriverId = data.driverId || '';
      const selectedDriverName = selectedDriverId
        ? drivers.find((d) => d.userId === selectedDriverId)?.name || driverName
        : '';

      const selectedAreaName =
        areasWithStockTransfer.find((a) => a.id === data.reason1AreaId)?.name ||
        '';
      const selectedWorkDescriptionName =
        workDescriptionsWithStockTransfer.find(
          (w) => w.id === data.reason2WorkDescriptionId,
        )?.name || '';
      const selectedProductTypeName =
        productTypesWithStockTransfer.find(
          (p) => p.id === data.reason3ProduceId,
        )?.name || '';

      const transactionData = {
        type: 'dispatch' as const,
        date: data.date,
        time: txTime,
        unitId: data.unitId,
        quantity: data.quantity,
        vehicleId: data.vehicleId,
        kmHrReading: data.kmHrReading,
        purpose: data.purpose.toLowerCase() as 'business' | 'private',
        reason1AreaId: data.reason1AreaId,
        reason2WorkDescriptionId: data.reason2WorkDescriptionId,
        reason3ProduceId: data.reason3ProduceId,
        reason1Area: selectedAreaName,
        reason2WorkDescription: selectedWorkDescriptionName,
        reason3Produce: selectedProductTypeName,
        orderNumber: data.orderNumber || '',
        companyId: companyId,
        driverId: data.dispatchTo === 'usage_vehicle' ? selectedDriverId : '',
        driverName:
          data.dispatchTo === 'usage_vehicle' ? selectedDriverName : '',
        price: selectedUnit?.currentPrice || 0,
        amount: data.quantity * (selectedUnit?.currentPrice || 0),
        unitType: data.dispenseFrom === 'storage_unit' ? 'storage' : 'transfer',
      };

      let finalTransactionId: string;

      if (transactionId) {
        const transactionRef = doc(db, 'transactions', transactionId);
        if (data.dispatchTo === 'usage_vehicle') {
          await validateVehicleKmReading({
            companyId,
            vehicleId: data.vehicleId || '',
            txDate: data.date,
            txTime,
            kmReading: data.kmHrReading || 0,
            excludeTransactionId: transactionId,
          });
        }
        await updateDoc(transactionRef, transactionData);

        if (data.dispatchTo === 'usage_vehicle') {
          await recomputeVehicleCurrentKmReading(data.vehicleId || '');
          if (
            editOriginalVehicleId &&
            editOriginalVehicleId !== (data.vehicleId || '')
          ) {
            await recomputeVehicleCurrentKmReading(editOriginalVehicleId);
          }
        }
        finalTransactionId = transactionId;

        toast.success('Dispense transaction updated successfully');
      } else {
        if (watchedDispatchTo === 'usage_vehicle') {
          await validateVehicleKmReading({
            companyId,
            vehicleId: data.vehicleId || '',
            txDate: data.date,
            txTime,
            kmReading: data.kmHrReading || 0,
          });
        }

        const transactionResult = await createTransaction(
          companyId,
          transactionData,
          userId,
        );

        finalTransactionId = Array.isArray(transactionResult)
          ? transactionResult[0]
          : transactionResult;

        const successMessage = Array.isArray(transactionResult)
          ? `${transactionResult.length} batch transactions created successfully`
          : 'Dispense transaction created successfully';

        toast.success(successMessage);
      }

      reset();
      onSuccess?.(finalTransactionId);
    } catch (error) {
      console.error('Error submitting dispense transaction:', error);
      toast.error(
        error instanceof Error
          ? error.message
          : 'Failed to submit dispense transaction',
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="bg-white">
      {/* Header */}
      <div className="flex justify-between items-center mb-4 sm:mb-6">
        <h2 className="text-xl font-semibold">New Dispense</h2>
      </div>

      <form
        onSubmit={handleSubmit(onSubmit)}
        className="space-y-5 sm:space-y-6"
      >
        {/* Two-column layout */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 md:gap-6">
          {/* Left Column */}
          <div className="space-y-3 sm:space-y-4">
            {/* Company Name */}
            <FormInput
              label="Company Name"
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
                  value={field.value}
                  onChange={(e) => field.onChange(e.target.value)}
                  error={errors.orderNumber?.message}
                />
              )}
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

            {/* Dispense From */}
            <Controller
              name="dispenseFrom"
              control={control}
              render={({ field }) => (
                <FormSelect
                  label="Dispense From"
                  name="dispenseFrom"
                  options={['Storage Unit', 'Transfer Unit']}
                  value={
                    field.value === 'storage_unit'
                      ? 'Storage Unit'
                      : 'Transfer Unit'
                  }
                  onChange={(value) => {
                    const dispenseValue =
                      value === 'Storage Unit'
                        ? 'storage_unit'
                        : 'transfer_unit';
                    field.onChange(dispenseValue);
                  }}
                  error={errors.dispenseFrom?.message}
                  placeholder="Select"
                  isMandatory
                />
              )}
            />

            {/* Unit */}
            <Controller
              name="unitId"
              control={control}
              render={({ field }) => (
                <FormSelect
                  label={
                    watchedDispenseFrom === 'storage_unit'
                      ? 'Storage Unit'
                      : 'Transfer Unit'
                  }
                  name="unitId"
                  options={filteredUnits.map((unit) => unit.name)}
                  value={selectedUnit ? selectedUnit.name : ''}
                  onChange={(value) => {
                    const unit = filteredUnits.find((u) => u.name === value);
                    if (unit) field.onChange(unit.id);
                  }}
                  error={errors.unitId?.message}
                  placeholder="Select"
                  isMandatory
                />
              )}
            />

            {/* Dispatch To */}
            <Controller
              name="dispatchTo"
              control={control}
              render={({ field }) => {
                // Determine available dispatch options based on dispense from
                const dispatchOptions =
                  watchedDispenseFrom === 'storage_unit'
                    ? ['Usage Vehicle', 'Transfer Unit']
                    : ['Usage Vehicle']; // Transfer units can only dispatch to usage vehicles

                return (
                  <FormSelect
                    label="Dispatch To"
                    name="dispatchTo"
                    options={dispatchOptions}
                    value={
                      field.value === 'usage_vehicle'
                        ? 'Usage Vehicle'
                        : 'Transfer Unit'
                    }
                    onChange={(value) => {
                      const dispatchValue =
                        value === 'Usage Vehicle'
                          ? 'usage_vehicle'
                          : 'transfer_unit';
                      field.onChange(dispatchValue);
                    }}
                    error={errors.dispatchTo?.message}
                    placeholder="Select"
                    isMandatory
                  />
                );
              }}
            />

            {/* Opening Balance - Now Editable */}
            <Controller
              name="openingBalance"
              control={control}
              render={({ field }) => (
                <FormInput
                  label="Opening Balance"
                  type="text"
                  value={field.value.toString()}
                  onChange={(e) =>
                    field.onChange(parseFloat(e.target.value) || 0)
                  }
                  error={errors.openingBalance?.message}
                  isMandatory
                />
              )}
            />

            {/* Vehicle/Transfer Unit Selection */}
            <Controller
  name="vehicleId"
  control={control}
  render={({ field }) => (
    <FormSelect
      label={
        watchedDispatchTo === 'transfer_unit'
          ? 'Transfer Unit'
          : 'Vehicle Reg'
      }
      name="vehicleId"
      options={availableVehicles.map(
        (vehicle) => vehicle.registration,
      )}
      value={
        availableVehicles.find(v => v.vehicleId === field.value)?.registration ?? ''
      }
      onChange={(value) => {
        const vehicle = availableVehicles.find(
          (v) => v.registration === value,
        );
        if (vehicle) {
          field.onChange(vehicle.vehicleId);
        }
      }}
      error={errors.vehicleId?.message}
      placeholder="Select"
      isMandatory
    />
  )}
/>

            {/* Driver - Only required for usage vehicles */}
            {watchedDispatchTo === 'usage_vehicle' && (
              <Controller
                name="driverId"
                control={control}
                render={({ field }) => (
                  <LabeledFormSelect
                    label="Driver"
                    name="driverId"
                    options={drivers.map((driver) => ({
                      label: driver.name,
                      value: driver.userId,
                    }))}
                    value={field.value ?? ''}
                    onChange={(selectedId) => {
                      field.onChange(selectedId);
                      const selectedDriver = drivers.find(
                        (d) => d.userId === selectedId,
                      );
                      setDriverName(selectedDriver?.name || '');
                    }}
                    error={errors.driverId?.message}
                    placeholder="Select a driver"
                    isMandatory
                  />
                )}
              />
            )}

            {/* Dispense */}
            <Controller
              name="quantity"
              control={control}
              render={({ field }) => (
                <FormInput
                  label="Dispense"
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

            {/* Reason 1 Area */}
            <Controller
              name="reason1AreaId"
              control={control}
              render={({ field }) => (
                <LabeledFormSelect
                  label="Reason 1 Area"
                  options={areasWithStockTransfer.map((area) => ({
                    label: area.name,
                    value: area.id,
                  }))}
                  value={field.value || ''}
                  onChange={(value) => {
                    if (isStockTransferDispense) return;
                    field.onChange(value);
                  }}
                  error={errors.reason1AreaId?.message}
                  placeholder="Select Area"
                  isMandatory
                  name="reason1AreaId"
                  className={
                    isStockTransferDispense
                      ? 'pointer-events-none bg-gray-50 text-gray-500 opacity-75'
                      : undefined
                  }
                />
              )}
            />

            {/* Reason 2 Description */}
            <Controller
              name="reason2WorkDescriptionId"
              control={control}
              render={({ field }) => (
                <LabeledFormSelect
                  label="Reason 2 Description"
                  options={workDescriptionsWithStockTransfer.map((w) => ({
                    label: w.name,
                    value: w.id,
                  }))}
                  value={field.value || ''}
                  onChange={(value) => {
                    if (isStockTransferDispense) return;
                    field.onChange(value);
                  }}
                  error={errors.reason2WorkDescriptionId?.message}
                  placeholder="Select Description"
                  isMandatory
                  name="reason2WorkDescriptionId"
                  className={
                    isStockTransferDispense
                      ? 'pointer-events-none bg-gray-50 text-gray-500 opacity-75'
                      : undefined
                  }
                />
              )}
            />
            {/* Reason 3 Produce */}
            <Controller
              name="reason3ProduceId"
              control={control}
              render={({ field }) => (
                <LabeledFormSelect
                  label="Reason 3 Produce"
                  options={productTypesWithStockTransfer.map((p) => ({
                    label: p.name,
                    value: p.id,
                  }))}
                  value={field.value || ''}
                  onChange={(value) => {
                    if (isStockTransferDispense) return;
                    field.onChange(value);
                  }}
                  error={errors.reason3ProduceId?.message}
                  placeholder="Select Produce"
                  isMandatory
                  name="reason3ProduceId"
                  className={
                    isStockTransferDispense
                      ? 'pointer-events-none bg-gray-50 text-gray-500 opacity-75'
                      : undefined
                  }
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

            {/* Purpose */}
            <Controller
              name="purpose"
              control={control}
              render={({ field }) => (
                <FormSelect
                  label="Purpose"
                  name="purpose"
                  options={['Business', 'Private']}
                  value={field.value}
                  onChange={field.onChange}
                  error={errors.purpose?.message}
                  placeholder="Select"
                  isMandatory
                />
              )}
            />

            {/* Vehicle Type */}
            <FormInput
              label="Vehicle Type"
              type="text"
              value={selectedVehicle ? selectedVehicle.vehicleType : ''}
              readOnly
              className="bg-gray-50 text-gray-600"
              isMandatory
            />

            {/* KM/HR Reading */}
            {watchedDispatchTo === 'usage_vehicle' && (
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
                        userTouchedKmRef.current = true;
                        setKmHrReadingInput(value);
                        if (value === '' || value === '.') {
                          field.onChange(0);
                        } else {
                          const num = parseFloat(value);
                          field.onChange(Number.isFinite(num) ? num : 0);
                        }
                      }
                    }}
                    onBlur={() => {
                      if (kmHrReadingInput === '' || kmHrReadingInput === '.') {
                        setKmHrReadingInput('');
                        field.onChange(0);
                        return;
                      }
                      const num = parseFloat(kmHrReadingInput);
                      if (!Number.isFinite(num)) {
                        setKmHrReadingInput('');
                        field.onChange(0);
                        return;
                      }
                      setKmHrReadingInput(String(num));
                      field.onChange(num);
                    }}
                    error={errors.kmHrReading?.message}
                    isMandatory
                  />
                )}
              />
            )}

            {/* Fuel Type */}
            <Controller
              name="fuelType"
              control={control}
              render={({ field }) => (
                <FormSelect
                  label="Fuel Type"
                  name="fuelType"
                  options={['Diesel', 'Petrol']}
                  value={field.value}
                  onChange={field.onChange}
                  error={errors.fuelType?.message}
                  placeholder="Select"
                  isMandatory
                />
              )}
            />
          </div>
        </div>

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

        {/* Form Actions */}
        <div className="flex justify-end pt-4 sm:pt-6">
          <FormButton
            type="submit"
            label={isSubmitting ? 'SUBMITTING...' : 'SUBMIT'}
            disabled={isSubmitting}
            className="w-full sm:w-auto px-6 sm:px-8"
          />
        </div>
      </form>
    </div>
  );
};
