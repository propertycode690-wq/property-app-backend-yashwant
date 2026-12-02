# P0.3.2 Security Verification Matrix

**Date:** 2026-12-02  
**Test Suite:** `backend/src/modules/p03-2-security.spec.ts` (10 tests, all passing under `npm test -- --no-coverage`)

| # | Area | Scenario / Invariant | Source Location | Prisma / Exception Assertion | Status |
|---|---|---|---|---|---|
| 1 | `PropertiesService.update()` | `ownerId` omitted (`undefined`) by `PROPERTY_MANAGER` | `properties.service.ts:193-220` | Asserts `prisma.property.update` `data` omits `ownerId` (`{ name: 'Renamed Property' }`) | **Fixed & Verified** |
| 2 | `PropertiesService.update()` | `ownerId` set to another valid ID by `PROPERTY_MANAGER` | `properties.service.ts:193-198` | Expects `ForbiddenException`; asserts `prisma.property.update` not called | **Fixed & Verified** |
| 3 | `PropertiesService.update()` | `ownerId` set to `null` by `PROPERTY_MANAGER` | `properties.service.ts:193-198, 219` | Expects `ForbiddenException`; asserts `prisma.property.update` not called | **Fixed & Verified** |
| 4 | `PropertiesService.update()` | `ownerId` set to `""` by `PROPERTY_MANAGER` | `properties.service.ts:193-198, 219` | Expects `ForbiddenException`; asserts `prisma.property.update` not called | **Fixed & Verified** |
| 5 | `PropertiesService.update()` | Legitimate `ADMIN` / `SUPER_ADMIN` `ownerId` update and `null` clear | `properties.service.ts:193-220` | Asserts `user.findFirst` (`companyId: 'comp-a'`) and `property.update` sets `'owner-b'` then `null` | **Verified** |
| 6 | `TenantsService.listGatePasses()` | `OWNER` query scoped to `ownerId` | `tenants.service.ts:380-415, 450-467` | Asserts `visitorPass.findMany` `where.tenant.leases.some.unit.property` equals `{ companyId: 'comp-a', ownerId: 'owner-1' }` | **Verified** |
| 7 | `TenantsService.createGatePass()` | `OWNER` blocked from creating pass for another owner's tenant | `tenants.service.ts:417-448, 469-495` | Expects `NotFoundException`; asserts `tenant.findFirst` `where` includes `ownerId: 'owner-1'` and `visitorPass.create` not called | **Verified** |
| 8 | `TenantsService.updateGatePass()` / `deleteGatePass()` | `OWNER` scoped in `visitorPass.findFirst` | `tenants.service.ts:407-415, 497-537` | Expects `NotFoundException`; asserts both `visitorPass.findFirst` calls include `ownerId: 'owner-1'` | **Verified** |
| 9 | `TenantsService` Packages (`list`, `create`, `update`, `delete`) | `OWNER` scoped in `packageDelivery.findMany`, `tenant.findFirst`, and `packageDelivery.findFirst` | `tenants.service.ts:539-634` | Asserts `ownerId: 'owner-1'` in Prisma `where` clauses; expects `NotFoundException` and `packageDelivery.create` not called | **Verified** |
| 10 | `TenantsService` Legacy Roles | Existing `PROPERTY_MANAGER` and `TENANT` scoping preserved | `tenants.service.ts:380-467, 539-556` | Asserts `managerId: 'mgr-1'` and `userId: 'usr-ten-1'` in `visitorPass.findMany` and `packageDelivery.findMany` | **Verified** |
