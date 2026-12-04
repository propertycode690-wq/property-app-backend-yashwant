# P0.4 Verification Matrix

**Date:** 2026-12-03  
**Test Suite:** `backend/src/modules/p04-security.spec.ts` (5 tests) + full regression suite (`21/21` suites, `112/112` tests)

| # | Control / Requirement | Source Location | Verification / Assertion | Status |
|---|---|---|---|---|
| 1 | `STAFF` `GET /api/v1/maintenance` scoped to assigned work orders | `maintenance.controller.ts:46-58`, `maintenance.service.ts:10-30` | `p04-security.spec.ts` asserts `maintenanceRequest.findMany` receives `where: { property: { companyId: 'comp-a' }, workOrders: { some: { assignedUserId: 'staff-1' } } }` | **VERIFIED** |
| 2 | `ADMIN`, `PROPERTY_MANAGER`, `OWNER`, `TENANT` scoping in `MaintenanceService.findAll()` preserved | `maintenance.service.ts:10-30` | `p04-security.spec.ts` asserts exact `where` clauses for all 4 roles across 4 sequential calls | **VERIFIED** |
| 3 | Legacy `COLLECTION` role blocked by `RolesGuard` across Billing & Tenants | `billing.controller.ts`, `tenants.controller.ts`, `roles.guard.ts` | `p04-security.spec.ts` asserts `ForbiddenException` for `COLLECTION` on `findAllInvoices`, `recordPayment`, `TenantsController.findAll` | **VERIFIED** |
| 4 | Remaining 6 roles (`SUPER_ADMIN`, `ADMIN`, `PROPERTY_MANAGER`, `OWNER`, `TENANT`, `STAFF`) retain access | All 7 updated controllers | `p04-security.spec.ts` verifies `RolesGuard.canActivate` returns `true` for all 6 roles on representative endpoints | **VERIFIED** |
| 5 | `UsersService.createForCompany()` cannot assign `COLLECTION` role | `users.service.ts:99-145` | `p04-security.spec.ts` asserts `prisma.user.create` receives `UserRole.PROPERTY_MANAGER` (not `COLLECTION`) when `role: 'COLLECTION'` is passed | **VERIFIED** |
| 6 | Zero `COLLECTION` role references remain in `backend/src`, `backend/prisma`, `expo/src` | Codebase scan + `expo` & `backend` `tsc --noEmit` | `Select-String` found 0 role references; both `backend` and `expo` `tsc --noEmit` exited `0` | **VERIFIED** |
| 7 | Shared `invoices`, `payments`, `rent-ledger` Expo screens decoupled and intact | `CollectionPaymentsModule.tsx`, `RentLedgerModule.tsx`, `TenantInvoicesModule.tsx`, `invoices.tsx`, `payments.tsx`, `rent-ledger.tsx` | `CollectionMoreDrawer` replaced with `drawerStore.open()`, `/collection-dashboard` replaced with `/(tabs)/dashboard`; `expo` `tsc --noEmit` exited `0` | **VERIFIED** |
| 8 | Production DB `COLLECTION` user count & schema migration | `backend/prisma/schema.prisma:21-28` | Local DB verified `0` `COLLECTION` users; live Railway DB not queried (no production auth) -> migration **not executed** | **BLOCKED (Pending Prod Check & Approval)** |
