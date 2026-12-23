import React, { useEffect, useState, useRef } from 'react';
import { Controller } from 'react-hook-form';
import type {
  Control,
  UseFieldArrayAppend,
  UseFieldArrayRemove,
} from 'react-hook-form';
import type {
  AccountantItem,
  MyProfileFormData,
} from '@/features/profile/components/formSchema';

import FormInput from '@/components/ui/forms/FormInput';
import FormButton from '@/components/ui/forms/FormButton';
import ConfirmationDialog from '@/components/ui/forms/ConfirmationDialog';

import { toast } from 'sonner';
import axios from 'axios';
import { auth } from '@/config/firebase';

import {
  collection,
  getDocs,
  query,
  where,
  doc,
  deleteDoc,
  getDoc,
} from 'firebase/firestore';
import { db } from '@/config/firebase';

const ACCOUNTANT_FUNCTION_URL =
  'https://europe-west1-ftsm-web-platform.cloudfunctions.net/inviteAccountant';

type Props = {
  fields: ({ id: string } & AccountantItem)[];
  control: Control<MyProfileFormData>;
  append: UseFieldArrayAppend<MyProfileFormData>;
  remove: UseFieldArrayRemove;
  companyId: string;
  userId: string;
  getValues: () => MyProfileFormData;
  onCompanyUpdate?: () => Promise<void>;
  isImpersonating?: boolean;
};

// -----------------------
// EMAIL SENDER
// -----------------------
async function sendClientRemovedAccountantEmail({
  accountantEmail,
  clientName,
  accountantName,
  companyName,
}: {
  accountantEmail: string;
  clientName: string;
  accountantName: string;
  companyName: string;
}) {
  try {
    const res = await fetch(
      'https://europe-west1-ftsm-web-platform.cloudfunctions.net/sendTemplateEmailEndpoint',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          template: 'clientRemovedAccountant',
          to: accountantEmail,
          subject: 'A Client Has Removed You',
          variables: { clientName, accountantName, companyName },
        }),
      },
    );

    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to send email');

    return data;
  } catch (err) {
    console.error('Email sending failed:', err);
    throw err;
  }
}

