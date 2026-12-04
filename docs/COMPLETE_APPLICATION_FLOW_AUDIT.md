# COMPLETE APPLICATION FLOW AUDIT (PHASE 1 — READ-ONLY)

> **Audit Mode:** Strict Read-Only Codebase & Database Inspection (Zero code edits, zero DB writes, zero migrations).
> **Status Legend:** `VERIFIED WORKING` | `PARTIALLY WORKING` | `NOT IMPLEMENTED` | `FAILED` | `NOT TESTED` | `REQUIRES APPROVAL`

---

## 1. Environment, Git & Database Target Snapshot

| Check | Observed Value | Status |
|---|---|---|
| Git Branch | `main...origin/main` | `VERIFIED WORKING` |
| Recent Commits | `b82a7ce c001`, `0d27020 ooo`, `76bac95 oo` | `VERIFIED WORKING` |
| Pre-Existing Working Tree | `M backend/src/modules/p07-owner-isolation-security.spec.ts`, `M backend/src/modules/properties/properties.service.ts`, 4 P0.7 `backend/docs/OWNER_DATA_ISOLATION_*.md` reports | Preserved untouched |
| Backend DB Target (`backend/.env`) | **Remote Railway MySQL** (`turntable.proxy.rlwy.net:38299/railway`) | `REQUIRES APPROVAL` (confirm whether Staging or Production before cleanup/migrations) |
| Frontend API Target (`expo/.env`) | `http://192.168.1.137:3000` (Railway URL commented out) | Local backend active |
| Live DB Schema Parity | Missing `property_staff` table (`ERR:P2021`); `users.role` enum still includes `'COLLECTION'` and `'ADMIN'` | `FAILED` / `REQUIRES APPROVAL` |

---

## 2. End-to-End Flow Verification by Role

### 2.1 Authentication, Registration & Session Flow
- **Login (`expo/src/app/(auth)/login.tsx` -> `POST /api/v1/auth/login` -> `AuthService.login`)**: `FAILED`
  - Valid credential login works when backend is reachable (`VERIFIED WORKING` in mocked unit tests).
  - **Critical Auth Bypass (`login.tsx:166-169, 190-200`)**: On HTTP 404 or any network/timeout error, `handleSignIn()` silently calls `navigateToPortal(selectedRole)` with NO valid JWT token!
  - **Hardcoded Quick Login (`login.tsx:46-102, 209-214`)**: 5 Quick Login demo buttons pre-fill `superadmin@gmail.com`, `propertymanager@gmail.com`, `owner@gmail.com`, `tenant@gmail.com`, `staff@gmail.com` with password `'123456'`.
  - **Dead `rememberMe` UI (`login.tsx:473`)**: Checkbox state has no effect.
- **Signup (`expo/src/app/(auth)/signup.tsx` -> `POST /api/v1/auth/register` -> `AuthService.register`)**: `FAILED`
  - **Offline/Timeout Bypass (`signup.tsx:114-117`)**: On network/timeout error, `handleRegister()` silently calls `completeActivation(signupRole)` for ANY role, including `super_admin` and `staff`.
  - **Invalid Role Params (`login.tsx:502-515`, `signup.tsx:26, 74-92`)**: Allows navigating to Signup for `super_admin` and `staff`, sending `'SUPER_ADMIN'` / `'STAFF'` to `/api/v1/auth/register` while displaying label `'Tenant'` at `signup.tsx:39`.
  - **Unused `unitCode` (`signup.tsx:34, 85-92`)** & self-registered `PROPERTY_MANAGER` / `TENANT` without `companyName` receive `companyId = null` (`auth.service.ts:95-159`), immediately hitting 403 `CompanyScopeGuard` on all company-scoped endpoints.
- **Forgot Password (`expo/src/app/(auth)/forgot-password.tsx`)**: `NOT IMPLEMENTED` (`L24-30` shows a fake Alert with zero API call).
- **Logout (`GlobalNavigationDrawer.tsx:105-111`, `more.tsx:652-656`, `StaffPortal.tsx:929-941`)**: `FAILED` — never clears `@whatslandlord_access_token` or `@whatslandlord_user`, leaving old JWTs active in `apiFetch`.
- **Client Role State & Wrapper Routes (`roleStore.ts`, `staff/*.tsx`, `admin.tsx`, `owner.tsx`, `staff.tsx`, `tenant.tsx`)**: `FAILED`
  - `roleStore.ts:49-62` reads `window.localStorage` (always `null` on iOS/Android) and fails open to `'property_manager'` (`L39-47, 64-66`).
  - `expo/src/app/staff/{dashboard,tasks,completed,profile}.tsx:6` unconditionally call `roleStore.setRole('staff')` without verifying JWT role.

