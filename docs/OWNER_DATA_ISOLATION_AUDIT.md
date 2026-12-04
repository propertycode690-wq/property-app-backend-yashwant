# OWNER DATA ISOLATION AUDIT (PHASE 1 — READ-ONLY)

> **Live Database Context:** Currently in Railway MySQL (`turntable.proxy.rlwy.net:38299/railway`), **TWO `OWNER` accounts** (`owner@gmail.com` and `owner2@gmail.com`) BOTH share `company_id = 'comp-default-001'`, and property `PMtest1` has `owner_id = NULL`. Shared-company multi-owner isolation is therefore an active production-shaped requirement, not merely theoretical.
> **Status Legend:** `VERIFIED WORKING` | `PARTIALLY WORKING` | `FAILED` | `NOT TESTED` | `REQUIRES APPROVAL`

---

## 1. Module-by-Module Owner-to-Owner Isolation Matrix

| Area / Resource | Separate Companies (`comp-a` vs `comp-b`) | Shared Company (`comp-default-001`) | Status | Exact Root Cause / File & Line |
|---|---|---|---|---|
| **Properties & Units Read/Update/Delete** | Isolated (`CompanyScopeGuard` + `ownerId`) | Isolated (`ownerId`) | `VERIFIED WORKING` | `properties.service.ts:13-24, 89-96, 198-266, 318-427` |
| **Property Create / Assign PM** | Isolated | **`FAILED` (2 Gaps)** | `FAILED` | (1) `properties.service.ts:143, 164-170`: PM can pass forged `ownerId` of Owner B; (2) `properties.service.ts:156, 224, 293`: `ownerId: { not: ownerId }` in SQL excludes `ownerId: NULL` (`PMtest1`) and allows Owner B to claim an unassigned PM created by Owner A. |
| **Users (`PM`, `STAFF`, `TENANT`) Management** | Isolated (`CompanyScopeGuard` + new `Company` per `OWNER`) | **`FAILED` (3 Gaps)** | `FAILED` | (1) `users.service.ts:177-183`: When `otherOwnerCount > 0`, `OWNER A`'s newly created unassigned PM vanishes from `GET /users`; (2) `users.service.ts:136-150`: `OWNER` can edit/suspend/delete `STAFF` & `TENANT` and change PM roles; (3) `CompanySettings.tsx:777-782`: Edit modal exposes all roles. |
| **Tenants (`GET /tenants`, `GET /tenants/:id`, `POST /tenants`)** | Isolated on list | **`FAILED` (3 Gaps)** | `FAILED` | (1) **`tenants.service.ts:153`**: `GET /tenants/:id` leaks **`user.passwordHash`** + cross-owner payments; (2) `tenants.service.ts:203-208`: `POST /tenants` links existing `OWNER`/`PM` user by email; (3) PII (`idNumber`, `dob`, `govIdFile`, `incomeProofFile`) returned to `OWNER`. |
| **Tenant Gate Passes & Packages** | Isolated except `STAFF` | **`FAILED`** | `FAILED` | `tenants.service.ts:398-444, 591-639`: `buildServiceTenantFilter` returns `undefined` for `STAFF`, enabling `STAFF` to log/edit packages for ANY owner's tenants company-wide. |
| **Leases (`POST /leases`, `/leases/:id`)** | Isolated on read | **`FAILED`** | `FAILED` | `leases.service.ts:119-129`: `POST /leases` validates `tenantId` by `companyId` ONLY, allowing PM A to attach Owner B's tenant to PM A's property; omits direct `{ companyId }` on `Tenant`. |
| **Leasing (`leads`, `applications`, `screenings`)** | Isolated | **`PARTIALLY WORKING`** | `PARTIALLY WORKING` | `GET /leasing/applications` & `:id` (`leasing.service.ts:170, 191`) embed `screenings: true` (credit/eviction PII) to `OWNER` despite `/leasing/screenings` blocking `OWNER`. |
| **Billing: Invoices, Monthly Rent, Monthly Expenses** | Isolated | Isolated (`ownerId` / `managerId`) | `VERIFIED WORKING` | `billing.service.ts:183-240, 562-596, 766-1000` |
| **Billing: Owner Summary (`GET /billing/owner-summary`)** | Isolated for `OWNER` | **`FAILED` for `PM`** | `FAILED` | `billing.controller.ts:118-122`: **`managerId` is NEVER passed** — PM A reads financial totals across ALL owners in `comp-default-001`! Also `getOwnerFinancialSummary` ignores the `Expense` table (`billing.service.ts:539-556`). |
| **Billing: Rent Payments (`GET /payments`, `/payments/:id`, `/dashboard`, `/monthly-rent`)** | Isolated | **`FAILED` (Multi-Owner Tenant)** | `FAILED` | `billing.service.ts:292-305, 540-545, 635-648, 688-690, 787-790`: Scopes `RentPayment` via `tenant.leases.some(...ownerId)` instead of `invoice.lease.unit.property.ownerId`. |
| **Expenses (`GET`, `POST`)** | Isolated on read | **`FAILED` on `POST`** | `FAILED` | `expenses.service.ts:116-122`: PM can pass `workOrderId` belonging to Owner B / PM B (`companyId` check only). |
| **Maintenance (`GET`, `overview`, `work-orders`, `POST`, `staff/assign`, `inspections`)** | Isolated on read | **`FAILED` (4 Gaps)** | `FAILED` | (1) `maintenance.service.ts:79-100`: `POST /maintenance` lets PM & TENANT attach ANY `propertyId` in `companyId` (cross-owner); (2) `:593-604`: `assignStaffToProperty` skips cross-owner conflict check for `PROPERTY_MANAGER`; (3) `:483-488`: `listStaff` includes unfiltered `staffAssignments`; (4) `:745-751`: `createInspection` doesn't verify `inspectorId` is `STAFF` on that property. |
| **Documents (`GET`, `POST`, `/download`)** | Isolated for `OWNER`/`PM` | **`FAILED` for `TENANT`** | `FAILED` | (1) `documents.service.ts:67, 261`: `TENANT` lists/downloads ALL `Policy`/`Notice` docs company-wide (including Owner B's); (2) `documents.service.ts:114-126`: `TENANT` can link uploads to Owner B's `propertyId`. |
| **Communications (`GET`, `POST /broadcasts`)** | Isolated | **`FAILED` (3 Gaps)** | `FAILED` | (1) `communications.service.ts:366`: `TENANT` & `STAFF` auto-create chats with ALL PMs across owners; (2) `:449-452, 640-673`: `BroadcastRecord` lacks `ownerId`/`propertyId`/`managerId` -> broadcasts leak across owners; (3) stale conversations survive PM unassignment. |
| **Company Settings (`GET/PUT /settings`)** | Isolated (dedicated company) | **`FAILED` in shared company** | `FAILED` | `settings.service.ts:31-74`: Shared `companyId` means Owner A's `PUT /settings` alters Owner B's `mgmtFeePct`, `lateFeeAmount`, and `Company.name`. |
| **Notifications (`/notifications`)** | Isolated (`userId`) | Isolated (`userId`) | `VERIFIED WORKING` | `notifications.service.ts:8-36` (all queries strictly `where: { userId }`). |

---

## 2. Live Two-Owner Verification Status (`NOT TESTED` Against Live MySQL)

- **Mocked Unit Tests (`p07-owner-isolation-security.spec.ts`)**: `VERIFIED WORKING` (12 mocked unit specs covering `OWNER A` vs `OWNER B` controller/service query filters).
- **Live HTTP Integration Tests Against Two Real DB Owners (`owner@gmail.com` vs `owner2@gmail.com`)**: `NOT TESTED` — awaiting Phase 2 remediation of the shared-company & PM/TENANT/STAFF ID-tampering gaps listed above, plus live DB test execution in Phase 2/3.
