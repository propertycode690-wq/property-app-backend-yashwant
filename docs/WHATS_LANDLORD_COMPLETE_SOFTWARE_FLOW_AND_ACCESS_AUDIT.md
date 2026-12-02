# WHATS LANDLORD — COMPLETE SOFTWARE FLOW & ROLE-BASED ACCESS AUDIT

**Audit Type:** Strictly Read-Only Architecture, Workflow, Permission & Security Audit  
**Repository Root:** `property-app/` (`backend/` + `expo/`)  
**Git State (Verified):** Branch `main` (`2c93581`), tracking `origin/main`; untracked `README.md` in root; no nested `.git` repository inside `expo/`.  
**Credential Policy:** No real passwords, JWT secrets, or `.env` tokens are included in this document.

> **Evidence Classification Key:**  
> - **Verified:** Directly observed in source files inspected during this audit.  
> - **Inferred:** Deduced from code structure/control flow without runtime execution.  
> - **Unknown / Unverified:** Not determinable from static source inspection alone.

---

## 1. Executive Summary

WhatsLandlord is a multi-role property management platform composed of a **NestJS 11 + Prisma 6 + MySQL 8** backend (`backend/`) and an **Expo 58 + Expo Router** universal frontend (`expo/`) supporting Web, Android, and iOS.

### Key Architectural Findings (Verified)
1. **Multi-Role Design:** Seven `UserRole` enum values exist in `backend/prisma/schema.prisma`: `SUPER_ADMIN`, `ADMIN`, `PROPERTY_MANAGER`, `OWNER`, `TENANT`, `STAFF`, and `COLLECTION`.
2. **Core CRUD & Billing Flows Exist:** Properties, units, tenants, leases, leasing pipeline (leads/applications/screenings), invoices, payments, maintenance requests/work orders, documents, notifications, communications (per-user-pair direct chat), and company settings have real NestJS controllers, services, and Prisma models.
3. **Critical Security & Isolation Gaps:**
   - **Privilege Escalation in `users`:** `PROPERTY_MANAGER` can create or promote users to `ADMIN` via `POST /api/v1/users` and `PATCH /api/v1/users/:id`.
   - **Cross-Tenant Summary Leak:** `GET /api/v1/billing/superadmin-summary` allows `ADMIN` and `PROPERTY_MANAGER` to read platform-wide metrics across all companies.
   - **Tenant Self-Payment Bypass:** `POST /api/v1/payments` allows `TENANT` to directly record a `PAID` `RentPayment` and reduce `tenant.balance` without payment-gateway verification.
   - **Missing `RolesGuard` in `communications`:** Any authenticated company user (including `TENANT` and `STAFF`) can call `POST /api/v1/communications/broadcasts` and mark other users' conversations read (`PATCH /api/v1/communications/conversations/:id/read`).
   - **Suspended Users Can Still Login:** `AuthService.login` / `validateUser` does not check `User.isVerified`, so suspended/revoked accounts still receive valid JWTs.
   - **IDOR Gaps on Single-Record & Aggregate Endpoints:** Several endpoints (`GET /api/v1/maintenance/:id`, `GET /api/v1/invoices/:id`, `GET /api/v1/payments/:id`, `GET /api/v1/leases/:id`, `GET /api/v1/billing/dashboard`, `GET /api/v1/billing/audit-ledger`, `GET /api/v1/billing/monthly-rent`) enforce `companyId` but omit `ownerId`, `managerId`, or `tenantUserId` checks.
   - **Client-Side Role Spoofing & Offline Demo Fallbacks:** Frontend routes accept `?role=...` query params and offline login/signup fallbacks that switch UI portals without JWT verification (though backend API calls still require a valid JWT).

---

## 2. Project Architecture

### 2.1 Backend Architecture (`backend/`)
- **Bootstrap (`backend/src/main.ts`):**
  - Global prefix: `/api/v1`
  - Security middleware: `helmet()`, strict allowlist CORS (`backend/src/config/cors.config.ts`)
  - Global validation: `ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true })`
- **Core Infrastructure (`backend/src/app.module.ts`):**
  - Global `ConfigModule`, `DatabaseModule` (`PrismaService`), `HealthModule` (`GET /api/v1/health`)
  - Global `APP_FILTER` (`GlobalExceptionFilter`) and `APP_INTERCEPTOR` (`LoggingInterceptor`)
- **Guards & Decorators (`backend/src/common/`):**
  - `JwtAuthGuard`: Passport JWT (`@Public()` bypasses)
  - `CompanyScopeGuard`: Requires `user.companyId` and blocks cross-company `companyId` in `params`/`body`/`query` (`SUPER_ADMIN` bypasses)
  - `RolesGuard`: Enforces `@Roles(...)` (`SUPER_ADMIN` bypasses)
  - `@CurrentUser()`, `@Roles()`, `@Public()`
- **Feature Modules (`backend/src/modules/`):**
  - `auth`, `users`, `properties`, `tenants`, `leases` (`LeasesController` + `LeasingController`), `billing`, `maintenance`, `documents`, `communications`, `notifications`, `settings`

### 2.2 Frontend Architecture (`expo/`)
- **Routing (`expo/src/app/`):** Expo Router file-based routing.
  - Root layout (`_layout.tsx`): Loads `Nohemi` font family, mounts `<Stack>` and `<GlobalNavigationDrawer />`.
  - Auth routes (`(auth)/`): `login.tsx`, `signup.tsx`, `forgot-password.tsx`.
  - Tab layout (`(tabs)/_layout.tsx`): `dashboard.tsx`, `properties.tsx`, `rent.tsx`, `tenants.tsx`, `more.tsx` (hidden tab).
  - Standalone routes: `admin.tsx`, `owner.tsx`, `tenant.tsx`, `staff.tsx`, `collection-dashboard.tsx`, `leasing.tsx`, `maintenance.tsx`, `documents.tsx`, `reports.tsx`, `settings.tsx`, `notifications.tsx`, `communications.tsx`, `profile.tsx`, `ai-assistant.tsx`, `invoices.tsx`, `payments.tsx`, `rent-ledger.tsx`, `property/[id].tsx`, `staff/*`.
