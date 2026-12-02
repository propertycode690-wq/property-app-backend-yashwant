# P0.3.2 Security Remediation Report — Targeted Audit Fixes

**Date:** 2026-12-02  
**Project:** WhatsLandlord (`backend/`)  
**Branch:** `main` (`0dbd1aa`)  
**Scope:** Strictly limited to the two findings from `backend/docs/P0_3_1_INDEPENDENT_SECURITY_AUDIT.md`:
1. `PROPERTY_MANAGER` could bypass `ownerId` reassignment validation by sending `ownerId: ""` or `ownerId: null` in `PropertiesService.update()`.
2. Direct Prisma assertion tests for the `OWNER` branch in `TenantsService.buildServiceTenantFilter()` were missing.

---

## 1. Root Cause & Exact Code Changes

### Finding 1 — `PROPERTY_MANAGER` `ownerId` Clearing Bypass (`PropertiesService.update()`)
- **File:** `backend/src/modules/properties/properties.service.ts`
- **Root Cause:**
  1. `PropertiesService.update()` checked `if (dto.ownerId)` before blocking `PROPERTY_MANAGER` reassignment (`if (managerId && dto.ownerId !== existing.ownerId)`). Falsy values (`""`, `null`) skipped the check.
  2. Line 215 (`if (dto.ownerId !== undefined) data.ownerId = dto.ownerId || null;`) did not gate on `!managerId`, allowing falsy `ownerId` values from a `PROPERTY_MANAGER` to clear `ownerId` to `null`.
- **Fix Applied:**
  - Changed the guard to `if (dto.ownerId !== undefined)` and normalized `normalizedIncomingOwnerId = dto.ownerId || null` vs `currentOwnerId = existing.ownerId || null`, throwing `ForbiddenException('Property managers cannot reassign property ownership')` whenever `managerId && normalizedIncomingOwnerId !== currentOwnerId`.
  - Kept company user validation inside `if (dto.ownerId)` for truthy `ownerId` values.
  - Gated mutation assignment on `!managerId`: `if (dto.ownerId !== undefined && !managerId) data.ownerId = dto.ownerId || null;`.
  - Preserved `ownerId` when `dto.ownerId === undefined`, and preserved `ADMIN` / `SUPER_ADMIN` ability to assign or clear `ownerId`.
- **Status:** **Fixed & Verified**

### Finding 2 — Missing Direct Prisma Assertion Tests for `OWNER` Branch (`TenantsService.buildServiceTenantFilter()`)
- **File:** `backend/src/modules/p03-2-security.spec.ts` (new test file)
- **Root Cause:** `TenantsService.buildServiceTenantFilter()` already implemented the `OWNER` scoping branch (`leases.some.unit.property.{ companyId, ownerId: user.id }`), but `p03-1-security.spec.ts` only exercised `PROPERTY_MANAGER`.
- **Fix Applied:** Added direct unit tests in `p03-2-security.spec.ts` asserting exact Prisma `where` arguments for `OWNER` across `listGatePasses`, `createGatePass`, `updateGatePass`, `deleteGatePass`, `listPackages`, `createPackage`, `updatePackage`, and `deletePackage`, as well as preserving `PROPERTY_MANAGER` and `TENANT` scoping.
- **Status:** **Verified**

---

## 2. Verification Results

| Check | Command | Exit Code | Result |
|---|---|---|---|
| TypeScript Check | `npx tsc --noEmit` | 0 | Passed (0 errors) |
| Prisma Schema Validation | `npx prisma validate` | 0 | Passed (`prisma\schema.prisma` valid) |
| Targeted ESLint | `npx eslint "src/modules/properties/properties.service.ts" "src/modules/p03-2-security.spec.ts" --quiet` | 0 | Passed (0 errors) |
| Backend Build | `npm run build` | 0 | Passed (`nest build` succeeded) |
| Full Unit Test Suite | `npm test -- --no-coverage` | 0 | **20/20 suites passed, 107/107 tests passed** |
| E2E Test Suite | `npm run test:e2e` | 0 | **1/1 suite passed, 3/3 tests passed** |

---

## 3. Remaining Risks or Blockers
- None within the scope of P0.3.2. No database migrations, `prisma db push`, schema changes, or frontend edits were performed.
