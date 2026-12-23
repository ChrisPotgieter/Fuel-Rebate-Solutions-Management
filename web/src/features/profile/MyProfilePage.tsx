import React, { useEffect, useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  useFieldArray,
  useForm,
  Controller,
  type SubmitHandler,
} from 'react-hook-form';
import { useNavigate } from 'react-router-dom';
import { collection, getDocs, limit, query, where } from 'firebase/firestore';
import { myProfileSchema } from '@/features/profile/components/formSchema';
import { useAuthStore } from '@/stores/useAuthStore';
import { toast } from 'sonner';
import { resetUserPassword } from '@/features/profile/services/passwordService';
import FormInput from '@/components/ui/forms/FormInput';
import FormSelectField from '@/components/ui/forms/FormSelect';
import AreaFieldList from '@/features/profile/components/AreaFieldList';
import StorageUnitFieldsList from '@/features/profile/components/StorageUnitFieldList';
import TransferUnitFieldsList from '@/features/profile/components/TransferUnitFieldList';
import VehicleFieldList from '@/features/profile/components/VehicleFieldList';
import FormDateInput from '@/components/ui/forms/FormDateInput';
import UserFieldList from '@/features/profile/components/UserFieldList';
import ProductTypeFieldList from '@/features/profile/components/ProductTypeFieldList';
import WorkDescriptionFieldList from '@/features/profile/components/WorkDescriptionFieldList';
import AccountantFieldList from '@/features/profile/components/AccountantFieldList';
import CompanyProfileService from '@/features/profile/services/companyProfileService';
import ConfirmationDialog from '@/components/ui/forms/ConfirmationDialog';
import FormButton from '@/components/ui/forms/FormButton';
import type { MyProfileFormData } from '@/features/profile/components/formSchema';
import { workDescriptionService } from '@/features/catalog/services/workDescriptionService';
import { productTypeService } from '@/features/catalog/services/productTypeService';
import { db } from '@/config/firebase';

