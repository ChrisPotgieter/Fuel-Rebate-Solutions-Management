import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { useNavigate, useSearchParams } from 'react-router-dom';
import FormInput from '@/components/ui/forms/FormInput';
import CaptchaImage from '@/features/auth/CaptchaImage';
import axios from 'axios';
import { toast } from 'sonner';
import { useEffect, useState } from 'react';
import { useAuthStore } from '@/stores/useAuthStore';

// Zod validation schema for accountant registration
const schema = z
  .object({
    companyName: z.string().min(1, 'Company Name is required'),
    contactPerson: z.string().min(1, 'Contact Person is required'),
    contactNumber: z
      .string()
      .regex(/^(\+27|0)[0-9]{9}$/, 'Enter a valid SA phone number'),
    email: z.string().email('Invalid email'),
    vatNo: z.string().optional(),
    taxPractitionerNumber: z
      .string()
      .min(1, 'Tax Practitioner Number is required'),
    password: z.string().min(6, 'Password must be at least 6 characters'),
    confirmPassword: z.string(),
    verificationCode: z.string().min(1, 'Verification code is required'),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

type FormData = z.infer<typeof schema>;

type AccountantRegisterPayload = {
  email: string;
  password: string;
  companyName: string;
  role: 'accountant';
  contactPerson: string;
  contactNumber: string;
  taxPractitionerNumber: string;
  verificationCode: string;
  invitationCode: string;
};

interface InvitationData {
  companyName: string;
  email: string;
  vatNo?: string;
  invitedByName: string;
}

const AccountantRegisterPage = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [invitationData, setInvitationData] = useState<InvitationData | null>(
    null,
  );
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const { logout } = useAuthStore();

  const invitationCode = searchParams.get('code');
  const email = searchParams.get('email');

  const {
    register,
    handleSubmit,
    formState: { errors },
    setValue,
  } = useForm<FormData>({
    resolver: zodResolver(schema),
    defaultValues: {
      email: email || '',
    },
  });

  // Validate invitation on component mount
  useEffect(() => {
    const validateInvitation = async () => {
      if (!invitationCode || !email) {
        toast.error('Invalid invitation link');
        navigate('/login');
        return;
      }

      try {
        const response = await axios.get(
          `https://europe-west1-ftsm-web-platform.cloudfunctions.net/registerAccountant/validate?code=${invitationCode}&email=${email}`,
          { withCredentials: true },
        );

        const data = response.data;
        setInvitationData(data);

        // Pre-fill form with invitation data
        setValue('companyName', data.companyName);
        setValue('email', data.email);
        setValue('vatNo', data.vatNo || '');

        setLoading(false);
      } catch (error: any) {
        toast.error(
          error.response?.data?.message || 'Invalid or expired invitation',
        );
        navigate('/login');
      }
    };

    validateInvitation();
  }, [invitationCode, email, navigate, setValue]);

  const verifyCaptcha = async (verificationCode: string) => {
    const res = await axios.post(
      '/verifyCaptcha',
      { verificationCode },
      { withCredentials: true },
    );
    return res.data;
  };

  const registerAccountant = async (data: AccountantRegisterPayload) => {
    const res = await axios.post(
      'https://europe-west1-ftsm-web-platform.cloudfunctions.net/registerAccountant',
      data,
      { withCredentials: true },
    );

    return res.data;
  };

  const onSubmit = async (data: FormData) => {
    if (!invitationCode) {
      toast.error('Invalid invitation');
      return;
    }

    try {
      setSubmitting(true); // ✅ Start loading state

      // Step 1: Verify CAPTCHA
      await verifyCaptcha(data.verificationCode);

      // Step 2: Proceed with registration
      const payload: AccountantRegisterPayload = {
        email: data.email,
        password: data.password,
        role: 'accountant',
        contactPerson: data.contactPerson,
        contactNumber: data.contactNumber,
        companyName: data.companyName,
        taxPractitionerNumber: data.taxPractitionerNumber,
        verificationCode: data.verificationCode,
        invitationCode,
      };

      await registerAccountant(payload);
      toast.success('Registration successful! You can now login.');
      logout();
      navigate('/login');
    } catch (error: any) {
      toast.error(error.response?.data?.message || 'Registration failed');
    } finally {
      setSubmitting(false); // ✅ End loading state
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary mx-auto mb-4"></div>
          <p className="text-gray-600">Validating invitation...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-white flex items-center flex-col p-4">
      <div className="w-full md:px-20">
        <h1 className="text-3xl md:text-5xl font-bold mb-2 text-black">
          Accountant Registration
        </h1>
        {invitationData && (
          <p className="text-gray-600 mb-4">
            You've been invited by {invitationData.invitedByName} to join{' '}
            {invitationData.companyName}
          </p>
        )}
      </div>

      <form
        onSubmit={handleSubmit(onSubmit)}
        className="space-y-4 max-w-full md:max-w-full"
      >
        <div className="flex flex-col gap-4 w-full md:w-md lg:w-lg pt-4">
          <FormInput
            type="text"
            label="Company Name*"
            error={errors.companyName?.message}
            {...register('companyName')}
            disabled
            className="bg-gray-100"
          />

          <FormInput
            isMandatory
            type="text"
            label="Contact Person"
            error={errors.contactPerson?.message}
            {...register('contactPerson')}
          />

          <FormInput
            isMandatory
            type="text"
            label="Contact Number"
            error={errors.contactNumber?.message}
            {...register('contactNumber')}
          />

          <FormInput
            type="email"
            label="Email Address*"
            error={errors.email?.message}
            {...register('email')}
            disabled
            className="bg-gray-100"
          />

          <FormInput
            type="text"
            label="VAT No"
            error={errors.vatNo?.message}
            {...register('vatNo')}
            disabled
            className="bg-gray-100"
          />

          <FormInput
            isMandatory
            type="text"
            label="Tax Practitioner No"
            error={errors.taxPractitionerNumber?.message}
            {...register('taxPractitionerNumber')}
          />

          <FormInput
            isMandatory
            type="password"
            label="Password"
            error={errors.password?.message}
            {...register('password')}
            showToggle
          />

          <FormInput
            isMandatory
            type="password"
            label="Confirm Password"
            error={errors.confirmPassword?.message}
            {...register('confirmPassword')}
            showToggle
          />

          <FormInput
            isMandatory
            type="text"
            label="Verification Code"
            error={errors.verificationCode?.message}
            {...register('verificationCode')}
          />
        </div>

        <div className="flex justify-end">
          <CaptchaImage endpoint="/getCaptcha" />
        </div>

        <div className="flex gap-4 pt-4 justify-end">
          <button
            type="submit"
            disabled={submitting}
            className={`bg-primary cursor-pointer text-white px-8 py-2 rounded-full font-semibold text-sm hover:bg-opacity-90 disabled:opacity-50 disabled:cursor-not-allowed`}
          >
            {submitting ? 'Loading...' : 'REGISTER'}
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

export default AccountantRegisterPage;
