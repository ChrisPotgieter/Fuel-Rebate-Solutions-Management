import { onRequest } from "firebase-functions/v2/https";
import express from "express";
import cors from "cors";
//import * as cookieParser from "cookie-parser";
import * as admin from "firebase-admin";
import { initializeUserPermissions } from '../permissions/PermissionIntegration';
import { Request, Response } from "express";
import { sendTemplateEmail } from '../email/sendTemplateEmail';
import { defineSecret } from "firebase-functions/params";


// Only initialize once
if (!admin.apps.length) {
  admin.initializeApp();
}

const db = admin.firestore();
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
  origin: (origin: string | undefined, callback: (err: Error | null, allow?: boolean) => void) => {
    if (!origin) return callback(null, true);

    const normalized = normalizeOrigin(origin);
    if (!allowedOrigins.includes(normalized)) {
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
//app.use(cookieParser());

const handleRegisterUser = async (req: Request, res: Response) => {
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
    } = req.body;
const apiKey = await RESEND_KEY.value();
    // Only handle client registration in this endpoint
    if (role !== "client") {
      return res.status(400).json({ message: "This endpoint is only for client registration." });
    }

    const userRecord = await admin.auth().createUser({
      email,
      password,
      displayName: contactPerson,
    });

    // Use transaction to ensure data consistency across subcollections
    await db.runTransaction(async (transaction) => {
      const companyId = db.collection('companies').doc().id;
      
      // Create user document (simplified - no company data)
      transaction.set(db.collection('users').doc(userRecord.uid), {
        uid: userRecord.uid,
        email,
        role: 'client',
        displayName: contactPerson,
        primaryCompanyId: companyId,
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
      });
      
      // Create company document
      transaction.set(db.collection('companies').doc(companyId), {
        companyId,
        companyName,
        industry,
        contactPerson,
        contactNumber,
        vatNo: vatNo || null,
        ownerId: userRecord.uid,
        memberCount: 1,
        isActive: false,
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        companyProfile: {}, // Empty initially - will be filled via profile page
        dashboardData: {
          totalTransactions: 0,
          totalVehicles: 0,
          totalActiveUsers: 1, // The owner
          totalFuelDispensed: 0,
          totalFuelPurchased: 0,
          currentStockLevel: 0,
        },
      });
      
      // Add owner to company members subcollection
      transaction.set(
        db.collection('companies').doc(companyId).collection('members').doc(userRecord.uid),
        {
          userId: userRecord.uid,
          email,
          displayName: contactPerson,
          role: 'owner',
          status: 'pending',
          joinedAt: admin.firestore.FieldValue.serverTimestamp(),
        }
      );
      
      // Add company to user's companies subcollection
      transaction.set(
        db.collection('users').doc(userRecord.uid).collection('companies').doc(companyId),
        {
          companyId,
          companyName,
          role: 'owner',
          status: 'pending',
          isPrimary: true,
          joinedAt: admin.firestore.FieldValue.serverTimestamp(),
        }
      );

      // Initialize comprehensive permission system
      await initializeUserPermissions(
        transaction,
        userRecord.uid,
        companyId,
        'client',
        {
          companyName,
          industry,
          contactPerson,
          email,
        }
      );
    });

     // SEND THANK YOU EMAIL
    try {
      await sendTemplateEmail({
        template: "thankyou", 
        to: email,
        subject: "Thank you for joining FTSM",
        variables: {
          contactName: contactPerson,
          companyName,
          email: email,
        },
         RESEND_KEY: apiKey,
      });
      console.log(`Registration email sent to ${email}`);
    } catch (emailErr) {
      console.error("Failed to send registration email:", emailErr);
    }

    // SEND REGISTRATION EMAIL
    try {
      await sendTemplateEmail({
        template: "registration",
        to: email,
        subject: "Welcome to FTSM Accounting Systems",
        variables: {
          contactName: contactPerson,
          companyName,
          email: email,
        },
        RESEND_KEY: apiKey,
      });
      console.log(`Registration email sent to ${email}`);
    } catch (emailErr) {
      console.error("Failed to send registration email:", emailErr);
    }



    return res.status(200).json({
      message: "Company and user registered successfully",
      uid: userRecord.uid,
    });
  } catch (err: any) {
    console.error("Registration error:", err);
    return res.status(500).json({ message: err.message || "Registration failed." });
  }
};

app.post("/", handleRegisterUser);
app.post("/registerUser", handleRegisterUser);

export const registerUser = onRequest(
  {
    region: "europe-west1", // or your preferred region
    memory: "256MiB",
    timeoutSeconds: 30,
      secrets: [RESEND_KEY],
  },
  app
);