- **Portals & Shared Components (`expo/src/components/wll/`):**
  - `OwnerPortal.tsx`, `TenantPortal.tsx`, `StaffPortal.tsx`, `CollectionPortal.tsx`, `CompanySettings.tsx`, `LeasingModule.tsx`, `CollectionPaymentsModule.tsx`, `RentLedgerModule.tsx`, `TenantInvoicesModule.tsx`, `GlobalNavigationDrawer.tsx`, `BrandHeader.tsx`, `AIAssistant.tsx`.
- **State Management & API Client:**
  - `expo/src/config/api.ts`: `apiFetch` injects `Authorization: Bearer <token>` from `@whatslandlord_access_token`.
  - `expo/src/store/roleStore.ts`: Active role (`@whatslandlord_user` on web) and portal sub-menu state.
  - `expo/src/store/permissionsStore.ts`: Client-side RBAC matrix (`@whatslandlord_rbac_matrix_v1` in `AsyncStorage`).
  - `expo/src/store/pmStore.ts`: Local `AsyncStorage` (`@whatslandlord_pm_store_v1`) cache/fallback store.
  - `expo/src/store/drawerStore.ts`, `currencyStore.ts`.

---

## 3. Complete User Role Inventory

All 7 roles defined in `backend/prisma/schema.prisma` (`enum UserRole`, L21–29):

| Role (`UserRole`) | Purpose (Verified) | Account Creation | Login & JWT Payload | Company Link | Post-Login Dashboard (Frontend) | Accessible Modules (Frontend / Backend) | Key Restrictions |
|---|---|---|---|---|---|---|---|
| **`SUPER_ADMIN`** | Platform-wide administrator across companies | Seed (`prisma/seed.ts`) or `POST /users` by existing admin | `POST /auth/login`; JWT `{ sub, email, role, companyId }` | Optional `companyId` (`Company?`) | `/admin` -> `/(tabs)/dashboard?role=super_admin` | Full backend access (`RolesGuard` & `CompanyScopeGuard` bypass); Frontend PM/Admin tabs + SaaS KPIs + Settings | None in `RolesGuard`/`CompanyScopeGuard` |
| **`ADMIN`** | Company-level administrator | `POST /users` (or seed) | `POST /auth/login`; JWT `{ sub, email, role, companyId }` | Required `companyId` for `CompanyScopeGuard` | `/(tabs)/dashboard` (PM/Admin view) | Same `@Roles` as `PROPERTY_MANAGER` + `ADMIN` in all controllers; Settings (`Company Profile`, `Users & Roles`) | Scoped to `user.companyId` by `CompanyScopeGuard` |
| **`PROPERTY_MANAGER`** | Operational manager of assigned properties, tenants, leases, billing, maintenance | Public `POST /auth/register` or `POST /users` | `POST /auth/login`; JWT `{ sub, email, role, companyId }` | `companyId` (created if `companyName` passed on register) | `/(tabs)/dashboard` | Properties, Units, Tenants, Leases, Leasing, Billing, Maintenance, Documents, Communications, Reports, Settings | `Properties` & `GET /tenants` & `GET /leases` & `GET /invoices` scoped by `managerId` |
| **`OWNER`** | Property investor/owner viewing portfolio, financials, and maintenance | Public `POST /auth/register` or `POST /users` | `POST /auth/login`; JWT `{ sub, email, role, companyId }` | `companyId` (optional on register if no `companyName`) | `/owner` -> `<OwnerPortalContent />` | Properties (`READ`), Leases (`READ`), Leasing leads/apps (`READ`), Billing owner-summary (`READ`), Maintenance (`READ`), Documents (`READ`/`CREATE`), Communications, Reports, Profile | Cannot mutate properties, tenants, leases, invoices, or settings |
| **`TENANT`** | Resident viewing lease, paying rent, submitting maintenance & gate passes | Public `POST /auth/register` or `POST /tenants` or `POST /users` | `POST /auth/login`; JWT `{ sub, email, role, companyId }` | `companyId` + `Tenant.userId` | `/tenant` -> `<TenantPortalContent />` | `GET /tenants/me`, `GET /leases`, `GET /invoices`, `GET/POST /payments`, `GET/POST /maintenance`, `GET/POST/PATCH/DELETE /tenants/services/gate-passes`, `GET/PATCH /tenants/services/packages`, `GET/POST /documents`, `Communications` (PM only), `Notifications` | Backend restricts list queries to `user.id` / `tenant.userId` |
| **`STAFF`** | Maintenance technician handling work orders and package deliveries | `POST /users` or `POST /maintenance/staff` (default password `'Staff@123'`) | `POST /auth/login`; JWT `{ sub, email, role, companyId }` | `companyId` | `/staff` -> `<StaffPortalContent />` | `GET/PATCH /maintenance`, `GET/PATCH /maintenance/work-orders`, `POST/PATCH /tenants/services/packages`, `Communications` (PM only), `Notifications`, `Profile` | Cannot create/delete properties, tenants, leases, invoices, or settings |
| **`COLLECTION`** | Rent collection & delinquency agent | `POST /users` (or seed) | `POST /auth/login`; JWT `{ sub, email, role, companyId }` | `companyId` | `/collection-dashboard` -> `<CollectionPortalContent />` | `GET /properties`, `GET/POST /tenants`, `GET /leases`, `GET/POST/PATCH /invoices`, `GET/POST /payments`, `GET /billing/*`, `GET /documents`, `Notifications` | Cannot delete properties/tenants/leases/invoices or manage users/settings |

---

## 4. Role-Permission Matrix

Legend: `FULL` | `READ` | `CREATE` | `UPDATE` | `DELETE` | `LIMITED` | `NO ACCESS` | `UNKNOWN`  
*(Reflects actual **backend** authorization unless noted; frontend-only discrepancies are detailed in Section 10.)*

