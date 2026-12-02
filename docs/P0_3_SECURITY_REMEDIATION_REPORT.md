# WHATS LANDLORD — P0.3 REMAINING AUTHORIZATION GAPS & VERIFICATION STABILIZATION REPORT

**Date:** 2026-12-02  
**Scope:** Prisma Client stabilization, `Expenses`, `Maintenance Inspections`, `Tenants`, `Leasing`, `Properties`, `Documents`, and Prisma-asserted + HTTP guard security test hardening (`expo/` untouched; zero DB migrations/push; zero commits/pushes)

---

## 1. Initial Git Safety Status

- **Branch & Remote:** `main` (`49482e4 yaskkkkkkbs`) tracking `origin/main`
- **Pre-Remediation Working Tree:** Clean (`git status -sb`, `git diff --stat`, `git diff --cached --stat` empty; no nested `expo/.git`)
- **Git Operations:** Zero commits, zero pushes, zero destructive Git commands performed.

---

## 2. Prisma Client Stabilization

- **Command Executed:** `cd backend; npx prisma generate`
- **Actual Output:** Regenerated `@prisma/client` TypeScript definitions (`index.d.ts`) including `Expense` and `PropertyInspection` models. Note: Windows DLL rename on `query_engine-windows.dll.node` reported `EPERM` due to the externally running backend process holding a file lock; however, `npx tsc --noEmit` (`TSC=0`), `npm run build` (`BUILD=0`), `npm test` (`18/18 suites, 87/87 tests`), and `npm run test:e2e` (`1/1 suite, 3/3 tests`) all passed immediately afterward.

---

## 3. Audit Findings Remediated (Root Cause, Files & Authorization Logic)

### A. Expenses Authorization (`expenses.controller.ts`, `expenses.service.ts`)
- **Root Cause:** `ExpensesController` & `ExpensesService` only filtered by `companyId`, allowing `OWNER` and `PROPERTY_MANAGER` to read/mutate company-wide expenses regardless of `ownerId`/`managerId`, and `create()` did not verify `unitId` or `workOrderId` ownership.
- **Fix Implemented:**
  - Passed `managerId` (`PROPERTY_MANAGER`) and `ownerId` (`OWNER`) into `findAll`, `findOne`, `create`, `update`, `recordPayment`, `remove`.
  - `findAll` & `findOne` enforce `property: { companyId, managerId?, ownerId? }` in Prisma `where`.
  - `create` validates `property` (`companyId` + `managerId`), `unitId` (`propertyId` + `companyId`), and `workOrderId` (`request.property.companyId`).

### B. Maintenance Inspections Authorization (`maintenance.controller.ts`, `maintenance.service.ts`)
- **Root Cause:** `listInspections`, `createInspection`, `updateInspection`, and `removeInspection` only filtered by `companyId`; `STAFF` could modify unassigned inspections, `OWNER`/`PROPERTY_MANAGER` saw all company inspections, and `unitId`/`inspectorId` were unvalidated.
- **Fix Implemented:**
  - Passed `managerId`, `ownerId`, and `staffUserId` (`inspectorId`) into `listInspections`, `createInspection`, `updateInspection`, `removeInspection`.
  - `createInspection` validates `property` (`companyId` + `managerId`), `unitId` (`propertyId` + `companyId`), and `inspectorId` (`user.companyId`).

### C. Tenants, Leasing & Properties Authorization (`tenants.controller.ts`, `tenants.service.ts`, `leasing.controller.ts`, `leasing.service.ts`, `properties.service.ts`)
- **Root Cause:**
  - `TenantsController.findOne`/`update`/`delete` omitted `resolveManagerId(user)`, and `buildCompanyScopeWhere` omitted `{ companyId }`.
  - `LeasingController` & `LeasingService` omitted `managerId`/`ownerId` scoping on leads/applications and cross-company FK validation on `propertyId`, `unitId`, `applicationId`, `tenantId`.
  - `PropertiesService.create` did not verify `dto.ownerId` and `dto.managerId` belonged to `targetCompanyId`.
