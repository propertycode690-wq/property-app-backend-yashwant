# FINAL FIVE-ROLE RBAC AUDIT (PHASE 1 — READ-ONLY)

> **Approved Active Roles (5 Only):** `SUPER_ADMIN`, `OWNER`, `PROPERTY_MANAGER`, `STAFF`, `TENANT`
> **Deprecated Roles (Must Not Exist in Active Workflows):** `ADMIN`, `COLLECTION`
> **Status Legend:** `VERIFIED WORKING` | `PARTIALLY WORKING` | `NOT IMPLEMENTED` | `FAILED` | `NOT TESTED` | `REQUIRES APPROVAL`

---

## 1. Legacy Role (`ADMIN` & `COLLECTION`) Eradication Audit

| Layer | Status | Exact Findings |
|---|---|---|
| Prisma Schema Enum (`backend/prisma/schema.prisma:21-27`) | `VERIFIED WORKING` | `UserRole` contains strictly 5 values (`SUPER_ADMIN`, `PROPERTY_MANAGER`, `OWNER`, `TENANT`, `STAFF`). |
| Live Railway MySQL `users.role` Column | `FAILED` (`REQUIRES APPROVAL`) | `SHOW COLUMNS FROM users LIKE 'role'` reports `enum('SUPER_ADMIN','PROPERTY_MANAGER','OWNER','TENANT','STAFF','COLLECTION','ADMIN')`. **0** `ADMIN` and **0** `COLLECTION` rows currently exist in `users`. Schema migration to drop `'ADMIN'` and `'COLLECTION'` requires approval. |
| Backend Auth & Guards (`auth.service.ts:23-29,53`, `jwt.strategy.ts:17-21,49`, `users.service.ts:102`) | `VERIFIED WORKING` | Login, JWT verification, and user create/update explicitly reject `ADMIN` and `COLLECTION`. *(Minor cleanup: dead mock constant `STARTER_CONVERSATIONS` in `communications.service.ts:63` contains `"collection ledger"` text.)* |
| Expo Role Store & Permissions (`roleStore.ts:4`, `permissionsStore.ts:4-10`) | `VERIFIED WORKING` | Union types and role lists contain strictly the 5 active roles. |
| Expo UI Labels / Component Names | `PARTIALLY WORKING` | Non-functional legacy strings/identifiers remain in: `expo/src/data/paymentsStore.ts:131` (`'demo collection user'`), `expo/src/app/(tabs)/more.tsx:898` (`'Role: Platform Business Admin'`), `expo/src/app/maintenance.tsx:500-501, 1577-1610, 1725, 1741, 1782, 1935, 2016` (`"Company Admin"` switcher), `expo/src/components/wll/CompanySettings.tsx:370, 803` (`"master admin password"`), `expo/src/app/(tabs)/dashboard.tsx:56, 95, 476, 1023, 1642, 1653, 1657` (`"COMPANY ADMIN"` / `"admin@..."`), `expo/src/components/wll/CollectionPaymentsModule.tsx:35, 364`, `expo/src/components/wll/TenantInvoicesModule.tsx:299, 508`. |

---

## 2. Role Hierarchy & Permission Audit (Expected vs Current Reality)

### 2.1 `SUPER_ADMIN`
| Requirement | Status | Audit Finding |
|---|---|---|
| Create `OWNER` accounts only | `PARTIALLY WORKING` | `UsersService.createForCompany` (`users.service.ts:113-120`) enforces `SUPER_ADMIN -> OWNER` only + creates isolated `Company`. **Gap:** `PATCH /users/:id` (`updateForCompany`) allows `SUPER_ADMIN` to change roles into `SUPER_ADMIN`/other roles, `CompanySettings.tsx:777-782` Edit User modal allows all roles, and `signup.tsx:26, 74-92` + `login.tsx:166-200` allow client-side offline bypass into `super_admin`. |
| View platform-level owner/portfolio summaries (property/PM/tenant counts) | `VERIFIED WORKING` (Backend) / `FAILED` (Frontend) | `GET /api/v1/billing/superadmin-summary` returns `ownerPortfolios` cleanly in backend (`billing.service.ts:104-169`), but `dashboard.tsx:407` crashes on `p.units.reduce` when properties have units, preventing `superAdminStats` from displaying. |
| Must NOT unnecessarily expose private tenant information | `FAILED` | `SUPER_ADMIN` can access `GET /tenants`, `GET /tenants/:id` (including **`user.passwordHash`**, `idNumber`, `dob`, `govIdFile`, `incomeProofFile`), `GET /leases/:id`, `GET /leasing/screenings`, `GET /documents/:id/download`. |
| Must NOT operate as normal OWNER or PROPERTY_MANAGER | `FAILED` | **`RolesGuard` (`roles.guard.ts:34-36`) unconditionally returns `true` for `SUPER_ADMIN` across all routes.** Controllers also explicitly grant `SUPER_ADMIN` write access to properties, units, tenants, gate passes, packages, leases, leads, applications, screenings, invoices, payments, expenses, maintenance, work orders, inspections, documents, and broadcasts. Frontend gives `SUPER_ADMIN` full PM tabs/Drawer menus and `permissionsStore.ts:46,136` returns `true` unconditionally. |

