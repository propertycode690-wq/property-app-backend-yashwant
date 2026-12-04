# DATABASE DATA CLEANUP PLAN (PHASE 1 — REQUIRES EXPLICIT APPROVAL)

> **CRITICAL STOP GATE:** **NO data has been deleted, modified, or migrated.**
> Before Phase 3 cleanup can run, you MUST:
> 1. Confirm the database target below is **Dev/Staging** and safe to clean (or stop if Production).
> 2. Confirm exact per-record disposition (especially `users`, `companies`, and `sumitsahi585@gmail.com`).
> 3. Approve creating a fresh verified `mysqldump` backup immediately before cleanup.

---

## 1. Connected Database Target & Environment Inspection

| Attribute | Observed Value | Status |
|---|---|---|
| Config File | `backend/.env` | Verified |
| `DATABASE_URL` Host | `turntable.proxy.rlwy.net:38299/railway` (**Remote Railway MySQL**) | `REQUIRES APPROVAL` — Is this Staging/Dev or Production? |
| `NODE_ENV` | `development` | Observed in `backend/.env` |
| Existing Local Backup File | `propertyappdb_backup_20261202_1536.sql` (dated 2026-12-02) | **Stale** — MUST create a fresh backup before Phase 3 cleanup |
| Schema Drift Found (Read-Only) | (1) `property_staff` table is **MISSING** (`ERR:P2021`); (2) `users.role` enum still contains `'COLLECTION'`, `'ADMIN'` | `REQUIRES APPROVAL` (Phase 2 additive migration plan) |

---

## 2. Complete Live Database Inventory (All 24 Models / MySQL Tables)

| Table / Model | Total Records | Test / Demo Records | Real / Unknown / Required Records | Proposed Action |
|---|---:|---:|---:|---|
| `companies` (`Company`) | 1 | 0 | 1 (`comp-default-001` "WhatsLandlord") | **RETAIN** (Required system company & settings parent) — `REQUIRES APPROVAL` |
| `company_settings` (`CompanySetting`) | 1 | 0 | 1 (`0d903be7-...` on `comp-default-001`) | **RETAIN** (Required application config) — `REQUIRES APPROVAL` |
| `users` (`User`) | 10 | 8 | 1 Required (`SUPER_ADMIN`) + 1 Unknown (`sumitsahi585@gmail.com`) | **RETAIN `usr-superadmin-001` (`superadmin@gmail.com`)**; Propose **DELETE 8 test/demo accounts** (or selectively retain 5 Quick Login accounts if desired) + **CONFIRM `sumitsahi585@gmail.com`** — `REQUIRES APPROVAL` |
| `properties` (`Property`) | 2 | 2 | 0 | **PROPOSE DELETE** (`App1`, `PMtest1`) — `REQUIRES APPROVAL` |
| `property_units` (`PropertyUnit`) | 4 | 4 | 0 | **PROPOSE DELETE** (`App-103`, `App-105`, `PMtest-1`, `PMtest-2`) — `REQUIRES APPROVAL` |
| `property_staff` (`PropertyStaff`) | *MISSING (`P2021`)* | — | — | Table missing on Railway; requires additive Phase 2 migration |
| `tenants` (`Tenant`) | 5 | 4 | 1 Unknown (`App Tenant` / `sumitsahi585@gmail.com`) | **PROPOSE DELETE 4 test/demo** + **CONFIRM `App Tenant`** — `REQUIRES APPROVAL` |
| `leases` (`Lease`) | 0 | 0 | 0 | No action needed |
| `maintenance_requests` (`MaintenanceRequest`) | 0 | 0 | 0 | No action needed |
| `work_orders` (`WorkOrder`) | 0 | 0 | 0 | No action needed |
| `rent_invoices` (`RentInvoice`) | 0 | 0 | 0 | No action needed |
| `rent_payments` (`RentPayment`) | 0 | 0 | 0 | No action needed |
| `expenses` (`Expense`) | 0 | 0 | 0 | No action needed |
| `stored_documents` (`StoredDocument`) | 0 | 0 | 0 | No action needed |
| `property_inspections` (`PropertyInspection`) | 0 | 0 | 0 | No action needed |
| `leads` (`Lead`) | 0 | 0 | 0 | No action needed |
| `lease_applications` (`LeaseApplication`) | 0 | 0 | 0 | No action needed |
| `tenant_screenings` (`TenantScreening`) | 0 | 0 | 0 | No action needed |
| `visitor_passes` (`VisitorPass`) | 0 | 0 | 0 | No action needed |
| `package_deliveries` (`PackageDelivery`) | 0 | 0 | 0 | No action needed |
| `notifications` (`Notification`) | 0 | 0 | 0 | No action needed |
| `chat_conversations` (`ChatConversation`) | 7 | 7 | 0 | **PROPOSE DELETE** (all 7 have `"Start a conversation"` and 0 messages) — `REQUIRES APPROVAL` |
| `chat_messages` (`ChatMessage`) | 0 | 0 | 0 | No action needed |
| `broadcast_records` (`BroadcastRecord`) | 0 | 0 | 0 | No action needed |
| `_health_checks` (`HealthCheck`) | 0 | 0 | 0 | Preserve table; no rows to delete |

