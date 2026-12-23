import { onRequest } from "firebase-functions/v2/https";
import express from "express";
import cors from "cors";
//import cookieParser from "cookie-parser";
import * as admin from "firebase-admin";
import { initializeUserPermissions } from '../permissions/PermissionIntegration';
import { Request, Response } from "express";
import { FieldValue } from "firebase-admin/firestore";
import { sendTemplateEmail } from '../email/sendTemplateEmail';
import { defineSecret } from "firebase-functions/params";

// Only initialize once
if (!admin.apps.length) {
  admin.initializeApp();
}

const db = admin.firestore();
const RESEND_KEY = defineSecret("RESEND_KEY");
const app = express();
const allowedOrigins = ["https://ftsm-web-platform.web.app", "https://portal.fuelrebatesolution.co.za", "https://localhost:5173"];

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.includes(origin)) {
        callback(null, true);
      } else {
        callback(new Error("Not allowed by CORS"));
      }
    },
    credentials: true,
  })
);
app.use(express.json());
//app.use(cookieParser());

// Validate invitation endpoint
app.get("/validate", async (req: Request, res: Response) => {
  try {
    const { code, email } = req.query;

    if (!code || !email) {
      return res.status(400).json({ message: "Invitation code and email are required." });
    }

    // Search for invitation across all companies
    const companiesSnapshot = await db.collection('companies').get();
    
    for (const companyDoc of companiesSnapshot.docs) {
      const invitationsSnapshot = await companyDoc.ref
        .collection('invitations')
        .where('invitationCode', '==', code)
        .where('email', '==', email)
        .where('status', '==', 'pending')
        .where('expiresAt', '>', new Date())
        .limit(1)
        .get();
        
      if (!invitationsSnapshot.empty) {
        const invitation = invitationsSnapshot.docs[0].data();
        const company = companyDoc.data();
        
        return res.status(200).json({
          companyName: company.companyName,
          email: invitation.email,
          vatNo: company.vatNo,
          invitedByName: invitation.invitedByName,
          companyId: companyDoc.id,
          invitationId: invitationsSnapshot.docs[0].id
        });
      }
    }
    
    return res.status(404).json({ message: "Invalid or expired invitation code." });
  } catch (err: any) {
    console.error("Invitation validation error:", err);
    return res.status(500).json({ message: "Failed to validate invitation." });
  }
});

//Remove accountant/ companies
app.post("/removeAccountant", async (req: Request, res: Response) => {
  try {
    const { companyId, accountantUid } = req.body;
    if (!companyId || !accountantUid) {
      return res.status(400).json({ message: "companyId and accountantUid required." });
    }

    const companyRef = db.collection("companies").doc(companyId);
    const memberRef = companyRef.collection("members").doc(accountantUid);
    const userCompanyRef = db.collection("users").doc(accountantUid).collection("companies").doc(companyId);

    await db.runTransaction(async (transaction) => {
      // Load to check existence/permissions if needed
      const memberSnap = await transaction.get(memberRef);
      if (!memberSnap.exists) {
        throw new Error("Member not found in company.");
      }
      // Remove the member doc
      transaction.delete(memberRef);

      // Remove the company entry from the accountant's companies subcollection
      const userCompanySnap = await transaction.get(userCompanyRef);
      if (userCompanySnap.exists) {
        transaction.delete(userCompanyRef);
      }

      // Update company’s memberCount (or other counters) if you track it
      transaction.update(companyRef, {
        memberCount: admin.firestore.FieldValue.increment(-1),
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      });
    });

    return res.status(200).json({ message: "Accountant removed from company successfully." });
  } catch (err: any) {
    console.error("[RemoveAccountant] Error:", err);
    return res.status(500).json({ message: err.message || "Failed to remove accountant." });
  }
});

