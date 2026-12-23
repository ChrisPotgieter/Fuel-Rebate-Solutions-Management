import { onRequest } from "firebase-functions/v2/https";
import { defineSecret } from "firebase-functions/params";
import cors from "cors";
import crypto from "crypto";

// PayFast secrets
const PF_MERCHANT_ID = defineSecret("PAYFAST_MERCHANT_ID");
const PF_MERCHANT_KEY = defineSecret("PAYFAST_MERCHANT_KEY");
const PF_PASSPHRASE = defineSecret("PAYFAST_PASSPHRASE");

const corsHandler = cors({ origin: true });

const pfEncode = (val: string) => encodeURIComponent(val).replace(/%20/g, "+");

const buildParamString = (params: Record<string, string>) => {
  const keys = Object.keys(params)
    .filter((k) => params[k] !== undefined && params[k] !== null && String(params[k]).length > 0)
    .sort();

  return keys.map((k) => `${pfEncode(k)}=${pfEncode(String(params[k]))}`).join("&");
};

const buildSignature = (params: Record<string, string>, passphrase?: string) => {
  let paramString = buildParamString(params);
  if (passphrase && passphrase.trim().length > 0) {
    paramString += `&passphrase=${pfEncode(passphrase.trim())}`;
  }
  return crypto.createHash("md5").update(paramString).digest("hex");
};

export const testPayfastLink = onRequest(
  {
    region: "europe-west1",
    invoker: "public",
    secrets: [PF_MERCHANT_ID, PF_MERCHANT_KEY, PF_PASSPHRASE],
  },
  async (req, res) => {
    corsHandler(req, res, async () => {
      try {
        const merchant_id = (await PF_MERCHANT_ID.value()).trim();
        const merchant_key = (await PF_MERCHANT_KEY.value()).trim();
        const passphrase = (await PF_PASSPHRASE.value()).trim();

        console.log("Merchant ID:", merchant_id);
        console.log("Merchant Key:", merchant_key);

        // Payment details
        const amount = (req.body?.amount || req.query.amount || "10.00").toString();
        const item_name = req.body?.item_name || req.query.item_name || "Premium Membership";
        const user_id = req.body?.user_id || req.query.user_id || "demo-user";

        const return_url = "https://portal.fuelrebatesolution.co.za/login";
        const cancel_url = "https://portal.fuelrebatesolution.co.za/login";
        const notify_url = "https://europe-west1-ftsm-web-platform.cloudfunctions.net/payfastITN";

        const params: Record<string, string> = {
          merchant_id,
          merchant_key,
          amount,
          item_name,
          custom_str1: user_id,
          return_url,
          cancel_url,
          notify_url,
          test: "1", // Sandbox
        };

        const signature = buildSignature(params, passphrase);
        const query = `${buildParamString(params)}&signature=${pfEncode(signature)}`;

        const paymentUrl = `https://sandbox.payfast.co.za/eng/process?${query}`;
        console.log("Final PayFast URL:", paymentUrl);

        res.status(200).json({ url: paymentUrl });
      } catch (error) {
        console.error("PayFast Function Error:", error);
        res.status(500).json({ error: "Internal Server Error" });
      }
    });
  }
);
