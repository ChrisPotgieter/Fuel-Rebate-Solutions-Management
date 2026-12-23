import { useEffect, useState } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { auth } from '@/config/firebase';
import { confirmPasswordReset } from 'firebase/auth';
import FormInput from '@/components/ui/forms/FormInput';
import { toast } from 'sonner';

const schema = z
  .object({
    password: z.string().min(6, 'Password must be at least 6 characters'),
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

type FormData = z.infer<typeof schema>;

const ResetPasswordPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const oobCode = searchParams.get('oobCode'); // Firebase token
  const [isValidLink, setIsValidLink] = useState<boolean | null>(null);
  const navigate = useNavigate();

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<FormData>({
    resolver: zodResolver(schema),
  });

  useEffect(() => {
    if (!oobCode) {
      setIsValidLink(false);
      return;
    }
    // Optionally, you could verify the code with Firebase here
    setIsValidLink(true);
  }, [oobCode]);

  const onSubmit = async (data: FormData) => {
    if (!oobCode) return toast.error('Invalid or expired reset link.');

    try {
      await confirmPasswordReset(auth, oobCode, data.password);
      toast.success('Password successfully reset! Please log in.');
      navigate('/login');
    } catch (error: any) {
      console.error(error);
      toast.error('Error resetting password', { description: error.message });
    }
  };

  if (isValidLink === null) {
    return (
      <div className="min-h-screen flex items-center justify-center text-gray-600">
        Checking link...
      </div>
    );
  }

  if (isValidLink === false) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center text-center">
        <h1 className="text-3xl font-bold mb-2 text-red-600">404</h1>
        <p className="text-gray-700">
          This password reset link is invalid or has expired.
        </p>
        <a href="/reset-password" className="text-primary mt-4">
          Request a new one
        </a>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-white px-4">
      <div className="w-full max-w-md">
        <h1 className="text-3xl font-bold mb-4 text-black text-center">
          Reset Your Password
        </h1>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <FormInput
            type="password"
            label="New Password"
            showToggle
            error={errors.password?.message}
            {...register('password')}
          />
          <FormInput
            type="password"
            label="Confirm Password"
            showToggle
            error={errors.confirmPassword?.message}
            {...register('confirmPassword')}
          />
          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full bg-primary text-white py-2.5 rounded-full text-sm font-medium hover:bg-black transition disabled:opacity-70"
          >
            {isSubmitting ? 'Resetting...' : 'Reset Password'}
          </button>
        </form>
      </div>
    </div>
  );
};

export default ResetPasswordPage;
