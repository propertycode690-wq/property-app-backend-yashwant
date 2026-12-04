# FIVE-ROLE SECURITY AND DATA ISOLATION AUDIT — WhatsLandlord

**Audit Date:** 2026-12-03  
**Mode:** STRICT READ-ONLY (`Verification method`: static inspection of all guards, controllers, services, and Expo routes/portals; `npx jest` P0.2–P0.8 security suites verified with mocked dependencies)  
**Approved Five Active Roles:** `SUPER_ADMIN`, `OWNER`, `PROPERTY_MANAGER`, `STAFF`, `TENANT`

---

## 1. Cross-Role Isolation Verdict by Role

### A. `SUPER_ADMIN`
- **What Holds:** `RolesGuard` (`backend/src/common/guards/roles.guard.ts:15-43`) no longer bypasses `@Roles`. Operational write controllers (`tenants`, `properties`, `leases`, `leasing`, `billing` invoices/payments, `expenses`, `maintenance`, `documents`, `communications/broadcasts`) omit `SUPER_ADMIN`. Expo `owners.tsx` limits user provisioning on UI to `OWNER`, and drawer hides operational tabs.
- **Confirmed Gaps:**
  1. **`SettingsController.PUT /settings` (`backend/src/modules/settings/settings.controller.ts:10-41`, `MEDIUM`)**: Class-level `@Roles('SUPER_ADMIN', 'OWNER', 'PROPERTY_MANAGER')` permits `SUPER_ADMIN` (with `?companyId=`) to overwrite company names and late/mgmt fee policies.
  2. **`CommunicationsController` write routes (`communications.controller.ts:42,56,72`, `LOW`)**: `POST /conversations`, `POST /conversations/:id/messages`, and `PATCH .../read` still include `'SUPER_ADMIN'` in `@Roles`.
  3. **Public `/auth/register` (`auth.service.ts:17-21`, `CRITICAL`)**: Anyone can self-register as `OWNER` (creating a new company) or `PROPERTY_MANAGER`, violating `"SUPER_ADMIN creates OWNER accounts only"`.
  4. **`more.tsx` leak (`expo/src/app/(tabs)/more.tsx:598-604,1081-1126`, `HIGH`)**: Does not handle `role === 'super_admin'`, rendering the full PM menu + `+ Property / New Lease / Collect Rent / New Repair` quick dock to `super_admin`.

### B. `OWNER` (Owner-to-Owner & Private PII Isolation)
- **What Holds:** `PropertiesService`, `LeasesService`, `LeasingService` (`screenings` omitted for `OWNER`), `ExpensesService`, `DocumentsService`, `CommunicationsService`, `BillingService` (`ownerId` scoping + `getPayment` PII projection), and `TenantsService.findOne` (KYC redaction) isolate Owner A vs Owner B across reads and block `PROPERTY_MANAGER` assignment across owners.
- **Confirmed Gaps:**
  1. **`PropertiesService.findOne` KYC PII Leak (`backend/src/modules/properties/properties.service.ts:95-108`, `CRITICAL`)**: `GET /api/v1/properties/:id` includes `{ units: { include: { leases: { include: { tenant: true } } } } }` with **no `select` projection**, exposing `idNumber`, `dob`, `govIdFile`, `incomeProofFile`, and `monthlyIncome` of active tenants to `OWNER`!
  2. **Terminated-Lease Cross-Owner Leak (`tenants.service.ts:40-53`, `billing.service.ts`, `MEDIUM`)**: `TenantsService.findAll/findOne` (`ownerId`) and `BillingService.buildScopedPaymentWhere` (`{ invoiceId: null, tenant: { leases: { some: ... } } }`) filter by `leases: { some }` **without** `status: 'ACTIVE'`. If a tenant moved from Owner A (`TERMINATED` lease) to Owner B (`ACTIVE` lease), Owner A retains access to that tenant's profile and unlinked payments.
  3. **Same-Company PM Visibility (`users.service.ts:192-198`, `LOW`)**: When only 1 owner exists in a `companyId` (`otherOwnerCount === 0`), `OWNER` sees all PMs in the company regardless of property assignment.
  4. **`SettingsController.PUT /settings` (`settings.controller.ts:11`, `HIGH`)**: Allows `PROPERTY_MANAGER` to mutate company fee rules (`mgmtFeePct`, `lateFeeAmount`) belonging to the `OWNER`.
  5. **`OwnerPortal.tsx` Fallback & Unwired Features (`HIGH`)**: Falls back to all `pmStore` properties if name match yields `0`; hardcodes `activeMaintenanceOrders = 0`, charts, statements, distributions, and documents; exposes `'Resident Portal Simulator'` via `more.tsx`? (Restricted to `isOwner` hiding, check `more.tsx`).

