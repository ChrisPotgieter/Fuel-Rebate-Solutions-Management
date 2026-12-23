const DeleteAccountPage: React.FC = () => {
  return (
    <div className="min-h-screen flex flex-col items-center bg-white px-4 py-16 md:py-20">
      <div className="w-full max-w-2xl">
        <h1 className="text-3xl md:text-5xl font-bold mb-2 text-black">
          Delete Your Account
        </h1>
        <p className="text-lg text-gray-700 mb-10">
          How to request deletion of your Fuel Rebate Solution account
        </p>

        <div className="space-y-6 text-gray-700 leading-relaxed">
          <p>
            To request deletion of your Fuel Rebate Solution account and
            associated data, please email{' '}
            <a
              href="mailto:Info@fuelrebatesolution.co.za"
              className="text-primary font-medium hover:opacity-80"
            >
              Info@fuelrebatesolution.co.za
            </a>{' '}
            using the email address associated with your account.
          </p>

          <p>We will process your request within 30 days.</p>

          <div>
            <h2 className="text-xl font-semibold text-black mb-2">
              The following data will be deleted
            </h2>
            <ul className="list-disc pl-6 space-y-1">
              <li>Your account information</li>
              <li>Your profile data</li>
              <li>App-related data associated with your account</li>
            </ul>
          </div>

          <div>
            <h2 className="text-xl font-semibold text-black mb-2">
              The following data may be retained where required by law
            </h2>
            <ul className="list-disc pl-6 space-y-1">
              <li>Financial or tax records</li>
              <li>Audit logs</li>
            </ul>
          </div>

          <div className="pt-6">
            <a
              href="mailto:Info@fuelrebatesolution.co.za?subject=Account%20Deletion%20Request"
              className="inline-block cursor-pointer bg-primary text-white py-2.5 px-8 rounded-full text-sm font-medium transition hover:bg-black"
            >
              REQUEST ACCOUNT DELETION
            </a>
          </div>
        </div>
      </div>
    </div>
  );
};

export default DeleteAccountPage;