import { defineSecret } from "firebase-functions/params";
import { onRequest } from "firebase-functions/v2/https";
import { Resend } from "resend";

const RESEND_KEY = defineSecret("RESEND_KEY");

export const sendTestEmail = onRequest(
  {
    region: "europe-west1",
    invoker: "public",
    secrets: [RESEND_KEY],  
  },
  async (req, res) => {

    const resend = new Resend(RESEND_KEY.value());

    try {
      const result = await resend.emails.send({
        from: "app@fuelrebatesolution.co.za",
        to: "chrispotjnr@gmail.com",
        subject: "Test Email from Firebase + Resend",
        html: `<h3>If you're reading this, it works! 🎉</h3>`
      });

      res.status(200).json({ message: "Email sent!", result });

    } catch (err) {
      res.status(500).json({ error: err });
    }
  }
);