---

## 3. Exact Row-by-Row Classification & Dependency Analysis

### 3.1 `users` (10 Total — 0 `ADMIN`, 0 `COLLECTION`)
| ID | Email | Full Name | Role | Classification | Reasoning & Proposed Action |
|---|---|---|---|---|---|
| `usr-superadmin-001` | `superadmin@gmail.com` | `Super Admin` | `SUPER_ADMIN` | **REQUIRED** | Primary platform `SUPER_ADMIN` login. **MUST RETAIN.** |
| `c321df2c-...` | `owner@gmail.com` | `owner` | `OWNER` | **Test/Demo** | Matches Quick Login demo button in `login.tsx`. Shares `comp-default-001` with `owner2`. Referenced by `Property App1.owner_id`. Proposed: **DELETE** (or retain if clean-start Quick Login demo is desired — confirm). |
| `0f258aef-...` | `owner2@gmail.com` | `owner2@gmail.com` | `OWNER` | **Test/Demo** | Duplicate second test owner sharing `comp-default-001`, owns 0 properties. Proposed: **DELETE**. |
| `10f8af48-...` | `propertymanager@gmail.com` | `propertymanager` | `PROPERTY_MANAGER` | **Test/Demo** | Matches Quick Login demo button. Referenced by `Property.manager_id` on `App1` & `PMtest1`. Proposed: **DELETE** (or retain if clean-start demo is desired — confirm). |
| `84de5cd3-...` | `staff@gmail.com` | `staff` | `STAFF` | **Test/Demo** | Matches Quick Login demo button; 0 work orders. Proposed: **DELETE**. |
| `ac80d57b-...` | `tenant@gmail.com` | `tenant` | `TENANT` | **Test/Demo** | Matches Quick Login demo button; 0 leases, 0 invoices. Proposed: **DELETE**. |
| `1c6f05b8-...` | `lala@gmail.com` | `radhe Doe` | `TENANT` | **Test/Demo** | Manual test tenant (`radhe Doe` / `lala@gmail.com`); 0 leases. Proposed: **DELETE**. |
| `6605c972-...` | `radhe@gmail.com` | `radhe shyam` | `TENANT` | **Test/Demo** | Manual test tenant (`radhe shyam`); 0 leases. Proposed: **DELETE**. |
| `362dfcc4-...` | `after@gmail.com` | `after app` | `TENANT` | **Test/Demo** | Manual test tenant (`after app`); 0 leases. Proposed: **DELETE**. |
| `510d3863-...` | `sumitsahi585@gmail.com` | `App Tenant` | `TENANT` | **Unknown / Personal Gmail** | Looks like a developer's personal Gmail (`sumitsahi585@gmail.com`) used during mobile testing (`App Tenant`, 0 leases). **REQUIRES EXPLICIT APPROVAL before deleting.** |

### 3.2 `properties` (2 Total) & `property_units` (4 Total)
- `ac5dbcbe-9624-4439-90e1-2fb904187d1c` (`App1`, Indore) + units `App-103` (`VACANT`), `App-105` (`OCCUPIED` despite **0** leases — inconsistent state!). Clearly mobile test data.
- `adcd3726-1189-4cfe-8ae2-05f6c3e02a7a` (`PMtest1`, `owner_id = NULL`!) + units `PMtest-1` (`VACANT`), `PMtest-2` (`OCCUPIED` despite **0** leases — inconsistent state!). Clearly PM test data.
- **Cascade impact**: Deleting these 2 `properties` automatically cascades and deletes the 4 `property_units` (`ON DELETE CASCADE`). Financial tables (`leases`, `rent_invoices`, `rent_payments`, `expenses`, `maintenance_requests`, `work_orders`) all have **0 rows**, so no financial records are affected.