app.post("/", async (req: Request, res: Response) => {
  try {
    const {
      email,
      password,
      contactPerson,
      taxPractitionerNumber,
      invitationCode,
      contactNumber,
      companyName,
      vatNumber
    } = req.body;
    const apiKey = await RESEND_KEY.value();

    if (!invitationCode) {
      return res.status(400).json({ message: "Invitation code is required." });
    }

    // Validate invitation
    let companyId: string | null = null;
    let invitationId: string | null = null;
    let companyData: any = null;

    const companiesSnapshot = await db.collection("companies").get();
    for (const companyDoc of companiesSnapshot.docs) {
      const invitationsSnapshot = await companyDoc.ref
        .collection("invitations")
        .where("invitationCode", "==", invitationCode)
        .where("email", "==", email)
        .where("status", "==", "pending")
        .where("expiresAt", ">", new Date())
        .limit(1)
        .get();

      if (!invitationsSnapshot.empty) {
        companyId = companyDoc.id;
        invitationId = invitationsSnapshot.docs[0].id;
        companyData = companyDoc.data();
        break;
      }
    }

    if (!companyId || !invitationId) {
      return res.status(400).json({ message: "Invalid or expired invitation code." });
    }

    // Create or get user
    let userRecord;
    try {
      userRecord = await admin.auth().getUserByEmail(email);
    } catch (error: any) {
      if (error?.code === "auth/user-not-found") {
        userRecord = await admin.auth().createUser({
          email,
          password,
          displayName: contactPerson,
        });
      } else {
        throw error;
      }
    }

    // Firestore transaction
    await db.runTransaction(async (transaction) => {
      const userRef = db.collection("users").doc(userRecord.uid);
      const userSnap = await transaction.get(userRef);

      // Only create user document if it doesn't exist
      if (!userSnap.exists) {
        transaction.set(userRef, {
          uid: userRecord.uid,
          email,
          role: "accountant",
          displayName: contactPerson,
          contactNumber: contactNumber || "",
          companyName: companyName || "",
          vat: vatNumber || "",
          primaryCompanyId: companyId,
          taxPractitionerNumber,
          createdAt: FieldValue.serverTimestamp(),
        });
      }

      // Add accountant to company members
      transaction.set(
        db.collection("companies").doc(companyId).collection("members").doc(userRecord.uid),
        {
          userId: userRecord.uid,
          email,
          displayName: contactPerson,
          role: "accountant",
          status: "active",
          joinedAt: FieldValue.serverTimestamp(),
          invitedBy: companyData?.ownerId || "",
        }
      );

      // Add company reference to user's companies subcollection
      transaction.set(
        db.collection("users").doc(userRecord.uid).collection("companies").doc(companyId),
        {
          companyId,
          companyName: companyData?.companyName || "",
          role: "accountant",
          status: "active",
          isPrimary: true,
          joinedAt: FieldValue.serverTimestamp(),
        }
      );

      // Update invitation status
      transaction.update(
        db.collection("companies").doc(companyId).collection("invitations").doc(invitationId),
        {
          status: "accepted",
          acceptedAt: FieldValue.serverTimestamp(),
        }
      );

      // Update company member count
      transaction.update(
        db.collection("companies").doc(companyId),
        {
          memberCount: admin.firestore.FieldValue.increment(1),
          updatedAt: FieldValue.serverTimestamp(),
        }
      );

      // ✅ Initialize permissions INSIDE transaction
      await initializeUserPermissions(
        transaction,
        userRecord.uid,
        companyId,
        "accountant",
        {
          companyName: companyData?.companyName || "",
          contactPerson: contactPerson || "",
          email: email || "",
        }
      );
    });

    // Fetch company owner/contact details for notification emails
    let clientEmail = "";
    let clientName = "";
    const accountantName =
      (contactPerson || userRecord.displayName || email?.split("@")[0] || "Accountant").trim();

    const usersSnapshot = await db
      .collection("companies")
      .doc(companyId)
      .collection("members")
      .where("role", "in", ["owner", "Owner"])
      .limit(1)
      .get();

    if (!usersSnapshot.empty) {
      const ownerMemberDoc = usersSnapshot.docs[0];
      clientEmail = ownerMemberDoc.get("email") || "";
      clientName = ownerMemberDoc.get("displayName") || ownerMemberDoc.get("name") || "";

      if (!clientName || !clientEmail) {
        const ownerUid = ownerMemberDoc.get("userId") || ownerMemberDoc.id;
        const ownerUserSnap = await db.collection("users").doc(ownerUid).get();
        if (ownerUserSnap.exists) {
          if (!clientName) {
            clientName = ownerUserSnap.get("displayName") || ownerUserSnap.get("name") || "";
          }
          if (!clientEmail) {
            clientEmail = ownerUserSnap.get("email") || "";
          }
        }
      }
    } else {
      console.warn("No owner found for company:", companyId);
    }

    if (!clientEmail) {
      clientEmail = companyData?.email || "";
    }

    if (!clientName) {
      clientName =
        companyData?.contactPerson ||
        companyData?.companyName ||
        "Customer";
    }

    // Send emails
    if (clientEmail) {
      await sendTemplateEmail({
        template: "accountantAcceptedClient",
        to: clientEmail,
        variables: {
          clientName,
          accountantName,
          subject: "Accountant Registration Email",
        },
        RESEND_KEY: apiKey,
      });
    } else {
      console.warn("No client email found to send accountant acceptance notice.");
    }

    await sendTemplateEmail({
      template: "accountantAccepted",
      to: email,
      variables: {
        clientName,
        accountantName,
        subject: "Accountant Registration Email",
      },
      RESEND_KEY: apiKey,
    });

    return res.status(200).json({
      message: "Accountant registered successfully",
      uid: userRecord.uid,
    });
  } catch (err: any) {
    console.error("Accountant registration error:", err);
    return res.status(500).json({ message: err.message || "Registration failed." });
  }
});

export const registerAccountant = onRequest(
  {
    region: "europe-west1",
    memory: "256MiB",
    timeoutSeconds: 30,
    secrets: [RESEND_KEY],
  },
  app
);
