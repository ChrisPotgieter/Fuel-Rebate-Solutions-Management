import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { signInWithEmailAndPassword } from 'firebase/auth';
import { auth, db } from '@/config/firebase';
import axios from 'axios';
import FormInput from '@/components/ui/forms/FormInput';
import CaptchaImage from '@/features/auth/CaptchaImage';
import { toast } from 'sonner';
import { getFirebaseLoginErrorMessage } from '@/lib/firebaseUtils';
import { useNavigate } from 'react-router-dom';
import { useAuthStore } from '@/stores/useAuthStore';
import { useEffect, useState } from 'react';
import { collection, getDocs, query, where } from 'firebase/firestore';

const schema = z.object({
  email: z.string().email('Invalid email address'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
  verificationCode: z.string().min(1, 'Verification code is required'),
});

type FormData = z.infer<typeof schema>;

interface LoginPayload {
  email: string;
  password: string;
  verificationCode: string;
}

const LoginPage: React.FC = () => {
  const navigate = useNavigate();
  const isLoggedIn = useAuthStore((state) => !!state.uid && !!state.role);
  const role = useAuthStore((state) => state.role);
  const [loading, setLoading] = useState(false);
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<FormData>({
    resolver: zodResolver(schema),
  });

  // Auto-redirect when user state is ready
  useEffect(() => {
    if (loading) return;

    if (isLoggedIn) {
      //   navigate('/dashboard');
      navigate(
        role === 'accountant' || role === 'admin'
          ? '/my-profile'
          : '/dashboard',
      );
    }
  }, [isLoggedIn, loading, navigate, role]);

  const loginWithCaptcha = async ({
    email,
    password,
    verificationCode,
  }: LoginPayload) => {
    try {
      // First, verify the CAPTCHA with your backend
      const captchaResponse = await axios.post(
        '/verifyCaptcha',
        { verificationCode },
        { withCredentials: true }, //  This is crucial so the cookie is sent!
      );

      if (captchaResponse.status !== 200) {
        toast.error('Invalid CAPTCHA', {
          duration: 5000,
          description: 'Please try again or refresh the code',
        });
      }

      // If CAPTCHA is valid, proceed to Firebase login
      const userCredential = await signInWithEmailAndPassword(
        auth,
        email,
        password,
      );
      useAuthStore.getState().fetchUserProfile(userCredential.user);
      console.log(userCredential);
      return userCredential;
    } catch (error: any) {
      const firebaseCode = error.code;
      const message = getFirebaseLoginErrorMessage(firebaseCode || '');
      toast.error('Login error', { description: message });
      throw new Error(message);
    }
  };

  const getPaymentLinkRef = async (uid: string) => {
    const paymentLinksRef = collection(db, 'paymentLinks');
    const q = query(paymentLinksRef, where('userId', '==', uid));
    const snapshot = await getDocs(q);

    if (snapshot.empty) return null;
    return snapshot.docs[0].id; // <-- REAL paymentRef
  };

  const createPaymentLink = async (
    userId: string,
    email: string,
    companyName: string,
  ) => {
    const res = await axios.post(
      'https://europe-west1-ftsm-web-platform.cloudfunctions.net/createPaymentLink',
      { userId, email, companyName },
      { withCredentials: true },
    );

    return res.data; // contains paymentRef
  };

  const onSubmit = async (data: FormData) => {
    setLoading(true);
    try {
      const userCredential = await loginWithCaptcha({
        email: data.email,
        password: data.password,
        verificationCode: data.verificationCode,
      });

      await useAuthStore.getState().fetchUserProfile(userCredential.user);

      const uid = userCredential.user.uid;

      let subscriptionActive = false;
      let subscriptionCheckFailed = false;
      try {
        const subscriptionRes = await axios.get(
          `https://europe-west1-ftsm-web-platform.cloudfunctions.net/checkSubscriptionStatus?userId=${uid}`,
        );
        subscriptionActive = !!subscriptionRes.data?.active;
      } catch (err) {
        subscriptionCheckFailed = true;
        console.error('Subscription status check failed:', err);
      }

      if (subscriptionCheckFailed || !subscriptionActive) {
        toast.error('Your subscription is not active.');

        let paymentRef: string | null = null;
        try {
          paymentRef = await getPaymentLinkRef(uid);
        } catch (err) {
          console.error('Failed to lookup existing payment link:', err);
        }

        const profile = useAuthStore.getState();
        const companyName = profile.companyName ?? 'Unknown Company';

        if (!paymentRef) {
          try {
            const newPayment = await createPaymentLink(
              uid,
              data.email,
              companyName,
            );
            paymentRef = newPayment.paymentRef;
          } catch (err) {
            console.error('Failed to create payment link:', err);
          }
        }

        await auth.signOut();
        useAuthStore.getState().logout();

        const params = new URLSearchParams();
        params.set('invalid', 'true');
        if (paymentRef) {
          params.set('ref', paymentRef);
        } else {
          params.set('uid', uid);
          params.set('email', data.email);
          params.set('companyName', companyName);
        }

        navigate(`/payment?${params.toString()}`);
        return;
      }

      // Subscription active → continue login
      const { role } = useAuthStore.getState();
      navigate(
        role === 'accountant' || role === 'admin'
          ? '/my-profile'
          : '/dashboard',
      );
    } catch (err) {
      console.error('Login failed:', err);
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col items-center justify-center md:justify-start md:pt-20 bg-white px-4 gap-4">
      <div className="w-full md:px-20">
        <h1 className="text-3xl md:text-5xl font-bold mb-2 text-black">
          Login
        </h1>
        <p className="text-lg text-gray-700">
          Login to proceed to your Dashboard
        </p>
      </div>
      <div className="w-full max-w-full md:max-w-md lg:max-w-lg pt-10">
        <form onSubmit={handleSubmit(onSubmit)} className="flex-1 space-y-4">
          <div>
            <FormInput
              type="email"
              label="Email"
              error={errors.email?.message}
              {...register('email')}
            />
          </div>

          <div>
            <FormInput
              type="password"
              label="Password"
              showToggle
              error={errors.password?.message}
              {...register('password')}
            />
          </div>

          <div>
            <FormInput
              type="text"
              label="Verification Code"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              error={errors.verificationCode?.message}
              {...register('verificationCode')}
            />
          </div>
          <div className="flex justify-end">
            <CaptchaImage endpoint="/getCaptcha" />
          </div>
          <div className="flex flex-col items-end gap-3">
            <button
              type="submit"
              disabled={loading}
              className={`cursor-pointer bg-primary text-white py-2.5 px-16 rounded-full text-sm font-medium transition
    ${loading ? 'opacity-60 cursor-not-allowed' : 'hover:bg-black'}`}
            >
              {loading ? 'Loading...' : 'LOGIN'}
            </button>
            <a
              href="/reset-password"
              className="text-primary text-sm hover:opacity-80"
            >
              Forgot Password?
            </a>
          </div>
        </form>
      </div>
    </div>
  );
};

export default LoginPage;
