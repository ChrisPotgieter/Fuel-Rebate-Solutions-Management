import { onRequest } from "firebase-functions/v2/https";
import * as admin from "firebase-admin";
import express, { Request, Response } from "express";
import cors from "cors";
import { createAccountantInvitation, validateUserPermissions } from '../permissions/PermissionIntegration';
import { FieldValue } from "firebase-admin/firestore";
import { sendTemplateEmail } from '../email/sendTemplateEmail';
import { defineSecret } from "firebase-functions/params";

// Initialize Firebase only once
if (!admin.apps.length) {
  admin.initializeApp();
}

const db = admin.firestore();
const app = express();
const RESEND_KEY = defineSecret("RESEND_KEY");

const getBearerToken = (req: Request): string | null => {
  const header = req.headers.authorization;
  if (!header || typeof header !== "string") return null;
  const match = header.match(/^Bearer\s+(.+)$/i);
  return match?.[1] ?? null;
};

const getAuthenticatedUid = async (req: Request): Promise<string | null> => {
  const token = getBearerToken(req);
  if (!token) return null;

  try {
    const decoded = await admin.auth().verifyIdToken(token);
    return decoded.uid;
  } catch (err) {
    console.error("Failed to verify ID token:", err);
    return null;
  }
};

const isPlatformAdmin = async (userId: string): Promise<boolean> => {
  try {
    const userDoc = await db.collection("users").doc(userId).get();
    return userDoc.exists && userDoc.get("role") === "admin";
  } catch (err) {
    console.error("Failed to check platform admin role:", err);
    return false;
  }
};

// Allowed origins
const allowedOrigins = [
  "https://ftsm-web-platform.web.app",
  "https://portal.fuelrebatesolution.co.za",
  "http://localhost:5173",
  "https://localhost:5173",
  "http://127.0.0.1:5173"
];
// JSON parsing
app.use(express.json());

app.use(
  cors({
    origin: (origin, callback) => {
      // If no origin (e.g., server-to-server or Postman), allow
      if (!origin) return callback(null, true);

      // Check if the request origin is in our whitelist
      if (allowedOrigins.includes(origin)) {
        return callback(null, true);
      } else {
        console.warn("Blocked CORS request from:", origin);
        return callback(new Error("Not allowed by CORS"));
      }
    },
    credentials: true,
    allowedHeaders: ["Content-Type", "Authorization"],
  })
);



// Helper: generate invitation code
const generateInvitationCode = (): string => {
  return (
    (Math.random().toString(36).substring(2, 15) +
      Math.random().toString(36).substring(2, 15))
      .trim()
  );
};

/**
 * POST / - Invite accountant
 */
app.post("/", async (req: Request, res: Response) => {
  try {
    const apiKey = await RESEND_KEY.value();
    const { companyId, accountantEmail } = req.body;

    const authenticatedUid = await getAuthenticatedUid(req);
    if (!authenticatedUid) {
      return res.status(401).json({ message: "Authentication required." });
    }

    if (!companyId || !accountantEmail) {
      return res.status(400).json({
        message: "Company ID and accountant email are required.",
      });
    }

    const hasPermission =
      (await isPlatformAdmin(authenticatedUid)) ||
      (await validateUserPermissions(
        authenticatedUid,
        companyId,
        "canManageUsers"
      ));
    if (!hasPermission) {
      return res.status(403).json({ message: "You do not have permission to invite accountants." });
    }

    const companyDoc = await db.collection("companies").doc(companyId).get();
    if (!companyDoc.exists) {
      return res.status(404).json({ message: "Company not found." });
    }

    const inviterUserDoc = await db.collection("users").doc(authenticatedUid).get();
    const inviterMemberDoc = await db
      .collection("companies")
      .doc(companyId)
      .collection("members")
      .doc(authenticatedUid)
      .get();

    const inviterFromUser =
      inviterUserDoc.get("displayName") ||
      inviterUserDoc.get("name") ||
      inviterUserDoc.get("contactPerson");

    const inviterFromMember =
      inviterMemberDoc.get("displayName") ||
      inviterMemberDoc.get("name");

    const invitedByName =
      (typeof inviterFromUser === "string" && inviterFromUser.trim()) ||
      (typeof inviterFromMember === "string" && inviterFromMember.trim()) ||
      companyDoc.get("contactPerson") ||
      companyDoc.get("companyName") ||
      "FTSM Client";

    // Check existing member
    const existingMember = await db
      .collection("companies")
      .doc(companyId)
      .collection("members")
      .where("email", "==", accountantEmail)
      .limit(1)
      .get();

    if (!existingMember.empty) {
      return res.status(400).json({ message: "This accountant is already a member of your company." });
    }

    // Check pending invitation
    const existingInvitation = await db
      .collection("companies")
      .doc(companyId)
      .collection("invitations")
      .where("email", "==", accountantEmail)
      .where("status", "==", "pending")
      .where("expiresAt", ">", new Date())
      .limit(1)
      .get();

    if (!existingInvitation.empty) {
      return res.status(400).json({ message: "There is already a pending invitation for this accountant." });
    }

    // Generate code
    const invitationCode = generateInvitationCode();

    // Create invitation
    await createAccountantInvitation(companyId, authenticatedUid, accountantEmail, invitationCode, invitedByName);

        const invitationRef = db
      .collection("companies")
      .doc(companyId)
      .collection("invitations")
      .where("invitationCode", "==", invitationCode)
       const invitationSnap = await invitationRef.get();

    const invitationUrl = `https://ftsm-web-platform.web.app/register/accountant?code=${encodeURIComponent(invitationCode)}&email=${encodeURIComponent(accountantEmail)}`;

    const declineLink = `https://europe-west1-ftsm-web-platform.cloudfunctions.net/inviteAccountant/decline/${companyId}/${invitationSnap.docs[0].id}`;

    // After createAccountantInvitation()
await sendTemplateEmail({
  template: "accountantInvite",
  to: accountantEmail,
  variables: {
    contactName: accountantEmail.split("@")[0], 
    clientName: companyDoc.get("companyName"),
    acceptLink: invitationUrl, 
    declineLink: declineLink,
  },
  RESEND_KEY: apiKey,
});


    return res.status(200).json({
      message: "Accountant invitation created successfully",
      invitationCode,
      invitationUrl,
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
    });
  } catch (err: any) {
    console.error("Invitation creation error:", err);
    return res.status(500).json({ message: err.message || "Failed to create invitation." });
  }
});

