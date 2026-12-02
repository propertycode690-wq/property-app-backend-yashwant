# WHATS LANDLORD — P0.3 INDEPENDENT SECURITY AUDIT

**Audit Type:** Strictly Read-Only Independent Verification  
**Date:** 2026-12-02  
**Branch:** `main` (`git status -sb` shows `M` in `expo/src/` from prior frontend role-spoofing work; `backend/` working tree clean before this report)  
**Documents Reviewed:**
- `backend/docs/P0_3_SECURITY_REMEDIATION_REPORT.md`
- `backend/docs/P0_3_SECURITY_VERIFICATION_MATRIX.md`
- `backend/docs/P0_2_INDEPENDENT_SECURITY_AUDIT.md`
- `backend/src/modules/p03-security.spec.ts` and all modified backend controllers/services

---

## 1. Read-Only Verification Execution Results

| Check | Command | Exit Code | Actual Result |
|---|---|---|---|
| Git Status | `git status -sb` | `0` | `## main...origin/main` (6 modified `expo/src/` files from prior task; zero uncommitted `backend/` source changes) |
| TypeScript | `cd backend; npx tsc --noEmit` | `0` | **PASSED** (`TSC=0`) |
| Prisma Validate | `cd backend; npx prisma validate` | `0` | **PASSED** (`PRISMA=0`) |
| Production Build | `cd backend; npm run build` | `0` | **PASSED** (`BUILD=0`) |
| Jest Unit & Security Suite | `cd backend; npm test -- --no-coverage` | `0` | **PASSED** (`18 suites, 87 tests passed`, including `17/17` in `p03-security.spec.ts` and `19/19` in `p02-security.spec.ts`) |
| E2E Suite | `cd backend; npm run test:e2e` | `0` | **PASSED** (`1 suite, 3 tests passed`) |

---

## 2. Area-by-Area Independent Verification & Classification

### 1. Expenses: `OWNER` and `PROPERTY_MANAGER` Ownership Restrictions
- **Evidence:** `backend/src/modules/expenses/expenses.controller.ts:39-118`, `expenses.service.ts:19-215`
- **Verified:** `ExpensesController` resolves `managerId` (`PROPERTY_MANAGER`) and `ownerId` (`OWNER`) and passes them to `findAll`, `findOne`, `create`, `update`, `recordPayment`, and `remove`. `ExpensesService` enforces `property: { companyId, managerId?, ownerId? }` in Prisma `where` and validates `unitId` (`propertyId` + `companyId`) and `workOrderId` (`request.property.companyId`) on `create`.
- **Classification:** **VERIFIED SECURE**

### 2. Inspections: `managerId`, `ownerId`, and `inspectorId` Authorization
- **Evidence:** `backend/src/modules/maintenance/maintenance.controller.ts:85-130`, `maintenance.service.ts:404-475`
- **Verified:** `listInspections`, `createInspection`, `updateInspection`, and `removeInspection` enforce `managerId` (`property.managerId`), `ownerId` (`property.ownerId`), and `staffUserId` (`inspectorId`) in Prisma `where`. `createInspection` validates `propertyId`, `unitId`, and `inspectorId` belong to `companyId`.
- **Classification:** **VERIFIED SECURE**

### 3. Tenants: Company Isolation and Manager-Level Filtering
- **Evidence:** `backend/src/modules/tenants/tenants.controller.ts:55-185`, `tenants.service.ts:20-55, 121-155, 286-340`
- **Verified:** `findAll`, `findOne`, `update`, and `delete` pass `resolveManagerId(user)` into `buildCompanyScopeWhere(companyId, managerId)`, which filters via `leases.some.unit.property.managerId` when `managerId` is present and `{ OR: [{ companyId }, { user: { companyId } }, { leases: ... }] }` for company scope.
- **Remaining Gap:** `TenantsController` `services/gate-passes` and `services/packages` still scope by `companyId` (and `user.id` for `TENANT`), without `managerId` filtering for `PROPERTY_MANAGER`; `TenantsService.create` (`tenants.service.ts:197-226`) still does not set `Tenant.companyId` on creation.
- **Classification:** **PARTIALLY VERIFIED**

### 4. Leasing: `propertyId`, `unitId`, `applicationId`, `tenantId` FK Validation
- **Evidence:** `backend/src/modules/leases/leasing.controller.ts:45-225`, `leasing.service.ts:20-345`
- **Verified:** `listLeads`, `getLead`, `createLead`, `updateLead`, `deleteLead`, `listApplications`, `getApplication`, `createApplication`, `updateApplication`, `approveApplication`, `rejectApplication`, `deleteApplication` enforce `managerId`/`ownerId` and validate `propertyId` and `unitId`. `createScreening` validates `applicationId` and `tenantId` belong to `companyId`.
- **Remaining Gap:** `getScreening`, `updateScreening`, `deleteScreening` scope by `companyId` without `managerId` filtering (note: screenings can belong to un-propertied applications).
- **Classification:** **VERIFIED SECURE** *(for leads, applications & screening FK validation)*