### 2.2 `SUPER_ADMIN` Flow
- **Dashboard (`expo/src/app/(tabs)/dashboard.tsx` -> `GET /api/v1/billing/superadmin-summary`)**: `FAILED` in UI (`VERIFIED WORKING` at backend unit test)
  - `dashboard.tsx:407` runs `(p.units || []).reduce(...)`, crashing with `TypeError` whenever any property has `units > 0` because `GET /api/v1/properties` returns `p.units` as a number and `p.unitsList` as the array! That `catch` (`L433`) aborts `setSuperAdminStats`, `setLiveProperties`, and `setLiveUnits`.
- **User Creation (`CompanySettings.tsx` -> `POST /api/v1/users`)**: `PARTIALLY WORKING`
  - Add User modal (`CompanySettings.tsx:93-100`) correctly limits `super_admin` to `Owner` only, and backend `UsersService.createForCompany` enforces `OWNER` only + auto-provisions an isolated `Company`.
  - **Bug**: `CompanySettings.tsx:777-782` Edit User modal exposes ALL roles; `UsersController.resolveCompanyId` (`users.controller.ts:28-30`) falls back to `SUPER_ADMIN`'s `companyId`, hiding owners in other companies on `GET /users` without `?companyId`; `GET /api/v1/settings` returns 403 for `SUPER_ADMIN` without `?companyId`.
- **Restriction Against Acting as Normal OWNER/PM**: `FAILED`
  - `RolesGuard` (`roles.guard.ts:34-36`) unconditionally bypasses `@Roles(...)` for `SUPER_ADMIN`, controllers grant `SUPER_ADMIN` operational CRUD, and Drawer/Tabs give `SUPER_ADMIN` every PM operational screen (`properties`, `tenants`, `rent`, `leasing`, `maintenance`, `documents`, `reports`).
  - `profile.tsx:41-42` renders `SUPER_ADMIN` as `"Resident Profile"`.

### 2.3 `OWNER` Flow
- **Assign / Remove Property Manager (`OwnerPortal.tsx:920-976, 3345-3430` -> `GET /api/v1/users?role=PROPERTY_MANAGER`, `PATCH /api/v1/properties/:id/assign-manager`)**: `VERIFIED WORKING` (in isolated company); `PARTIALLY WORKING` in shared legacy company (unassigned PMs disappear from `GET /users` when `otherOwnerCount > 0`, and unassigned PMs lack `ownerId` attribution on `User`).
- **Create / Manage Own Properties (`OwnerPortal.tsx:2368-2422`)**: `FAILED`
  - `OwnerPortal.tsx` Add Property modal is **100% local mock** (never calls `POST /api/v1/properties`).
  - `OwnerPortal.tsx:750-755, 1011-1043` never populates `storeUnits` from `p.unitsList` (every real property displays 0 Units / $0 Rent) and displays hardcoded `'Apex Property Management'` instead of `p.manager`.
- **Financial & Portfolio Visibility (`OwnerPortal.tsx:739-742`)**: `PARTIALLY WORKING`
  - `GET /billing/owner-summary`, `GET /properties`, `GET /billing/audit-ledger`, `GET /notifications` are called cleanly, **EXCEPT**:
    - `OwnerPortal` exposes a fake local-only **"Record Payment"** modal (`L1864-1997, 3644`).
    - Statements, Distributions, Maintenance, Documents, Reports, Charts, Messages in `OwnerPortal.tsx` are 100% hardcoded mocks with zero API calls.
    - `BillingService.getOwnerFinancialSummary` (`billing.service.ts:539-556`) ignores `Expense` rows (sums `WorkOrder.actualCost` only).

### 2.4 `PROPERTY_MANAGER` Flow
- **PM Dashboard (`dashboard.tsx`)**: `FAILED` — `p.units.reduce` crash (`L407`), 403 `/billing/superadmin-summary` call (`L397`), hardcoded KPIs/charts/drilldowns.
- **Assigned Property Management (`properties.tsx`)**: `PARTIALLY WORKING` — property/unit CRUD APIs exist, but mutations are fire-and-forget without awaiting `res.ok` or refreshing, `"+ Add Owner"` (`L1380, 2336`) is fake local-only, unit Status toggle is local-only, and `POST /properties` allows PM to pass arbitrary `ownerId` (`properties.service.ts:143, 164`).
- **Create TENANT & Assign Tenant to Unit (`tenants.tsx:122, 410`)**: `FAILED`
  - `tenants.tsx:122` checks `Array.isArray(p.units)` instead of `p.unitsList`, leaving the **Unit assignment dropdown permanently empty**!
  - `TenantsService.create` (`tenants.service.ts:203-208`) has an account-takeover bug if an email matches an existing privileged user, and `GET /tenants/:id` (`L153`) leaks `user.passwordHash`.