| Module | Feature / Action | SUPER_ADMIN | ADMIN | PROPERTY_MANAGER | OWNER | TENANT | STAFF | COLLECTION |
|---|---|---|---|---|---|---|---|---|
| **Dashboard** | PM/Admin/Collection Dashboard (`GET /billing/dashboard`) | FULL | FULL | LIMITED (company-wide leak) | LIMITED (company-wide leak) | NO ACCESS | NO ACCESS | READ |
| **Dashboard** | SuperAdmin Summary (`GET /billing/superadmin-summary`) | FULL | FULL (cross-tenant leak) | FULL (cross-tenant leak) | NO ACCESS | NO ACCESS | NO ACCESS | NO ACCESS |
| **Dashboard** | Owner Summary (`GET /billing/owner-summary`) | FULL | FULL | READ | READ (`ownerId` scoped) | NO ACCESS | NO ACCESS | READ |
| **Properties** | List / View (`GET /properties`, `GET /properties/:id`) | FULL | FULL | LIMITED (`managerId`) | READ (`ownerId`) | NO ACCESS | NO ACCESS | READ |
| **Properties** | Create / Update / Delete (`POST/PATCH/DELETE /properties*`) | FULL | FULL | LIMITED (`managerId`) | NO ACCESS | NO ACCESS | NO ACCESS | NO ACCESS |
| **Buildings** | Separate Building entity | NOT IMPLEMENTED | NOT IMPLEMENTED | NOT IMPLEMENTED | NOT IMPLEMENTED | NOT IMPLEMENTED | NOT IMPLEMENTED | NOT IMPLEMENTED |
| **Units** | List (`GET /properties/:id/units`) | FULL | FULL | LIMITED (`managerId`) | READ (`ownerId`) | NO ACCESS | NO ACCESS | READ |
| **Units** | Create / Update / Delete (`POST/PATCH/DELETE /properties/units*`) | FULL | FULL | LIMITED (`managerId`) | NO ACCESS | NO ACCESS | NO ACCESS | NO ACCESS |
| **Tenants** | List (`GET /tenants`) | FULL | FULL | LIMITED (`managerId`) | NO ACCESS | NO ACCESS (`GET /tenants/me` only) | NO ACCESS | READ |
| **Tenants** | View / Update / Delete (`GET/PATCH/DELETE /tenants/:id`) | FULL | FULL | FULL (company-wide; no `managerId`) | NO ACCESS | NO ACCESS | NO ACCESS | READ (`GET` only) |
| **Tenants** | Create (`POST /tenants`) | FULL | FULL | FULL | NO ACCESS | NO ACCESS | NO ACCESS | CREATE |
| **Tenants** | Gate Passes (`/tenants/services/gate-passes*`) | FULL | FULL | FULL | NO ACCESS | LIMITED (own profile) | NO ACCESS | READ |
| **Tenants** | Packages (`/tenants/services/packages*`) | FULL | FULL | FULL | NO ACCESS | LIMITED (read/update own) | CREATE / UPDATE | READ |
| **Owners** | Dedicated Owners CRUD API | NOT IMPLEMENTED | NOT IMPLEMENTED | NOT IMPLEMENTED | NOT IMPLEMENTED | NOT IMPLEMENTED | NOT IMPLEMENTED | NOT IMPLEMENTED |
| **Leases** | List (`GET /leases`) | FULL | FULL | LIMITED (`managerId`) | READ (`ownerId`) | READ (own) | NO ACCESS | READ |
| **Leases** | View / PDF (`GET /leases/:id`, `GET /leases/:id/pdf`) | FULL | FULL | READ (company-wide) | READ (company-wide IDOR) | READ (own) | NO ACCESS | READ |
| **Leases** | Create / Update / Delete (`POST/PATCH/DELETE /leases*`) | FULL | FULL | FULL (no `managerId`) | NO ACCESS | NO ACCESS | NO ACCESS | NO ACCESS |
| **Leasing** | Leads & Applications (`/leasing/leads*`, `/leasing/applications*`) | FULL | FULL | FULL (company-wide) | READ (company-wide) | NO ACCESS | NO ACCESS | NO ACCESS |
| **Leasing** | Screenings (`/leasing/screenings*`) | FULL | FULL | FULL (company-wide) | NO ACCESS | NO ACCESS | NO ACCESS | NO ACCESS |
| **Rent / Billing** | Invoices List (`GET /invoices`) | FULL | FULL | LIMITED (`managerId`) | READ (`ownerId`) | READ (own) | NO ACCESS | READ |
| **Rent / Billing** | Invoices Create / Update / Late-Fee (`POST/PATCH /invoices*`) | FULL | FULL | FULL (no `managerId`) | NO ACCESS | NO ACCESS | NO ACCESS | CREATE / UPDATE |
| **Rent / Billing** | Invoices Delete (`DELETE /invoices/:id`) | FULL | FULL | FULL | NO ACCESS | NO ACCESS | NO ACCESS | NO ACCESS |
| **Rent / Billing** | Payments List (`GET /payments`) | FULL | FULL | LIMITED (leak via tenant leases) | LIMITED (leak via tenant leases) | READ (own) | NO ACCESS | READ |
| **Rent / Billing** | Record Payment (`POST /payments`) | FULL | FULL | FULL | NO ACCESS | CREATE (self-marks PAID!) | NO ACCESS | CREATE |
| **Rent / Billing** | Audit Ledger & Monthly Rent (`GET /billing/audit-ledger`, `/monthly-rent`) | FULL | FULL | READ (company-wide) | READ (company-wide leak) | NO ACCESS | NO ACCESS | READ |
| **Maintenance** | List Requests (`GET /maintenance`) | FULL | FULL | LIMITED (`managerId`) | READ (`ownerId`) | READ (own) | READ (company-wide) | NO ACCESS |
| **Maintenance** | View Single Request (`GET /maintenance/:id`) | FULL | FULL | READ (company-wide) | READ (company-wide) | READ (company-wide IDOR!) | READ (company-wide) | NO ACCESS |
| **Maintenance** | Create Request (`POST /maintenance`) | FULL | FULL | FULL | NO ACCESS | CREATE (own `tenantId`) | NO ACCESS | NO ACCESS |
| **Maintenance** | Work Orders (`GET/PATCH /maintenance/work-orders*`) | FULL | FULL | FULL (no `managerId`) | READ | NO ACCESS | LIMITED (list scoped, `PATCH` IDOR) | NO ACCESS |
| **Maintenance** | Staff List / Create (`GET/POST /maintenance/staff`) | FULL | FULL | FULL | READ (`GET` only) | NO ACCESS | NO ACCESS | NO ACCESS |
| **Documents** | List / Download (`GET /documents*`) | FULL | FULL | READ | READ (company-wide) | LIMITED (own + Policies) | NO ACCESS | READ |
| **Documents** | Upload / Create (`POST /documents*`) | FULL | FULL | CREATE | CREATE | CREATE (IDOR on foreign IDs) | NO ACCESS | NO ACCESS |
| **Documents** | Delete (`DELETE /documents/:id`) | FULL | FULL | DELETE | NO ACCESS | NO ACCESS | NO ACCESS | NO ACCESS |
| **Notifications** | Read / Mark Read (`GET/PATCH /notifications*`) | FULL (own) | FULL (own) | FULL (own) | FULL (own) | FULL (own) | FULL (own) | FULL (own) |
| **Communications** | Direct Chat (`GET /communications`, `POST .../messages`) | FULL | FULL | FULL | FULL | LIMITED (PM only) | LIMITED (PM only) | LIMITED (unlisted in `getAllowedChatRoles`) |
| **Communications** | Broadcasts (`POST /communications/broadcasts`) | FULL | FULL | FULL | FULL (missing `RolesGuard`) | FULL (missing `RolesGuard`!) | FULL (missing `RolesGuard`!) | FULL (missing `RolesGuard`!) |
| **Reports** | Backend Reports API | NOT IMPLEMENTED | NOT IMPLEMENTED | NOT IMPLEMENTED | NOT IMPLEMENTED | NOT IMPLEMENTED | NOT IMPLEMENTED | NOT IMPLEMENTED |
| **Settings** | Company Settings (`GET/PUT /settings`) | FULL | FULL | FULL | NO ACCESS | NO ACCESS | NO ACCESS | NO ACCESS |
| **User Mgmt** | Users CRUD (`GET/POST/PATCH/DELETE /users*`) | FULL | FULL | FULL (can create/promote `ADMIN`!) | NO ACCESS | NO ACCESS | NO ACCESS | NO ACCESS |
| **Company Mgmt** | Backend Companies CRUD | NOT IMPLEMENTED | NOT IMPLEMENTED | NOT IMPLEMENTED | NOT IMPLEMENTED | NOT IMPLEMENTED | NOT IMPLEMENTED | NOT IMPLEMENTED |

