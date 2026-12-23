import { Controller, useForm } from 'react-hook-form';
import { useState } from 'react';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { useNavigate } from 'react-router-dom';
import FormSelectField from '@/components/ui/forms/FormSelect';
import FormInput from '@/components/ui/forms/FormInput';
import CaptchaImage from '@/features/auth/CaptchaImage';
import axios from 'axios';
import { toast } from 'sonner';

// Zod validation schema - Client registration only
const schema = z
  .object({
    industry: z.string().min(1, 'Industry is required'),
    companyName: z.string().min(1, 'Company Name is required'),
    contactPerson: z.string().min(1, 'Contact Person is required'),
    contactNumber: z
      .string()
      .regex(/^(\+27|0)[0-9]{9}$/, 'Enter a valid SA phone number'),
    email: z.string().email('Invalid email'),
    vatNo: z.string().optional(),
    password: z.string().min(6, 'Password must be at least 6 characters'),
    confirmPassword: z.string(),
    verificationCode: z.string().min(1, 'Verification code is required'),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

type FormData = z.infer<typeof schema>;

type RegisterPayload = {
  email: string;
  password: string;
  role: 'client'; // Always client for this registration page
  industry: string;
  companyName: string;
  contactPerson: string;
  contactNumber: string;
  vatNo?: string;
  verificationCode: string;
};

const RegisterPage = () => {
  const navigate = useNavigate();
  const [isLoading, setIsLoading] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors },
    control,
  } = useForm<FormData>({
    resolver: zodResolver(schema),
    defaultValues: {
      industry: '',
    },
  });

  const verifyCaptcha = async (verificationCode: string) => {
    const res = await axios.post(
      '/verifyCaptcha',
      { verificationCode },
      { withCredentials: true },
    );
    return res.data;
  };

  const registerUser = async (data: RegisterPayload) => {
    const res = await axios.post(
      'https://registeruser-cffvq5vo6q-ew.a.run.app/',
      data,
      {
        withCredentials: true,
      },
    );
    return res.data;
  };
  const createPaymentLink = async (
    userId: string,
    email: string,
    companyName: string,
  ) => {
    const res = await axios.post(
      'https://europe-west1-ftsm-web-platform.cloudfunctions.net/createPaymentLink/',
      { userId, email, companyName },
      { withCredentials: true },
    );
    return res.data;
  };
  const onSubmit = async (data: FormData) => {
    if (isLoading) return; // Prevent duplicate submissions

    setIsLoading(true);
    try {
      // Step 1: Verify CAPTCHA first
      await verifyCaptcha(data.verificationCode);

      // Step 2: If CAPTCHA is valid, proceed with registration
      const payload: RegisterPayload = {
        ...data,
        role: 'client',
      };
      const registerResponse = await registerUser(payload);
      await toast.success('Registration successful!');

      try {
        const paymentResponse = await createPaymentLink(
          registerResponse.uid,
          payload.email,
          payload.companyName,
        );

        const paymentUrl = paymentResponse?.paymentUrl;

        if (!paymentUrl) {
          navigate(
            `/payment?uid=${encodeURIComponent(registerResponse.uid)}&email=${encodeURIComponent(payload.email)}&companyName=${encodeURIComponent(payload.companyName)}`,
          );
          return;
        }

        window.location.href = paymentUrl;
      } catch (err) {
        console.error('Failed to create payment link after registration:', err);
        navigate(
          `/payment?uid=${encodeURIComponent(registerResponse.uid)}&email=${encodeURIComponent(payload.email)}&companyName=${encodeURIComponent(payload.companyName)}`,
        );
        return;
      }
    } catch (error: any) {
      toast.error(error.response?.data?.message || 'Registration failed');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-white flex items-center flex-col p-4">
      <div className="w-full md:px-20">
        <h1 className="text-3xl md:text-5xl font-bold mb-2 text-black">
          Register
        </h1>
      </div>
      <form
        onSubmit={handleSubmit(onSubmit)}
        className="space-y-4 max-w-full md:max-w-full"
      >
        {/* Removed role selection - this page is for company registration only */}

        <div className="flex flex-col gap-4 w-full md:w-md lg:w-lg pt-4">
          <div>
            <Controller
              name="industry"
              control={control}
              render={({ field, fieldState }) => (
                <FormSelectField
                  isMandatory
                  label="Industry"
                  name="industry"
                  options={['Farming', 'Mining', 'Depo']}
                  value={field.value}
                  onChange={field.onChange}
                  error={fieldState.error?.message}
                />
              )}
            />
          </div>

          <div>
            <FormInput
              isMandatory
              type="text"
              label="Company Name"
              error={errors.companyName?.message}
              {...register('companyName')}
            />
          </div>

          <div>
            <FormInput
              isMandatory
              type="text"
              label="Contact Person"
              error={errors.contactPerson?.message}
              {...register('contactPerson')}
            />
          </div>

          <div>
            <FormInput
              isMandatory
              type="text"
              label="Contact Number"
              error={errors.contactNumber?.message}
              {...register('contactNumber')}
            />
          </div>

          <div>
            <FormInput
              isMandatory
              type="email"
              label="Email"
              error={errors.email?.message}
              {...register('email')}
            />
          </div>

          <div>
            <FormInput
              type="text"
              label="VAT Number"
              error={errors.vatNo?.message}
              {...register('vatNo')}
            />
          </div>

          {/* Removed Tax Practitioner Number field - accountants register separately */}

          <div>
            <FormInput
              isMandatory
              type="password"
              label="Password"
              error={errors.password?.message}
              {...register('password')}
              showToggle
            />
          </div>

          <div>
            <FormInput
              isMandatory
              type="password"
              label="Confirm Password"
              error={errors.confirmPassword?.message}
              {...register('confirmPassword')}
              showToggle
            />
          </div>

          <div>
            <FormInput
              isMandatory
              type="text"
              label="Verification Code"
              error={errors.verificationCode?.message}
              {...register('verificationCode')}
            />
            {/* Simple captcha placeholder */}
          </div>
        </div>
        <div className="flex justify-end">
          <CaptchaImage endpoint="/getCaptcha" />
        </div>
        <div className="flex gap-4 pt-4 justify-end">
          <button
            type="submit"
            disabled={isLoading}
            className="bg-primary cursor-pointer text-white px-8 py-2 rounded-full font-semibold text-sm hover:bg-opacity-90 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isLoading ? 'REGISTERING...' : 'REGISTER'}
          </button>
          <button
            type="button"
            onClick={() => navigate('/login')}
            className="bg-black cursor-pointer text-white px-8 py-2 rounded-full font-semibold text-sm"
          >
            CANCEL
          </button>
        </div>
      </form>
    </div>
  );
};

export default RegisterPage;
