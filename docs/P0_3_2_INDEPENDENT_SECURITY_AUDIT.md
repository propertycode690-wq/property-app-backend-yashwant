# P0.3.2 Final Independent Security Audit Report (Strict Read-Only)

**Date:** 2026-12-02  
**Project:** WhatsLandlord (`backend/`)  
**Branch:** `main` (`0dbd1aa`)  
**Audit Mode:** Strictly Read-Only (no source, test, config, schema, or database modifications)

---

## 1. Executive Summary

Both P0.3.2 remediation items were independently verified against the actual source code (`PropertiesService.update()`, `TenantsService.buildServiceTenantFilter()`, and callers) and `backend/src/modules/p03-2-security.spec.ts`:
- **Finding 1 (`PROPERTY_MANAGER` `ownerId` reassignment & falsy-value clearing bypass):** **VERIFIED SECURE**
- **Finding 2 (`OWNER` branch Prisma assertion tests in `TenantsService`):** **VERIFIED SECURE**

All read-only static, build, unit, and E2E checks exited with code `0` (`20/20` unit suites / `107/107` tests; `1/1` E2E suite / `3/3` tests).

---

## 2. Detailed Verification & Classifications

### A. `PropertiesService.update()` — `ownerId` Reassignment & Clearing Controls
**File:** `backend/src/modules/properties/properties.service.ts` (`L177-L228`)  
**Controller:** `backend/src/modules/properties/properties.controller.ts` (`L146-L159`, `@Roles('SUPER_ADMIN', 'ADMIN', 'PROPERTY_MANAGER')`, passes `this.resolveManagerId(user)`)

| # | Requirement Verified | Classification | Code & Test Evidence |
|---|---|---|---|
| A1 | Omitted `ownerId` (`undefined`) preserves existing ownership | **VERIFIED SECURE** | `L193` (`if (dto.ownerId !== undefined)`) and `L219` (`if (dto.ownerId !== undefined && !managerId)`) are both skipped when `dto.ownerId` is `undefined`. Asserted in `p03-2-security.spec.ts` test 1 (`prisma.property.update` called with `{ where: { id: 'prop-1' }, data: { name: 'Renamed Property' } }`). |
| A2 | `PROPERTY_MANAGER` cannot change `ownerId` to another ID | **VERIFIED SECURE** | `L194-L198` normalizes `normalizedIncomingOwnerId = dto.ownerId || null` and `currentOwnerId = existing.ownerId || null`, throwing `ForbiddenException('Property managers cannot reassign property ownership')` when `managerId && normalizedIncomingOwnerId !== currentOwnerId`. Asserted in `p03-2-security.spec.ts` test 2 (`prisma.property.update` not called). |
| A3 | `PROPERTY_MANAGER` cannot clear `ownerId` using `null` or `""` | **VERIFIED SECURE** | Both `null` and `""` normalize to `null` at `L194`, triggering `ForbiddenException` at `L196-L197` whenever `existing.ownerId` is non-null. Additionally, `L219` (`if (dto.ownerId !== undefined && !managerId)`) guarantees `data.ownerId` is never written when `managerId` is set (even if `existing.ownerId` was already `null`). Asserted in `p03-2-security.spec.ts` tests 3–4 (`prisma.property.update` not called). |
| A4 | `ADMIN` / `SUPER_ADMIN` legitimate ownership workflows still work | **VERIFIED SECURE** | When `managerId` is `undefined`, `L199-L205` validates truthy `dto.ownerId` against `targetCompanyId` (`companyId || existing.companyId`) via `prisma.user.findFirst({ where: { id: dto.ownerId, companyId: targetCompanyId }, select: { id: true } })`, and `L219` sets `data.ownerId = dto.ownerId || null`. Asserted in `p03-2-security.spec.ts` test 5 (both reassigning to `'owner-b'` and clearing with `null`). |
| A5 | No alternate code path bypasses `ownerId` restrictions in `update()` | **VERIFIED SECURE** | Inspected `L177-L228`: `data.ownerId` is only assigned on `L219` (gated by `!managerId`). `PropertiesController.update` (`L146-L159`) always passes `this.resolveManagerId(user)` for `PROPERTY_MANAGER`. |

### B. `TenantsService.buildServiceTenantFilter()` & `p03-2-security.spec.ts`
**Files:** `backend/src/modules/tenants/tenants.service.ts`, `backend/src/modules/tenants/tenants.controller.ts`, `backend/src/modules/p03-2-security.spec.ts`

| # | Requirement Verified | Classification | Code & Test Evidence |
|---|---|---|---|
| B1 | `OWNER` queries are scoped to authenticated `ownerId` via Prisma query arguments | **VERIFIED SECURE** | `p03-2-security.spec.ts` tests 6–9 assert exact Prisma `where` clauses containing `leases.some.unit.property: { companyId: 'comp-a', ownerId: 'owner-1' }` across `listGatePasses` (`visitorPass.findMany`), `createGatePass` (`tenant.findFirst`), `updateGatePass` / `deleteGatePass` (`visitorPass.findFirst`), and `listPackages` / `createPackage` / `updatePackage` / `deletePackage` (`packageDelivery.findMany`, `tenant.findFirst`, `packageDelivery.findFirst`). |
| B2 | `OWNER` cannot retrieve or target another owner's tenant records | **VERIFIED SECURE** | `createGatePass`, `updateGatePass`, `deleteGatePass`, `createPackage`, `updatePackage`, and `deletePackage` throw `NotFoundException` when `findFirst` returns `null` under the `ownerId` filter, and tests assert `visitorPass.create` / `packageDelivery.create` are not called. |
| B3 | `PROPERTY_MANAGER` and `TENANT` scoping remain intact | **VERIFIED SECURE** | `p03-2-security.spec.ts` test 10 asserts `managerId: 'mgr-1'` on `visitorPass.findMany` for `PROPERTY_MANAGER` and `userId: 'usr-ten-1'` on `packageDelivery.findMany` for `TENANT`, alongside the full P0.3.1 suite (`p03-1-security.spec.ts`). |

---

## 3. Read-Only Verification Results

| Check | Command | Exit Code | Result |
|---|---|---|---|
| Git Inspection | `git branch --show-current`, `git status -sb`, `git log -3 --oneline`, `git diff` | 0 | Branch `main` (`0dbd1aa`), only `properties.service.ts` modified + P0.3.1/P0.3.2 docs and `p03-2-security.spec.ts` untracked |
| TypeScript Check | `npx tsc --noEmit` | 0 | Passed (0 errors) |
| Prisma Validation | `npx prisma validate` | 0 | Passed (`prisma\schema.prisma` valid) |
| Backend Build | `npm run build` | 0 | Passed (`nest build` succeeded) |
| Full Unit Test Suite | `npm test -- --no-coverage` | 0 | **20/20 suites passed, 107/107 tests passed** |
| E2E Test Suite | `npm run test:e2e` | 0 | **1/1 suite passed, 3/3 tests passed** |

---

## 4. Remaining Risks / Observations
- **Unit-test mocking boundary:** `p03-2-security.spec.ts` (and `p03-1-security.spec.ts`) assert exact Prisma `where` and `data` arguments against a mocked `PrismaService` rather than executing SQL against a live MySQL instance; `app.e2e-spec.ts` covers foundation health/CORS/exception formatting.
- **Controller defense-in-depth note:** `TenantsController` currently excludes `OWNER` from `@Roles(...)`, so `TenantsService.buildServiceTenantFilter()`'s `OWNER` branch acts as verified service-layer defense-in-depth if `OWNER` access to gate-pass/package endpoints is enabled in the future.