---

## 5. Module-by-Module Functionality Audit

### A. Dashboard
- **Frontend:** `expo/src/app/(tabs)/dashboard.tsx` switches by role (`super_admin`, `property_manager`, `owner`, `tenant`, `staff`, `collection`).
- **Real vs Mocked:**
  - `super_admin` KPIs, Occupancy, MRR, Total Collected, Role Breakdown, and Recent Properties fetch `GET /api/v1/billing/superadmin-summary`. However, `INITIAL_SAAS_COMPANIES` (`dashboard.tsx:50-93`) and company create/suspend/delete are **local-only React state** (no backend API).
  - `property_manager` fetches `GET /api/v1/properties` and `GET /api/v1/billing/monthly-rent`, with `pmStore` and hardcoded chart datasets (`INCOME_EXPENSE_DATA`, `REVENUE_GROWTH_DATA`, `OCCUPANCY_TREND_DATA`) as fallback.
  - `OwnerPortal.tsx` fetches `GET /api/v1/billing/owner-summary`, `GET /api/v1/properties`, `GET /api/v1/billing/audit-ledger`.
  - `CollectionPortal.tsx` fetches `GET /api/v1/billing/dashboard` with `INITIAL_OVERDUE_ACCOUNTS` / `INITIAL_TRANSACTIONS` fallback.

### B. Properties and Buildings
- **Database (`schema.prisma`):** `Property` (`companyId`, `ownerId`, `managerId`) -> `PropertyUnit[]` (`propertyId`). There is **no separate `Building` model** in Prisma.
- **Backend (`properties.controller.ts`, `properties.service.ts`):** Full CRUD for properties and units.
- **Frontend (`(tabs)/properties.tsx`, `property/[id].tsx`, `OwnerPortal.tsx`):** Wired to `/api/v1/properties` with `pmStore` fallback.

### C. Tenants & Tenant Services
- **Database (`schema.prisma`):** `Tenant` (`companyId?`, `userId?`), `VisitorPass`, `PackageDelivery`.
- **Backend (`tenants.controller.ts`, `tenants.service.ts`):** CRUD for tenants, `GET /tenants/me`, and CRUD for `/tenants/services/gate-passes` and `/tenants/services/packages`.
- **Frontend:** `(tabs)/tenants.tsx` (PM/Admin) and `TenantPortal.tsx` (Tenant, matched to `loggedInUser` email/`tenantProfile.id`).

### D. Owners
- **Backend:** No dedicated `owners` module; owners are `User` records with `role = OWNER` linked via `Property.ownerId`. `GET /api/v1/users` (PM/Admin) manages users; `GET /api/v1/billing/owner-summary` aggregates owner financials.
- **Frontend:** `OwnerPortal.tsx` renders Dashboard, Properties, Financials (live `audit-ledger`), Statements (`INITIAL_STATEMENTS` mock), Distributions (`INITIAL_DISTRIBUTIONS` mock), Maintenance, Documents, Reports.

### E. Leases & Leasing Pipeline
- **Backend:**
  - `LeasesController` (`/api/v1/leases*`): CRUD + server-generated PDF (`GET /leases/:id/pdf` via `pdf-builder.util.ts`).
  - `LeasingController` (`/api/v1/leasing/*`): CRUD for `Lead`, `LeaseApplication` (with `/approve` and `/reject`), and `TenantScreening`.
- **Frontend:** `LeasingModule.tsx` (`leasing.tsx`) is wired to all `/api/v1/leases` and `/api/v1/leasing/*` endpoints.

### F. Billing and Rent
- **Backend (`billing.controller.ts`, `billing.service.ts`, `financial-calculator.ts`):**
  - Invoices (`GET/POST/PATCH/DELETE /invoices`, `GET /invoices/:id/late-fee-preview`)
  - Payments (`GET/POST /payments`, `POST /payments/quote`)
  - Aggregates (`owner-summary`, `dashboard`, `superadmin-summary`, `audit-ledger`, `monthly-rent`)
