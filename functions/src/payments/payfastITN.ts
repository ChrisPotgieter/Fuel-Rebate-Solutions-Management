import { onRequest } from "firebase-functions/v2/https";
import * as admin from "firebase-admin";
import express from "express";
import bodyParser from "body-parser";
import { db } from '../firebase'; 
import { sendTemplateEmail } from '../email/sendTemplateEmail';
import { defineSecret } from "firebase-functions/params";

const app = express();
const RESEND_KEY = defineSecret("RESEND_KEY");
app.use(bodyParser.urlencoded({ extended: false })); // PayFast sends x-www-form-urlencoded

app.post("/", async (req, res) => {
  try {
    const apiKey = await RESEND_KEY.value();
    console.log("RAW ITN:", req.body);

    const userId = req.body["custom_str1"];
    const paymentStatus = req.body["payment_status"];
    const pfSubscriptionId = req.body["token"];

    if (!userId) {
      console.error("Missing custom_str1 (userId)");
      return res.status(400).send("Missing userId");
    }

    // Fetch user data so we can email them
    const userDoc = await db.collection("users").doc(userId).get();
    const userData = userDoc.data();
    const email = userData?.email;
    const contactPerson = userData?.contactPerson || "Customer";

    let mappedStatus = "INACTIVE";

    if (paymentStatus === "COMPLETE" || paymentStatus === "ACTIVE") {
      mappedStatus = "ACTIVE";
    } 
    else if (paymentStatus === "CANCELLED") {
      mappedStatus = "CANCELLED";
    } 
    else if (paymentStatus === "FAILED") {
      mappedStatus = "FAILED";
    }

    await db.collection("subscriptions").doc(userId).set(
      {
        status: mappedStatus,
        pf_subscription_id: pfSubscriptionId || null,
        raw: req.body,
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      },
      { merge: true }
    );

    if (mappedStatus === "ACTIVE") {
      try {
        const primaryCompanyId = (userData?.primaryCompanyId as string | undefined) ?? null;

        if (primaryCompanyId) {
          const companyRef = db.collection("companies").doc(primaryCompanyId);
          await companyRef.set(
            {
              isActive: true,
              updatedAt: admin.firestore.FieldValue.serverTimestamp(),
            },
            { merge: true }
          );

          await companyRef
            .collection("members")
            .doc(userId)
            .set(
              {
                status: "active",
              },
              { merge: true }
            );

          await db
            .collection("users")
            .doc(userId)
            .collection("companies")
            .doc(primaryCompanyId)
            .set(
              {
                status: "active",
              },
              { merge: true }
            );
        }
      } catch (activationErr) {
        console.error("Failed to activate company after payment:", activationErr);
      }
    }

    console.log("Subscription updated:", userId);

    if (email) {
      try {
        // SUCCESSFUL PAYMENT
        if (mappedStatus === "ACTIVE") {

          await sendTemplateEmail({
        template: "confirmPayment",
        to: email,
        subject: "Your Payment Was Successful",
        variables: {
          clientName: contactPerson,
              amount: req.body["amount_gross"],
              paymentFor: req.body["item_name"],
        },
        RESEND_KEY: apiKey,
      });
          console.log(`Payment success email sent to ${email}`);
        }

        // FAILED PAYMENT
        else if (mappedStatus === "FAILED") {


 await sendTemplateEmail({
        template: "paymentFailed",
        to: email,
        subject: "Your Payment Failed",
        variables: {
          clientName: contactPerson,
              amount: req.body["amount_gross"],
              paymentFor: req.body["item_name"],
        },
        RESEND_KEY: apiKey,
      });

          console.log(`Payment failed email sent to ${email}`);
        }
      
      } catch (emailErr) {
        console.error("Email sending error:", emailErr);
      }
    }

    return res.status(200).send("OK");

  } catch (error) {
    console.error("ITN ERROR:", error);
    return res.status(500).send("FAIL");
  }
});

export const payfastITN = onRequest(
  { 
    region: "europe-west1",
    invoker: "public",
    secrets: [RESEND_KEY], },
    app,
    
);
