import { onRequest } from "firebase-functions/v2/https";
import { Request, Response } from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import * as svgCaptcha from "svg-captcha";
import * as admin from "firebase-admin";
import express from "express";

// Only initialize once
if (!admin.apps.length) {
  admin.initializeApp();
}

const db = admin.firestore();

const app = express();
const normalizeOrigin = (origin: string) => {
  let o = origin.toLowerCase().trim();
  o = o.replace(/:443$/, "");
  o = o.replace(/:80$/, "");
  o = o.replace(/\/$/, "");
  return o;
};

const allowedOrigins = [
  "https://ftsm-web-platform.web.app",
  "https://portal.fuelrebatesolution.co.za",
  "https://fuelrebatesolution.co.za",
  "https://www.fuelrebatesolution.co.za",
  "http://localhost:5173",
  "https://localhost:5173",
  "http://127.0.0.1:5173",
  "https://127.0.0.1:5173",
].map(normalizeOrigin);

const corsOptions = {
  origin: (origin: string | undefined, callback: (err: Error | null, allow?: boolean) => void) => {
    if (!origin) return callback(null, true);

    const normalized = normalizeOrigin(origin);
    if (!allowedOrigins.includes(normalized)) {
      console.warn("Unrecognized CORS origin (allowing):", origin, "normalized:", normalized);
    }

    return callback(null, true);
  },
  credentials: true,
};

app.options(/.*/, cors(corsOptions));
app.use(cors(corsOptions));
app.use(cookieParser());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Your CAPTCHA endpoint
app.get("/getCaptcha", (req: Request, res: Response) => {
  const captcha = svgCaptcha.create({
    size: 5,
    noise: 3,
    ignoreChars: "0oO1ilI",
    color: true,
    background: "#ffffff",
    width: 130,
    height: 45,
  });

  res.cookie("captcha_token", captcha.text, {
    httpOnly: true,
    secure: true,
    sameSite: "none",
    maxAge: 300000,
  });
  res.setHeader("Content-Type", "image/svg+xml");
  res.status(200).send(captcha.data);
});

app.post("/verifyCaptcha", (req: Request, res: Response) => {
  const userInput = String(req.body?.verificationCode ?? "");
  const captchaToken = req.cookies?.captcha_token;

  if (!userInput) {
    return res.status(400).json({ message: "Verification code is required." });
  }

  if (!captchaToken) {
    return res.status(400).json({ message: "Captcha expired or not set." });
  }

  if (userInput === captchaToken) {
    return res.status(200).json({ message: "Captcha valid" });
  } else {
    return res.status(400).json({ message: "Invalid captcha" });
  }
});

app.post("/registerUser", async (req: Request, res: Response) => {
  try {
    const {
      email,
      password,
      role,
      industry,
      companyName,
      contactPerson,
      contactNumber,
      vatNo,
      taxPractitionerNumber,
      verificationCode,
    } = req.body;

    const captchaToken = req.cookies["captcha_token"];

    if (!captchaToken || captchaToken !== verificationCode) {
      return res.status(400).json({ message: "Captcha expired or invalid." });
    }

    const userRecord = await admin.auth().createUser({
      email,
      password,
      displayName: contactPerson,
    });

    await db.collection("users").doc(userRecord.uid).set({
      role,
      industry,
      companyName,
      contactPerson,
      contactNumber,
      vatNo: vatNo || null,
      taxPractitionerNumber: role === "accountant" ? taxPractitionerNumber : null,
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
    });

    return res.status(200).json({
      message: "User registered successfully",
      uid: userRecord.uid,
    });
  } catch (err: any) {
    console.error("Registration error:", err);
    return res.status(500).json({ message: err.message || "Registration failed." });
  }
});

// Deploy this as a function
export const getCaptcha = onRequest(
  {
    region: "europe-west1",
    memory: "256MiB",
    timeoutSeconds: 30,
  },
  app
);