/**
 * GET /pending/:companyId - Get pending invitations
 */
app.get("/pending/:companyId", async (req: Request, res: Response) => {
  try {
    const { companyId } = req.params;

    const authenticatedUid = await getAuthenticatedUid(req);
    if (!authenticatedUid) {
      return res.status(401).json({ message: "Authentication required." });
    }

    const hasPermission =
      (await isPlatformAdmin(authenticatedUid)) ||
      (await validateUserPermissions(
        authenticatedUid,
        companyId,
        "canManageUsers"
      ));

    if (!hasPermission) {
      return res.status(403).json({ message: "You do not have permission to view invitations." });
    }

    const invitationsSnapshot = await db
      .collection("companies")
      .doc(companyId)
      .collection("invitations")
      .where("status", "==", "pending")
      .where("expiresAt", ">", new Date())
      .orderBy("createdAt", "desc")
      .get();

    const invitations = invitationsSnapshot.docs.map((doc) => ({
      id: doc.id,
      ...doc.data(),
      createdAt: doc.data().createdAt?.toDate?.()?.toISOString(),
      expiresAt: doc.data().expiresAt?.toDate?.()?.toISOString(),
    }));

    return res.status(200).json({ invitations });
  } catch (err: any) {
    console.error("Error fetching invitations:", err);
    return res.status(500).json({ message: err.message || "Failed to fetch invitations." });
  }
});

/**
 * DELETE /:companyId/:invitationId - Cancel invitation
 */

app.get("/decline/:companyId/:invitationId", async (req: Request, res: Response) => {
  try {
    console.log("DECLINE");
    const apiKey = await RESEND_KEY.value();
    const { companyId, invitationId } = req.params;

    const invitationRef = db
      .collection("companies")
      .doc(companyId)
      .collection("invitations")
      .doc(invitationId);

    const invitationSnap = await invitationRef.get();

    if (!invitationSnap.exists) {
      return res.status(404).json({ message: "Invitation not found." });
    }

    const invitationData = invitationSnap.data();

    // Update invitation status
    await invitationRef.update({
      status: "declined",
      declinedAt: FieldValue.serverTimestamp(),
    });

    // Fetch company data
    const companySnap = await db.collection("companies").doc(companyId).get();

    if (!companySnap.exists) {
      return res.status(404).json({ message: "Company not found." });
    }

let clientEmail="";
let clientName= "";
const usersSnapshot = await db
  .collection("companies")
  .doc(companyId)
  .collection("users")
  .where("role", "==", "Owner")
  .limit(1)
  .get();

  if (!usersSnapshot.empty) {
  clientEmail = usersSnapshot.docs[0].get("email");
  clientName = usersSnapshot.docs[0].get("name");
} else {
  console.warn("No owner found for company:", companyId);
}
    // Accountant info from invitation
    const accountantEmail = invitationData?.email;
    const accountantName =
      invitationData?.accountantName ||
      accountantEmail?.split("@")[0] ||
      "Accountant";

    // Send email to the client (company)
    if (clientEmail) {
      await sendTemplateEmail({
        template: "accountantDeclinedClient",
        to: clientEmail,
        variables: {
          clientName,
          accountantName,
          subject: "An accountant invitation has been cancelled",
        },
        RESEND_KEY: apiKey,
      });
    } else {
      console.warn("No client email found to send cancellation notice.");
    }

    // Audit Trail
    await db
      .collection("companies")
      .doc(companyId)
      .collection("auditTrail")
      .add({
        action: "INVITATION_DECLINED",
        entityType: "invitation",
        entityId: invitationId,
        timestamp: FieldValue.serverTimestamp(),
        details: { invitationId },
      });

    return res.status(200).json({
      message: "Invitation cancelled successfully",
    });
  } catch (err: any) {
    console.error("Error cancelling invitation:", err);
    return res.status(500).json({
      message: err.message || "Failed to cancel invitation.",
    });
  }
});


// Export as Firebase Function v2

export const inviteAccountant = onRequest(
  {
    region: "europe-west1",
    memory: "256MiB",
    timeoutSeconds: 30,
    secrets: [RESEND_KEY],
  },
  app
);
