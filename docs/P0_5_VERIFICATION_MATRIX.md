# P0.5 Verification Matrix

**Date:** 2026-12-03  
**Test Suite:** `backend/src/modules/p05-remediation-security.spec.ts` (7 tests) + full suite (`23/23` suites, `126/126` tests)

| # | Scenario | Source Location | Assertion / Evidence | Status |
|---|---|---|---|---|
| 1 | Manager creates tenant & assigns valid unit under assigned property | `tenants.service.ts:240-298`, `expo/src/app/(tabs)/tenants.tsx` | Asserts `propertyUnit.findFirst` with `{ id: 'unit-1', property: { companyId: 'comp-a', managerId: 'mgr-1' } }`, `lease.create`, and `propertyUnit.update` (`OCCUPIED`) | **VERIFIED** |
| 2 | Manager cannot assign tenant to another manager's unit (`unitId` or `propertyId`+`unitNumber`) | `tenants.service.ts:230-272` | Expects `NotFoundException` and asserts `lease.create` not called | **VERIFIED** |
| 3 | Manager creates `STAFF` account scoped to company (+ optional property) | `maintenance.controller.ts:78-92`, `maintenance.service.ts:435-495` | Asserts `user.create` (`role: UserRole.STAFF`, `companyId: 'comp-a'`) and `tx.propertyStaff.create` | **VERIFIED** |
| 4 | Manager assigns `STAFF` to assigned property (`assignStaffToProperty`) | `maintenance.controller.ts:94-110`, `maintenance.service.ts:497-555` | Asserts `property.findFirst` (`managerId`), `user.findFirst` (`role: UserRole.STAFF`), and `propertyStaff.create` | **VERIFIED** |
| 5 | Duplicate, cross-company, non-`STAFF`, and unassigned-property staff assignments rejected | `maintenance.service.ts:497-555` | Expects `NotFoundException` / `ConflictException` and asserts `propertyStaff.create` not called | **VERIFIED** |
| 6 | Authorized manager work-order dispatch succeeds | `maintenance.controller.ts:315-327`, `maintenance.service.ts:145-205` | Asserts `maintenanceRequest.findFirst` (`managerId`), `user.findFirst` (`UserRole.STAFF`), `propertyStaff.findFirst`, and `workOrder.create` | **VERIFIED** |
| 7 | Manager dispatch to unassigned property, non-`STAFF`, or unassigned `STAFF` fails | `maintenance.service.ts:145-205` | Expects `NotFoundException` / `ForbiddenException` and asserts `workOrder.create` not called | **VERIFIED** |
| 8 | `ADMIN` / `SUPER_ADMIN` work-order dispatch continues working | `maintenance.service.ts:145-205` | Asserts `maintenanceRequest.findFirst` without `managerId` and `workOrder.create` called | **VERIFIED** |
| 9 | Expo Tenant & Staff assignment UI compiles cleanly | `expo/src/app/(tabs)/tenants.tsx`, `expo/src/app/maintenance.tsx` | `cd expo && npx tsc --noEmit` exited `0` | **VERIFIED** |
| 10 | `property_staff` table & `UserRole` enum DB migration | `backend/prisma/schema.prisma` | Schema validated (`npx prisma validate` exit 0); DB execution held for approval | **PENDING MIGRATION** |
