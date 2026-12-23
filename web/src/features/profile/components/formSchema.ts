import z from 'zod';

// Unified unit schema for both storage and transfer units
const unitSchema = z.object({
  id: z.string().optional(), // Document ID for existing storage units
  storageUnit: z.string().optional().or(z.literal('')),
  openingBalance: z.coerce
    .number()
    .nonnegative('Opening balance must be 0 or more')
    .optional(),
  tankSize: z.coerce
    .number()
    .nonnegative('Tank size must be 0 or more')
    .optional(),
  currentPrice: z.coerce
    .number()
    .nonnegative('Opening balance must be 0 or more'),
  is_active: z.boolean().default(true).optional(),
});

const transferUnitSchema = z.object({
  id: z.string().optional(), // Document ID for existing transfer units
  transferUnit: z.string().optional().or(z.literal('')),
  openingBalance: z.coerce
    .number()
    .nonnegative('Opening balance must be 0 or more')
    .optional(),
  tankSize: z.coerce
    .number()
    .nonnegative('Tank size must be 0 or more')
    .optional(),
  currentPrice: z.coerce
    .number()
    .nonnegative('Opening balance must be 0 or more'),
  is_active: z.boolean().default(true).optional(),
});

// Simplified vehicle schema
const VehicleSchema = z.object({
  id: z.string().optional(), // Document ID for existing vehicles
  vehicleNumber: z
    .string()
    .min(1, 'Vehicle number is required')
    .max(20, 'Vehicle number too long'),
  vehicleType: z.object({
    name: z
      .string()
      .min(1, 'Vehicle type is required')
      .max(30, 'Vehicle type too long'),
    value: z.coerce.number().nonnegative('Value must be 0 or more'),
  }),
  kmReading: z.coerce.number().nonnegative('KM reading must be 0 or more'),
  is_active: z.boolean().default(true).optional(),
});

const AccountantSchema = z.object({
  accountantName: z.string().optional().or(z.literal('')),
  email: z.string().optional().or(z.literal('')),
});

const idItemSchema = z.object({
  id: z.string().optional().or(z.literal('')),
});

const idObjectArraySchema = z.array(idItemSchema).optional();

export const myProfileSchema = z.object({
  companyName: z.string().optional().or(z.literal('')),
  areas: z
    .array(
      z.object({
        value: z.string().min(1, 'Area name is required'),
        size: z.coerce.number().min(0),
        unit: z.string().min(1),
        is_active: z.boolean(),
      }),
    )
    .optional(),
  storageUnits: z.array(unitSchema).optional(),
  transferUnits: z.array(transferUnitSchema).optional(),
  contactPerson: z.string().optional().or(z.literal('')),
  physicalAddress: z.string().optional().or(z.literal('')),
  postalAddress: z.string().optional().or(z.literal('')),
  vatNumber: z.string().optional().or(z.literal('')),
  contactNumber: z.string().optional().or(z.literal('')),
  resetpassword: z
    .string()
    .optional()
    .or(z.literal(''))
    .refine(
      (val) => {
        if (!val || val === '') return true; // Empty is valid (no change)
        return val.length >= 6;
      },
      {
        message: 'Password must be at least 6 characters long',
      },
    ),
  vehicles: z.array(VehicleSchema).optional(),
  users: z
    .array(
      z.object({
        value: z.string(),
        is_active: z.boolean().default(true).optional(),
      }),
    )
    .optional(),
  workDescriptions: idObjectArraySchema,
  productTypes: idObjectArraySchema,
  accountants: z.array(AccountantSchema).optional(),
  fuelType: z
    .enum(['Petrol', 'Diesel'], {
      errorMap: () => ({
        message: 'Fuel type must be either Petrol or Diesel',
      }),
    })
    .optional(),
  fromDate: z.date().optional(),
  email: z.string().optional().or(z.literal('')),
  industry: z.string().optional().or(z.literal('')),
});

export type MyProfileFormData = z.infer<typeof myProfileSchema>;
export type StorageUnitItem = z.infer<typeof unitSchema>;
export type TransferUnitItem = z.infer<typeof transferUnitSchema>;
export type VehicleItem = z.infer<typeof VehicleSchema>;
export type AccountantItem = z.infer<typeof AccountantSchema>;

// Helper function to validate unique names in arrays
export const validateUniqueNames = (
  items: Array<{ name: string }>,
  fieldName: string,
) => {
  const names = items.map((item) => item.name.toLowerCase().trim());
  const uniqueNames = new Set(names);
  if (names.length !== uniqueNames.size) {
    throw new Error(`Duplicate ${fieldName} names are not allowed`);
  }
};

// Helper function to validate South African VAT number
export const validateVATNumber = (vatNumber: string): boolean => {
  if (!vatNumber) return true; // Optional field
  return /^\d{10}$/.test(vatNumber);
};

// Helper function to validate South African phone number
export const validatePhoneNumber = (phoneNumber: string): boolean => {
  if (!phoneNumber) return true; // Optional field
  return /^(\+27|0)[0-9]{9}$/.test(phoneNumber);
};
