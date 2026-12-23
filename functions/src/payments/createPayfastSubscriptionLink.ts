import { onRequest } from "firebase-functions/v2/https";
import { defineSecret } from "firebase-functions/params";
import cors from "cors";
import { db } from '../firebase';
import crypto from "crypto";

// Secrets
const PF_MERCHANT_ID = defineSecret("PAYFAST_MERCHANT_ID");
const PF_MERCHANT_KEY = defineSecret("PAYFAST_MERCHANT_KEY");
const PF_PASSPHRASE = defineSecret("PAYFAST_PASSPHRASE");

const corsHandler = cors({ origin: true });

const PAYFAST_FIELD_ORDER = [
  "merchant_id",
  "merchant_key",
  "return_url",
  "cancel_url",
  "notify_url",
  "name_first",
  "name_last",
  "email_address",
  "cell_number",
  "m_payment_id",
  "amount",
  "item_name",
  "item_description",
  "custom_int1",
  "custom_int2",
  "custom_int3",
  "custom_int4",
  "custom_int5",
  "custom_str1",
  "custom_str2",
  "custom_str3",
  "custom_str4",
  "custom_str5",
  "email_confirmation",
  "confirmation_address",
  "payment_method",
  "subscription_type",
  "billing_date",
  "recurring_amount",
  "frequency",
  "cycles",
];

const pfEncode = (val: string) =>
  encodeURIComponent(val)
    .replace(/[!'()*~]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)
    .replace(/%20/g, "+");

const buildParamString = (params: Record<string, string>, fieldOrder?: string[]) => {
  const dataCopy: Record<string, string> = { ...params };
  delete dataCopy.signature;

  const allKeys = Object.keys(dataCopy);

  const orderedKeys = fieldOrder
    ? fieldOrder.filter((k) => allKeys.includes(k))
    : [];

  const remainingKeys = allKeys
    .filter((k) => !orderedKeys.includes(k))
    .sort();

  const keys = (fieldOrder ? [...orderedKeys, ...remainingKeys] : allKeys.sort()).filter((k) => {
    const value = String(dataCopy[k] ?? "").trim();
    return value.length > 0;
  });

  return keys
    .map((k) => {
      const value = String(dataCopy[k] ?? "").trim();
      return `${k}=${pfEncode(value)}`;
    })
    .join("&");
};

const buildSignature = (
  params: Record<string, string>,
  passphrase?: string,
  fieldOrder?: string[]
) => {
  let paramString = buildParamString(params, fieldOrder);
  if (passphrase && passphrase.trim().length > 0) {
    paramString += `&passphrase=${pfEncode(passphrase.trim())}`;
  }
  return crypto.createHash("md5").update(paramString).digest("hex");
};

export const createPayfastSubscriptionLink = onRequest(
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

        // Input from request
        const user_id = req.body?.user_id || req.query.user_id;
        //const company_id = req.body?.user_id || req.query.user_id;
        const plan = req.body?.plan || req.query.plan;
        const sandboxRaw = String(req.body?.sandbox ?? req.query.sandbox ?? "").toLowerCase();
        const isSandbox = sandboxRaw === "1" || sandboxRaw === "true" || sandboxRaw === "yes";

        if (!user_id || !plan) {
          return res.status(400).json({ error: "Missing user_id or plan." });
        }

        const allowedPlans = ["monthly", "annual"] as const;
        type PlanType = (typeof allowedPlans)[number];

        if (!allowedPlans.includes(plan as PlanType)) {
          return res.status(400).json({ error: "Invalid plan selected." });
        }
    const companiesSnapshot = await db
    .collection('users')
    .doc(user_id)
    .collection('companies')
    .where('role', '==', 'owner')
    .get();
        const subscriptionSettings: Record<
          PlanType,
          { amount: string; frequency: string }
        > = {
          monthly: { amount: "500.00", frequency: "3" },
          annual: { amount: "5500.00", frequency: "6" },
        };

        const { amount, frequency } = subscriptionSettings[plan as PlanType];

        const return_url = "https://portal.fuelrebatesolution.co.za/login";
        const cancel_url = "https://portal.fuelrebatesolution.co.za/login";
        const notify_url =
          "https://europe-west1-ftsm-web-platform.cloudfunctions.net/payfastITN";

        const params: Record<string, string> = {
          merchant_id,
          merchant_key,
          amount,
          item_name:
            plan === "monthly"
              ? "Monthly Subscription"
              : "Annual Subscription",
          subscription_type: "1",
          frequency,
          cycles: "0",
          custom_str1: user_id,
          custom_str2: companiesSnapshot.docs[0].data().companyId,//companyId
          return_url,
          cancel_url,
          notify_url,
        };

        if (isSandbox) {
          params.test = "1";
        }

        const signatureNoPassphrase = buildSignature(params, undefined, PAYFAST_FIELD_ORDER);
        const signatureWithPassphrase = buildSignature(params, passphrase, PAYFAST_FIELD_ORDER);
        const signature = signatureWithPassphrase;

        try {
          const paramsForLog: Record<string, string> = { ...params, merchant_key: "REDACTED" };
          console.log(
            "PayFast paramString (no passphrase):",
            buildParamString(paramsForLog, PAYFAST_FIELD_ORDER)
          );
          console.log("PayFast passphrase used:", passphrase.length > 0);
          console.log("PayFast signature (no passphrase):", signatureNoPassphrase);
          console.log("PayFast signature (with passphrase):", signatureWithPassphrase);
        } catch (logErr) {
          console.warn("PayFast signature debug log failed:", logErr);
        }

        const query = `${buildParamString(params, PAYFAST_FIELD_ORDER)}&signature=${pfEncode(
          signature
        )}`;

        const baseUrl = isSandbox
          ? "https://sandbox.payfast.co.za/eng/process"
          : "https://www.payfast.co.za/eng/process";
        const url = `${baseUrl}?${query}`;
        return res.status(200).json({ url });
      } catch (error) {
        console.error("PayFast Subscription Error:", error);
        return res.status(500).json({ error: "Internal Server Error" });
      }
    });
  }
);
