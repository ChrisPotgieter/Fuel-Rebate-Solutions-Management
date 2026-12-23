import { onRequest } from "firebase-functions/v2/https";
import cors from "cors";
import { db } from '../firebase';

const corsHandler = cors({ origin: true });

export const checkSubscriptionStatus = onRequest(
  { region: "europe-west1", invoker: "public" },
  async (req, res) => {
    corsHandler(req, res, async () => {
      try {
        const userIdQuery = req.query.userId || req.body?.userId;

        if (!userIdQuery) {
          return res.status(400).json({ error: "Missing userId" });
        }

        const inputId = String(userIdQuery);
        console.log("Checking subscription for userId:", inputId);

        let companyId: string | null = null;

        // If the input is a real userId, use the user's primaryCompanyId
        const userSnap = await db.collection("users").doc(inputId).get();
        if (userSnap.exists) {
          const user = userSnap.data();

          if (["admin", "accountant"].includes(user?.role)) {
            return res.json({
              active: true,
              reason: "ACCOUNTANT_BYPASS",
            });
          }

          companyId = (user?.primaryCompanyId as string | undefined) ?? null;
        }

        // If the input is a companyId, accept it
        if (!companyId) {
          const companySnap = await db.collection("companies").doc(inputId).get();
          if (companySnap.exists) {
            companyId = inputId;
          }
        }

        // Fast path: subscriptions doc keyed by userId
        const directSubDoc = await db.collection("subscriptions").doc(inputId).get();
        if (directSubDoc.exists) {
          const subData = directSubDoc.data();
          if (subData?.status === "ACTIVE") return res.json({ active: true });
          return res.json({
            active: false,
            reason: subData?.status ?? "INACTIVE",
          });
        }

        // Query path: match by companyId or by userId fields captured in ITN
        let subData: any;

        if (companyId) {
          const byCompanySnap = await db
            .collection("subscriptions")
            .where("raw.custom_str2", "==", companyId)
            .limit(1)
            .get();
          if (!byCompanySnap.empty) subData = byCompanySnap.docs[0].data();
        }

        if (!subData) {
          const byUserSnap = await db
            .collection("subscriptions")
            .where("raw.custom_str1", "==", inputId)
            .limit(1)
            .get();
          if (!byUserSnap.empty) subData = byUserSnap.docs[0].data();
        }

        if (!subData) {
          return res.json({
            active: false,
            reason: "NO_SUBSCRIPTION",
          });
        }

        if (subData.status !== "ACTIVE") {
          return res.json({
            active: false,
            reason: subData.status,
          });
        }

        return res.json({ active: true });
      } catch (err) {
        console.error("Subscription check failed", err);
        return res.status(500).json({ error: "Internal error" });
      }
    });
  }
);