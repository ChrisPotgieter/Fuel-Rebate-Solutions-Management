// GLOBAL config
import { setGlobalOptions } from 'firebase-functions/v2';

// Import the rest of your functions
import { getCaptcha } from './auth/Captcha';
import { inviteAccountant } from './auth/InviteAccountant';
import {
  initializeUserPermissions,
  createAccountantInvitation,
  validateUserPermissions,
} from './permissions/PermissionIntegration';
import { registerAccountant } from './auth/RegisterAccountant';
import { registerUser } from './auth/RegisterUser';
import { requestPasswordReset } from './auth/RequestPasswordReset';
import { sendTestEmail } from './email/testEmail';
import { sendTemplateEmailEndpoint } from './email/sendTemplateEmail';
import { testPayfastLink } from './payments/testPayfast';
import { createPaymentLink } from './payments/createPaymentLink';
import { createPayfastSubscriptionLink } from './payments/createPayfastSubscriptionLink';
import { payfastITN } from './payments/payfastITN';
import { checkSubscriptionStatus } from './payments/checkSubscriptionStatus';
import { importCommitTransactions } from './import/importCommitTransactions';
import {
  importValidatePurchases,
  importValidateDispenses,
} from './import/importValidateTransactions';

setGlobalOptions({
  maxInstances: 10,
});

export {
  getCaptcha,
  inviteAccountant,
  initializeUserPermissions,
  createAccountantInvitation,
  validateUserPermissions,
  registerAccountant,
  registerUser,
  requestPasswordReset,
  sendTestEmail,
  sendTemplateEmailEndpoint,
  testPayfastLink,
  createPaymentLink,
  createPayfastSubscriptionLink,
  payfastITN,
  checkSubscriptionStatus,
  importCommitTransactions,
  importValidatePurchases,
  importValidateDispenses,
};
