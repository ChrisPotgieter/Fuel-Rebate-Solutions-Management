import { Resend } from "resend";
import { defineSecret } from "firebase-functions/params";
import { onRequest } from "firebase-functions/https";
import cors from "cors";

export type EmailTemplate = "registration" | "thankyou" | "reset" | "accountantInvite" | "accountantAccepted" | "accountantAcceptedClient"| "accountantDeclinedClient"
| "confirmPayment" | "paymentFailed" | "accountantLeftClient" | "clientRemovedAccountant"
;

interface SendTemplateEmailOptions {
  template: EmailTemplate;
  to: string;
  subject?: string;
  variables: Record<string, string>;
  RESEND_KEY: string; // <--- string key passed as parameter
}

const templates: Record<
  EmailTemplate,
  (vars: Record<string, string>) => { subject: string; html: string }
> = {
  registration: (vars) => ({
    subject: vars.subject || "Welcome to Fuel Rebate Solution Management Accounting Systems",
    html: `
      <div style="font-family: sans-serif; color: #333;">
        
        <h2>Dear ${vars.contactName},</h2>
        <p>Thank you for joining <strong>Fuel Rebate Solution Management Accounting Systems</strong> to manage your Fuel usage.</p>
        <p>To enter your Profile and complete all required details to capture your transactions, please click the link below:</p>
        <p><a href="portal.fuelrebatesolution.co.za/login">Fuel Rebate Solution Management Portal</a></p>

        <p>
          <strong>Your Account Login:</strong><br/>
          Email: ${vars.email}
        </p>

        <p>Next Steps:</p>
        <ol>
          <li>Enter your Company sections required to report on each one separately.</li>
          <li>Add all Storage and Transfer Units and opening balances.</li>
          <li>Add all your vehicles.</li>
          <li>Add all drivers per vehicle per transaction.</li>
          <li>Add all reasons for using fuel.</li>
        </ol>

        <p>After completing these steps, you are ready to start uploading transactions.</p>

        <p>For queries, contact us at <a href="mailto: info@fuelrebatesolution.co.za"> info@fuelrebatesolution.co.za</a></p>

        <p>Fuel Rebate Solution Management Support Team</p>
        <img src="portal.fuelrebatesolution.co.za/Logo.png" alt="Fuel Rebate Solution Management Logo" width="150" />
      </div>
    `,
  }),

  thankyou: (vars) => ({
    subject: vars.subject || "Thank You for Registering with Fuel Rebate Solution Management",
    html: `
      <div style="font-family: sans-serif; color: #333;">
        
        <h2>Thank You ${vars.contactName}!</h2>

        <p>Thank you for registering on <strong>Fuel Rebate Solution Management's Accounting Software</strong>.</p>
        <p>You will receive an email with the next steps to be taken.</p>
        <p>After login, please complete all required steps before uploading transactions.</p>

        <p>
          For assistance, contact us at:
          <a href="mailto:support@fuelrebatesolution.co.za">support@fuelrebatesolution.co.za</a> 
          or +27 76 765 5434
        </p>
        <img src="portal.fuelrebatesolution.co.za/Logo.png" alt="Fuel Rebate Solution Management Logo" width="150" />
      </div>
    `,
  }),

  reset: (vars) => ({
    subject: vars.subject || "Reset Your Fuel Rebate Solution Management Password",
    html: `
      <div style="font-family: sans-serif; color: #333;">
    
        <h2>Password Reset Request</h2>
        <p>Hello ${vars.contactName},</p>

        <p>Click the link below to reset your password:</p>
        <p><a href="${vars.resetLink}">Reset Password</a></p>

        <p>If you did not request this, please ignore this email.</p>

        <p>Fuel Rebate Solution Management Support Team</p> 
        <img src="portal.fuelrebatesolution.co.za/Logo.png" alt="Fuel Rebate Solution Management Logo" width="150" />
      </div>
    `,
  }),

accountantInvite: (vars) => ({
  subject: vars.subject || "Accountant Invitation Email",
  html: `
    <div style="font-family: Arial, sans-serif; background:#f5f5f5; padding: 40px; color:#333;">
      <div style="max-width:650px; margin:0 auto; background:white; padding:40px; border-radius:8px;">

        <h2 style="margin-top:0;">Accountant Invitation Email</h2>

        <p>Dear <strong>${vars.contactName}</strong>,</p>

        <p>
          You have been invited by <strong>${vars.clientName}</strong> to join our 
          <strong>Fuel Management System</strong> to draw SARS reports.
        </p>

        <p>
          To enable you to do so, we require you to <strong>ACCEPT</strong> the invitation and 
          complete the full registration to gain access to the reports.
        </p>

        <div style="margin: 40px 0; text-align:center;">
          <a href="${vars.acceptLink}" 
             style="
               background:#009fe3; 
               padding:12px 32px; 
               color:white; 
               text-decoration:none; 
               border-radius:4px;
               margin-right:20px;
               font-weight:bold;
               display:inline-block;
             ">
            ACCEPT
          </a>

          <a href="${vars.declineLink}" 
             style="
               background:#e60000; 
               padding:12px 32px; 
               color:white; 
               text-decoration:none; 
               border-radius:4px;
               font-weight:bold;
               display:inline-block;
             ">
            DECLINE
          </a>
        </div>

        <p>
          If you have any queries, please contact us at 
          <a href="mailto: info@fuelrebatesolution.co.za"> info@fuelrebatesolution.co.za</a>.
        </p>

        <p>Fuel Rebate Solution Management Support Team</p>

        <img 
          src="portal.fuelrebatesolution.co.za/Logo.png"
          alt="Fuel Rebate Solution Management Logo" 
          width="140" 
          style="margin-top:20px;"
        />

      </div>
    </div>
  `,
}),

accountantAccepted: (vars) => ({
  subject: vars.subject || "Accountant Registration Email",
  html: `
    <div style="font-family: Arial, sans-serif; background:#f5f5f5; padding:40px; color:#333;">
      <div style="max-width:650px; margin:0 auto; background:white; padding:40px; border-radius:8px;">

        <h2 style="margin-top:0;">Accountant Registration Email</h2>

        <p>Dear <strong>${vars.accountantName}</strong>,</p>

        <p>
          Thank you for joining <strong>Fuel Rebate Solution Management Accounting Systems</strong> to draw reports for SARS 
          on behalf of <strong>${vars.clientName}</strong>.
        </p>

        <p>
          Let us know if you experience any problems so we can continue improving our services.
        </p>

        <p>
          If you have any queries, please contact us at 
          <a href="mailto: info@fuelrebatesolution.co.za"> info@fuelrebatesolution.co.za</a>.
        </p>

        <p>Fuel Rebate Solution Management Support Team</p>

        <img 
          src="portal.fuelrebatesolution.co.za/Logo.png"
          alt="Fuel Rebate Solution Management Logo"
          width="140"
          style="margin-top:20px;"
        />

      </div>
    </div>
  `,
}),

accountantAcceptedClient: (vars) => ({
  subject: vars.subject || "Acceptance Email to Client",
  html: `
    <div style="font-family: Arial, sans-serif; background:#f5f5f5; padding:40px; color:#333;">
      <div style="max-width:650px; margin:0 auto; background:white; padding:40px; border-radius:8px;">

        <h2 style="margin-top:0;">Acceptance Email to Client</h2>

        <p>Dear <strong>${vars.clientName || "Customer"}</strong>,</p>

        <p>
          Accountant <strong>${vars.accountantName || "your accountant"}</strong> has accepted your invitation 
          to have access to your Fuel Management Reports.
        </p>

        <p>
          If you have any queries, please contact us at 
          <a href="mailto: info@fuelrebatesolution.co.za"> info@fuelrebatesolution.co.za</a>.
        </p>

        <p>Fuel Rebate Solution Management Support Team</p>

        <img 
          src="portal.fuelrebatesolution.co.za/Logo.png"
          alt="Fuel Rebate Solution Management Logo"
          width="140"
          style="margin-top:20px;"
        />

      </div>
    </div>
  `,
}),
accountantDeclinedClient: (vars) => ({
  subject: vars.subject || "Decline Email to Client",
  html: `
    <div style="font-family: Arial, sans-serif; background:#f5f5f5; padding:40px; color:#333;">
      <div style="max-width:650px; margin:0 auto; background:white; padding:40px; border-radius:8px;">

        <h2 style="margin-top:0;">Decline Email to Client</h2>

        <p>Dear <strong>${vars.clientName}</strong>,</p>

        <p>
          Accountant <strong>${vars.accountantName}</strong> has declined your invitation 
          to have access to your Fuel Management Reports.
        </p>

        <p>
          If you have any queries, please contact us at 
          <a href="mailto: info@fuelrebatesolution.co.za"> info@fuelrebatesolution.co.za</a>.
        </p>

        <p>Fuel Rebate Solution Management Support Team</p>

        <img 
          src="portal.fuelrebatesolution.co.za/Logo.png"
          alt="Fuel Rebate Solution Management Logo"
          width="140"
          style="margin-top:20px;"
        />

      </div>
    </div>
  `,
}),
confirmPayment: (vars) => ({
  subject: vars.subject || "Payment Confirmation",
  html: `
    <div style="font-family: Arial, sans-serif; background:#f5f5f5; padding:40px; color:#333;">
      <div style="max-width:650px; margin:0 auto; background:white; padding:40px; border-radius:8px;">

        <h2 style="margin-top:0;">Payment Confirmation</h2>

        <p>Dear <strong>${vars.clientName}</strong>,</p>

        <p>
          We are pleased to confirm that your payment of 
          <strong>${vars.amount}</strong> for <strong>${vars.paymentFor}</strong> 
          has been successfully received.
        </p>

        <p>
          Thank you for your prompt payment. If you need an invoice or have any 
          questions, feel free to contact us at  
          <a href="mailto: info@fuelrebatesolution.co.za"> info@fuelrebatesolution.co.za</a>.
        </p>

        <p>Fuel Rebate Solution Management Support Team</p>

        <img 
          src="portal.fuelrebatesolution.co.za/Logo.png"
          alt="Fuel Rebate Solution Management Logo"
          width="140"
          style="margin-top:20px;"
        />
      </div>
    </div>
  `,
}),
paymentFailed: (vars) => ({
  subject: vars.subject || "Payment Failed",
  html: `
    <div style="font-family: Arial, sans-serif; background:#f5f5f5; padding:40px; color:#333;">
      <div style="max-width:650px; margin:0 auto; background:white; padding:40px; border-radius:8px;">

        <h2 style="margin-top:0;">Payment Failed</h2>

        <p>Dear <strong>${vars.clientName}</strong>,</p>

        <p>
          Unfortunately, your recent payment attempt of 
          <strong>${vars.amount}</strong> for <strong>${vars.paymentFor}</strong> 
          was not successful.
        </p>

        <p>
          This may be due to insufficient funds, incorrect card details, or a 
          declined transaction by your bank.
        </p>

        <p>
          Please try processing the payment again. If the issue persists, you may 
          contact our support team at  
          <a href="mailto: info@fuelrebatesolution.co.za"> info@fuelrebatesolution.co.za</a>.
        </p>

        <p>Fuel Rebate Solution Management Support Team</p>

        <img 
          src="portal.fuelrebatesolution.co.za/Logo.png"
          alt="Fuel Rebate Solution Management Logo"
          width="140"
          style="margin-top:20px;"
        />
      </div>
    </div>
  `,
}),
accountantLeftClient: (vars) => ({
  subject: vars.subject || "Your Accountant Has Left Your Company",
  html: `
    <div style="font-family: Arial, sans-serif; background:#f5f5f5; padding:40px; color:#333;">
      <div style="max-width:650px; margin:0 auto; background:white; padding:40px; border-radius:8px;">

        <h2 style="margin-top:0;">Accountant Removed</h2>

        <p>Dear <strong>${vars.clientName}</strong>,</p>

        <p>
          We would like to inform you that your accountant, 
          <strong>${vars.accountantName}</strong>, has chosen to 
          <strong>leave and unlink themselves</strong> from your company 
          <strong>${vars.companyName}</strong> on the Fuel Rebate Solution Management Platform.
        </p>

        <p>
          This action was initiated by the accountant on their side, and they no longer 
          have access to your company profile, financial data, or any stored documents.
        </p>

        <p>
          If you need to assign a new accountant, you may do so from your 
          company settings. If you did not expect this change or require assistance, 
          please contact our support team at  
          <a href="mailto:support@ftsmanagement.co.za">support@ftsmanagement.co.za</a>.
        </p>

        <p>Fuel Rebate Solution Management Support Team</p>

        <img 
          src="portal.fuelrebatesolution.co.za/Logo.png"
          alt="Fuel Rebate Solution Management Logo"
          width="140"
          style="margin-top:20px;"
        />
      </div>
    </div>
  `,
}),
clientRemovedAccountant: (vars) => ({
  subject: vars.subject || "A Client Has Removed You",
  html: `
    <div style="font-family: Arial, sans-serif; background:#f5f5f5; padding:40px; color:#333;">
      <div style="max-width:650px; margin:0 auto; background:white; padding:40px; border-radius:8px;">

        <h2 style="margin-top:0;">You Have Been Removed as Accountant</h2>

        <p>Dear <strong>${vars.accountantName}</strong>,</p>

        <p>
          We would like to inform you that the client 
          <strong>${vars.clientName}</strong> has chosen to 
          <strong>remove your access</strong> from their company 
          <strong>${vars.companyName}</strong> on the Fuel Rebate Solution Management Platform.
        </p>

        <p>
          This action was initiated by the client, and you no longer have access 
          to their company profile, financial data, or any related documents.
        </p>

        <p>
          If you believe this was done in error or require clarification,
          please contact the client directly or reach out to our support team at  
          <a href="mailto:support@ftsmanagement.co.za">support@ftsmanagement.co.za</a>.
        </p>

        <p>Fuel Rebate Solution Management Support Team</p>

        <img 
          src="portal.fuelrebatesolution.co.za/Logo.png"
          alt="Fuel Rebate Solution Management Logo"
          width="140"
          style="margin-top:20px;"
        />
      </div>
    </div>
  `,
}),


};