- **Frontend:** `(tabs)/rent.tsx`, `CollectionPaymentsModule.tsx`, `TenantInvoicesModule.tsx`, `RentLedgerModule.tsx`.

### G. Maintenance
- **Backend (`maintenance.controller.ts`, `maintenance.service.ts`):** `MaintenanceRequest` + `WorkOrder` CRUD + `/maintenance/staff`.
- **Frontend:** `maintenance.tsx` (PM/Admin), `StaffPortal.tsx` (Staff), `TenantPortal.tsx` (Tenant requests), `OwnerPortal.tsx`.

### H. Documents
- **Backend (`documents.controller.ts`, `documents.service.ts`):** `StoredDocument` metadata + multipart upload (`/documents/upload`) + download (`/documents/:id/download`) + delete.
- **Frontend:** `documents.tsx` wired to `/api/v1/documents*`.

### I. Notifications
- **Backend (`notifications.controller.ts`, `notifications.service.ts`):** `GET /notifications`, `PATCH /notifications/read-all`, `PATCH /notifications/:id/read` strictly scoped to `user.id`. Note: No automatic notification-creation service is invoked when rent/maintenance events occur (only `Notification` read/mark-read endpoints exist).
- **Frontend:** `notifications.tsx`, `BrandHeader.tsx`, `OwnerPortal.tsx`, `StaffPortal.tsx`, `TenantPortal.tsx` all fetch `/api/v1/notifications`.

### J. Settings & User Management
- **Backend:** `SettingsController` (`GET/PUT /settings` for `CompanySetting`) and `UsersController` (`GET/POST/PATCH/DELETE /users*` and `PATCH /users/:id/status`).
- **Frontend:** `CompanySettings.tsx` (`settings.tsx`) exposes `Company Profile` & `Users & Roles` (`View`, `Edit`, `Delete`) only to `isAdminOrPm`, and `Profile` & `Notifications` to all roles. `profile.tsx` persists `fullName`, `phone`, `email`, `entityName`, `taxId`, `payoutBankAccount` via `PATCH /api/v1/auth/me` and password via `POST /api/v1/auth/change-password`.

### K. Additional Modules
- **Communications (`communications.controller.ts`, `communications.tsx`):** Per-user-pair `ChatConversation` (`participantAId`, `participantBId`) + `ChatMessage` (`senderUserId`) + `BroadcastRecord`. Frontend shows Direct Chat only (`New Broadcast` and `History` tabs removed from UI).
- **Reports (`reports.tsx`):** Aggregates `/api/v1/properties`, `/tenants`, `/payments`, `/maintenance/requests` client-side and exports CSV/Excel/PDF (`exportFile.ts`); `INITIAL_EXPORT_LOGS` is local-only.
- **AI Assistant (`ai-assistant.tsx`, `AIAssistant.tsx`):** Frontend-only hardcoded keyword matcher; no backend endpoint.

---

## 6. Complete User Journeys

1. **Journey 1 — Property Manager:**  
   Registration (`POST /auth/register`) -> Login (`POST /auth/login`) -> PM Dashboard (`/dashboard`) -> Create Property & Units (`POST /properties`, `POST /properties/:id/units`) -> Create Tenant (`POST /tenants`) -> Create Lease (`POST /leases`) -> Create Invoice & Record Payment (`POST /invoices`, `POST /payments`).  
   **Status:** **IMPLEMENTED** (with missing `managerId` check on `POST /tenants` and `POST /leases`).

2. **Journey 2 — Owner:**  
   Login (`POST /auth/login`) -> Owner Dashboard (`OwnerPortal.tsx`, `GET /billing/owner-summary`) -> View Assigned Properties (`GET /properties` filtered by `ownerId`) -> View Units -> View Tenants? **STOP:** `GET /tenants` returns `403 Forbidden` for `OWNER` (`OWNER` is not in `@Roles` on `TenantsController`) -> View Financials (`GET /billing/audit-ledger` works, but leaks company-wide entries!).  
   **Status:** **PARTIALLY IMPLEMENTED** (Statements & Distributions tabs in `OwnerPortal.tsx` still use `INITIAL_STATEMENTS` / `INITIAL_DISTRIBUTIONS` mocks).

3. **Journey 3 — Tenant:**  
   Account Creation (`POST /auth/register` or `POST /tenants`) -> Login -> Tenant Dashboard (`TenantPortal.tsx`) -> View Own Profile (`GET /auth/me`, `GET /tenants/me`) -> View Lease (`GET /leases`) -> View Invoices (`GET /invoices`) -> Record Payment (`POST /payments`, **unverified self-payment**) -> Maintenance Request (`POST /maintenance`) -> Documents (`GET /documents`).  
   **Status:** **PARTIALLY IMPLEMENTED** (payment gateway not integrated; `POST /payments` trusts client).

4. **Journey 4 — Staff:**  
   Account created by Admin/PM (`POST /users` or `POST /maintenance/staff`) -> Login -> Staff Dashboard (`StaffPortal.tsx`) -> View Assigned Work Orders (`GET /maintenance/work-orders`) -> Update Status (`PATCH /maintenance/work-orders/:workOrderId`).  
   **Status:** **PARTIALLY IMPLEMENTED** (backend lacks `assignedUserId === user.id` check on `PATCH /maintenance/work-orders/:workOrderId`; `StaffPortal.tsx` uses `INITIAL_STAFF_TASKS` fallback).

5. **Journey 5 — Collection Agent:**  
   Account created by Admin/PM (`POST /users`) -> Login -> Collection Dashboard (`CollectionPortal.tsx`, `GET /billing/dashboard`) -> View Overdue Invoices & Payments (`GET /invoices`, `GET /payments`) -> Record Payment / Create Invoice (`POST /payments`, `POST /invoices`).  
   **Status:** **PARTIALLY IMPLEMENTED** (no `COLLECTION` demo pill on login screen; `mapUserRoleToAppRole` in `roleStore.ts` lacks `'collection'` case; `CollectionPortal.tsx` relies partly on `INITIAL_OVERDUE_ACCOUNTS` fallback).