const AccountantFieldList: React.FC<Props> = ({
  fields,
  control,
  append,
  remove,
  companyId,
  userId,
  getValues,
  onCompanyUpdate,
   isImpersonating = false,
}) => {
  const [pendingEmails, setPendingEmails] = useState<
    { id: string; email: string; invitedByName: string }[]
  >([]);

  const [sendingIndex, setSendingIndex] = useState<number | null>(null);
  const [existingAccountants, setExistingAccountants] = useState<
    { id: string; email: string; accountantName: string }[]
  >([]);

  const [confirmDialog, setConfirmDialog] = useState<{
    isOpen: boolean;
    onConfirm: () => void;
    title: string;
    message: string;
  }>({
    isOpen: false,
    onConfirm: () => {},
    title: '',
    message: '',
  });

  const loadedRef = useRef(false);

  /** Fetch existing accountants */
  const fetchAccountants = async (companyId: string) => {
    const membersRef = collection(db, 'companies', companyId, 'members');
    const q = query(membersRef, where('role', '==', 'accountant'));
    const snapshot = await getDocs(q);

    return snapshot.docs.map((doc) => ({
      id: doc.id,
      email: doc.data().email,
      accountantName: doc.data().displayName,
    }));
  };

  /** Initial load */
 useEffect(() => {
  if (loadedRef.current) return;
  if (!companyId) return;  
  loadedRef.current = true;

      const load = async () => {
    try {                              // ← ADD try/catch
      const accountants = await fetchAccountants(companyId);
      setExistingAccountants(accountants);
      accountants.forEach((acc) => {
        const exists = fields.some((f) => f.email === acc.email);
        if (!exists)
          append({ accountantName: acc.accountantName, email: acc.email });
      });
    } catch (err) {                   // ← ADD THIS
      console.warn('Could not load accountants:', err);
    }
  };

  load();
  }, [companyId]);

  /** Fetch pending invitations */
  const fetchPending = async () => {
    try {
      if (!companyId) return; 
      const token = await auth.currentUser?.getIdToken();
      const res = await axios.get(
        `${ACCOUNTANT_FUNCTION_URL}/pending/${companyId}`,
        {
          headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        },
      );

      const invitations = res.data.invitations ?? [];

      setPendingEmails(
        invitations.map((inv: any) => ({
          id: inv.id,
          email: inv.email,
          invitedByName: inv.invitedByName,
        })),
      );
    } catch (err) {
      console.error('Error fetching pending invitations:', err);
      setPendingEmails([]);
    }
  };

  useEffect(() => {
  if (!companyId) return;
  fetchPending();
}, [companyId]);

  /** Send accountant invite */
const sendInvite = async (index: number) => {
  const values = getValues();
  const accountant = values.accountants?.[index] ?? {};

  console.log('sendInvite debug:', {
    companyId,
    userId,
    email: accountant.email,
    name: accountant.accountantName,
    currentUser: auth.currentUser?.uid,
  });

  if (!accountant.email || !accountant.accountantName) {
    toast.error('Please fill in both name and email.');
    return;
  }

  setSendingIndex(index);

  try {
    const token = await auth.currentUser?.getIdToken();
    
    console.log('Posting to:', ACCOUNTANT_FUNCTION_URL);
    console.log('Payload:', { companyId, accountantEmail: accountant.email });
    console.log('Has token:', !!token);

    const response = await axios.post(
      ACCOUNTANT_FUNCTION_URL,
      {
        companyId,
        accountantEmail: accountant.email,
      },
      {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      },
    );

    console.log('Response:', response.data);

    toast.success(`Invitation sent to ${accountant.email}`);
    await fetchPending();
    if (onCompanyUpdate) await onCompanyUpdate();
  } catch (err: any) {
    console.error('Full error:', err.response?.data);
    const message =
      err.response?.data?.message ||
      err.message ||
      'Failed to send invitation';
    toast.error(message);
  } finally {
    setSendingIndex(null);
  }
};

  /** REMOVE Existing Accountant (with confirm dialog) */
  const removeExistingAccountant = async (
    index: number,
    accountantId: string,
    accountantEmail: string,
    accountantName: string,
  ) => {
    try {
      // Get client (company) name
      const companyRef = doc(db, 'companies', companyId);
      const companySnap = await getDoc(companyRef);
      const companyName = companySnap.data()?.companyName;

      console.log(companyName);
      // Delete links
      await deleteDoc(doc(db, 'companies', companyId, 'members', accountantId));
      await deleteDoc(doc(db, 'users', accountantId, 'companies', companyId));

      // Remove from form / UI
      remove(index);

      toast.success('Accountant removed successfully');

      // Send email: client removed accountant
      await sendClientRemovedAccountantEmail({
        accountantEmail,
        accountantName,
        clientName: companyName,
        companyName,
      });

      setExistingAccountants((prev) =>
        prev.filter((acc) => acc.id !== accountantId),
      );
    } catch (err) {
      console.error(err);
      toast.error('Failed to remove accountant');
    }
  };

  /** open confirm dialog */
  const confirmRemoveAccountant = (
    index: number,
    accountantId: string,
    accountantEmail: string,
    accountantName: string,
  ) => {
    setConfirmDialog({
      isOpen: true,
      title: 'Remove Accountant',
      message: `Are you sure you want to remove ${accountantName}? They will permanently lose access to your company.`,
      onConfirm: () =>
        removeExistingAccountant(
          index,
          accountantId,
          accountantEmail,
          accountantName,
        ),
    });
  };

  return (
<div className="mb-20">
    <ConfirmationDialog
      isOpen={confirmDialog.isOpen}
      onClose={() => setConfirmDialog((prev) => ({ ...prev, isOpen: false }))}
      onConfirm={confirmDialog.onConfirm}
      title={confirmDialog.title}
      message={confirmDialog.message}
      type="delete"
      confirmText="Remove"
    />

    {fields.length === 0 && (
      <div className="flex justify-start mb-4">
        <FormButton
          label="Add Accountant"
          onClick={() => append({ accountantName: '', email: '' })} 
        />
      </div>
    )}

    {fields.map((field, index) => {
      const existing = existingAccountants.find(
        (acc) => acc.email === field.email,
      );

      return (
        <div key={field.id} className="mb-6 border-b border-gray-200 pb-4">
          <p className="font-semibold text-gray-400 mb-2">
            {existing ? `Accountant ${index}` : 'Invite Accountant'}
          </p>

          <div className="grid grid-cols-1 lg:grid-cols-[1fr_auto] lg:gap-6 items-start">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <Controller
                control={control}
                name={`accountants.${index}.accountantName`}
                render={({ field }) => (
                  <FormInput
                    type="text"
                    label="Accountant Company"
                    {...field}
                  />
                )}
              />
              <Controller
                control={control}
                name={`accountants.${index}.email`}
                render={({ field }) => (
                  <FormInput type="email" label="Email Address" {...field} />
                )}
              />
            </div>

            <div className="flex flex-col gap-3 mt-4 lg:mt-0 items-end">
              {!existing ? (
                <FormButton
                  label={sendingIndex === index ? 'Sending...' : 'Add Accountant'}
                  onClick={() => sendInvite(index)}
                  disabled={sendingIndex === index } 
                />
              ) : (
                <FormButton
                  label="Remove"
                  onClick={() =>
                    confirmRemoveAccountant(
                      index,
                      existing.id,
                      existing.email,
                      existing.accountantName,
                    )
                  }
                />
              )}
            </div>
          </div>
        </div>
      );
    })}

      {/* Pending Invites */}
      {pendingEmails.length > 0 && (
        <div className="mt-8 border-t border-gray-200 pt-6">
          <h3 className="text-lg font-semibold text-gray-800 mb-3">
            Pending Invitations
          </h3>

          <ul className="space-y-2">
            {pendingEmails.map((inv) => (
              <li
                key={inv.id}
                className="flex justify-between items-center bg-gray-50 px-4 py-2 rounded-md"
              >
                <div className="flex flex-col text-sm text-gray-700">
                  <span className="font-medium">{inv.invitedByName}</span>
                  <span className="text-gray-500 truncate max-w-[300px]">
                    {inv.email}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
};

export default AccountantFieldList;