### 3.3 `tenants` (5 Total) & `chat_conversations` (7 Total)
- All 5 `tenants` rows have **0 leases**, **0 invoices**, **0 payments**, **0 balance**, **0 maintenance requests**, **0 visitor passes**, **0 package deliveries**. Deleting them leaves zero broken financial links.
- All 7 `chat_conversations` rows have `"Start a conversation"` and **0 `chat_messages`**.

### 3.4 Reversibility & Safety Guarantee
- **Reversibility:** Deleting rows is **destructive inside the live DB** and is reversible **ONLY** by restoring from a verified `mysqldump` snapshot taken immediately prior to execution.
- **Preserved Structure:** Zero `DROP TABLE`, `TRUNCATE`, `ALTER`, or schema-destructive commands will be executed; all 24 tables, columns, indexes, constraints, `companies` (`comp-default-001`), `company_settings`, and `usr-superadmin-001` are preserved.

---

## 4. Proposed Cleanup SQL (DO NOT RUN UNTIL APPROVED)

*(Option A shown below cleans ALL test/demo business data and test users while preserving `comp-default-001`, `company_settings`, and `usr-superadmin-001`. Option B preserves the 4 standard demo role users `owner@gmail.com`, `propertymanager@gmail.com`, `staff@gmail.com`, `tenant@gmail.com` if you still want Quick Login accounts.)*

```sql
-- STEP 0: Take & verify fresh backup BEFORE connecting for cleanup:
-- mysqldump -h turntable.proxy.rlwy.net -P 38299 -u <user> -p --single-transaction --routines --triggers railway > railway_pre_cleanup_backup.sql

START TRANSACTION;

-- 1. Remove placeholder auto-created chat conversations (0 messages exist)
DELETE FROM chat_conversations;

-- 2. Remove test properties (cascades to the 4 inconsistent test property_units)
DELETE FROM properties
WHERE id IN (
  'ac5dbcbe-9624-4439-90e1-2fb904187d1c', -- App1
  'adcd3726-1189-4cfe-8ae2-05f6c3e02a7a'  -- PMtest1 (owner_id IS NULL)
);

-- 3. Remove unleased test tenant profiles (approve/exclude '84c6624e-215d-4712-a460-32f5d4ca6ae9' if keeping sumitsahi585@gmail.com)
DELETE FROM tenants
WHERE id IN (
  '5d7d8819-720c-4262-ba4b-6adb575ce84c', -- tenant@gmail.com
  '5581d39b-5101-4f3e-9632-550fbf730cab', -- radhe Doe
  '33c7dcb8-d587-459f-a387-dc8375efd1c9', -- radhe shyam
  '13ba8ed2-4af7-4d2b-864f-717d07373cbf', -- after app
  '84c6624e-215d-4712-a460-32f5d4ca6ae9'  -- App Tenant (sumitsahi585@gmail.com - REQUIRES CONFIRMATION)
);

-- 4. Remove test/demo users EXCEPT required SUPER_ADMIN ('usr-superadmin-001')
-- (Exclude any demo account the user chooses to keep)
DELETE FROM users
WHERE id <> 'usr-superadmin-001'
  AND email IN (
    'owner@gmail.com',
    'owner2@gmail.com',
    'propertymanager@gmail.com',
    'staff@gmail.com',
    'tenant@gmail.com',
    'lala@gmail.com',
    'radhe@gmail.com',
    'after@gmail.com',
    'sumitsahi585@gmail.com' -- REQUIRES EXPLICIT USER CONFIRMATION
  );

-- Verify remaining counts before COMMIT:
SELECT COUNT(*) AS companies_remaining FROM companies;
SELECT id, email, role FROM users;
SELECT COUNT(*) AS properties_remaining FROM properties;
SELECT COUNT(*) AS tenants_remaining FROM tenants;

-- COMMIT only after reviewing verified counts (or ROLLBACK on mismatch)
COMMIT;
```

---

## 5. User Approval Checklist Required Before Phase 3

Please confirm explicitly:
1. Is `turntable.proxy.rlwy.net:38299/railway` a **Dev/Staging** database safe to clean after backup?
2. Should `sumitsahi585@gmail.com` (`App Tenant`) be **deleted** or **kept**?
3. Should the 4 standard demo accounts (`owner@gmail.com`, `propertymanager@gmail.com`, `staff@gmail.com`, `tenant@gmail.com`) be **deleted** (clean slate with only `superadmin@gmail.com`, so you create real `OWNER`s fresh) or **kept**?