6. **Journey 6 — Super Admin:**  
   Login (`POST /auth/login`) -> Super Admin Dashboard (`GET /billing/superadmin-summary`) -> User & Role Management (`GET/POST/PATCH/DELETE /users*`) -> Company Settings (`GET/PUT /settings`) -> SaaS Company Creation/Deletion (`dashboard.tsx`).  
   **Status:** **PARTIALLY IMPLEMENTED** (SaaS Company CRUD in `dashboard.tsx` is **FRONTEND ONLY** / local state; no backend `CompaniesController`).

---

## 7. Authentication Flow (Verified)

1. **Registration (`POST /api/v1/auth/register`):** `@Public()`. `AuthService.register` restricts self-registration via `ALLOWED_PUBLIC_REGISTRATION_ROLES` (`PROPERTY_MANAGER`, `OWNER`, `TENANT`), hashes password with `bcryptjs` (salt rounds `10`), optionally creates a `Company` if `companyName` is provided, and returns `{ accessToken, user }`.
2. **Login (`POST /api/v1/auth/login`):** `@Public()`. `AuthService.validateUser` looks up user by normalized email and verifies `bcrypt.compare(pass, user.passwordHash)`. **Gap:** `user.isVerified` is never checked, so suspended/revoked users can log in.
3. **JWT Strategy (`backend/src/modules/auth/strategies/jwt.strategy.ts`):** Extracts Bearer token, validates signature using `app.jwt.secret`, re-fetches user via `usersService.findById(payload.sub)`, and attaches `{ id, email, fullName, role, companyId, company }` to `request.user`.
4. **Frontend Token Storage (`expo/src/config/api.ts`):** Stores JWT in `AsyncStorage` (`@whatslandlord_access_token`) and user JSON in `@whatslandlord_user`.

---

## 8. Authorization Flow (Verified)

Backend controllers apply `@UseGuards(JwtAuthGuard, CompanyScopeGuard, RolesGuard)` in order (except `NotificationsController` which uses only `JwtAuthGuard`, `AuthController` which uses `@Public()` + `JwtAuthGuard`, and `CommunicationsController` which omits `RolesGuard`):
1. `JwtAuthGuard` validates the JWT unless `@Public()` is present.
2. `CompanyScopeGuard` requires `user.companyId` (bypassed for `SUPER_ADMIN`) and rejects mismatched `companyId` in `params`, `body`, or `query`.
3. `RolesGuard` checks `user.role` against `@Roles(...)` (bypassed for `SUPER_ADMIN`).
4. **Service-level checks are inconsistent:** Some methods check `ownerId`/`managerId`/`tenantUserId` (`PropertiesService.findAll`, `LeasesService.findAll`), while single-record `findOne` and aggregate methods (`BillingService.getDashboardStats`, `getAuditLedger`, `getMonthlyRentSummary`, `MaintenanceService.findOne`, `LeasesService.findOne`) only check `companyId`.

---

## 9. Multi-Company Data Isolation

- **Company Creation:** Created via `POST /api/v1/auth/register` (when `companyName` is passed) or `prisma/seed.ts`. A user belongs to at most one `Company` (`User.companyId`).
- **Hierarchy:** `Company` -> `Property` (`companyId`, `ownerId?`, `managerId?`) -> `PropertyUnit` -> `Lease` -> `RentInvoice` / `RentPayment`.
- **Cross-Company Protections:** `CompanyScopeGuard` prevents non-`SUPER_ADMIN` users from passing another company's `companyId`.
- **Cross-Company & IDOR Risks Identified:**
  1. `GET /api/v1/billing/superadmin-summary` exposes global data across all companies to `ADMIN` and `PROPERTY_MANAGER`.
  2. `POST /api/v1/properties` (`ownerId`, `managerId`), `POST /api/v1/leasing/leads` (`propertyId`), `POST /api/v1/leasing/applications` (`propertyId`, `unitId`), `POST /api/v1/leasing/screenings` (`applicationId`, `tenantId`), `POST /api/v1/maintenance/:id/work-orders` (`assignedUserId`), and `POST /api/v1/documents` (`propertyId`, `tenantId`, `leaseId`) do **not** validate that referenced foreign IDs belong to `companyId`.
  3. `POST /api/v1/tenants` (`tenants.service.ts:151-283`) leaves `companyId` `undefined` in nested checks when `SUPER_ADMIN` relies on `unitId` inference, and never sets `Tenant.companyId`.

---

## 10. Frontend vs Backend Permission Comparison

| Role | Frontend Visibility | Backend Permission | Result |
|---|---|---|---|
| **All Roles** | `?role=super_admin` / `/admin` / `/owner` / `/tenant` / `/staff` routes switch UI role client-side (`dashboard.tsx:1632`) | Backend enforces JWT `user.role` on guarded endpoints | **UI Bypass / API Blocked** (except `communications` & `notifications` without `RolesGuard`) |
| **All Roles** | `permissionsStore.ts` RBAC matrix (`@whatslandlord_rbac_matrix_v1`) | Not synced to backend; backend uses `@Roles(...)` | **Client-Side Only** |
| **TENANT / STAFF** | `communications.tsx` hides `New Broadcast` & `History` tabs | `CommunicationsController` lacks `RolesGuard`; `POST /communications/broadcasts` open to all | **HIGH Gap (UI hides, API allows)** |
| **PROPERTY_MANAGER** | `CompanySettings.tsx` shows `Users & Roles` | `POST/PATCH /users` allows `PROPERTY_MANAGER` to create/promote `ADMIN` | **CRITICAL Privilege Escalation** |
| **OWNER** | `OwnerPortal.tsx` shows Financials ledger | `GET /billing/audit-ledger` returns entire company's ledger (not `ownerId` scoped) | **Data Leakage (UI & API)** |
| **COLLECTION** | `DEMO_ROLES` in `login.tsx` omits `collection` pill; `roleStore.ts` `mapUserRoleToAppRole` lacks `'collection'` | Backend `UserRole.COLLECTION` has full API access to invoices/payments/dashboard | **Frontend Mapping Gap** |

---

## 11. Implementation Status of Every Feature

