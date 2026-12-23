const PrivacyPolicyPage: React.FC = () => {
  return (
    <div className="min-h-screen flex flex-col items-center bg-white px-4 py-16 md:py-20">
      <div className="w-full max-w-3xl">
        <h1 className="text-3xl md:text-5xl font-bold mb-2 text-black">
          Privacy Policy
        </h1>
        <p className="text-lg text-gray-700 mb-10">
          Last updated: 28 July 2026
        </p>

        <div className="space-y-8 text-gray-700 leading-relaxed">
          <section>
            <p>
              This Privacy Policy explains how Fuel Rebate Solution
              ("we", "us", "our") collects, uses, stores and protects
              information when you use our fuel management application and
              related services (the "App"). By creating an account or using
              the App, you agree to the practices described below.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-black mb-2">
              1. Information We Collect
            </h2>
            <p className="mb-2">We collect the following categories of information:</p>
            <ul className="list-disc pl-6 space-y-1">
              <li>
                <span className="font-medium text-black">Account &amp; profile data</span> —
                name, email address, role, and login credentials.
              </li>
              <li>
                <span className="font-medium text-black">Company &amp; fleet data</span> —
                company details, vehicles, drivers, and users associated with
                your organisation.
              </li>
              <li>
                <span className="font-medium text-black">Transaction data</span> —
                fuel transactions, fuel stock levels, product types, and
                related work descriptions recorded through the App.
              </li>
              <li>
                <span className="font-medium text-black">Billing data</span> —
                subscription status and payment references processed via our
                payment provider. We do not store full card details.
              </li>
              <li>
                <span className="font-medium text-black">Usage data</span> —
                basic technical information such as login timestamps and
                device/browser information, used for security and support.
              </li>
            </ul>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-black mb-2">
              2. How We Use Your Information
            </h2>
            <ul className="list-disc pl-6 space-y-1">
              <li>To provide, operate, and maintain the App</li>
              <li>To manage your account, company, and subscription</li>
              <li>To process and reconcile fuel transactions and reports</li>
              <li>To communicate with you about your account or support requests</li>
              <li>To detect, prevent, and address technical or security issues</li>
              <li>To comply with legal, tax, and regulatory obligations</li>
            </ul>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-black mb-2">
              3. Data Storage &amp; Security
            </h2>
            <p>
              Your data is stored using Google Firebase / Google Cloud
              infrastructure, which applies industry-standard security
              measures including encryption in transit and access controls.
              Access to your data within our organisation is restricted to
              personnel who need it to operate and support the App.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-black mb-2">
              4. Sharing of Information
            </h2>
            <p className="mb-2">
              We do not sell your personal information. We may share data
              with:
            </p>
            <ul className="list-disc pl-6 space-y-1">
              <li>Service providers who host or process data on our behalf (e.g. Firebase/Google Cloud, payment processors)</li>
              <li>Your own accountant or administrator users, where you grant them access within the App</li>
              <li>Authorities, where required by law, regulation, or legal process</li>
            </ul>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-black mb-2">
              5. Data Retention
            </h2>
            <p>
              We retain account and app-related data for as long as your
              account is active. Financial or tax records and audit logs may
              be retained beyond account deletion where required by law.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-black mb-2">
              6. Your Rights
            </h2>
            <p>
              You may request access to, correction of, or deletion of your
              personal information at any time. For deletion requests, see
              our{' '}
              <a href="/delete-account" className="text-primary font-medium hover:opacity-80">
                Delete Your Account
              </a>{' '}
              page. For all other requests, contact us using the details
              below.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-black mb-2">
              7. Children's Privacy
            </h2>
            <p>
              The App is intended for business use by adults and is not
              directed at children. We do not knowingly collect information
              from children.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-black mb-2">
              8. Changes to This Policy
            </h2>
            <p>
              We may update this Privacy Policy from time to time. Material
              changes will be reflected by an updated "Last updated" date
              above.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-black mb-2">
              9. Contact Us
            </h2>
            <p>
              If you have questions about this Privacy Policy or how your
              data is handled, contact us at{' '}
              <a
                href="mailto:Info@fuelrebatesolution.co.za"
                className="text-primary font-medium hover:opacity-80"
              >
                Info@fuelrebatesolution.co.za
              </a>
              .
            </p>
          </section>
        </div>
      </div>
    </div>
  );
};

export default PrivacyPolicyPage;