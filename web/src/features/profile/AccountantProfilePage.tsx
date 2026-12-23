import React, { useEffect, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import FormInput from "@/components/ui/forms/FormInput";
import FormButton from "@/components/ui/forms/FormButton";
import { Eye, Trash2 } from "lucide-react";
import { db } from '@/config/firebase';
import {
  doc,
  getDoc,
  updateDoc,
  collection,
  getDocs,
  writeBatch,
  increment,
} from "firebase/firestore";
import { useAuthStore } from "@/stores/useAuthStore";
import { toast } from "sonner";
import ConfirmationDialog from "@/components/ui/forms/ConfirmationDialog";
import { getAuth, updatePassword } from "firebase/auth";

type MyProfileAccountantFormData = {
  companyName: string;
  displayName: string;
  contactNumber: string;
  email: string;
  vatNumber: string;
  resetPassword?: string;
};

type CompanyData = {
  companyId: string;
  companyName: string;
  isPrimary: boolean;
  joinedAt: any;
  role: string;
  status: string;
};

export default function AccountantProfilePage() {
  const { uid, companyId, role, setCompanyId } = useAuthStore();
  const [companies, setCompanies] = useState<CompanyData[]>([]);
  const [selectedCompanyId, setSelectedCompanyId] = useState<string | null>(null);
    const [accountantName, setAccountantName] = useState<string | "">(null);
  const [loadingCompany, setLoadingCompany] = useState(false);
  const [confirmDialog, setConfirmDialog] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    onConfirm: () => void;
    type?: "delete" | "archive";
  }>({
    isOpen: false,
    title: "",
    message: "",
    onConfirm: () => {},
    type: "delete",
  });

  const { control, handleSubmit, setValue } = useForm<MyProfileAccountantFormData>({
    defaultValues: {
      companyName: "",
      displayName: "",
      contactNumber: "",
      email: "",
      vatNumber: "",
    },
  });

useEffect(() => {
  const loadUserCompanies = async () => {
    if (!uid || role !== "accountant") return;

    try {
      const companiesRef = collection(db, "users", uid, "companies");
      const snapshot = await getDocs(companiesRef);

      const companies: CompanyData[] = snapshot.docs.map((doc) => ({
        ...(doc.data() as CompanyData),
        companyId: doc.data().companyId,
      }));

      const results = await Promise.all(
        companies.map(async (company) => {
          const res = await fetch(
            `https://europe-west1-ftsm-web-platform.cloudfunctions.net/checkSubscriptionStatus?userId=${company.companyId}`
          );

          const sub = await res.json();

          // return the FULL company object and add the new property
          return {
            ...company,
            isActiveSubscription: sub.active,
          };
        })
      );

      // Filter by subscription
      const activeCompanies = results.filter(
        (c) => c.isActiveSubscription === true
      );

      setCompanies(activeCompanies);

      if (activeCompanies.length > 0) {
        setSelectedCompanyId(activeCompanies[0].companyId);
        setCompanyId(activeCompanies[0].companyId);
      }

    } catch (err) {
      console.error(err);
      toast.error("Failed to load your companies");
    }
  };

  loadUserCompanies();
}, [uid, role]);

  /*Load selected company details */
  useEffect(() => {
    const loadCompanyDetails = async () => {
      if (!selectedCompanyId) return;

      setLoadingCompany(true);
      try {
        const companyRef = doc(db, "companies", selectedCompanyId);
        const companySnap = await getDoc(companyRef);

        if (companySnap.exists()) {
          const data = companySnap.data();
          setValue("companyName", data.companyName || "");
        }
      } catch (err) {
        console.error("Error loading company details:", err);
        toast.error("Failed to load selected company");
      } finally {
        setLoadingCompany(false);
      }
    };

    loadCompanyDetails();
  }, [selectedCompanyId, setValue]);

    /*Load selected company details */
  useEffect(() => {
    const loadAccountantDetails = async () => {
      if (!uid) return;

      setLoadingCompany(true);
      try {
        const userRef = doc(db, "users", uid);
        const userSnap = await getDoc(userRef);

        if (userSnap.exists()) {
          const data = userSnap.data();
          setValue("displayName", data.displayName || "");
          setValue("companyName", data.companyName || "");
          setValue("contactNumber", data.contactNumber || "");
          setValue("email", data.email || "");
          setValue("vatNumber", data.taxPractitionerNumber || "");
          setAccountantName(data.displayName|| "");
        }
      } catch (err) {
        console.error("Error loading accountant details:", err);
        toast.error("Failed to load selected company");
      } finally {
        setLoadingCompany(false);
      }
    };

    loadAccountantDetails();
  }, [uid, setValue]);

  /**Remove company + accountant link */
const handleRemoveCompany = async (client: CompanyData) => {
  if (!uid || !client.companyId) return;

  try {
    const batch = writeBatch(db);

    const memberRef = doc(db, "companies", client.companyId, "members", uid);
    const userCompanyRef = doc(db, "users", uid, "companies", client.companyId);
    const companyRef = doc(db, "companies", client.companyId);
    const companySnap = await getDoc(companyRef);
    const ownerDoc = await getDoc(doc(db, "users", companySnap.data()?.ownerId));
   const clientEmail = ownerDoc.data()?.email;

    // Remove accountant membership
   batch.delete(memberRef);
   batch.delete(userCompanyRef);
   await batch.commit();


    if (!companySnap.exists()) {
      console.error("Company not found for email sending");
      toast.error("Could not send notification email.");
      return;
    }

    const companyData = companySnap.data();
    await sendAccountantLeftEmail({
      clientEmail: clientEmail,             
      clientName: companyData.companyName,         
      accountantName: accountantName,
      companyName: companyData.companyName,
    });

    toast.success(`You have left ${client.companyName} successfully.`);

    setCompanies((prev) => prev.filter((c) => c.companyId !== client.companyId));

    // Reset selected company
    if (selectedCompanyId === client.companyId) {
      if (companies.length > 1) {
        const newCompany = companies.find((c) => c.companyId !== client.companyId);
        if (newCompany) {
          setSelectedCompanyId(newCompany.companyId);
          setCompanyId(newCompany.companyId);
        }
      } else {
        setSelectedCompanyId(null);
        setCompanyId(null);
      }
    }
  } catch (err) {
    console.error("Error removing yourself from company:", err);
    toast.error("Failed to leave company.");
  }
};


  /**Show confirmation dialog before removing */
  const confirmRemoveCompany = (client: CompanyData) => {
    setConfirmDialog({
      isOpen: true,
      title: "Remove Client",
      message: `Are you sure you want to remove ${client.companyName}? This will unlink the company from your account.`,
      onConfirm: () => handleRemoveCompany(client),
      type: "delete",
    });
  };

  /** Handle company switch */
  const handleSelectCompany = (company: CompanyData) => {
    setSelectedCompanyId(company.companyId);
    setCompanyId(company.companyId);
    toast.info(`Viewing ${company.companyName}`);
  };

   /* Password update handler */
  const handlePasswordUpdate = async (newPassword: string) => {
    const auth = getAuth();
    const user = auth.currentUser;

    if (!user) {
      toast.error("Not authenticated");
      return;
    }

    try {
      await updatePassword(user, newPassword);
      toast.success("Password updated successfully");
    } catch (err: any) {
      if (err.code === "auth/requires-recent-login") {
        toast.error("Please re-login to update your password.");
      } else {
        toast.error("Could not update password.");
      }
    }
  };

  /*Final onSubmit: updates accountant + all companies' member docs */
const onSubmit = async (data: MyProfileAccountantFormData) => {
  if (!uid) {
    toast.error("Missing user id.");
    return;
  }

  try {
    const userRef = doc(db, "users", uid);

    await updateDoc(userRef, {
      displayName: data.displayName,
      contactNumber: data.contactNumber,
      email: data.email,
      vat: data.vatNumber,
      updatedAt: new Date(),
    });

    const batch = writeBatch(db);

    companies.forEach((c) => {
  if (!c.companyId) {
    console.warn("Skipping company with missing ID:", c);
    return;
  }

  const memberRef = doc(db, "companies", c.companyId, "members", uid);

  batch.set(
    memberRef,
    {
      displayName: data.displayName,
      email: data.email,
      updatedAt: new Date(),
    },
    { merge: true }
  );
});

    await batch.commit();

    if (data.resetPassword?.trim()) {
      await handlePasswordUpdate(data.resetPassword.trim());
    }

    toast.success("Profile updated across all companies");
  } catch (err) {
    console.error("Profile update error:", err);
    toast.error("Failed to update profile");
  }
};


  return (
    <div>
      {/* Confirmation Dialog */}
      <ConfirmationDialog
        isOpen={confirmDialog.isOpen}
        onClose={() => setConfirmDialog((prev) => ({ ...prev, isOpen: false }))}
        onConfirm={confirmDialog.onConfirm}
        title={confirmDialog.title}
        message={confirmDialog.message}
        type={confirmDialog.type}
        confirmText="Remove"
      />

      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-3xl md:text-4xl font-bold mb-2 text-black">
          My Profile
        </h1>
      </div>

      <form onSubmit={handleSubmit(onSubmit)}>
        <section className="max-w-6xl mb-10">
          <h2 className="text-lg text-primary mb-6">
            {loadingCompany ? "Loading company details..." : "Company Details"}
          </h2>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-10">
            {/* LEFT COLUMN */}
            <div className="space-y-6">
              <Controller
                name="companyName"
                control={control}
                render={({ field }) => (
                  <FormInput type="text" label="Company Name" {...field} disabled  />
                )}
              />
              <Controller
                name="displayName"
                control={control}
                render={({ field }) => (
                  <FormInput type="text" label="Contact Person" {...field} />
                )}
              />
              <Controller
                name="contactNumber"
                control={control}
                render={({ field }) => (
                  <FormInput type="text" label="Contact Number" {...field} />
                )}
              />
              <Controller
                name="email"
                control={control}
                render={({ field }) => (
                  <FormInput
                    type="email"
                    label="Email Address"
                    isMandatory
                    {...field}
                  />
                )}
              />
              <Controller
                name="resetPassword"
                control={control}
                render={({ field }) => (
                  <FormInput
                    type="password"
                    label="Reset Password"
                    placeholder="Leave empty to keep current password"
                    {...field}
                  />
                )}
              />
            </div>

            {/* RIGHT COLUMN - VAT + Clients */}
            <div className="space-y-6">
              <Controller
                name="vatNumber"
                control={control}
                render={({ field }) => (
                  <FormInput type="text" label="VAT No" {...field} />
                )}
              />

              {role === "accountant" && (
                <div>
                  <h3 className="text-lg font-semibold text-gray-700 mb-3">
                    Clients
                  </h3>
                  <div className="space-y-3">
                    {companies.length === 0 ? (
                      <p className="text-gray-500 text-sm">
                        No clients linked yet.
                      </p>
                    ) : (
                      companies.map((client) => (
                        <div key={client.companyId} className="relative transition-all">
                          <div
                            className={`absolute inset-0 rounded-md transition-all ${
                              client.companyId === selectedCompanyId
                                ? "ring-2 ring-primary ring-offset-1"
                                : ""
                            }`}
                          ></div>

                          <FormInput
                            type="text"
                            value={client.companyName}
                            readOnly
                            label=""
                            className="w-full pr-16"
                          />

                          <div className="absolute inset-y-0 right-3 flex items-center gap-2">
                            <button
                              type="button"
                              className={`${
                                client.companyId === selectedCompanyId
                                  ? "text-primary"
                                  : "text-gray-600 hover:text-primary"
                              }`}
                              onClick={() => handleSelectCompany(client)}
                            >
                              <Eye className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              className="text-red-500 hover:text-red-700"
                              onClick={() => confirmRemoveCompany(client)}
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </section>

        <div className="flex justify-end mt-8">
          <FormButton label="Update" type="submit" />
        </div>
      </form>
    </div>
  );
}

export async function sendAccountantLeftEmail({
  clientEmail,
  clientName,
  accountantName,
  companyName,
}: {
  clientEmail: string;
  clientName: string;
  accountantName: string;
  companyName: string;
}) {
  try {
    const res = await fetch(
      "https://europe-west1-ftsm-web-platform.cloudfunctions.net/sendTemplateEmailEndpoint",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          template: "accountantLeftClient",
          to: clientEmail,
          subject: "Your Accountant Has Left Your Company",
          variables: {
            clientName,
            accountantName,
            companyName,
          },
        }),
      }
    );

    const data = await res.json();

    if (!res.ok) {
      throw new Error(data.error || "Failed to send email");
    }

    return data;
  } catch (err) {
    console.error("Email sending failed:", err);
    throw err;
  }
}