| Classification | Features |
|---|---|
| **FULLY IMPLEMENTED** | Auth (`login`, `register`, `me`, `change-password`), Properties & Units CRUD, Tenants CRUD & Gate Passes/Packages, Leases CRUD + PDF, Leasing Pipeline (Leads/Apps/Screenings), Invoices & Payments CRUD, Maintenance Requests & Work Orders, Documents Upload/Download/Delete, Notifications Read/Mark-Read, Per-User Direct Chat, Company Settings & Users CRUD |
| **PARTIALLY IMPLEMENTED** | Super Admin Dashboard (KPIs live, SaaS Companies CRUD local-only), Owner Portal (Overview & Financials live, Statements & Distributions mocked), Staff Portal (tasks live + `INITIAL_STAFF_TASKS` fallback), Collection Portal (`billing/dashboard` live + `INITIAL_OVERDUE_ACCOUNTS` fallback), Reports (live data aggregation client-side, export logs local-only), Forgot Password (UI alert only) |
| **MOCKED** | `OwnerPortal.tsx` `INITIAL_STATEMENTS` & `INITIAL_DISTRIBUTIONS`; `dashboard.tsx` `DRILLDOWN_DATASETS` & chart arrays (fallback); `more.tsx` module stubs |
| **FRONTEND ONLY** | `AIAssistant.tsx` / `ai-assistant.tsx` (hardcoded keyword answers), `forgot-password.tsx`, `permissionsStore.ts` RBAC matrix, `dashboard.tsx` SaaS Companies management (`INITIAL_SAAS_COMPANIES`) |
| **BACKEND ONLY** | `POST /api/v1/communications/broadcasts` (UI removed), `POST /api/v1/communications/conversations` (auto-created on `GET`), `GET /api/v1/invoices/:id/late-fee-preview` (partially used) |
| **NOT IMPLEMENTED** | Separate `Building` entity/module, Backend `CompaniesController` (multi-company SaaS management), Automated Notification creation triggers on rent/maintenance events, Real Payment Gateway (Stripe/ACH) verification, Password Reset email/token flow |

---

## 12. Critical Bugs & Security Risks

### CRITICAL
1. **Privilege Escalation (`PROPERTY_MANAGER` -> `ADMIN`)**
   - **Module / Role:** `users` / `PROPERTY_MANAGER`
   - **File / API:** `backend/src/modules/users/users.controller.ts:43-95`, `users.service.ts:102, 158-245` (`POST /api/v1/users`, `PATCH /api/v1/users/:id`)
   - **Issue & Impact:** `PROPERTY_MANAGER` is permitted in `@Roles` and `mapRoleInput` maps `'ADMIN'` to `UserRole.ADMIN`. A manager can create an `ADMIN` account or promote themselves/others to `ADMIN`, and suspend/delete `ADMIN` accounts.
   - **Recommended Action:** Restrict `ADMIN` role assignment/modification/deletion to `SUPER_ADMIN` (or `ADMIN` with hierarchy checks) and prevent self-role-escalation.

2. **Cross-Tenant Platform Data Leak (`GET /api/v1/billing/superadmin-summary`)**
   - **Module / Role:** `billing` / `ADMIN`, `PROPERTY_MANAGER`
   - **File / API:** `backend/src/modules/billing/billing.controller.ts:125-128`, `billing.service.ts:22-124`
   - **Issue & Impact:** Allows `ADMIN` and `PROPERTY_MANAGER` to query global counts, MRR, ARR, `totalCollected`, and `recentProperties` across **all companies**.
   - **Recommended Action:** Restrict `@Roles('SUPER_ADMIN')` on `GET /api/v1/billing/superadmin-summary`.

3. **Unverified Tenant Self-Payment (`POST /api/v1/payments`)**
   - **Module / Role:** `billing` / `TENANT`
   - **File / API:** `backend/src/modules/billing/billing.controller.ts:69-82`, `billing.service.ts:343`
   - **Issue & Impact:** `TENANT` can directly call `POST /api/v1/payments` with arbitrary `amount`, immediately creating a `PAID` `RentPayment`, marking their invoice `PAID`, and reducing `tenant.balance` without payment-gateway verification.
   - **Recommended Action:** Remove `TENANT` from direct `POST /payments` `PAID` creation or require server-side payment-gateway webhook/intent verification.

4. **Missing `RolesGuard` in Communications (`POST /api/v1/communications/broadcasts`)**
   - **Module / Role:** `communications` / `TENANT`, `STAFF`, `OWNER`
   - **File / API:** `backend/src/modules/communications/communications.controller.ts:12, 73-83`
   - **Issue & Impact:** Controller omits `RolesGuard` and `@Roles(...)`; any authenticated user (including `TENANT`/`STAFF`) can send company-wide broadcasts.
   - **Recommended Action:** Add `RolesGuard` to `CommunicationsController` and restrict `POST /communications/broadcasts` to `SUPER_ADMIN`, `ADMIN`, `PROPERTY_MANAGER`.

### HIGH
5. **Suspended / Revoked Users Can Still Log In**
   - **Module / Role:** `auth` / All roles
   - **File / API:** `backend/src/modules/auth/auth.service.ts:33-78` (`POST /api/v1/auth/login`), `jwt.strategy.ts:31-43`
   - **Issue & Impact:** `isVerified` is updated by `PATCH /users/:id/status` (`Suspended`/`Revoked`), but never checked during `login` or `JwtStrategy.validate`.
   - **Recommended Action:** Reject login and JWT validation when `user.isVerified === false`.

6. **IDOR Across Single-Record & Aggregate Endpoints**
   - **Module / Role:** `maintenance`, `billing`, `leases`, `communications`, `documents` / `TENANT`, `STAFF`, `OWNER`, `PROPERTY_MANAGER`
   - **Evidence:**
     - `GET /api/v1/maintenance/:id` (`maintenance.service.ts:174-185`): `TENANT` can read other tenants' requests by ID.
     - `PATCH /api/v1/maintenance/work-orders/:workOrderId`: `STAFF` not checked against `assignedUserId === user.id`.
     - `GET /api/v1/invoices/:id`, `GET /api/v1/payments/:id`, `GET /api/v1/leases/:id`, `GET /api/v1/leases/:id/pdf`: `OWNER` & `PROPERTY_MANAGER` not checked against `ownerId`/`managerId`.
     - `GET /api/v1/billing/dashboard`, `/audit-ledger`, `/monthly-rent`: `OWNER` & `PROPERTY_MANAGER` see company-wide totals/records.
     - `PATCH /api/v1/communications/conversations/:id/read` (`communications.service.ts:562`): does not verify participant membership.
     - `POST /api/v1/documents` & `/upload`: `TENANT`/`OWNER` can attach foreign `tenantId`/`leaseId`/`propertyId`.
   - **Recommended Action:** Enforce `ownerId`, `managerId`, `tenantUserId`, `assignedUserId`, and participant checks in the corresponding service methods.

