# Phase 2 Owner-to-Owner Isolation Regression Report — WhatsLandlord

**Date:** 2026-12-03  
**Objective:** Verify strict tenant/owner portfolio isolation across all backend modules so Owner A can never read, infer, mutate, or assign Owner B's resources, even when co-located in the same `companyId`.

---

## Owner Isolation Findings, Fixes & Verification

### 1. Cross-Owner `Property` Spoofing via `PROPERTY_MANAGER` (`PropertiesService.create`)
- **Original Finding:** `PROPERTY_MANAGER` creating a property could supply an arbitrary `dto.ownerId` belonging to another owner.
- **Actual Root Cause:** `PropertiesService.create()` did not block `dto.ownerId` override when invoked with `actingManagerId` (`PROPERTY_MANAGER`).
- **Files Modified:** `backend/src/modules/properties/properties.service.ts`
- **Fix Implemented:** Threw `ForbiddenException` when `actingManagerId` is present and `dto.ownerId` is supplied, preventing cross-owner property attribution.
- **Tests Executed:** `p08-phase2-security-regression.spec.ts` ("PropertiesService.create blocks PROPERTY_MANAGER from passing arbitrary ownerId"), `properties.service.spec.ts`, `p07-owner-isolation-security.spec.ts`.
- **Verification Result:** **PASS**.

### 2. Cross-Owner `Tenant` PII & Payment History Isolation (`TenantsService.findOne` & `BillingService.getPayment`)
- **Original Finding:** `TenantsService.findOne()` returned unfiltered `payments` across properties and included sensitive tenant KYC fields (`idNumber`, `govIdFile`, `incomeProofFile`, `monthlyIncome`) plus `user.passwordHash`. `BillingService.getPayment()` lacked consistent property scoping across dashboard/summary queries and exposed private tenant fields to `OWNER`.
- **Actual Root Cause:** Unscoped nested includes (`user: true`, unfiltered `payments`) and missing unified `buildScopedPaymentWhere()` helper.
- **Files Modified:** `backend/src/modules/tenants/tenants.service.ts`, `backend/src/modules/billing/billing.service.ts`
- **Fix Implemented:**
  - Added `propFilter` inside `TenantsService.findOne` `payments` query (`OR: [{ invoice: { lease: { unit: { property: propFilter } } } }, { invoiceId: null }]`), explicit safe `user` select without `passwordHash`, and null redaction of KYC fields when `ownerId` is provided.
  - Applied `buildScopedPaymentWhere(companyId, managerId, ownerId, tenantUserId)` across `findAllPayments`, `getPayment`, `getDashboardStats`, `getMonthlyRentSummary`, and `getOwnerFinancialSummary`; selected only safe tenant billing summary fields when `ownerId` is provided on `getPayment`.
- **Tests Executed:** `p08-phase2-security-regression.spec.ts`, `billing.service.spec.ts`, `tenants.service.spec.ts`, `p07-owner-isolation-security.spec.ts`.
- **Verification Result:** **PASS**.

### 3. Cross-Owner `Lease`, `Expense`, `Maintenance`, `Staff`, and `Inspection` Isolation
- **Original Finding:**
  - `LeasesService.create` did not verify the referenced tenant had no active lease under a different manager/owner or verify company scope inside `$transaction`.
  - `ExpensesService.create` did not verify `workOrderId` belonged to `dto.propertyId`, `companyId`, and `managerId`.
  - `MaintenanceService.create` needed strict property/tenant verification for `PROPERTY_MANAGER` (`managerId`) and `TENANT` (active lease property).
  - `MaintenanceService.assignStaffToProperty` and `createInspection` could assign staff across owners or inspect a property without verifying `PropertyStaff` assignment.
- **Actual Root Cause:** Missing relational ownership predicates on foreign key references (`tenantId`, `workOrderId`, `propertyId`, `staffId`, `inspectorId`).
- **Files Modified:**
  - `backend/src/modules/leases/leases.service.ts`
  - `backend/src/modules/expenses/expenses.service.ts`
  - `backend/src/modules/maintenance/maintenance.service.ts`
- **Fix Implemented:**
  - `LeasesService.create`: Scoped `tx.tenant.findFirst` with company `OR` filter AND `leases: { none: { status: LeaseStatus.ACTIVE, unit: { property: { managerId: { not: managerId } } } } }`.
  - `ExpensesService.create`: Validated `workOrderId` against `{ id: dto.workOrderId, request: { propertyId: dto.propertyId, property: { companyId, ...(managerId ? { managerId } : {}) } } }`.
  - `MaintenanceService.create`: Verified `property` ownership for PM (`managerId`) and Tenant (`units.some.leases.some.tenant.userId`).
  - `MaintenanceService.assignStaffToProperty`: Queried `propertyStaff.findFirst` for `{ staffId, property: { ownerId: { not: effectiveOwnerId } } }` and threw `ForbiddenException`.
  - `MaintenanceService.createInspection`: Required `inspector` (`UserRole.STAFF` in company) AND existing `propertyStaff` assignment on `dto.propertyId` (`ForbiddenException`).
- **Tests Executed:** `p08-phase2-security-regression.spec.ts`, `p07-owner-isolation-security.spec.ts`, `leases.service.spec.ts`, `maintenance.service.spec.ts`.
- **Verification Result:** **PASS** (mocked Prisma regression).
- **Remaining Limitation:** Live MySQL execution of `PropertyStaff` checks currently fails at runtime until `property_staff` table is migrated on Railway (`ERR:P2021`).

### 4. Owner Financial Summary (`BillingController` + `BillingService`) & Leasing Screenings PII
- **Original Finding:** `getOwnerFinancialSummary` ignored PM `managerId` and missed recorded `Expense` rows, while `LeasingService` exposed `screenings` to `OWNER`.
- **Files Modified:** `backend/src/modules/billing/billing.controller.ts`, `backend/src/modules/billing/billing.service.ts`, `backend/src/modules/leases/leasing.service.ts`
- **Fix Implemented:** Passed `managerId` when role is `PROPERTY_MANAGER`, deducted both `Expense` rows (`property: propWhere`, `paymentStatus: { not: 'CANCELLED' }`) and unlinked `WorkOrder` actual costs, and omitted `screenings` from `listApplications`/`getApplication` when `ownerId` is set.
- **Tests Executed:** `p08-phase2-security-regression.spec.ts`, `p07-owner-isolation-security.spec.ts`.
- **Verification Result:** **PASS**.

### 5. Tenant & Staff Shared-Company Isolation in `Documents` & `Communications`
- **Original Finding:** Shared-company `TENANT` and `STAFF` queries in `DocumentsService` and `CommunicationsService` lacked per-property/per-owner partitioning.
- **Files Modified:** `backend/src/modules/documents/documents.service.ts`, `backend/src/modules/communications/communications.service.ts`, `backend/src/modules/tenants/tenants.service.ts`
- **Fix Implemented:** Scoped `TENANT` `Policy`/`Notice` documents to properties with tenant's leases, scoped `TENANT`/`STAFF` communication contacts strictly to PMs managing their properties, pruned stale `participantAId: null` chats, and scoped `STAFF` `listPackages` via `staffAssignments`.
- **Tests Executed:** `p08-phase2-security-regression.spec.ts`, `documents.service.spec.ts`, `p03-security.spec.ts`.
- **Verification Result:** **PASS**.