### 5. Properties: `ownerId` and `managerId` Company Validation
- **Evidence:** `backend/src/modules/properties/properties.service.ts:133-221`
- **Verified:** `PropertiesService.create()` verifies `resolvedManagerId` and `dto.ownerId` belong to `targetCompanyId` via `prisma.user.findFirst`.
- **Remaining Gap:** `PropertiesService.update()` (`properties.service.ts:175-221`) updates `data.managerId` and `data.ownerId` **without** verifying that the new `dto.managerId` or `dto.ownerId` belongs to `companyId` (regression/omission during P0.3).
- **Classification:** **PARTIALLY VERIFIED**

### 6. Documents: `tenantId`, `leaseId` Restrictions and Blocked Categories
- **Evidence:** `backend/src/modules/documents/documents.controller.ts:105-156`, `documents.service.ts:53-160`
- **Verified:** `validateDocumentRefs` blocks `TENANT` from `'Policy'`/`'Policies'`/`'Notice'`/`'Notices'` categories (`ForbiddenException`), rejects mismatched `refs.tenantId`, forces `resolvedTenantId` to the authenticated tenant's `Tenant.id`, and verifies `leaseId` belongs to `tenant: { userId }`.
- **Classification:** **VERIFIED SECURE**

### 7. Service-Level Prisma `where` Clauses, Controller Guards & Cross-Company Prevention
- **Evidence:** All controllers (`ExpensesController`, `MaintenanceController`, `TenantsController`, `LeasesController`, `LeasingController`, `PropertiesController`, `DocumentsController`, `BillingController`, `CommunicationsController`, `UsersController`, `SettingsController`) apply `@UseGuards(JwtAuthGuard, CompanyScopeGuard, RolesGuard)` and pass resolved `companyId`, `managerId`, `ownerId`, `tenantUserId`, and `staffUserId` to services.
- **Classification:** **VERIFIED SECURE** *(subject to the 2 partial items in Sections 3 & 5 above)*

### 8. Payment Gateway & Webhook Verification (Carried from P0.2)
- **Classification:** **BLOCKED** *(no payment gateway SDK, webhook endpoint, or webhook idempotency table exists; `TENANT` self-settlement on `POST /payments` remains blocked)*

---

## 3. Assessment of `p03-security.spec.ts` (17 Tests)

- **Genuine Authorization Verification:**
  - Sections 1–4 assert **exact Prisma `where` arguments** using `expect(prismaMock.*.findFirst|findMany).toHaveBeenCalledWith(...)`, proving that `companyId`, `ownerId`, `managerId`, `inspectorId`, and `tenant: { userId }` filters are actually constructed in the query rather than only throwing when `findFirst` returns `null`.
  - Section 5 executes real HTTP requests (`supertest`) through NestJS routing, `RolesGuard`, `CompanyScopeGuard`, and real `UsersService` for privilege escalation (`403`), `TENANT` `POST /expenses` (`403`), `OWNER` `GET /expenses` (`ownerId` forwarding), and `PATCH /communications/conversations/:id/read` (`user.id` forwarding).
- **Remaining Test Limitations:**
  - `JwtAuthGuard` is overridden in the HTTP test harness (`p03-security.spec.ts:294`); `ExpensesService` and `CommunicationsService` are mocked in Section 5.
  - No negative test covers `PropertiesService.update()` cross-company `ownerId`/`managerId`.

---

## 4. Regression & Unresolved Risks

1. **MEDIUM — `PropertiesService.update()` Missing `ownerId`/`managerId` Validation:** `update()` (`properties.service.ts:175-221`) does not check that updated `dto.ownerId` or `dto.managerId` belongs to `companyId` (only `create()` validates this).
2. **LOW/MEDIUM — `TenantsService.create()` & Gate-Pass/Package `managerId`:** `TenantsService.create()` does not populate `Tenant.companyId`, and `gate-passes`/`packages` do not filter by `managerId`.
3. **LOW — Inline `@Body()` Types:** Legacy endpoints in `UsersController`, `BillingController`, and `MaintenanceController` still use inline TS body types instead of `class-validator` DTO classes.
4. **BLOCKED — Payment Gateway & Webhook Settlement:** Online tenant payments remain blocked pending provider selection, webhook secret, and schema approval.
