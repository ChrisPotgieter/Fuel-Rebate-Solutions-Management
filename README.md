# Fuel Rebate Solution Management (FTSM / FRSM) Web Platform

A web platform for recording, managing and reporting fuel transactions across **farming, mining and depot** operations. Companies track fuel purchases and dispenses, keep stock levels accurate with FIFO costing, and generate the reports needed to claim fuel rebates (including SARS-style reports) for themselves or their accountants.

**Stack:** React 19, TypeScript, Vite, Tailwind CSS 4, Zustand, React Hook Form + Zod, Firebase (Auth, Firestore, Cloud Functions), PayFast (subscriptions), Resend (email), ExcelJS / jsPDF (exports).

---

## Table of contents

1. [Roles](#roles)
2. [Overall logic](#overall-logic)
3. [Pages](#pages)
4. [Project structure](#project-structure)
5. [Getting started](#getting-started)
6. [Screenshots still to add](#screenshots-still-to-add)

---

## Roles

| Role | Who | Access |
|------|-----|--------|
| **Client** | A company / farm / mine owner | Dashboard, My Profile, Vehicles, Users/Drivers, Transactions, Reports. Needs an **active subscription**. |
| **Accountant** | An accountant invited by one or more clients | Dashboard, Reports and own profile for the client companies that invited them (can switch between companies). Never blocked by the subscription check. |
| **Admin** | Platform administrator | Only My Profile and Dropdown Catalogs by default. Can **impersonate** a client company to support them, and then sees the client menu. |

Each user document stores a `role` and a `primaryCompanyId`. The role decides which sidebar items and routes are available.

---

## Overall logic

### 1. Authentication and session
- Login uses Firebase Auth email/password, protected by a server-generated **CAPTCHA** (`functions/src/auth/Captcha.ts`).
- After login, the Zustand store (`web/src/stores/useAuthStore.ts`) loads the user's Firestore profile (`users/{uid}`) and their company (`companies/{companyId}`), and keeps `uid`, `role`, `companyId` and `companyName` in memory.
- `useAuthListener` keeps the store in sync with Firebase on page refresh.

### 2. Routing and role gates (`web/src/app/routes/`)
- `RootRoutes` defines public routes (login, register, reset password, payment, privacy policy, delete account) and protected routes.
- Protected routes render inside `ProtectedLayout` (sidebar + content). Logged-out users are redirected to `/login`.
- `/my-profile` renders a different page depending on role: client `MyProfilePage`, accountant `AccountantProfilePage`, admin `AdminProfilePage`.
- Page wrappers pass `companyId` (profile company, otherwise the user id) into the Vehicles, Users, Transactions and Reports pages.

### 3. Subscription gate (clients only)
- On login a client's subscription is checked through the `checkSubscriptionStatus` Cloud Function.
- If it is inactive (or the check fails), the client is signed out and sent to `/payment`, where a PayFast subscription link can be created.
- PayFast calls back the `payfastITN` function, which activates the subscription and sends a confirmation email.
- Accountants and admins skip this check.

### 4. Impersonation (admin)
- An admin opens `/impersonate/:companyId/...`. `ImpersonationGate` starts impersonation, switches the active company in the store, and the admin sees that company exactly as a client would.
- A banner in the layout ("Viewing as client") lets the admin stop impersonating and return to their own profile.

### 5. Company data model (normalized collections)
Company setup data lives in separate Firestore collections handled by services in `web/src/features/catalog/services/`:

| Data | Service |
|------|---------|
| Vehicles | `vehicleService` |
| Drivers / users | `driverService` |
| Areas | `areaService` |
| Storage and transfer units | `unitService` |
| Product types | `productTypeService` |
| Work descriptions | `workDescriptionService` |
| Vehicle types | `vehicleTypeService` |

`companyProfileService` (in `features/profile/services`) reads and writes the whole company profile on top of these services.

### 6. Transactions and FIFO stock
Transactions (`web/src/features/transactions/services/transactionService.ts`) come in three types: **purchase**, **dispatch** (dispense) and **transfer**.

- **Purchase** adds a fuel batch (quantity, price, invoice number) to a storage/transfer unit.
- **Dispatch** consumes fuel from the unit using **FIFO** (oldest batch first), so every dispense has a correct cost per litre.
- Each transaction stores opening and closing balances; editing or deleting one **recalculates** the following transactions for that unit.
- A dispatch records the vehicle, driver, KM/hour reading, purpose (business/private) and three business reasons: **Area**, **Work type** and **Produce type**.
- Vehicle KM readings are validated so they stay consistent over time.
- Transactions can be **imported from Excel** (purchases and dispatches): `importValidateTransactions` checks the file, then `importCommitTransactions` writes it. Both are Cloud Functions that check permissions first.

### 7. Reports and exports
`web/src/features/reports/` builds reports from transactions, then transforms them into table rows and exports them (Excel, PDF and print):

- Storage unit and transfer unit reports
- Purchases and Dispensed summaries
- Driver usage and Transaction consumption
- Reason 1 (Area), Reason 2 (Work type), Reason 3 (Produce type)
- Estimated rebate report and SARS reports
- Full FRSM report (everything in one export)
- Consumption irregularity detection

### 8. Permissions
`web/src/services/permissionsService.ts` and `functions/src/permissions/` define permission sets (`Owner`, `Admin`, `Member`, `Accountant`) per company. The UI and the Cloud Functions both check them before sensitive actions. The keys used by the pages are:

| Page | Permission checked |
|------|--------------------|
| Vehicles | `canManageVehicles` |
| Users / Drivers | `canManageUsers` |
| Transactions and Excel import | `canManageTransactions` (plus `canGenerateReports` for the archive/export actions) |
| Reports | `canViewReports`, `canGenerateReports` |

Accountants are invited through `InviteAccountant` and linked to the company as a member.

### 9. Cloud Functions (`functions/src/`)

| Folder | Functions |
|--------|-----------|
| `auth` | `getCaptcha`, `registerUser`, `registerAccountant`, `inviteAccountant`, `requestPasswordReset`, `resetPassword` |
| `payments` | `createPaymentLink`, `createPayfastSubscriptionLink`, `payfastITN`, `checkSubscriptionStatus`, `testPayfastLink` |
| `email` | `sendTemplateEmailEndpoint`, `sendTestEmail` |
| `import` | `importValidatePurchases`, `importValidateDispenses`, `importCommitTransactions` |
| `permissions` | `initializeUserPermissions`, `createAccountantInvitation`, `validateUserPermissions` |

---

## Pages

### Login (all roles)
Email, password and CAPTCHA. Links to registration and password reset. Routes to the dashboard after login, or to the payment page if a client's subscription is inactive.

Route: `/login`

![Login page](docs/screenshots/login.png)

---

### Register (new client)
Company registration: industry, company name, contact person and number, email, VAT number, password and CAPTCHA. The `registerUser` function creates the user (role `client`), the company, an `owner` membership and the default owner permissions, then sends the "thank you" and "registration" emails.

Route: `/register`

![Register page](docs/screenshots/register.png)

---

### Register accountant (invited accountant)
Reached only through the invitation link emailed by a client. Without a valid invite token the page rejects the visitor and sends them to login ("Invalid invitation link").

Route: `/register/accountant?...`

> Screenshot pending: `docs/screenshots/register-accountant.png` (open it from a real invite link).

---

### Reset password (all roles)
Two steps on one route. Without a code the page asks for email and CAPTCHA and sends a reset link. With the emailed `oobCode` it shows the new password form.

Route: `/reset-password`

![Reset password page](docs/screenshots/reset-password.png)

---

### Payment / subscription (client)
Shown when a client's subscription is not active (or after registration). The page validates the payment link, asks the client to choose a subscription plan, and then redirects to PayFast to pay. An expired or invalid link sends the user back to login with an error message.

Route: `/payment`

> Screenshot pending: `docs/screenshots/payment.png` (needs a real payment link).

---

### Dashboard (client, accountant)
Fuel overview for a selectable date range:
- Total fuel purchased and dispensed
- Purchases by transfer unit and by storage unit
- Consumption by area, work type and produce type
- Fuel dispatched by user, purchases by quarter, usage by vehicle
- Tank overview with fuel-level gauges

Route: `/dashboard`

![Dashboard](docs/screenshots/dashboard.png)

---

### My Profile
What it shows depends on the role:

| Role | Content |
|------|---------|
| **Client** | Farm/company details, storage and transfer units, vehicles, users/drivers, areas, product types, work descriptions, and accountant access (invite or revoke) |
| **Accountant** | Own account details and password change, plus the list of client companies they work for (select the active company, or remove a company) |
| **Admin** | Own account details and password change |

Route: `/my-profile`

**Client**

![My Profile (client)](docs/screenshots/my-profile-client.png)

**Accountant**

![My Profile (accountant)](docs/screenshots/my-profile-accountant.png)

**Admin**

![My Profile (admin)](docs/screenshots/my-profile-admin.png)

---

### Dropdown catalogs (admin)
Admin-only management of the shared dropdown lists that clients choose from in their forms. There are three catalogs: **vehicle types**, **product types** and **work descriptions**. Each one has search, add, edit, archive and restore.

Route: `/dropdowns`

![Dropdown catalogs](docs/screenshots/dropdowns.png)

---

### Vehicles (client)
List of the company's vehicles with add, edit and archive. Requires the `canManageVehicles` permission.

Route: `/vehicles`

![Vehicles](docs/screenshots/vehicles.png)

---

### Users / Drivers (client)
List of drivers/users with add, edit and archive (an archived driver is hidden from the active list). Requires the `canManageUsers` permission.

Route: `/users`

![Users / Drivers](docs/screenshots/users.png)

---

### Transactions (client)
Main working page: view, filter, add, edit and archive purchase, dispatch and transfer transactions, and import purchases and dispatches from Excel. Uses FIFO costing and recalculates balances automatically. Requires the `canManageTransactions` permission.

Route: `/transactions`

![Transactions](docs/screenshots/transactions.png)

---

### Reports (client, accountant)
Pick a date range and report type, preview in a table, and export to Excel or PDF, or print. See [Reports and exports](#7-reports-and-exports) for the full list. Requires `canViewReports` (and `canGenerateReports` to export).

Route: `/reports`

![Reports](docs/screenshots/reports.png)

---

### Privacy policy (public)
Public privacy policy page, linked from the footer.

Route: `/privacy-policy`

![Privacy policy page](docs/screenshots/privacy-policy.png)

---

### Delete account (public)
Explains how to request account deletion (by email), what is deleted and what may be retained by law.

Route: `/delete-account`

![Delete account page](docs/screenshots/delete-account.png)

---

### Not found
Any unknown URL shows the 404 page.

---

## Project structure

```text
FTSM - Copy/
├── web/                      # React frontend (Vite)
│   └── src/
│       ├── app/              # App shell, main, routes (RootRoutes, ProtectedLayout, ImpersonationGate)
│       ├── components/
│       │   ├── layout/       # Navbar, MobileNavbar, Sidebar, Footer
│       │   └── ui/
│       │       ├── primitives/   # shadcn/radix building blocks (button, card, dialog, select, ...)
│       │       ├── forms/        # Reusable form inputs, buttons, dialogs
│       │       └── data-table/   # DynamicTable + helpers
│       ├── config/           # Firebase client config
│       ├── features/         # One folder per domain (pages + components + services)
│       ├── hooks/            # useAuth, useAuthListener
│       ├── lib/              # cn() and small helpers
│       ├── services/         # Cross-cutting services (permissions)
│       ├── stores/           # Zustand auth store + selectors
│       ├── styles/           # globals.css (Tailwind + design tokens)
│       └── types/            # Shared TypeScript types
├── functions/                # Firebase Cloud Functions
│   └── src/ auth | payments | email | import | permissions
├── docs/screenshots/         # Images used by this README
├── firestore.rules
└── firebase.json
```

### Frontend features (`web/src/features/`)

| Folder | Contents |
|--------|----------|
| `auth` | Login, request/confirm password reset, CAPTCHA image |
| `registration` | Client register, accountant register, payment |
| `dashboard` | Dashboard page, fuel charts, tank gauges, dashboard service |
| `profile` | Client/accountant/admin profile pages, field lists, form schema, company profile and password services |
| `catalog` | Dropdown catalog pages and all catalog services (vehicles, drivers, areas, units, products, work, vehicle types) |
| `transactions` | Transactions page, purchase/dispense forms, Excel import, transaction/backup services |
| `vehicles` | Vehicles page |
| `users` | Users/drivers page |
| `reports` | Reports page, report cards/filters/columns, reporting and export services |
| `settings` | Privacy policy, delete account |
| `errors` | 404 page |

---

## Getting started

### Web app

```bash
cd web
npm install
npm run dev        # http://localhost:5173
npm run build      # production build
```

### Cloud Functions

```bash
cd functions
npm install
npm run build
npm run serve      # build + Firebase emulator (functions only)
npm run deploy     # firebase deploy --only functions
```

The Firebase project is set in `.firebaserc` and `firebase.json`. Functions run in region `europe-west1`.

---

## Screenshots still to add

All pages have screenshots except the two that need a link generated by a real email or payment flow. Add them to `docs/screenshots/` using these names and replace the "Screenshot pending" notes with image links, for example `![Payment](docs/screenshots/payment.png)`:

- [ ] `register-accountant.png` (open from a real invite link)
- [ ] `payment.png` (open from a real payment link)
