# My Profile Page – Delete vs Archive Rules

This document outlines how the **My Profile** page works in the Fuel Management System (FTMS) and clarifies which items can be **deleted permanently** vs. only **archived/deactivated**.

---

## 🔎 How the My Profile Page Works

The **My Profile** page stores all the core data for a client and their operations. It has six main steps:

1. **Farm/Company Details**
   - Company name, VAT, areas (farms/mines/depos), contact info, email (login), reset password.

2. **Storage Units Details**
   - Fuel type, starting date, storage unit name, opening balance, price, tank size.  
   - Transfer vehicle details are also included (opening balance, tank size, fuel price).

3. **Vehicle Details**
   - At least one vehicle required.  
   - Registration, type (tractor, truck, etc.), opening KM/HR reading.

4. **Users/Drivers**
   - Drivers’ names (used in transaction dropdowns and reporting).

5. **Reasons for Fuel Usage**
   - Area, work descriptions (e.g., plow, harvesting, earth moving), produce types (e.g., corn, gold, iron ore).  
   - Used in dropdowns for every transaction.

6. **Accountant Access**
   - Accounting company, email(s).  
   - Invitation system links accountant to the client’s profile for reporting.

---

## 🗑️ Delete vs. Archive (Deactivate)

### ✅ Can Only Be Archived/Deactivated
These are tightly linked to **historical transactions and reports** and should not be deleted:
- **Areas / Depots**
- **Storage Units**
- **Transfer Units**
- **Vehicles**
- **Drivers**
- **Reasons (work descriptions & produce types)**

> If deleted, past reports would lose integrity.  
> **Solution:** Archive/deactivate instead of delete.  
> Profiles support “view active or all details.”

---

### ❌ Can Be Permanently Deleted
These can be removed or edited without breaking historical reporting:
- **Incorrect Transactions** → Allowed, but must recalc balances.  
- **Company Details** (contact person, VAT, email, etc.) → Editable/deletable.  
- **Accountant Access** → Can be removed/re-invited.  
- **Verification Codes / Registration Artefacts** → Only onboarding related.

---

## 📌 Design Implications
- **Transactions**: Deletions are allowed but must trigger recalculation of balances.  
- **Profile Entities** (areas, units, vehicles, drivers, reasons): Keep archived for history, never hard-delete.  
- **Contacts/credentials**: Safe to edit or delete.

---

## ✅ Summary Matrix

| Entity                  | Action Allowed        | Reason |
|--------------------------|----------------------|--------|
| Areas / Depots           | Archive only         | Needed for Reason 1 in reports |
| Storage Units            | Archive only         | Required for balances & reports |
| Transfer Units           | Archive only         | Required for balances & reports |
| Vehicles                 | Archive only         | Used in consumption & usage reports |
| Drivers                  | Archive only         | Used in dispense/usage reports |
| Reasons (work/produce)   | Archive only         | Used in dropdowns & categorisation |
| Transactions             | Delete allowed       | Errors can be removed, triggers recalculation |
| Company Details          | Delete/Edit allowed  | Updates forward-facing data only |
| Accountant Access        | Delete allowed       | Can be reinvited, no effect on history |
| Verification Codes       | Delete allowed       | Onboarding only |

---
