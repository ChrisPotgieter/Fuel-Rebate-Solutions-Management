import { onRequest } from "firebase-functions/v2/https";
import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import * as admin from "firebase-admin";
import { defineSecret } from "firebase-functions/params";
import { sendTemplateEmail } from '../email/sendTemplateEmail';

// Only initialize once
if (!admin.apps.length) {
  admin.initializeApp();
}

const RESEND_KEY = defineSecret("RESEND_KEY");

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
  "http://localhost:5173",
  "https://localhost:5173",
  "http://127.0.0.1:5173",
  "https://127.0.0.1:5173",
].map(normalizeOrigin);

const corsOptions = {
  origin: (
    origin: string | undefined,
    callback: (err: Error | null, allow?: boolean) => void
  ) => {
    if (!origin) return callback(null, true);

    const normalized = normalizeOrigin(origin);
    if (!allowedOrigins.includes(normalized)) {
      return callback(null, false);
    }

    return callback(null, true);
  },
  credentials: true,
};

app.use(cors(corsOptions));
app.options(/.*/, cors(corsOptions));
app.use(cookieParser());
app.use(express.json());

interface RequestPasswordResetBody {
  email: string;
  verificationCode: string;
}

const buildAppResetLink = (rawLink: string, redirectOrigin: string) => {
  try {
    const url = new URL(rawLink);
    const oobCode = url.searchParams.get("oobCode");
    if (!oobCode) return null;

    return `${redirectOrigin}/reset-password?oobCode=${encodeURIComponent(oobCode)}`;
  } catch {
    return null;
  }
};

const getRedirectOrigin = (req: express.Request) => {
  const origin = req.headers.origin;
  if (!origin) return "https://portal.fuelrebatesolution.co.za";

  const normalized = normalizeOrigin(origin);
  if (!allowedOrigins.includes(normalized)) {
    return "https://portal.fuelrebatesolution.co.za";
  }

  return origin;
};

const handleRequestPasswordReset = async (
  req: express.Request,
  res: express.Response
) => {
  try {
    const { email, verificationCode }: RequestPasswordResetBody = req.body;

    console.log("requestPasswordReset: incoming request", {
      hasEmail: Boolean(email),
      hasVerificationCode: Boolean(verificationCode),
      origin: req.headers.origin ?? null,
      referer: req.headers.referer ?? null,
    });

    if (!email || !verificationCode) {
      return res.status(400).json({ message: "Missing required fields." });
    }

    const captchaToken = req.cookies?.captcha_token;
    if (!captchaToken || captchaToken !== verificationCode) {
      console.warn("requestPasswordReset: captcha invalid/expired", {
        hasCaptchaCookie: Boolean(captchaToken),
      });
      return res.status(400).json({ message: "Captcha expired or invalid." });
    }

    const apiKey = await RESEND_KEY.value();

    const redirectOrigin = getRedirectOrigin(req);
    console.log("requestPasswordReset: using redirect origin", {
      redirectOrigin,
    });
    const actionCodeSettings = {
      url: `${redirectOrigin}/reset-password`,
      handleCodeInApp: true,
    };

    let resetLink: string | null = null;
    let appResetLink: string | null = null;
    let contactName = "";
    let userFound = false;

    try {
      const user = await admin.auth().getUserByEmail(email);
      userFound = true;
      contactName = user.displayName ?? "";
      resetLink = await admin
        .auth()
        .generatePasswordResetLink(email, actionCodeSettings);

      appResetLink = buildAppResetLink(resetLink, redirectOrigin);
    } catch (err: any) {
      // Do not reveal whether the email exists.
      console.warn("requestPasswordReset: failed to build reset link", {
        userFound,
        code: err?.code ?? null,
        message: err?.message ?? String(err),
      });
      resetLink = null;
      appResetLink = null;
    }

    const linkToSend = appResetLink ?? resetLink;

    console.log("requestPasswordReset: link generation result", {
      userFound,
      hasResetLink: Boolean(resetLink),
      hasAppResetLink: Boolean(appResetLink),
    });

    if (linkToSend) {
      try {
        await sendTemplateEmail({
          template: "reset",
          to: email,
          variables: {
            contactName: contactName || email,
            resetLink: linkToSend,
          },
          RESEND_KEY: apiKey,
        });

        console.log("requestPasswordReset: email sent", {
          userFound,
        });
      } catch (emailErr) {
        console.error("Failed to send password reset email:", emailErr);
        // Still respond with generic success.
      }
    }

    return res.status(200).json({
      success: true,
      message: "If your email exists, you will receive a password reset link soon.",
    });
  } catch (err: any) {
    console.error("RequestPasswordReset error:", err);
    return res.status(500).json({ message: "Failed to process request." });
  }
};

app.post("/", handleRequestPasswordReset);
app.post("/requestPasswordReset", handleRequestPasswordReset);

export const requestPasswordReset = onRequest(
  {
    region: "europe-west1",
    memory: "256MiB",
    timeoutSeconds: 30,
    secrets: [RESEND_KEY],
  },
  app
);
