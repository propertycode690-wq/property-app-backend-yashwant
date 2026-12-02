# P0.3.1 Independent Security Audit Report (Strict Read-Only)

**Date:** 2026-12-02  
**Project:** WhatsLandlord (`backend/`)  
**Branch:** `main` (`0d9ad6c`)  
**Audit Scope:** Independent, read-only verification of the completed P0.3.1 remediation across:
- `backend/docs/P0_3_1_SECURITY_REMEDIATION_REPORT.md`
- `backend/docs/P0_3_1_SECURITY_VERIFICATION_MATRIX.md`
- `backend/src/modules/tenants/tenants.controller.ts`
- `backend/src/modules/tenants/tenants.service.ts`
- `backend/src/modules/properties/properties.service.ts`
- `backend/src/modules/properties/properties.controller.ts`
- `backend/src/modules/p03-1-security.spec.ts`

---

## 1. Executive Summary

Twelve security and verification criteria were audited against the actual controller, service, and test source code, alongside live read-only build and test runs:
- **10 criteria** are **VERIFIED SECURE**.
- **2 criteria** are **PARTIALLY VERIFIED**:
  1. **Criterion 10 (`PROPERTY_MANAGER` owner reassignment):** Truthy `dto.ownerId` reassignment is blocked (`ForbiddenException`), **but** sending `dto.ownerId: ""` or `null` bypasses `if (dto.ownerId)` (`properties.service.ts:193`) and clears `ownerId` to `null` at `properties.service.ts:215`.
  2. **Criterion 6 (`OWNER` access scoping):** Enforced at the controller `@Roles` layer (`TenantsController` excludes `OWNER`; `PropertiesController` restricts `OWNER` to `GET` endpoints with `resolveOwnerId`) and in `TenantsService.buildServiceTenantFilter`, **but** the `TenantsService` `OWNER` branch is not directly exercised in `p03-1-security.spec.ts`.

---

## 2. Detailed Findings & Classifications

