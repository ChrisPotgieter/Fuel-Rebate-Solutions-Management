import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import FormInput from '@/components/ui/forms/FormInput';
import CaptchaImage from '@/features/auth/CaptchaImage';
import { toast } from 'sonner';
import axios from 'axios';

const schema = z.object({
  email: z.string().email('Invalid email address'),
  verificationCode: z.string().min(1, 'Verification code is required'),
});

type FormData = z.infer<typeof schema>;

const RequestResetPasswordPage: React.FC = () => {
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
    reset,
  } = useForm<FormData>({
    resolver: zodResolver(schema),
  });

  const onSubmit = async ({ email, verificationCode }: FormData) => {
    try {
      await axios.post(
        '/requestPasswordReset',
        { email, verificationCode },
        { withCredentials: true },
      );

      toast.success('Password reset email sent!', {
        description: 'Check your inbox for the reset link.',
      });

      reset(); // clear the form
    } catch (error: any) {
      console.error(error);
      toast.error('Failed to send reset email', {
        description: error.message || 'Please try again.',
      });
    }
  };

  return (
    <div className="min-h-screen flex flex-col items-center justify-center md:justify-start md:pt-20 bg-white px-4 gap-4">
      <div className="w-full md:px-20">
        <h1 className="text-3xl md:text-5xl font-bold mb-2 text-black">
          Reset Password
        </h1>
        <p className="text-lg text-gray-700">
          Enter your email to receive a password reset link
        </p>
      </div>

      <div className="w-full max-w-full md:max-w-md lg:max-w-lg pt-10">
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <FormInput
            type="email"
            label="Email"
            error={errors.email?.message}
            {...register('email')}
          />

          <FormInput
            type="text"
            label="Verification Code"
            error={errors.verificationCode?.message}
            {...register('verificationCode')}
          />

          <div className="flex justify-end">
            <CaptchaImage endpoint="/getCaptcha" />
          </div>

          <div className="flex flex-col items-end gap-3">
            <button
              type="submit"
              disabled={isSubmitting}
              className="cursor-pointer bg-primary text-white py-2.5 px-16 rounded-full text-sm font-medium hover:bg-black transition disabled:opacity-70"
            >
              {isSubmitting ? 'SENDING...' : 'SEND RESET LINK'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default RequestResetPasswordPage;