### 2.2 `OWNER`
| Requirement | Status | Audit Finding |
|---|---|---|
| Create & manage own properties | `VERIFIED WORKING` (Backend) / `FAILED` (Frontend) | Backend `PropertiesController` & `PropertiesService` isolate `OWNER` by `ownerId`. Frontend `OwnerPortal.tsx:2368-2422` Add Property is a **local mock** (never calls `POST /api/v1/properties`) and property units always show `0 Units / $0 Rent`. |
| Create `PROPERTY_MANAGER` accounts only; assign & remove PMs on own properties | `PARTIALLY WORKING` | Backend `UsersService.createForCompany` blocks non-PM creation; `OwnerPortal.tsx` assign/remove PM modal calls `PATCH /properties/:id/assign-manager` cleanly. **Gaps:** (1) In shared legacy company (`otherOwnerCount > 0`), newly created unassigned PMs vanish from `GET /users` and can be hijacked by `OWNER B` via `assign-manager` (`users.service.ts:177-183`, `properties.service.ts:292-298`); (2) `PATCH/DELETE /users/:id` allows `OWNER` to edit/suspend/delete `STAFF` & `TENANT` and change PM roles; (3) `CompanySettings.tsx:777-782` Edit User exposes all roles; (4) `POST/DELETE /maintenance/staff/assign` and `PUT /settings` give `OWNER` operational PM/shared-company mutation powers. |
| Own-only visibility across all modules; never see other OWNER | `PARTIALLY WORKING` | Most read endpoints enforce `ownerId`. **Gaps:** `RentPayment` queries scope via `tenant.leases.some(...ownerId)` instead of `invoice.lease.unit.property.ownerId`; `GET /tenants/:id` leaks `user.passwordHash` and cross-owner payments; `GET /leasing/applications` leaks `TenantScreening` credit/eviction data to `OWNER`; shared-company `BroadcastRecord` & `PUT /settings` affect other owners; `OwnerPortal.tsx` shows fake "Record Payment" modal (`L1864`) and mock Statements/Distributions/Maintenance/Docs/Messages. |

### 2.3 `PROPERTY_MANAGER`
| Requirement | Status | Audit Finding |
|---|---|---|
| Access ONLY assigned properties; lose access immediately when unassigned | `VERIFIED WORKING` (Properties/Tenants/Leases/Billing/Docs/Maint Read) / `FAILED` (Specific Create/Summary/Screening Gaps) | **Critical Gaps:** (1) `GET /billing/owner-summary` (`billing.controller.ts:118-122`) omits `managerId` -> PM sees ALL owners' financial totals; (2) `POST /maintenance` (`maintenance.service.ts:79-100`) checks `companyId` only -> PM A can create tickets on Owner B/PM B properties; (3) `POST /properties` (`properties.service.ts:143,164`) allows PM to pass arbitrary `ownerId`; (4) `POST /leases` (`leases.service.ts:119-129`) allows attaching Owner B's tenant to PM A's unit; (5) `POST /expenses` (`expenses.service.ts:116-122`) allows linking Owner B's `workOrderId`; (6) `POST /maintenance/staff/assign` & `POST /maintenance/inspections` allow PM to attach Owner B's staff (or non-staff); (7) `DELETE /properties/:id` lets PM delete an Owner's property! |
| Create `TENANT` & `STAFF` within authorized scope; assign tenant->unit & staff->property/work orders | `PARTIALLY WORKING` (Backend) / `FAILED` (Frontend + Live DB) | Backend allows PM to create `TENANT` & `STAFF`, but `TenantsService.create` silently links `Tenant.userId` to existing privileged users on email match (`tenants.service.ts:203-208`). Frontend: `tenants.tsx:122` unit dropdown is empty (`p.units` vs `p.unitsList`), `maintenance.tsx:474/2123` staff dispatch shows 0 techs (`'Available'` vs `'Active'`), and Railway MySQL is missing `property_staff` table (`ERR:P2021`). |