### C. `PROPERTY_MANAGER`
- **What Holds:** Assigned `managerId` scoping enforced across `PropertiesService` (blocks `dto.ownerId` spoofing), `LeasesService`, `ExpensesService`, `MaintenanceService`, `BillingService`, `DocumentsService`, `CommunicationsService`. `GlobalNavigationDrawer` hides `Owners` from PM.
- **Confirmed Gaps:**
  1. **PM Can Create & Delete Whole Properties (`properties.controller.ts:59,181`, `HIGH`)**: Allows PM to `POST /properties` (`ownerId: null` orphan property!) and `DELETE /properties/:id`, whereas hierarchy policy designates `OWNER` as property owner/controller. (Also `expo/.../properties.tsx:543` still sends `ownerId` -> 403 ignored silently.)
  2. **Newly Created Unleased Tenants & Unassigned Staff Disappear (`TenantsService.findAll:26-39`, `MaintenanceService.listStaff:494-501`, `UsersService.buildActorVisibilityWhere:220-238`, `HIGH`)**: Because PM read queries require `leases.some` / `staffAssignments.some`, any tenant or staff just created without a lease/property immediately vanishes from PM's lists (`[]`)!
  3. **Leasing Records with `propertyId: null` Hidden (`leasing.service.ts:30-36, 151-157`, `MEDIUM`)**: Leads/applications created without a `propertyId` are excluded when `managerId` is set.
  4. **`UpdateTenantDto` silently drops fields (`tenants.service.ts:377-416`, `MEDIUM`)**; `TenantsService.create` allows double-leasing a unit (`L355`).

### D. `STAFF`
- **What Holds:** `MaintenanceService` scopes requests (`workOrders: { some: { assignedUserId } }`), work orders (`assignedUserId`), inspections (`inspectorId`), and dispatch (`PropertyStaff` verification); `TenantsService.listPackages` scopes by `staffAssignments`; `CommunicationsService` restricts `STAFF` contacts strictly to PMs of assigned properties.
- **Confirmed Gaps:**
  1. **Staff Rejected Reason Enum Bug (`StaffPortal.tsx:793`, `HIGH`)**: Rejecting a work order sends `status: 'CANCELLED'`, which is not in `MaintenanceStatus` (`OPEN | IN_PROGRESS | SCHEDULED | COMPLETED`).
  2. **Staff Can Edit WorkOrder `actualCost` & `instructions` (`maintenance.service.ts:395, 427-430`, `MEDIUM`)**: `updateWorkOrder` blocks `STAFF` from reassigning `assignedUserId` only, not changing `actualCost` (which feeds Owner financial expenses!) or `instructions`.
  3. **`listAssignedProperties` Ignores Direct WorkOrders (`maintenance.service.ts:698-711`, `MEDIUM`)**: Only checks `PropertyStaff`, ignoring properties where staff has assigned work orders/inspections.
  4. **Expo `StaffPortal` Sign Out Broken on Web (`StaffPortal.tsx:1025-1037`, `HIGH`)** and fallback `'Marcus Vance'` profile shown before `/auth/me` loads.

### E. `TENANT`
- **What Holds:** `LeasesService`, `BillingService`, `MaintenanceService`, `TenantsService` (`getMyProfile`, `gatePasses`), and `DocumentsService` (`Policy`/`Notice` scoped to tenant's properties) isolate tenants from each other cleanly when leases are active.
- **Confirmed Gaps:**
  1. **Terminated Tenants Retain Portal Capabilities (`maintenance.service.ts:90-113`, `documents.service.ts:62-73,127-137`, `communications.service.ts:100,123,135`, `MEDIUM`)**: Lease checks use `leases: { some: { tenantId } }` without `status: { in: ['ACTIVE', 'EXPIRING_SOON'] }`. Past/evicted/terminated tenants can still submit maintenance requests, upload documents, read building notices, and message PMs.
  2. **Self-Registered Tenant Is Unusable (`auth.service.ts:114-140`, `HIGH`)**: Public signup as `TENANT` without `companyName` creates a `User` with `companyId = null` and no `Tenant` row -> `CompanyScopeGuard` blocks all APIs with `403`.
  3. **`TENANT` Cannot Pay Rent Online (`TenantPortal.tsx:1154-1235` + `billing.controller.ts:87`, `CRITICAL`)**: Backend `POST /payments` allows `PROPERTY_MANAGER` only; Expo `TenantPortal` runs a fake 2.6s timer and displays a fake receipt.
  4. **`TENANT` Can Mutate `lockerCode` (`tenants.service.ts:708`, `LOW`)**: `PATCH /tenants/services/packages/:id` allows `TENANT` to overwrite `lockerCode` instead of pickup confirmation only.

---

## 2. Frontend Bypass & Session Hygiene Risks (`CRITICAL` / `CONFIRMED`)

| Defect | Files / Lines | Reproduction Path | Severity |
|---|---|---|---|
| **Native/Unauth Role Spoofing** | `roleStore.ts:50-63`, `admin.tsx`, `owner.tsx`, `staff.tsx`, `tenant.tsx`, `staff/*.tsx`, `dashboard.tsx:1768-1793` | `getAuthenticatedRoleSync()` returns `null` on native (no `localStorage`). Visiting `/admin`, `/owner`, `/staff/*`, or `/(tabs)/dashboard?role=super_admin` switches portal UI without login. | **CRITICAL** |
| **12 Unguarded Routes** | `leasing.tsx`, `reports.tsx`, `documents.tsx`, `communications.tsx`, `notifications.tsx`, `profile.tsx`, `settings.tsx`, `ai-assistant.tsx`, `invoices.tsx`, `payments.tsx`, `rent-ledger.tsx`, `property/[id].tsx` | Direct URL navigation lets `TENANT`/`STAFF` open PM financial reports (`reports.tsx`), leasing screening UI (`leasing.tsx`), and broadcast composer (`communications.tsx`). | **HIGH** |
| **Stale Cache Persists After Logout** | `roleStore.ts:132-150`, `pmStore.ts:204`, `paymentsStore.ts:33`, `OwnerPortal.tsx`, `TenantPortal.tsx` | Logout does not wipe `@wll_pm_store_v2` or `@whatslandlord_payments_records_v1`; Owner/Tenant portals lack any Sign Out button. | **CRITICAL** |