7. **Unvalidated Cross-Company Foreign Keys**
   - **Module / Role:** `properties`, `leases/leasing`, `maintenance`, `documents` / `SUPER_ADMIN`, `ADMIN`, `PROPERTY_MANAGER`
   - **Evidence:** `ownerId`/`managerId` in `properties.service.ts:149,180`; `propertyId`/`unitId`/`applicationId`/`tenantId` in `leasing.service.ts:54,136,225`; `assignedUserId` in `maintenance.service.ts`; `propertyId`/`tenantId`/`leaseId` in `documents.service.ts`.
   - **Recommended Action:** Verify referenced foreign IDs belong to `targetCompanyId` before persisting.

### MEDIUM
8. **Missing DTO Class-Validator Coverage on Several Endpoints:** Inline body types in `auth.controller.ts`, `users.controller.ts`, `billing.controller.ts` (`POST /invoices`, `PATCH /invoices/:id`, `POST /payments`), `maintenance.controller.ts` (`POST /maintenance/staff`).
9. **Default Hardcoded Password `'Staff@123'`:** Used in `users.service.ts:174` and `maintenance.service.ts:298` when password is omitted.
10. **Client-Side Role Mapping Gap (`collection`):** `expo/src/store/roleStore.ts:50-59` `mapUserRoleToAppRole()` does not map `'COLLECTION'` (falls back to `'property_manager'`), and `login.tsx` `DEMO_ROLES` omits `collection`.
11. **Offline Demo Fallback & Query-Param Role Switching:** `login.tsx` and `dashboard.tsx` allow switching UI roles locally on error/query param without token validation.

### LOW
12. **Mocked Sub-Sections & Unused Stubs:** `OwnerPortal.tsx` Statements/Distributions mocks, `more.tsx` stub modals, `AIAssistant.tsx` static answers, `forgot-password.tsx` stub.

---

## 13. Missing Workflows

1. **Multi-Company SaaS Management Backend:** No `CompaniesController`/`CompaniesService` for `SUPER_ADMIN` to create/suspend/delete companies (currently frontend-only in `dashboard.tsx`).
2. **Automated Notification Dispatch:** No service hooks creating `Notification` DB rows when invoices, payments, lease expirations, or maintenance tickets occur.
3. **Password Reset Flow:** `forgot-password.tsx` has no backend token/email endpoint.
4. **Payment Gateway Integration:** No Stripe/ACH payment intent or webhook verification before marking invoices `PAID`.
5. **Owner Statements & Payout Distributions Backend:** `OwnerPortal.tsx` Statements and Distributions are still local mock datasets.

---

## 14. Incomplete Frontend / Backend Integrations

| Feature | Frontend File | Backend File | Gap |
|---|---|---|---|
| **SaaS Companies** | `expo/src/app/(tabs)/dashboard.tsx` | Missing | Local React state only (`INITIAL_SAAS_COMPANIES`) |
| **Owner Statements & Distributions** | `expo/src/components/wll/OwnerPortal.tsx` | Missing | Uses `INITIAL_STATEMENTS` & `INITIAL_DISTRIBUTIONS` |
| **Collection Role Routing** | `expo/src/store/roleStore.ts`, `login.tsx` | `UserRole.COLLECTION` | `mapUserRoleToAppRole` lacks `'COLLECTION'`; no demo pill |
| **AI Assistant & Forgot Password** | `AIAssistant.tsx`, `forgot-password.tsx` | Missing | Frontend stubs only |
| **RBAC Matrix** | `expo/src/store/permissionsStore.ts` | `@Roles(...)` | AsyncStorage-only; not synced with backend |

---

## 15. Recommended Implementation Order

1. **Immediate Security Hardening (P0):**
   - Fix `users` role hierarchy & block `PROPERTY_MANAGER` from creating/promoting/deleting `ADMIN`.
   - Restrict `GET /api/v1/billing/superadmin-summary` to `SUPER_ADMIN`.
   - Enforce `user.isVerified` check in `AuthService.login` and `JwtStrategy.validate`.
   - Add `RolesGuard` to `CommunicationsController` and participant check to `markConversationRead`.
   - Gate `POST /api/v1/payments` so `TENANT` cannot self-mark invoices `PAID` without payment-gateway verification.
2. **IDOR & Multi-Tenant Scoping Fixes (P1):**
   - Add `ownerId`/`managerId`/`tenantUserId`/`assignedUserId` checks to `MaintenanceService.findOne`, `updateWorkOrder`, `LeasesService.findOne`/`pdf`, `BillingService.getInvoice`/`getPayment`/`getDashboardStats`/`getAuditLedger`/`getMonthlyRent`, and `DocumentsService.create`/`upload`.
   - Validate all cross-entity foreign IDs belong to `companyId`.
   - Fix `TenantsService.create` `companyId` persistence and `buildCompanyScopeWhere`.
3. **DTO Validation & Auth Hygiene (P2):**
   - Replace inline `@Body()` types with validated DTO classes; replace static `'Staff@123'` default with invite/random token flow.
4. **Complete Missing Integrations (P3):**
   - Fix `COLLECTION` mapping in `roleStore.ts`.
   - Build backend endpoints for SaaS Companies, Owner Statements/Distributions, Automated Notifications, and Password Reset.

---

## 16. Final Overall Software Readiness Assessment

- **Architecture & Feature Breadth:** **Strong Foundation** — Core property, unit, tenant, lease, leasing pipeline, billing, maintenance, document, and private direct-chat flows are implemented end-to-end with Prisma + MySQL and Expo.
- **Production Security Readiness:** **NOT PRODUCTION READY YET** — Due to the P0/P1 authorization, privilege escalation, unverified tenant self-payment, `isVerified` bypass, and IDOR gaps documented in Section 12, the backend must undergo the P0/P1 hardening steps before public/multi-tenant production deployment.