- **Create STAFF, Assign Staff to Property & Work Orders (`maintenance.tsx:474, 635, 711, 827, 2123`)**: `FAILED`
  - Live Railway DB lacks `property_staff` table (`ERR:P2021`).
  - `maintenance.tsx:474` maps staff status as `'Available'`, while the dispatch modal (`L2123`) filters `status === 'Active'` — **0 technicians appear for dispatch**.
  - `Create Work Order` (`L949`) and `Schedule Inspection` (`L954, 1324`) modals do not exist in JSX.
- **Leasing, Rent, Documents, Reports**: `PARTIALLY WORKING` / `FAILED`
  - `leasing.tsx`: 4 of 8 tabs (`Renewals`, `Move In`, `Move Out`, `Inspection Templates`) are 100% mock; Approve/Reject buttons not wired to `/applications/:id/approve|reject`.
  - `rent.tsx`: Auto-billing, Late Fee Rules Engine, Mark Paid, Delete Payment/Invoice, PDF Receipt are local mocks; `POST /payments` & `POST /invoices` silently skip backend calls if tenant lease map lookup misses.
  - `documents.tsx`: Sends fake `fileUrl` via `POST /documents` instead of multipart `POST /documents/upload`, causing `/download` to return 404.
  - `reports.tsx:204`: Calls nonexistent `GET /api/v1/maintenance/requests` (404) and has export ID underscore/hyphen mismatches.

### 2.5 `STAFF` Flow
- **Assigned Properties & Work Orders (`StaffPortal.tsx` + Drawer `maintenance.tsx`)**: `FAILED`
  - `StaffPortal.tsx:479` calls 404 `GET /api/v1/maintenance/requests` (backend exposes `/maintenance` and `/maintenance/work-orders`).
  - Never calls `GET /api/v1/maintenance/assigned-properties` or `GET /api/v1/auth/me` (hardcodes `Marcus Vance`).
  - Accept, Reject, Start, Complete, On-Duty toggle, Profile Save, Password Update are **100% local state / `setTimeout` mocks** — zero backend PATCH/POST calls.
  - **CRITICAL Privilege Leak**: Drawer `Maintenance` (`GlobalNavigationDrawer.tsx:76`) opens `/maintenance` -> `PropertyManagerMaintenanceView` for `STAFF`!

### 2.6 `TENANT` Flow
- **Self-Service Portal (`TenantPortal.tsx`)**: `FAILED`
  - `L612`: `GET /api/v1/leases` response is discarded.
  - `L615`: calls 404 `GET /api/v1/maintenance/requests` and discards it.
  - `L616`: misparses `GET /api/v1/notifications` (`Array.isArray(notifs)` instead of `notifs.items`).
  - `L618`: calls `GET /api/v1/tenants` (403 Forbidden for `TENANT`) instead of `GET /api/v1/tenants/me`.
  - Never calls `GET /api/v1/documents` or `GET /api/v1/communications`.
  - **ZERO backend writes**: Pay Rent, Autopay, Renewal, Repair Ticket, Ticket Comments, Document Upload, Messages, Visitor Pass, Profile Save, Password Reset are all 100% local state / fake timers.

---

## 3. Complete Screen-by-Screen Verification Summary

