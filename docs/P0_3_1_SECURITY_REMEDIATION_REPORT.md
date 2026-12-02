# P0.3.1 Security Remediation Report — Final Tenant & Property Authorization Gap Fixes

**Date:** 2026-12-02  
**Project:** WhatsLandlord (`backend/`)  
**Branch:** `main` (`0d9ad6c`)  
**Scope:** Strictly limited to the two remaining authorization gaps identified in `backend/docs/P0_3_INDEPENDENT_SECURITY_AUDIT.md`:
1. **Tenant Company Isolation & Gate-Pass / Package Scoping** (`tenants.controller.ts`, `tenants.service.ts`)
2. **Property Update Ownership & Cross-Company FK Validation** (`properties.service.ts`)

---

## 1. Summary of Remediations

### Finding 1A — Gate Passes & Packages Missing `managerId` / `ownerId` Scoping
**Files Modified:**
- `backend/src/modules/tenants/tenants.controller.ts`
- `backend/src/modules/tenants/tenants.service.ts`

**Fixes Implemented:**
- Passed `@CurrentUser()` (`{ id, role, companyId }`) from `TenantsController` to `createPackage` and `deletePackage` (in addition to `listGatePasses`, `createGatePass`, `updateGatePass`, `deleteGatePass`, `listPackages`, `updatePackage` which already received `user`).
- Added shared scoping helpers in `TenantsService`:
  - `buildServiceTenantFilter(companyId?, user?)` — scopes `PROPERTY_MANAGER` (`managerId: user.id`) and `OWNER` (`ownerId: user.id`) through `leases.some.unit.property.{ companyId, managerId | ownerId }`.
  - `buildServiceRecordWhere(id, companyId?, user?)` — combines `id`, `companyId`, and `tenant` scope for `updateGatePass`, `deleteGatePass`, `updatePackage`, and `deletePackage`.
- Updated `resolveTenantIdForService(companyId, user, requestedTenantId)` to enforce `buildServiceTenantFilter` when resolving `requestedTenantId` for `PROPERTY_MANAGER` and `OWNER` callers, preventing creation of gate passes or packages for tenants outside their managed/owned properties.
- Updated `listGatePasses` and `listPackages` to apply `buildServiceTenantFilter` for `PROPERTY_MANAGER` and `OWNER` callers while preserving `TENANT` self-scoping (`tenant: { userId: user.id }`) and company-level scoping (`companyId`).
- Updated `createPackage` to pass `user` to `resolveTenantIdForService`.

### Finding 1B — `TenantsService.create()` Missing `Tenant.companyId` Persistence & `managerId` Unit Check
**Files Modified:**
- `backend/src/modules/tenants/tenants.controller.ts`
- `backend/src/modules/tenants/tenants.service.ts`

**Fixes Implemented:**
- Updated `TenantsController.create()` to pass `this.resolveManagerId(user)` to `TenantsService.create(createTenantDto, this.resolveCompanyId(user), this.resolveManagerId(user))`.
- Updated `TenantsService.create()` to:
  - Persist `companyId: resolvedCompanyId` on `prisma.tenant.create`.
  - Use `resolvedCompanyId` consistently (instead of raw `companyId`) in `prisma.user.create`, `existingUser.companyId !== resolvedCompanyId` check, `prisma.property.findFirst`, `prisma.propertyUnit.findFirst`, and `this.findOne(tenant.id, resolvedCompanyId)`.
  - Enforce `managerId` on `prisma.property.findFirst` and `prisma.propertyUnit.findFirst` when a `PROPERTY_MANAGER` creates a tenant with a `unitId` or `propertyName`/`unitNumber`.

### Finding 2 — `PropertiesService.update()` Ownership Reassignment & Cross-Company FK Validation
**Files Modified:**
- `backend/src/modules/properties/properties.service.ts`

**Verification & Fix Implemented:**
- Confirmed `PropertiesService.update()` already validates `dto.managerId` (`!managerId`) and `dto.ownerId` against `targetCompanyId = companyId || existing.companyId` via `prisma.user.findFirst({ where: { id, companyId: targetCompanyId }, select: { id: true } })`.
- Added explicit protection blocking `PROPERTY_MANAGER` (`managerId` present) from reassigning `ownerId` (`throw new ForbiddenException('Property managers cannot reassign property ownership')` when `dto.ownerId && managerId && dto.ownerId !== existing.ownerId`).

---

## 2. Verification & Test Results

| Check | Command | Outcome |
|---|---|---|
| TypeScript Check | `npx tsc --noEmit` | Exit 0 (0 errors) |
| Prisma Schema Validation | `npx prisma validate` | Exit 0 (`prisma\schema.prisma` valid) |
| Targeted ESLint | `npx eslint "src/modules/p03-1-security.spec.ts" "src/modules/tenants/*.ts" "src/modules/properties/properties.service.ts" --quiet` | Exit 0 (0 errors) |
| Backend Build | `npm run build` | Exit 0 (`nest build` succeeded) |
| Unit Test Suite | `npm test -- --no-coverage` | Exit 0 — **19/19 suites, 97/97 tests passed** (including 10 new tests in `src/modules/p03-1-security.spec.ts`) |
| E2E Test Suite | `npm run test:e2e` | Exit 0 — **1/1 suite, 3/3 tests passed** |

---

## 3. Repository & Safety Compliance
- No `git reset`, `git clean`, `git restore`, `git checkout --`, commits, or pushes were run.
- No Prisma migrations or `prisma db push` were executed.
- Existing `expo/` modifications from prior work were preserved untouched.