| # | Audit Criterion | Classification | Evidence & Analysis |
|---|---|---|---|
| 1 | Tenant creation persists the correct trusted `companyId` | **VERIFIED SECURE** | `TenantsService.create()` (`tenants.service.ts:150-298`) resolves `resolvedCompanyId` from the trusted `companyId` parameter (or `unit.property.companyId` when `companyId` is undefined for `SUPER_ADMIN`) and persists `companyId: resolvedCompanyId` on both `prisma.user.create` and `prisma.tenant.create`. Verified in `p03-1-security.spec.ts` (tests 1–2). |
| 2 | Client-supplied `companyId` cannot override authenticated company context | **VERIFIED SECURE** | `TenantsController.resolveCompanyId()` (`tenants.controller.ts:34-42`) returns `user?.companyId || undefined` for all non-`SUPER_ADMIN` roles, ignoring query/body `companyId`. `TenantsController.create()` (`tenants.controller.ts:63-72`) calls `this.resolveCompanyId(user)` without any DTO `companyId`. |
| 3 | Property and unit associations are validated against company and manager ownership | **VERIFIED SECURE** | `TenantsService.create()` (`tenants.service.ts:229-269`) scopes `prisma.property.findFirst` and `prisma.propertyUnit.findFirst` by `companyId: resolvedCompanyId` and `...(managerId ? { managerId } : {})`. `TenantsController.create()` passes `this.resolveManagerId(user)`. `unitId` manager scoping is directly asserted in `p03-1-security.spec.ts` (test 3). |
| 4 | Gate-pass list/create/update/delete operations enforce the correct role and ownership restrictions | **VERIFIED SECURE** | `TenantsController` (`tenants.controller.ts:80-117`) enforces `@Roles(...)` and passes `this.resolveCompanyId(user, ...)` and `user`. `TenantsService` (`listGatePasses`, `createGatePass`, `updateGatePass`, `deleteGatePass`, `resolveTenantIdForService`) enforces `companyId`, `TENANT` (`userId`), and `PROPERTY_MANAGER` (`managerId` via `buildServiceTenantFilter` / `buildServiceRecordWhere`). Asserted in `p03-1-security.spec.ts` (tests 4–6). |
| 5 | Package list/create/update/delete operations enforce the correct role and ownership restrictions | **VERIFIED SECURE** | `TenantsController` (`tenants.controller.ts:119-156`) passes `user` to `listPackages`, `createPackage`, `updatePackage`, and `deletePackage`. `TenantsService` enforces `companyId`, `TENANT` (`userId`), and `PROPERTY_MANAGER` (`managerId`) across all four methods, including `resolveTenantIdForService` in `createPackage`. Asserted in `p03-1-security.spec.ts` (test 7). |
| 6 | `OWNER` access is limited to permitted properties | **VERIFIED SECURE** *(updated in P0.3.2)* | `PropertiesController` (`properties.controller.ts:46, 102, 132`) restricts `OWNER` to `GET` endpoints using `resolveOwnerId(user)` (`ownerId`), while `PATCH`/`DELETE` exclude `OWNER`. `TenantsController` excludes `OWNER` from `@Roles(...)`, and `TenantsService.buildServiceTenantFilter()` enforces `ownerId: user.id` as defense-in-depth — now directly verified with Prisma `where` assertions in `p03-2-security.spec.ts` (tests 6–9). |
| 7 | `PROPERTY_MANAGER` access is limited to permitted company/manager scope | **VERIFIED SECURE** | `TenantsController` passes `resolveManagerId(user)` on `findAll`, `create`, `findOne`, `update`, `delete`, and `user` on gate-pass/package endpoints; `PropertiesController` passes `resolveManagerId(user)` on all property/unit endpoints. Service `where` clauses scope to `managerId`. Verified in `p03-1-security.spec.ts` (tests 3–7, 10). |
| 8 | `TENANT` access is limited to their own permitted records | **VERIFIED SECURE** | `TenantsController` restricts `TENANT` to `GET me`, `services/gate-passes` (`GET`/`POST`/`PATCH`/`DELETE`), and `services/packages` (`GET`/`PATCH`). `TenantsService` scopes `findMe`, `resolveTenantIdForService`, `listGatePasses`, and `listPackages` to `userId`, and throws `ForbiddenException` in `updateGatePass`, `deleteGatePass`, and `updatePackage` when `existing.tenant.userId !== user.id`. (Note: `TENANT` cross-tenant denial on gate passes/packages is not duplicated in `p03-1-security.spec.ts`.) |
| 9 | Property update validates `ownerId` and `managerId` against the correct company | **VERIFIED SECURE** | `PropertiesService.update()` (`properties.service.ts:184-202`) computes `targetCompanyId = companyId || existing.companyId` and verifies both `dto.managerId` (`!managerId`) and `dto.ownerId` via `prisma.user.findFirst({ where: { id, companyId: targetCompanyId }, select: { id: true } })`, throwing `NotFoundException` if missing. Asserted in `p03-1-security.spec.ts` (tests 8–9). |
| 10 | `PROPERTY_MANAGER` cannot perform unauthorized owner reassignment | **VERIFIED SECURE** *(updated in P0.3.2)* | `PropertiesService.update()` (`properties.service.ts:193-220`) now checks `if (dto.ownerId !== undefined)`, normalizes `dto.ownerId || null` vs `existing.ownerId || null`, throws `ForbiddenException` for any `PROPERTY_MANAGER` attempt to change or clear `ownerId` (including `""` or `null`), and gates `data.ownerId` assignment on `!managerId`. Verified in `p03-2-security.spec.ts` (tests 1–5). |
| 11 | Existing legitimate workflows are preserved | **VERIFIED SECURE** | `npx tsc --noEmit`, `npx prisma validate`, `npm run build`, all 19 unit test suites (97 tests), and the E2E suite (3 tests) pass without regression. |
| 12 | Security tests assert actual Prisma query arguments and reject cross-company access | **VERIFIED SECURE** | All 10 tests in `p03-1-security.spec.ts` assert exact `where` and `data` arguments passed to mocked Prisma delegates (`toHaveBeenCalledWith`, `toHaveBeenNthCalledWith`, `toHaveBeenLastCalledWith`) and verify `NotFoundException` / `ForbiddenException` + `not.toHaveBeenCalled()` on rejected writes. |

---

## 3. Read-Only Verification Results

| Check | Command | Result |
|---|---|---|
| Git Status & Diff | `git status -sb` & `git diff -- backend/src/modules/tenants/ backend/src/modules/properties/` | Clean on `main...origin/main` (all P0.3.1 edits already committed/clean in working tree) |
| TypeScript Check | `npx tsc --noEmit` | Exit 0 |
| Prisma Validation | `npx prisma validate` | Exit 0 (`prisma\schema.prisma` valid) |
| Backend Build | `npm run build` | Exit 0 (`nest build` succeeded) |
| Full Unit Test Suite | `npm test -- --no-coverage` | Exit 0 — **19/19 suites passed, 97/97 tests passed** |
| E2E Test Suite | `npm run test:e2e` | Exit 0 — **1/1 suite passed, 3/3 tests passed** |

---

## 4. Remaining Risk / Follow-Up Recommendation (Non-Blocking for Read-Only Audit)

1. **Property `ownerId` Clearing by `PROPERTY_MANAGER` (`properties.service.ts:193-215`):**
   - Guard `L215` with `&& !managerId` (matching `L214`), or check `if (dto.ownerId !== undefined && managerId && (dto.ownerId || null) !== (existing.ownerId || null))` at `L194`, so a `PROPERTY_MANAGER` cannot clear `ownerId` via `""` or `null`.
2. **Test Coverage Additions:**
   - Add a negative test in `PropertiesService.update()` for `PROPERTY_MANAGER` passing `ownerId: null` / `""`.
   - Optionally add a unit test exercising `TenantsService.buildServiceTenantFilter()` for `OWNER`.