| Screen / Component | File Path | Intended Roles | Observed Status | Primary Blocker / Gap |
|---|---|---|---|---|
| Login | `expo/src/app/(auth)/login.tsx` | Public | `FAILED` | Offline/404 bypass enters any role (`L166-200`); Quick Login `'123456'` pills; invalid signup links |
| Signup | `expo/src/app/(auth)/signup.tsx` | `OWNER`, `PM`, `TENANT` | `FAILED` | Offline/timeout bypass enters any role (`L114-117`); accepts `super_admin`/`staff`; `unitCode` unused |
| Forgot Password | `expo/src/app/(auth)/forgot-password.tsx` | Public | `NOT IMPLEMENTED` | Fake Alert only; zero API |
| Tab Layout & Nav Drawer | `expo/src/app/(tabs)/_layout.tsx`, `GlobalNavigationDrawer.tsx` | 5 Active Roles | `FAILED` | `SUPER_ADMIN` gets all PM tabs/menus; `STAFF` routed to PM maintenance; `TENANT` sees PM submenus; broken Logout |
| Brand Header | `expo/src/components/wll/BrandHeader.tsx` | All | `PARTIALLY WORKING` | Misparses `/notifications` (`Array.isArray`), so bell count always 0 |
| Dashboard | `expo/src/app/(tabs)/dashboard.tsx` | 5 Active Roles | `FAILED` | `p.units.reduce` crash (`L407`) aborts live load; PM calls 403 summary; mock charts/KPIs; SuperAdmin shows PM links |
| Properties | `expo/src/app/(tabs)/properties.tsx` | `PM` (+ redirect) | `PARTIALLY WORKING` | Allows `SUPER_ADMIN`; unchecked mutations; fake `+ Add Owner`; Status toggle & View local-only |
| Tenants | `expo/src/app/(tabs)/tenants.tsx` | `PM` (+ redirect) | `FAILED` | Unit dropdown empty (`L122` `p.units` vs `p.unitsList`); mock Docs & Resident Portal; dead pagination |
| Rent & Payments | `expo/src/app/(tabs)/rent.tsx` | `PM` (+ redirect) | `PARTIALLY WORKING` | Allows `SUPER_ADMIN`; silent skip on missing lease ref; mock Auto-Billing/Late Fee/Mark Paid/Delete/Receipt |
| Deprecated More | `expo/src/app/(tabs)/more.tsx` | None (hidden) | `FAILED` | 100% mock; still reachable from `tenants.tsx:634` & `rent.tsx:990`; `"Platform Business Admin"` text; broken Logout |
| Maintenance Hub | `expo/src/app/maintenance.tsx` | `PM` (+ redirect) | `FAILED` | Leaks PM view to `STAFF`, `OWNER`, `SUPER_ADMIN`; staff `'Available'` vs `'Active'` dispatch bug; missing modals; uppercase enum bug |
| Reports | `expo/src/app/reports.tsx` | `PM` / `OWNER` | `FAILED` | Calls 404 `/maintenance/requests`; export ID mismatch falls back to `$8,000` mock data |
| Communications | `expo/src/app/communications.tsx` | All Authorized | `PARTIALLY WORKING` | Broadcast & History tabs unreachable (`L205`); no New Conversation UI; Phone/Info/Attach are fake Alerts |
| Documents | `expo/src/app/documents.tsx` | `OWNER`, `PM`, `TENANT` | `PARTIALLY WORKING` | Sends fake `fileUrl` via `POST /documents` instead of multipart `/upload` (causes 404 download); no delete |
| Notifications | `expo/src/app/notifications.tsx` | All 5 | `PARTIALLY WORKING` | `GET` & `Mark All Read` work; single Read, Delete & Clear All are local-only; enum filter mismatch |
| Profile | `expo/src/app/profile.tsx` | All 5 | `PARTIALLY WORKING` | `SUPER_ADMIN`/`STAFF` show `"Resident Profile"` (`L41-42`); fake success Alert on catch (`L170-175`); hardcoded defaults |
| Property Detail | `expo/src/app/property/[id].tsx` | `OWNER`, `PM` | `PARTIALLY WORKING` | `GET /properties/:id` works; unit uppercase status badge mismatch; Export Alert fake |
| Company Settings | `expo/src/components/wll/CompanySettings.tsx` | `SUPER_ADMIN`, `OWNER`, `PM` | `PARTIALLY WORKING` | Edit User (`L777-782`) exposes ALL roles; `STAFF`/`TENANT` fire 403 mount calls; Legal/HQ/Phone local-only |
| Leasing Pipeline | `expo/src/components/wll/LeasingModule.tsx` | `PM` | `PARTIALLY WORKING` | Leads/Screenings/Leases wired; Applications Approve/Reject & Tour/Convert fake; 4 tabs 100% mock |
| AI Assistant | `expo/src/app/ai-assistant.tsx` | Orphaned | `NOT IMPLEMENTED` | Zero API; hardcoded mock Q&A |
| Legacy Payments / Invoices | `payments.tsx`, `invoices.tsx` | Orphaned | `PARTIALLY WORKING` | Wired via stores; Edit Payment / AI Notice local-only; `"collection"`/`"11"` mock text; no route guards |
| Rent Ledger | `expo/src/app/rent-ledger.tsx` | Orphaned | `FAILED` | Crashes on search/render (`tenant` vs `tenantName`, `reference` vs `refNumber`, `balance` vs `runningBalance`) |
| Owner Portal | `expo/src/components/wll/OwnerPortal.tsx` | `OWNER` | `PARTIALLY WORKING` | Assign/Remove PM `VERIFIED WORKING`; Add Property local-only; 0 Units/$0 Rent bug; mock Record Payment & tabs |
| Staff Portal | `expo/src/components/wll/StaffPortal.tsx` | `STAFF` | `FAILED` | Calls 404 `/maintenance/requests`; zero write APIs; hardcoded `Marcus Vance`; broken Logout |
| Tenant Portal | `expo/src/components/wll/TenantPortal.tsx` | `TENANT` | `FAILED` | Discards leases/maintenance; 404 `/maintenance/requests`; 403 `/tenants`; misparses notifications; zero write APIs |