export async function sendTemplateEmail({
  template,
  to,
  subject,
  variables,
  RESEND_KEY,
}: SendTemplateEmailOptions) {
  if (!templates[template]) throw new Error(`Template "${template}" not found`);

  // Use string API key
  const resend = new Resend(RESEND_KEY);

  const { html, subject: defaultSubject } = templates[template](variables);

  try {
    const result = await resend.emails.send({
      from: "Fuel Rebate Solution <app@fuelrebatesolution.co.za>",
      to: to,
      subject: subject || defaultSubject,
      html,
    });

    console.log(`Email sent using template "${template}"`);
    return result;

  } catch (error) {
    console.error(`Failed to send email to ${to}:`, error);
    throw error;
  }
}

// ---- HTTP ENDPOINT ----
export const RESEND_KEY = defineSecret("RESEND_KEY");

const corsHandler = cors({
  origin: ["https://ftsm-web-platform.web.app", "https://portal.fuelrebatesolution.co.za", "https://localhost:5173"],
  credentials: true,
});

export const sendTemplateEmailEndpoint = onRequest(
  {
    region: "europe-west1",
    invoker: "public",
    secrets: [RESEND_KEY],
  },
  async (req, res) => {
    corsHandler(req, res, async () => {
      try {
        const { template, to, subject, variables } = req.body;

        if (!template || !to || !variables) {
          return res.status(400).json({
            error: "Missing required fields: template, to, variables",
          });
        }

        // Build the options object with the API key
        const apiKey = await RESEND_KEY.value();
        const options: SendTemplateEmailOptions = {
          template,
          to,
          subject,
          variables,
          RESEND_KEY: apiKey,
        };

        await sendTemplateEmail(options);

        return res.status(200).json({ success: true });
      } catch (error: any) {
        console.error("Email error:", error);
        return res.status(500).json({ error: error.message || error });
      }
    });
  }
);