import { onRequest } from "firebase-functions/v2/https";

import express, { Request, Response } from "express";
import cors from "cors";
import { FieldValue } from "firebase-admin/firestore";
import { db } from '../firebase'; 

const app = express();

const normalizeOrigin = (origin: string) => {
  let o = origin.toLowerCase().trim();
  o = o.replace(/:443$/, "");
  o = o.replace(/:80$/, "");
  o = o.replace(/\/$/, "");
  return o;
};

// Allowed origins
const allowedOrigins = [
  "https://ftsm-web-platform.web.app",
  "https://portal.fuelrebatesolution.co.za",
  "http://localhost:5173",
  "https://localhost:5173",
  "http://127.0.0.1:5173",
].map(normalizeOrigin);

const corsOptions = {
  origin: (origin: string | undefined, callback: (err: Error | null, allow?: boolean) => void) => {
    if (!origin) return callback(null, true);

    const normalized = normalizeOrigin(origin);
    if (!allowedOrigins.includes(normalized)) {
      console.warn("Blocked CORS request from:", origin, "normalized:", normalized);
      return callback(null, false);
    }

    return callback(null, true);
  },
  credentials: true,
};

app.use(
  cors(corsOptions)
);

app.options(/.*/, cors(corsOptions));

app.use(express.json());

// Helper: generate unique payment reference
const generatePaymentRef = (): string => {
  return (
    Math.random().toString(36).substring(2, 10) +
    Date.now().toString(36)
  );
};

/**
 * POST / - Create a payment link for a newly registered user
 */
app.post("/", async (req: Request, res: Response) => {
  try {
    const { userId, email, companyName } = req.body;

    if (!userId || !email || !companyName) {
      return res.status(400).json({
        message: "userId, email, and companyName are required.",
      });
    }

    // Generate payment reference
    const paymentRef = generatePaymentRef();

    const paymentData = {
      userId,
      email,
      companyName,
      status: "pending",
      createdAt: FieldValue.serverTimestamp(),
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000), // 7 days
    };

    // Save to Firestore
    await db.collection("paymentLinks").doc(paymentRef).set(paymentData);

    // The link to your payment page (Links to react payment page)
    const paymentUrl = `https://portal.fuelrebatesolution.co.za/payment?ref=${encodeURIComponent(paymentRef)}&invalid=false`;

    return res.status(200).json({
      message: "Payment link generated successfully",
      paymentRef,
      paymentUrl,
      expiresAt: paymentData.expiresAt,
    });

  } catch (err: any) {
    console.error("Payment link creation error:", err);
    return res.status(500).json({
      message: err.message || "Failed to create payment link.",
    });
  }
});

app.get("/validate", async (req: Request, res: Response) => {
  try {
    const ref = req.query.ref as string;

    if (!ref) {
      return res.status(400).json({ valid: false });
    }

    const doc = await db.collection("paymentLinks").doc(ref).get();

    if (!doc.exists) {
      return res.status(404).json({ valid: false });
    }

    const data = doc.data();

    if (!data) {
      return res.status(404).json({ valid: false });
    }

    const now = new Date();

    // Firestore timestamps might need to be converted
    const expiresAt = data.expiresAt?.toDate?.() ?? null;
    if (!expiresAt || expiresAt < now) {
      return res.status(400).json({ valid: false });
    }

    return res.status(200).json({
      valid: true,
      name: data.name ?? "",
      email: data.email ?? "",
      companyName: data.companyName ?? "",
      userId: data.userId ?? "",
    });
  } catch (error) {
    console.error("Validate payment link error:", error);
    return res.status(500).json({ valid: false, message: "Server error" });
  }
});


// Export as Firebase Function v2
export const createPaymentLink = onRequest(
  {
    region: "europe-west1",
    timeoutSeconds: 30,
    memory: "256MiB",
  },
  app
);
