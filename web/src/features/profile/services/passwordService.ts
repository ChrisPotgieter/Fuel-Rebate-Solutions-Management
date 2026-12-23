import { auth } from '@/config/firebase';

interface ResetPasswordRequest {
  uid: string;
  newPassword: string;
}

interface ResetPasswordResponse {
  success: boolean;
  message: string;
}

/**
 * Reset user password using Firebase Cloud Function
 */
export const resetUserPassword = async (
  uid: string,
  newPassword: string
): Promise<ResetPasswordResponse> => {
  try {
    // Get current user's ID token
    const currentUser = auth.currentUser;
    if (!currentUser) {
      throw new Error('User not authenticated');
    }

    const idToken = await currentUser.getIdToken();

    // Call the reset password cloud function
    const response = await fetch('https://resetpassword-cffvq5vo6q-uc.a.run.app/reset-password', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${idToken}`,
      },
      body: JSON.stringify({
        uid,
        newPassword,
      } as ResetPasswordRequest),
    });

    const result: ResetPasswordResponse = await response.json();

    if (!response.ok) {
      throw new Error(result.message || 'Failed to reset password');
    }

    return result;
  } catch (error: any) {
    console.error('Password reset error:', error);
    
    // Return error in consistent format
    return {
      success: false,
      message: error.message || 'Failed to reset password. Please try again.',
    };
  }
};

/**
 * Validate password strength
 */
export const validatePassword = (password: string): { isValid: boolean; message?: string } => {
  if (!password) {
    return { isValid: true }; // Empty password means no change
  }

  if (password.length < 6) {
    return {
      isValid: false,
      message: 'Password must be at least 6 characters long',
    };
  }

  // Add more validation rules as needed
  const hasUpperCase = /[A-Z]/.test(password);
  const hasLowerCase = /[a-z]/.test(password);
  const hasNumbers = /\d/.test(password);

  if (!hasUpperCase || !hasLowerCase || !hasNumbers) {
    return {
      isValid: false,
      message: 'Password must contain at least one uppercase letter, one lowercase letter, and one number',
    };
  }

  return { isValid: true };
};