- **Fix Implemented:**
  - `TenantsController` passes `resolveManagerId(user)` into `findOne`, `update`, `delete`; `buildCompanyScopeWhere` includes `{ companyId }`.
  - `LeasingController` & `LeasingService` enforce `managerId`/`ownerId` on leads/applications and validate `propertyId`, `unitId`, `applicationId`, `tenantId` belong to `companyId`.
  - `PropertiesService.create` validates `resolvedManagerId` and `dto.ownerId` belong to `targetCompanyId`.

### D. Documents Upload Tenant Isolation (`documents.controller.ts`, `documents.service.ts`)
- **Root Cause:** `TENANT` could upload under `category: 'Policy'`/`'Notice'`, pass an arbitrary `tenantId`, or attach another tenant's `leaseId`.
- **Fix Implemented:**
  - Passed `actorRole` and `uploadedByUserId` into `validateDocumentRefs`.
  - `TENANT` uploads are blocked from `'Policy'`/`'Policies'`/`'Notice'`/`'Notices'` categories (`ForbiddenException`), `tenantId` is forced to the authenticated user's own `Tenant.id`, and `leaseId` is verified with `tenant: { userId }`.

---

## 4. Strengthened Security Tests (`p03-security.spec.ts` & `tenants.service.spec.ts`)

- Added `backend/src/modules/p03-security.spec.ts` (17 tests):
  - **Prisma `where`-clause assertions (`toHaveBeenCalledWith`)** on `ExpensesService`, `MaintenanceService` inspections, `TenantsService`, `LeasingService`, `PropertiesService`, and `DocumentsService`.
  - **HTTP Guard Integration tests** using real `RolesGuard`, `CompanyScopeGuard`, and `UsersService` (`PROPERTY_MANAGER` creating `ADMIN` -> `403`, `PROPERTY_MANAGER` self-elevation -> `403`, `TENANT` `POST /expenses` -> `403`, `OWNER` `GET /expenses` forwarding `ownerId` -> `200`, `PATCH /communications/conversations/:id/read` forwarding `user.id` -> `200`).
- Updated `tenants.service.spec.ts` `findAll` assertion to include `{ companyId: 'comp-a' }` in the `OR` scope array.

---

## 5. Verification Results

| Check | Command | Actual Result |
|---|---|---|
| TypeScript | `cd backend; npx tsc --noEmit` | **PASSED** (`exit 0`) |
| Prisma Schema | `cd backend; npx prisma validate` | **PASSED** (`exit 0`) |
| NestJS Build | `cd backend; npm run build` | **PASSED** (`exit 0`) |
| Full Jest Suite | `cd backend; npm test -- --no-coverage` | **PASSED** (`18 suites, 87 tests passed`) |
| E2E Suite | `cd backend; npm run test:e2e` | **PASSED** (`1 suite, 3 tests passed`) |
| Targeted ESLint | `cd backend; npx eslint "src/modules/p03-security.spec.ts" "src/modules/expenses/*.ts" --quiet` | **PASSED** (`exit 0`) |

---

## 6. Remaining Issues & Blocked Items

1. **Payment Gateway & Webhook Verification (Blocked):** Still requires provider selection, `PAYMENT_WEBHOOK_SECRET`, and `webhook_events` schema approval.
2. **Inline `@Body()` DTO Classes:** `UsersController`, `BillingController` (`POST /invoices`, `PATCH /invoices/:id`, `POST /payments`), and `MaintenanceController` (`POST /maintenance/staff`, `inspections`) still use inline TS types instead of `class-validator` DTO classes.
3. **Windows DLL Lock on Local Backend:** Restart the running local Node backend process so its in-memory Prisma query engine matches the regenerated client.
4. **Expo Frontend:** Untouched (`git status --short expo` clean).
