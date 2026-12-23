import { onRequest } from "firebase-functions/v2/https";
import express from "express";
//import * as cookieParser from "cookie-parser";
import * as admin from "firebase-admin";
import cors from "cors";

// Only initialize once
if (!admin.apps.length) {
  admin.initializeApp();
}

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

interface ResetPasswordRequest {
  uid: string;
  newPassword: string;
}

interface ResetPasswordResponse {
  success: boolean;
  message: string;
}

// Middleware to verify Firebase ID token
const verifyToken = async (req: express.Request, res: express.Response, next: express.NextFunction): Promise<void> => {
  try {
    const authHeader = req.headers.authorization;
    
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ 
        success: false, 
        message: 'No authorization token provided' 
      });
      return;
    }

    const idToken = authHeader.split('Bearer ')[1];
    const decodedToken = await admin.auth().verifyIdToken(idToken);
    
    // Add user info to request
    (req as any).user = decodedToken;
    next();
  } catch (error) {
    console.error('Token verification error:', error);
    res.status(401).json({ 
      success: false, 
      message: 'Invalid authorization token' 
    });
    return;
  }
};

app.post("/reset-password", verifyToken, async (req: express.Request, res: express.Response): Promise<void> => {
  try {
    const { uid, newPassword }: ResetPasswordRequest = req.body;
    const requestingUser = (req as any).user;

    // Validation
    if (!uid || !newPassword) {
      res.status(400).json({
        success: false,
        message: "Missing required fields: uid and newPassword"
      });
      return;
    }

    // Password strength validation
    if (newPassword.length < 6) {
      res.status(400).json({
        success: false,
        message: "Password must be at least 6 characters long"
      });
      return;
    }

    // Security check: Users can only reset their own password
    // OR admin users can reset any password (if you want to add admin functionality)
    if (requestingUser.uid !== uid) {
      // Optional: Check if requesting user is admin
      // const userDoc = await admin.firestore().collection('users').doc(requestingUser.uid).get();
      // const userData = userDoc.data();
      // if (!userData || userData.role !== 'admin') {
        res.status(403).json({
          success: false,
          message: "You can only reset your own password"
        });
        return;
      // }
    }

    // Update password using Firebase Admin SDK
    await admin.auth().updateUser(uid, {
      password: newPassword
    });

    console.log(`Password reset successful for user: ${uid}`);

    const response: ResetPasswordResponse = {
      success: true,
      message: "Password updated successfully"
    };

    res.status(200).json(response);

  } catch (error: any) {
    console.error("Password reset error:", error);
    
    let errorMessage = "Failed to reset password";
    
    // Handle specific Firebase Auth errors
    if (error.code === 'auth/user-not-found') {
      errorMessage = "User not found";
    } else if (error.code === 'auth/invalid-password') {
      errorMessage = "Invalid password format";
    } else if (error.code === 'auth/weak-password') {
      errorMessage = "Password is too weak";
    }

    res.status(500).json({
      success: false,
      message: errorMessage
    });
  }
});

// Health check endpoint
app.get("/health", (req: express.Request, res: express.Response) => {
  res.status(200).json({ 
    success: true, 
    message: "Reset Password service is running" 
  });
});

export const resetPassword = onRequest(app);
