# Property Hierarchy Verification Matrix (Phase 8)

**Date:** 2026-12-03  
**Test Suites:** `p05-hierarchy-security.spec.ts` (7 tests) + `p04-security.spec.ts` (5 tests) + full regression (`22/22` suites, `119/119` tests)

| # | Hierarchy Scenario | Source Location | Verification Evidence | Status |
|---|---|---|---|---|
| 1 | `OWNER` creates property (`ownerId` locked to self, cross-owner rejected) | `properties.controller.ts:59-73`, `properties.service.ts:127-180` | `p05-hierarchy-security.spec.ts` asserts `ForbiddenException` on cross-owner `ownerId` and `ownerId: 'owner-1'` on `property.create` | **VERIFIED** |
| 2 | `ADMIN` / `OWNER` assigns, changes, and removes `PROPERTY_MANAGER` | `properties.controller.ts:165-178`, `properties.service.ts:242-279` | `p05-hierarchy-security.spec.ts` asserts `property.findFirst` (`ownerId: 'owner-1'`), `user.findFirst` (`role: UserRole.PROPERTY_MANAGER`), and `property.update` (`managerId` set & cleared) | **VERIFIED** |
| 3 | Cross-owner / non-`PROPERTY_MANAGER` manager assignment rejected | `properties.service.ts:242-265` | `p05-hierarchy-security.spec.ts` asserts `NotFoundException` and `property.update` not called | **VERIFIED** |
| 4 | `OWNER` blocked from reassigning/clearing `ownerId` | `properties.service.ts:207-235` | `p05-hierarchy-security.spec.ts` asserts `ForbiddenException` and `property.update` not called | **VERIFIED** |
| 5 | `PROPERTY_MANAGER` loses access after manager assignment removal | `properties.service.ts:75-115` | `p05-hierarchy-security.spec.ts` asserts `NotFoundException` when `property.findFirst` with `managerId` returns `null` | **VERIFIED** |
| 6 | `OWNER` sees only tenants of owned properties | `tenants.controller.ts:44-60, 163-175`, `tenants.service.ts:20-65` | `p05-hierarchy-security.spec.ts` asserts `tenant.findMany` `where.leases.some.unit.property` equals `{ companyId: 'comp-a', ownerId: 'owner-1' }` | **VERIFIED** |
| 7 | `PROPERTY_MANAGER` creates `STAFF`; `STAFF` sees only assigned maintenance | `users.service.ts`, `maintenance.controller.ts:46-58`, `maintenance.service.ts:10-30` | `p05-hierarchy-security.spec.ts` asserts `UserRole.STAFF` creation and `workOrders: { some: { assignedUserId: 'staff-1' } }` | **VERIFIED** |
| 8 | `COLLECTION` removed; shared financial & Expo `OwnerPortal` UI compiles | `OwnerPortal.tsx`, `CollectionPaymentsModule.tsx`, `RentLedgerModule.tsx`, `TenantInvoicesModule.tsx` | `cd expo && npx tsc --noEmit` exited `0`; `p04-security.spec.ts` verifies `COLLECTION` blocked and 6 roles preserved | **VERIFIED** |
| 9 | Production DB enum migration (`COLLECTION` removal) | `backend/prisma/schema.prisma` | Not executed; held pending production DB check & approval | **PENDING / BLOCKED** |
