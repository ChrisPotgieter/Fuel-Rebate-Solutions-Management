import { useEffect, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { useNavigate, useSearchParams } from 'react-router-dom';
import axios from 'axios';

import FormSelectField from '@/components/ui/forms/FormSelect';
import FormInput from '@/components/ui/forms/FormInput';
import PayImage from '/Manual-Reporting.jpg';
import { toast } from 'sonner';

// ------------------ ZOD SCHEMA ------------------
const schema = z.object({
  companyName: z.string().min(1, 'Company Name is required'),
  email: z.string().email('Invalid email address'),
  subscription: z.enum(['Yearly', 'Monthly'], {
    required_error: 'Subscription type is required',
  }),
});

type FormData = z.infer<typeof schema>;

// ------------------ COMPONENT ------------------
const PaymentPage = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const paymentRef = searchParams.get('ref');
  const uidFromQuery = searchParams.get('uid');
  const emailFromQuery = searchParams.get('email');
  const companyNameFromQuery = searchParams.get('companyName');
  const [loading, setLoading] = useState(true);
  const [validLink, setValidLink] = useState(false);
  const [userId, setUserId] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const isPaymentInvalid = searchParams.get('invalid') === 'true';
  const {
    register,
    control,
    handleSubmit,
    setValue,
    formState: { errors },
  } = useForm<FormData>({
    resolver: zodResolver(schema),
  });

  // ------------------ Validate PAYMENT LINK ------------------
  useEffect(() => {
    const validateLink = async () => {
      if (!paymentRef) {
        if (uidFromQuery && emailFromQuery && companyNameFromQuery) {
          try {
            const createRes = await axios.post(
              'https://europe-west1-ftsm-web-platform.cloudfunctions.net/createPaymentLink',
              {
                userId: uidFromQuery,
                email: emailFromQuery,
                companyName: companyNameFromQuery,
              },
              { withCredentials: true },
            );

            const newRef = createRes.data?.paymentRef;
            if (!newRef) throw new Error('paymentRef not returned');

            const invalidParam = isPaymentInvalid ? '&invalid=true' : '';
            navigate(
              `/payment?ref=${encodeURIComponent(newRef)}${invalidParam}`,
            );
            return;
          } catch (err) {
            console.error('Failed to create payment link:', err);
            toast.error('Unable to create payment link.');
            navigate('/login');
            return;
          }
        }

        toast.error('Invalid or missing payment link.');
        navigate('/login');
        return;
      }

      try {
        const res = await axios.get(
          `https://europe-west1-ftsm-web-platform.cloudfunctions.net/createPaymentLink/validate?ref=${paymentRef}`,
          { withCredentials: true },
        ); //oojmlclkmi7mt96f `https://createpaymentlink-ew.a.run.app/validate?ref=${paymentRef}`,

        if (!res.data.valid) {
          toast.error('This payment link has expired or is invalid.');
          navigate('/login');
          return;
        }

        // Pre-fill form with data from Firestore
        setValue('email', res.data.email || '');
        setValue('companyName', res.data.companyName || '');
        setValidLink(true);
        console.log(res);
        setUserId(res.data.userId || '');
      } catch (error) {
        toast.error('Unable to validate payment link.');
        navigate('/login');
      } finally {
        setLoading(false);
      }
    };

    validateLink();
  }, [
    paymentRef,
    uidFromQuery,
    emailFromQuery,
    companyNameFromQuery,
    isPaymentInvalid,
    navigate,
    setValue,
  ]);

  // ------------------ Submit Handler ------------------
  const onSubmit = async (data: FormData) => {
    if (submitting) return;
    if (!data.subscription) {
      toast.error('Please select a subscription plan.');
      return;
    }

    if (!userId) {
      toast.error('User ID missing, cannot create subscription.');
      return;
    }

    const plan =
      data.subscription.toLowerCase() === 'yearly' ? 'annual' : 'monthly';

    console.log(plan);
    console.log(userId);
    try {
      setSubmitting(true);

      const res = await axios.post(
        'https://europe-west1-ftsm-web-platform.cloudfunctions.net/createPayfastSubscriptionLink',
        { user_id: userId, plan },
      );

      const url = res.data.url;
      if (!url) throw new Error('Payment link not returned.');

      window.location.assign(url);
    } catch (err: any) {
      console.error(err);
      toast.error(
        err.response?.data?.error || 'Failed to create subscription link.',
      );
      navigate('/login');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading)
    return (
      <div className="w-full h-screen flex justify-center items-center text-xl">
        Validating payment link...
      </div>
    );

  if (!validLink) return null;

  // ------------------ UI ------------------
  return (
    <div className="min-h-screen w-full bg-[#f7f9fb] flex justify-center p-6">
      <div className="w-full max-w-5xl grid grid-cols-1 md:grid-cols-2 gap-10">
        {/* ---------------- LEFT CARD ---------------- */}
        <div className="bg-white shadow-xl rounded-3xl p-10 flex flex-col justify-center text-center">
          <div className="flex justify-center mb  -6">
            <img
              src={PayImage}
              alt="Illustration"
              className="w-64 object-contain"
            />
          </div>

          <h1 className="text-4xl font-bold text-gray-900">Subscribe</h1>
          <p className="text-gray-600 mt-3 text-lg">
            {isPaymentInvalid
              ? 'Please complete your payment to activate your account'
              : 'Complete your subscription to activate your account'}
          </p>
        </div>

        {/* ---------------- RIGHT CARD (FORM) ---------------- */}
        <form
          onSubmit={handleSubmit(onSubmit)}
          className="bg-white shadow-xl rounded-3xl p-10 space-y-6"
        >
          <h2 className="text-2xl font-bold text-gray-900">Details</h2>

          <p className="text-gray-700">
            R500 Monthly or R5500 yearly Subscriptions
          </p>

          <ul className="list-disc ml-6 text-gray-700 space-y-1">
            <li>Combine all the different Purchase and Dispense reports.</li>
            <li>Prepare various individual Reports.</li>
            <li>Prepare the final SARS Rebate Reports.</li>
          </ul>
          <br></br>
          {/* COMPANY NAME */}
          <FormInput
            isMandatory
            label="Company Name"
            type="text"
            disabled
            error={errors.companyName?.message}
            {...register('companyName')}
          />

          {/* EMAIL */}
          <FormInput
            isMandatory
            label="Email"
            type="email"
            disabled
            error={errors.email?.message}
            {...register('email')}
          />

          {/* SUBSCRIPTION SELECT */}
          <Controller
            name="subscription"
            control={control}
            render={({ field }) => (
              <FormSelectField
                isMandatory
                label="Subscription Plan"
                name="subscription"
                options={['Yearly', 'Monthly']}
                value={field.value}
                onChange={field.onChange}
                error={errors.subscription?.message}
              />
            )}
          />

          {/* BUTTONS */}
          <div className="pt-4 flex justify-end gap-4">
            <button
              type="button"
              onClick={() => navigate('/login')}
              className="px-8 py-2 bg-black text-white rounded-full font-semibold"
            >
              Cancel
            </button>

            <button
              type="submit"
              disabled={submitting}
              className="px-8 py-2 bg-primary text-white rounded-full font-semibold hover:bg-opacity-90"
            >
              {submitting ? 'Please wait...' : 'Subscribe Now'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default PaymentPage;