### 2.4 `STAFF`
| Requirement | Status | Audit Finding |
|---|---|---|
| Cannot create users; see ONLY assigned properties & work orders; update authorized work orders | `PARTIALLY WORKING` (Backend) / `FAILED` (Frontend) | Backend `findAll`, `listWorkOrders`, `getOverview`, `listAssignedProperties`, `listInspections`, `updateWorkOrder`, `updateInspection` enforce `staffUserId`. **Critical Backend Gaps:** `POST/PATCH /tenants/services/packages` (`tenants.service.ts:398-444`) has **zero property/owner scoping** for `STAFF` (and `GET /packages` blocks `STAFF` with 403); `getHubData` auto-creates chats between `STAFF` and all PMs across owners in shared company; `updateWorkOrder` allows `STAFF` to overwrite `instructions`. **Frontend:** Drawer routes `STAFF` to PM's `maintenance.tsx`; `StaffPortal.tsx` calls 404 `/maintenance/requests` and has zero backend writes. |

### 2.5 `TENANT`
| Requirement | Status | Audit Finding |
|---|---|---|
| Cannot create users; own profile, lease, unit, invoices, payments, docs, maintenance, authorized chat only | `PARTIALLY WORKING` (Backend) / `FAILED` (Frontend) | **Critical Backend Gaps:** (1) `POST /maintenance` (`maintenance.service.ts:79-100`) lets `TENANT` pass ANY `propertyId` in `companyId` without checking lease ownership; (2) `DocumentsService` (`documents.service.ts:67, 120-126, 261`) lets `TENANT` read/download all `Policy`/`Notice` docs company-wide (across owners) and attach uploads to any `propertyId`; (3) `CommunicationsService.getHubData` (`:366`) auto-creates chats with all PMs company-wide across owners + shows company-wide broadcasts. **Frontend:** `TenantPortal.tsx` discards leases/maintenance, calls 404 `/maintenance/requests` & 403 `/tenants`, misparses notifications, and has zero backend writes. |

---

## 3. Critical Pre-Phase-2 RBAC & Security Defect Priority List

1. **[P0 SECURITY]** `tenants.service.ts:153`: `GET /api/v1/tenants/:id` returns **`user.passwordHash`** in the response JSON (`include: { user: true }`).
2. **[P0 SECURITY]** `tenants.service.ts:203-208`: `POST /api/v1/tenants` hijacks/links an existing `OWNER`/`PROPERTY_MANAGER`/`STAFF`/`SUPER_ADMIN` user when emails match.
3. **[P0 SECURITY]** `roles.guard.ts:34-36`: `SUPER_ADMIN` unconditional guard bypass + full operational CRUD routes + PII exposure.
4. **[P0 SECURITY]** `login.tsx:166-200`, `signup.tsx:114-117`, and broken Logout (`GlobalNavigationDrawer.tsx:105-111`, `more.tsx:652-656`, `StaffPortal.tsx:929-941`): Client auth bypass & unrevoked JWT tokens.
5. **[P0 ISOLATION]** `billing.controller.ts:118-122`, `maintenance.service.ts:79-100, 593-604, 745-751`, `properties.service.ts:143, 164`, `leases.service.ts:119-129`, `expenses.service.ts:116-122`, `tenants.service.ts:398-444`, `documents.service.ts:67, 120-126, 261`, `communications.service.ts:366, 449-452, 640-673`.
6. **[P1 HIERARCHY]** `CompanySettings.tsx:777-782` Edit User role list unrestricted; `UsersService.updateForCompany` lacks strict target/next-role constraints; `UsersController.resolveCompanyId` defaults `SUPER_ADMIN` to a single `companyId`; `GET /leasing/applications` leaks `screenings` to `OWNER`.