const MyProfilePage: React.FC = () => {
  const { uid, email, companyId, role, isImpersonating } = useAuthStore();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [profileCompletion, setProfileCompletion] = useState(0);
  const [showResetConfirm, setShowResetConfirm] = useState(false);
  const [showNavigationConfirm, setShowNavigationConfirm] = useState(false);
  const [pendingNavigation, setPendingNavigation] = useState<string | null>(
    null,
  );
  const [impersonatedClientEmail, setImpersonatedClientEmail] = useState<
    string | null
  >(null);
  const navigate = useNavigate();

  const effectiveEmail =
    role === 'admin' && isImpersonating
      ? impersonatedClientEmail || ''
      : email || '';

  const {
    control,
    handleSubmit,
    formState: { errors, dirtyFields },
    reset,
    watch,
    getValues,
    setValue,
  } = useForm<MyProfileFormData>({
    resolver: zodResolver(myProfileSchema),
    defaultValues: {
      companyName: '',
      contactPerson: '',
      email: effectiveEmail,
      industry: '',
      vatNumber: '',
      resetpassword: '',
      fuelType: 'Petrol' as const,
      fromDate: undefined,
      areas: [],
      users: [],
      workDescriptions: [],
      productTypes: [],
      storageUnits: [],
      transferUnits: [],
      vehicles: [],
      accountants: [],
    },
  });

  const hasNonAccountantDirtyFields = (value: unknown): boolean => {
    if (value === true) return true;
    if (!value || typeof value !== 'object') return false;

    if (Array.isArray(value)) {
      return value.some((item) => hasNonAccountantDirtyFields(item));
    }

    for (const [key, nested] of Object.entries(value)) {
      if (key === 'accountants') continue;
      if (hasNonAccountantDirtyFields(nested)) return true;
    }

    return false;
  };

  const hasUnsavedChanges = hasNonAccountantDirtyFields(dirtyFields);

  // Remove watchedData since we no longer need real-time completion updates
  const currentIndustry = watch('industry');

  useEffect(() => {
    const resolveImpersonatedEmail = async () => {
      if (!(role === 'admin' && isImpersonating && companyId)) {
        setImpersonatedClientEmail(null);
        return;
      }

      try {
        const usersRef = collection(db, 'users');
        let q = query(
          usersRef,
          where('primaryCompanyId', '==', companyId),
          where('role', '==', 'client'),
          limit(1),
        );
        let snap = await getDocs(q);

        if (snap.empty) {
          q = query(
            usersRef,
            where('primaryCompanyId', '==', companyId),
            limit(1),
          );
          snap = await getDocs(q);
        }

        if (snap.empty) {
          setImpersonatedClientEmail(null);
          return;
        }

        const data = snap.docs[0].data() as any;
        setImpersonatedClientEmail(
          typeof data?.email === 'string' ? data.email : null,
        );
      } catch (err) {
        console.error('Failed to resolve impersonated client email:', err);
        setImpersonatedClientEmail(null);
      }
    };

    resolveImpersonatedEmail();
  }, [companyId, isImpersonating, role]);

  // Watch work descriptions and product types to track selected values
  const workDescriptions = watch('workDescriptions') || [];
  const productTypes = watch('productTypes') || [];

  // Get all selected values to prevent duplicates
  const selectedWorkDescriptions = workDescriptions
    .map((item: any) => item?.id)
    .filter((id: any) => typeof id === 'string' && id.trim() !== '');

  const selectedProductTypes = productTypes
    .map((item: any) => item?.id)
    .filter((id: any) => typeof id === 'string' && id.trim() !== '');

  // Handle areas as objects with value and is_active

  const {
    fields: areaFields,
    append: areaAppend,
    remove: areaRemove,
  } = useFieldArray({
    control,
    name: 'areas',
  });

  const {
    fields: workDescriptionFields,
    append: workDescriptionAppend,
    remove: workDescriptionRemove,
  } = useFieldArray({
    control,
    name: 'workDescriptions',
  });

  const {
    fields: productTypeFields,
    append: productTypeAppend,
    remove: productTypeRemove,
  } = useFieldArray({
    control,
    name: 'productTypes',
  });

  const {
    fields: storageUnitFields,
    append: storageUnitAppend,
    remove: storageUnitRemove,
  } = useFieldArray({
    control,
    name: 'storageUnits',
  });

  const {
    fields: accountantFields,
    append: accountantAppend,
    remove: accountantRemove,
  } = useFieldArray({
    control,
    name: 'accountants',
  });

  const {
    fields: transferUnitFields,
    append: transferUnitAppend,
    remove: transferUnitRemove,
  } = useFieldArray({
    control,
    name: 'transferUnits',
  });

  const {
    fields: vehicleFields,
    append: vehicleAppend,
    remove: vehicleRemove,
  } = useFieldArray({
    control,
    name: 'vehicles',
    keyName: 'fieldId',
  });

  // Guard against unsaved changes when user tries to leave/refresh page
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (hasUnsavedChanges && !saving) {
        e.preventDefault();
        e.returnValue = ''; // Modern browsers show generic message
      }
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [hasUnsavedChanges, saving]);

  // Intercept all navigation attempts
  useEffect(() => {
    if (!hasUnsavedChanges || saving) return;

    // Override all Link clicks globally
    const handleLinkClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      const link = target.closest('a[href]') as HTMLAnchorElement;

      if (
        link &&
        link.href &&
        !link.href.startsWith('mailto:') &&
        !link.href.startsWith('tel:')
      ) {
        const url = new URL(link.href);
        const currentPath = window.location.pathname;

        // Only intercept if navigating to different page
        if (url.pathname !== currentPath) {
          e.preventDefault();
          e.stopPropagation();
          setPendingNavigation(url.pathname);
          setShowNavigationConfirm(true);
        }
      }
    };

    // Handle browser back/forward buttons
    const handlePopState = (e: PopStateEvent) => {
      e.preventDefault();
      setPendingNavigation(window.location.pathname);
      setShowNavigationConfirm(true);
      // Push current state back to prevent navigation
      window.history.pushState(null, '', window.location.pathname);
    };

    // Add event listeners
    document.addEventListener('click', handleLinkClick, true);
    window.addEventListener('popstate', handlePopState);

    // Push initial state to enable popstate detection
    window.history.pushState(null, '', window.location.pathname);

    return () => {
      document.removeEventListener('click', handleLinkClick, true);
      window.removeEventListener('popstate', handlePopState);
    };
  }, [hasUnsavedChanges, saving]);

  // Load company profile data on component mount
  useEffect(() => {
    const loadProfileData = async () => {
      const actualCompanyId = companyId || uid;
      if (!actualCompanyId) {
        setLoading(false);
        return;
      }

      try {
        setLoading(true);
        const companyData =
          await CompanyProfileService.getCompanyData(actualCompanyId);

        if (companyData) {
          // If company exists but no profile, create default form data with company basic info
          const formData = companyData.companyProfile
            ? (() => {
                const data =
                  CompanyProfileService.companyDataToFormData(companyData);
                return data;
              })()
            : {
                companyName: companyData.companyName || '',
                contactPerson: companyData.contactPerson || '',
                email: email || '',
                industry: companyData.industry || '',
                vatNumber: companyData.vatNo || '',
                contactNumber: companyData.contactNumber || '',
                resetpassword: '',
                fuelType: 'Petrol' as const,
                fromDate: companyData.createdAt
                  ? companyData.createdAt.toDate()
                  : new Date(),
                areas: [],
                users: [],
                workDescriptions: [],
                productTypes: [],
                storageUnits: [],
                transferUnits: [],
                vehicles: [],
                accountants: [],
              };

          // One-time migration: convert any legacy {name,value} entries into normalized IDs
          try {
            const [allWorkDescriptions, allProductTypes] = await Promise.all([
              workDescriptionService.getAll(true),
              productTypeService.getAll(true),
            ]);

            const byWorkName = new Map(
              allWorkDescriptions.map((w) => [w.name.toLowerCase(), w.id]),
            );
            const byProductName = new Map(
              allProductTypes.map((p) => [p.name.toLowerCase(), p.id]),
            );

            const resolveIds = (
              raw: any,
              byName: Map<string, string>,
            ): string[] => {
              if (!Array.isArray(raw)) return [];
              return raw
                .map((item) => {
                  if (typeof item === 'string') return item;
                  const id = (item as any)?.id;
                  if (typeof id === 'string') return id;
                  const value = (item as any)?.value;
                  if (typeof value === 'string') return value;
                  const name = (item as any)?.name;
                  if (typeof name === 'string')
                    return byName.get(name.toLowerCase()) || '';
                  return '';
                })
                .filter((id) => typeof id === 'string' && id.trim() !== '');
            };

            const workIds = resolveIds(
              (companyData.companyProfile as any)?.workDescriptions,
              byWorkName,
            );
            const productIds = resolveIds(
              (companyData.companyProfile as any)?.productTypes,
              byProductName,
            );

            if (workIds.length > 0) {
              formData.workDescriptions = workIds.map((id) => ({ id }));
            }
            if (productIds.length > 0) {
              formData.productTypes = productIds.map((id) => ({ id }));
            }
          } catch {
            // Ignore migration failures; user can still reselect values manually.
          }

          // Set user email (when impersonating, show the client's email)
          formData.email = effectiveEmail;

          // Reset form with all data including field arrays
          reset(formData, { keepDefaultValues: false });

          // Load profile completion percentage
          const completion =
            CompanyProfileService.getProfileCompletionPercentage(companyData);
          setProfileCompletion(completion);
        } else {
          toast.error('Company not found. Please contact support.');
        }
      } catch (error) {
        console.error('Error loading profile data:', error);
        toast.error('Failed to load profile data. Please try again.');
      } finally {
        setLoading(false);
      }
    };

    loadProfileData();
  }, [companyId, uid, reset, effectiveEmail]);

  // Update profile completion percentage after data is saved
  const updateProfileCompletion = async () => {
    if (companyId) {
      try {
        const companyData =
          await CompanyProfileService.getCompanyData(companyId);
        const completion =
          CompanyProfileService.getProfileCompletionPercentage(companyData);
        setProfileCompletion(completion);
      } catch (error) {
        console.error('Error updating profile completion:', error);
      }
    }
  };

  // Helper function to filter out empty/unchanged fields
  const getChangedFields = (data: MyProfileFormData) => {
    const changedData: Partial<MyProfileFormData> = {};

    for (const [key, value] of Object.entries(data)) {
      // Always include arrays as-is
      if (Array.isArray(value)) {
        changedData[key as keyof MyProfileFormData] = value as any;
        continue;
      }

      // Skip empty password
      if (key === 'resetpassword' && (!value || value === '')) continue;

      // Include simple values
      changedData[key as keyof MyProfileFormData] = value as any;
    }

    return changedData;
  };

  const onSubmit: SubmitHandler<MyProfileFormData> = async (data) => {
    const actualCompanyId = companyId || uid;

    if (!actualCompanyId || !uid) {
      toast.error('Authentication error. Please log in again.');
      return;
    }

    try {
      setSaving(true);

      // Handle password reset separately if provided
      if (data.resetpassword && data.resetpassword.trim() !== '') {
        const passwordResult = await resetUserPassword(uid, data.resetpassword);

        if (!passwordResult.success) {
          toast.error(passwordResult.message);
          setSaving(false);
          return;
        }

        toast.success('Password updated successfully!');
      }

      // Only submit fields that have been changed/filled (excluding password)
      const changedData = getChangedFields(data);

      // Remove password from profile data - it's handled separately
      if ('resetpassword' in changedData) {
        delete changedData.resetpassword;
      }

      console.log(changedData);

      // Check if there are other changes besides password
      if (
        Object.keys(changedData).length === 0 &&
        (!data.resetpassword || data.resetpassword.trim() === '')
      ) {
        toast.info('No changes to save.');
        return;
      }

      // Save profile data to normalized collections (if there are changes)
      if (Object.keys(changedData).length > 0) {
        await CompanyProfileService.saveProfileData(
          actualCompanyId,
          changedData,
          uid,
        );

        toast.success('Profile updated successfully!');

          // If storage or transfer units changed, recalculate all unit transactions
  // so opening balances, prices and closing balances update throughout
  const unitsChanged =
  changedData.storageUnits !== undefined ||
  changedData.transferUnits !== undefined;

if (unitsChanged) {
  try {
    const { getDocs, collection, query, where } = await import('firebase/firestore');
    const { db } = await import('@/config/firebase');
    const { applyUnitOpeningChangesAndRecalc } = await import(
      '@/features/transactions/services/transactionService'
    );

    const unitsSnap = await getDocs(
      query(
        collection(db, 'units'),
        where('companyId', '==', actualCompanyId),
        where('isActive', '==', true),
      ),
    );

    // Build a map of name → openingBalance from the saved form data
    const formUnitOpeningMap = new Map<string, { balance: number; price: number }>();

    (changedData.storageUnits ?? []).forEach((u: any) => {
      if (u.storageUnit?.trim()) {
        formUnitOpeningMap.set(u.storageUnit.trim(), {
          balance: Number(u.openingBalance ?? 0),
          price: Number(u.currentPrice ?? 0),
        });
      }
    });
    (changedData.transferUnits ?? []).forEach((u: any) => {
      if (u.transferUnit?.trim()) {
        formUnitOpeningMap.set(u.transferUnit.trim(), {
          balance: Number(u.openingBalance ?? 0),
          price: Number(u.currentPrice ?? 0),
        });
      }
    });

    const unitChanges = unitsSnap.docs
      .map((d) => {
        const data = d.data() as any;
        const formEntry = formUnitOpeningMap.get(data.name?.trim());
        if (!formEntry) return null;
        return {
          unitId: d.id,
          newOpeningBalance: formEntry.balance,
          newOpeningPrice: formEntry.price,
        };
      })
      .filter(Boolean) as { unitId: string; newOpeningBalance: number; newOpeningPrice: number }[];

    if (unitChanges.length > 0) {
      await applyUnitOpeningChangesAndRecalc(actualCompanyId, unitChanges);
      toast.success('Transaction balances updated to reflect new unit settings.');
    }
  } catch (recalcErr) {
    console.warn('[recalc] Could not recalculate unit transactions after profile save:', recalcErr);
  
}}
      }

      // Reset form dirty state to clear unsaved changes indicator
      reset(getValues());

      // Update profile completion after successful save
      await updateProfileCompletion();
    } catch (error) {
      console.error('Error saving profile:', error);
      toast.error('Failed to save profile');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary mx-auto mb-4"></div>
          <p className="text-gray-600">Loading profile data...</p>
        </div>
      </div>
    );
  }

  if (!companyId && !uid) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <div className="text-center">
          <p className="text-red-600 mb-4">
            No company associated with your account.
          </p>
          <p className="text-gray-600">
            Please contact support for assistance.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-3xl md:text-4xl font-bold mb-2 text-black">
            My Profile
          </h1>
          <div className="flex items-center gap-4">
            <div className="text-sm text-gray-600">
              Profile Completion: {profileCompletion}%
            </div>
            <div className="w-32 bg-gray-200 rounded-full h-2">
              <div
                className="bg-primary h-2 rounded-full transition-all duration-300"
                style={{ width: `${profileCompletion}%` }}
              ></div>
            </div>
          </div>
        </div>
        {hasUnsavedChanges && (
          <div className="text-sm text-orange-600 bg-orange-50 px-3 py-1 rounded-full">
            Unsaved changes
          </div>
        )}
      </div>
      <form onSubmit={handleSubmit(onSubmit)}>
        {/* Farm/Company Details */}
        <section className="max-w-5xl mb-10">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <h2 className="text-lg text-primary mb-6">Farm/Company Details</h2>
            <Controller
              name="industry"
              control={control}
              render={({ field }) => (
                <FormInput
                  label="Industry"
                  name="industry"
                  type="text"
                  value={field.value}
                  onChange={field.onChange}
                  readOnly={true}
                  disabled={true}
                  className="bg-gray-100 text-gray-600 cursor-not-allowed"
                />
              )}
            />
          </div>

          {/* Row 1 */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Controller
              name="companyName"
              control={control}
              render={({ field }) => (
                <FormInput
                  label="Company Name"
                  name="companyName"
                  type="text"
                  value={field.value}
                  onChange={field.onChange}
                  error={errors.companyName?.message}
                />
              )}
            />
            <Controller
              name="vatNumber"
              control={control}
              render={({ field }) => (
                <FormInput
                  label="VAT No"
                  name="vatNumber"
                  type="text"
                  value={field.value}
                  onChange={field.onChange}
                  error={errors.vatNumber?.message}
                />
              )}
            />
          </div>

          {/* Row 2 */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Controller
              name="contactPerson"
              control={control}
              render={({ field }) => (
                <FormInput
                  label="Contact Person"
                  name="contactPerson"
                  type="text"
                  value={field.value}
                  onChange={field.onChange}
                  error={errors.contactPerson?.message}
                />
              )}
            />
            <Controller
              name="contactNumber"
              control={control}
              render={({ field }) => (
                <FormInput
                  label="Contact Number"
                  name="contactNumber"
                  type="text"
                  value={(field.value as string) || ''}
                  onChange={field.onChange}
                />
              )}
            />
          </div>

          {/* Row 4 */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Controller
              name="email"
              control={control}
              render={({ field }) => (
                <FormInput
                  label="Email Address"
                  isMandatory
                  name="email"
                  type="email"
                  autoComplete="off"
                  autoCorrect="off"
                  spellCheck={false}
                  value={field.value}
                  onChange={field.onChange}
                  error={errors.email?.message}
                  disabled={true}
                  placeholder={email || ''}
                />
              )}
            />

            <Controller
              name="resetpassword"
              control={control}
              render={({ field }) => (
                <FormInput
                  label="Reset Password"
                  name="resetpassword"
                  type="password"
                  autoComplete="off"
                  autoCorrect="off"
                  spellCheck={false}
                  value={field.value || ''}
                  onChange={field.onChange}
                  error={errors.resetpassword?.message}
                  placeholder="Leave empty to keep current password"
                />
              )}
            />
          </div>
        </section>

        {/* Storage Unit/s Details*/}
        <section className="max-w-7xl mb-10">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <h2 className="text-lg text-primary mb-6">
              Storage Unit/s Details
            </h2>
          </div>

          {/* Row 1 */}
          <div className="grid grid-cols-1 lg:grid-cols-[1fr_1fr_1fr_130px] sm:gap-6 mb-3">
            <Controller
              name="fuelType"
              control={control}
              render={({ field }) => (
                <FormSelectField
                  label="Fuel Type"
                  name="fuelType"
                  options={['Petrol', 'Diesel']}
                  value={field.value as string}
                  onChange={field.onChange}
                />
              )}
            />
            <Controller
              name="fromDate"
              control={control}
              render={({ field }) => (
                <FormDateInput
                  label="Starting Date"
                  name="fromDate"
                  value={field.value as Date}
                  onChange={field.onChange}
                />
              )}
            />
          </div>

          {/* Row 2 */}
          {storageUnitFields.length === 0 ? (
            <div className="flex justify-start mb-4">
              <h3 className="text-sm font-semibold text-gray-500 mr-4 self-center">
                Storage Units
              </h3>
              <FormButton
                label="Add Storage Unit"
                onClick={() =>
                  storageUnitAppend({
                    storageUnit: '',
                    openingBalance: 0,
                    tankSize: 0,
                    currentPrice: 0,
                    is_active: true,
                  })
                }
              />
            </div>
          ) : (
            <StorageUnitFieldsList
              fields={storageUnitFields}
              append={storageUnitAppend}
              remove={storageUnitRemove}
              control={control}
              errors={errors}
              setValue={setValue}
            />
          )}

          {/* Row 3 */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mt-10">
            <h2 className="text-lg text-primary mb-6">
              Transfer Unit/s Details
            </h2>
          </div>
          {transferUnitFields.length === 0 ? (
            <div className="flex justify-start mb-4">
              <FormButton
                label="Add Transfer Unit"
                onClick={() =>
                  transferUnitAppend({
                    transferUnit: '',
                    openingBalance: 0,
                    tankSize: 0,
                    currentPrice: 0,
                    is_active: true,
                  })
                }
              />
            </div>
          ) : (
            <>
              <TransferUnitFieldsList
                fields={transferUnitFields}
                append={transferUnitAppend}
                remove={transferUnitRemove}
                control={control}
                errors={errors}
                setValue={setValue}
              />
            </>
          )}
        </section>

        {/* Vehicle Details*/}

        <section className="max-w-7xl mb-10">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <h2 className="text-lg text-primary mb-6">Vehicle Details</h2>
          </div>
          <div className="max-w-7xl mb-4 bg-primary/5 border border-primary/20 text-primary rounded-lg p-4 text-sm">
            The odometer (km) reading you enter will be permanently saved and
            cannot be edited later. Continue only if the information is correct.
          </div>
          {/* Row 1 */}
          {vehicleFields.length === 0 ? (
            <div className="flex justify-start mb-4">
              <FormButton
                label="Add Vehicle"
                onClick={() =>
                  vehicleAppend({
                    id: '',
                    vehicleNumber: '',
                    vehicleType: { name: '', value: 0 },
                    kmReading: 0,
                    is_active: true,
                  })
                }
              />
            </div>
          ) : (
            <VehicleFieldList
              fields={vehicleFields}
              append={vehicleAppend}
              remove={vehicleRemove}
              control={control}
              errors={errors}
              setValue={setValue}
              industry={currentIndustry}
            />
          )}
        </section>

        {/* User/Driver Details */}
        <section className="max-w-5xl mb-10">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <h2 className="text-lg text-primary mb-6">User/Driver Details</h2>
          </div>
          <UserFieldList
            control={control}
            errors={errors}
            setValue={setValue}
          />
        </section>

        {/* Reasons for Fuel Usage */}
        <section className="max-w-7xl mb-10">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <h2 className="text-lg text-primary mb-6">
              Reasons for Fuel Usage
            </h2>
          </div>
          {/* Row 2 */}
          <div className="grid grid-cols-1 lg:grid-cols-2 xl:gap-10">
            {workDescriptionFields.length === 0 ? (
              <div className="flex justify-start mb-4">
                <FormButton
                  label="Add Work Description"
                  onClick={() => workDescriptionAppend({ id: '' })}
                />
              </div>
            ) : (
              <WorkDescriptionFieldList
                fields={workDescriptionFields}
                append={workDescriptionAppend}
                remove={workDescriptionRemove}
                control={control}
                errors={errors}
                industry={currentIndustry}
                selectedValues={selectedWorkDescriptions}
              />
            )}
            {productTypeFields.length === 0 ? (
              <div className="flex justify-start mb-4">
                <FormButton
                  label="Add Product Type"
                  onClick={() => productTypeAppend({ id: '' })}
                />
              </div>
            ) : (
              <ProductTypeFieldList
                fields={productTypeFields}
                append={productTypeAppend}
                remove={productTypeRemove}
                control={control}
                errors={errors}
                industry={currentIndustry}
                selectedValues={selectedProductTypes}
              />
            )}
          </div>
        </section>

        {/* Areas */}
        <section className="max-w-5xl mb-10">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <h2 className="text-lg text-primary mb-6">Areas</h2>
          </div>
          {areaFields.length === 0 ? (
            <div className="flex justify-start mb-4">
              <FormButton
                label="Add Area"
                onClick={() =>
                  areaAppend({
                    value: '',
                    size: 0,
                    unit: '',
                    is_active: true,
                  })
                }
              />
            </div>
          ) : (
            <AreaFieldList
              fields={areaFields}
              append={() =>
                areaAppend({
                  value: '',
                  size: 0,
                  unit: '',
                  is_active: true,
                })
              }
              remove={areaRemove}
              control={control}
              errors={errors}
              setValue={setValue}
            />
          )}
        </section>

        {/* Accountants Access */}
        <section className="max-w-7xl">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <h2 className="text-lg text-primary mb-6">Accountants Access</h2>
          </div>

          {profileCompletion >= 80 ? (
            <AccountantFieldList
              fields={accountantFields}
              append={accountantAppend}
              remove={accountantRemove}
              control={control}
              companyId={companyId ?? uid ?? ''}
              userId={uid || ''}
              getValues={getValues}
               onCompanyUpdate={updateProfileCompletion}
              isImpersonating={isImpersonating} 
            />
          ) : (
            <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-6 mb-6">
              <div className="flex items-start">
                <div className="flex-shrink-0">
                  <svg
                    className="h-5 w-5 text-yellow-400"
                    viewBox="0 0 20 20"
                    fill="currentColor"
                  >
                    <path
                      fillRule="evenodd"
                      d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z"
                      clipRule="evenodd"
                    />
                  </svg>
                </div>
                <div className="ml-3">
                  <h3 className="text-sm font-medium text-yellow-800">
                    Complete Your Profile First
                  </h3>
                  <div className="mt-2 text-sm text-yellow-700">
                    <p>
                      You need to complete at least 80% of your company profile
                      before adding accountants. Current completion:{' '}
                      <span className="font-semibold">
                        {profileCompletion}%
                      </span>
                    </p>
                    <p className="mt-1">
                      Please fill in your company details, areas, storage units,
                      and vehicles first.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}
        </section>

        <section className="max-w-7xl mb-10">
          <div className="flex justify-end gap-6">
            <button
              type="button"
              onClick={() => setShowResetConfirm(true)}
              disabled={saving || !hasUnsavedChanges}
              className="max-h-10 cursor-pointer bg-gray-500 text-white py-2 px-8 rounded-full text-sm font-medium hover:bg-gray-600 transition disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Reset
            </button>
            <button
              type="submit"
              disabled={saving || !hasUnsavedChanges}
              className="max-h-10 cursor-pointer bg-primary text-white py-2 px-8 rounded-full text-sm font-medium hover:bg-black transition disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
            >
              {saving && (
                <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white"></div>
              )}
              {saving ? 'Saving...' : 'Save Profile'}
            </button>
          </div>
        </section>
      </form>

      <ConfirmationDialog
        isOpen={showResetConfirm}
        onClose={() => setShowResetConfirm(false)}
        onConfirm={() => {
          reset();
          setShowResetConfirm(false);
          toast.info('Profile reset to last saved state');
        }}
        title="Reset Profile"
        message="Are you sure you want to reset all changes? This will discard all unsaved modifications and restore the form to its last saved state."
        type="delete"
        confirmText="Reset"
      />

      <ConfirmationDialog
        isOpen={showNavigationConfirm}
        onClose={() => {
          setShowNavigationConfirm(false);
          setPendingNavigation(null);
        }}
        onConfirm={() => {
          setShowNavigationConfirm(false);
          if (pendingNavigation) {
            navigate(pendingNavigation);
          }
          setPendingNavigation(null);
        }}
        title="Unsaved Changes"
        message="You have unsaved changes that will be lost if you leave this page. Are you sure you want to continue?"
        type="delete"
        confirmText="Leave Page"
      />
    </div>
  );
};

export default MyProfilePage;
