# WHATS LANDLORD — P0 SECURITY POST-IMPLEMENTATION INDEPENDENT AUDIT

**Date:** 2026-11-30  
**Mode:** STRICT READ-ONLY INDEPENDENT AUDIT (No code, schemas, dependencies, `.env`, or Git state modified)  
**Final Verdict:** **`B. P0 partially verified`** *(Core tenant isolation, guards, registration lockdown, and JWT secret validation are implemented and unit-tested, **but a Critical cross-company IDOR gap remains on `PropertiesService` `:id` / `:unitId` endpoints**, `test:e2e` fails, and 6 non-P0 controllers remain unguarded by `RolesGuard`/`CompanyScopeGuard`.)*

---

## 1. Git Preflight Findings

- **Root Branch & Remote:** `main` → `origin` `https://github.com/choudharyyashu/property-app.git`
- **Recent Commits:** `a254fa7 uiidd`, `528f9a4 uii`, `58c0575 feat: complete technical audit, MySQL integration, auth, properties, units, and tenants modules`, `2440938 Add Expo frontend source code to monorepo`
- **Modified / Untracked Files:** All P0 changes are confined to `backend/` (`14` modified, `9` untracked including docs and spec files). Zero `expo/` files were modified.
- **Merge / Rebase / Lock State:** Clean (no conflicts, no lock files).

---

## 2. P0 Implementation Verification Summary

| P0 Item | Claimed in Report | Independent Audit Result |
|---|---|---|
| Tenant Company Isolation (`TenantsService` & `TenantsController`) | Fixed | **VERIFIED** (`findAll`, `findOne`, `create`, `update`, `delete` enforce `companyId`) |
| Property Company Isolation (`PropertiesService` & `PropertiesController`) | Fixed | **PARTIALLY VERIFIED — CRITICAL IDOR REMAINS** (`findAll` & `create` scoped, **but `:id` and `:unitId` methods do not verify `companyId`**) |
| Real `RolesGuard` | Fixed | **VERIFIED** (`401` on missing user, `403` on wrong role, `@Roles()` + `SUPER_ADMIN`) |
| Real `CompanyScopeGuard` | Fixed | **VERIFIED** (`@Public()` aware, `401` on missing user, `403` on missing/mismatched `companyId`) |
| Secure Registration Role Policy (`AuthService.register`) | Fixed | **VERIFIED** (Rejects `SUPER_ADMIN`, `ADMIN`, `STAFF`, `COLLECTION` with `403`; defaults to `PROPERTY_MANAGER`) |
| JWT Secret Configuration | Fixed | **VERIFIED** (No hardcoded fallback in code; startup validation requires >= 32 chars) |

---

## 3. Company Data Isolation Findings

### Verified Fixed (`TenantsModule`)
- `TenantsController` derives `companyId` strictly from `user.companyId` for non-`SUPER_ADMIN` callers (`tenants.controller.ts:20-26`).
- `TenantsService` scopes `findAll`, `findOne`, `update`, and `delete` via `buildCompanyScopeWhere(companyId)` (`OR: [{ user: { companyId } }, { leases: { some: { unit: { property: { companyId } } } } }]`) and returns `404 NotFoundException` on cross-company access (`tenants.service.ts:16-30, 98-120`).
- `TenantsService.create` requires a verified `companyId` (`403 ForbiddenException` if missing) and scopes property/unit lookups to `companyId`.
- **Schema Limitation (Unchanged):** `Tenant` still lacks a direct `company_id` column in `prisma/schema.prisma`, so isolation relies on `user.companyId` or `leases`.

### Critical Bypass Found (`PropertiesModule`)
- While `PropertiesController.findAll` and `create` enforce `user.companyId`, **all 7 `:id` / `:unitId` endpoints in `PropertiesController` (`L54-98`) call `PropertiesService` without passing `companyId`:**
  - `GET /api/v1/properties/:id` → `propertiesService.findOne(id)` (`L80`) — **no `companyId` check**
  - `PATCH /api/v1/properties/:id` → `propertiesService.update(id, dto)` (`L148`) — **no `companyId` check**
  - `DELETE /api/v1/properties/:id` → `propertiesService.delete(id)` (`L170`) — **no `companyId` check**
  - `GET /api/v1/properties/:id/units` → `propertiesService.getUnits(id)` (`L203`) — **no `companyId` check**
  - `POST /api/v1/properties/:id/units` → `propertiesService.createUnit(id, dto)` (`L177`) — **no `companyId` check**
  - `PATCH /api/v1/properties/units/:unitId` → `propertiesService.updateUnit(unitId, dto)` (`L216`) — **no `companyId` check**
  - `DELETE /api/v1/properties/units/:unitId` → `propertiesService.deleteUnit(unitId)` (`L237`) — **no `companyId` check**
- **Impact:** Any authenticated `PROPERTY_MANAGER` or `ADMIN` from Company A can read, modify, or delete Company B's properties and units by supplying Company B's UUID.

---

## 4. RBAC Findings

- `RolesGuard` (`roles.guard.ts:1-42`) reads `ROLES_KEY` metadata, allows routes with no `@Roles()` metadata, throws `401` if `user`/`user.role` is missing, allows `SUPER_ADMIN`, and throws `403` if the role does not match.
- `JwtAuthGuard` (`jwt-auth.guard.ts`) runs first via `@UseGuards(JwtAuthGuard, CompanyScopeGuard, RolesGuard)` on `PropertiesController` and `TenantsController`.
- **Gap:** `RolesGuard` is **not applied** to `billing`, `documents`, `leases`, `maintenance`, `notifications`, or `settings` controllers.

---

## 5. Registration Security Findings

- `AuthService.register` (`auth.service.ts:79-86`) enforces `ALLOWED_PUBLIC_REGISTRATION_ROLES = { PROPERTY_MANAGER, OWNER, TENANT }` and throws `403 ForbiddenException` for `SUPER_ADMIN`, `ADMIN`, `STAFF`, and `COLLECTION`.
- `UserRole.PROPERTY_MANAGER` is assigned when `role` is omitted.
- **Note:** `OWNER` and `TENANT` self-registration remains open (without invite code) for `expo/src/app/(auth)/signup.tsx` compatibility; `UsersController` does not exist, so no alternative public user-creation endpoint exists.

---

## 6. JWT Configuration Findings

- Zero hardcoded fallback secrets remain in `app.config.ts`, `auth.module.ts`, or `jwt.strategy.ts` (both `auth.module.ts` and `jwt.strategy.ts` use `configService.getOrThrow<string>('app.jwt.secret')`).
- `validateConfig()` rejects missing secrets, secrets under 32 chars, and known placeholder strings.
- `.env.example` contains placeholder instructions only.
- **Operational Finding:** `backend/.env` currently has `JWT_SECRET_SET=False`; the local NestJS server will fail startup validation on next restart until `JWT_ACCESS_SECRET` (>= 32 chars) is added to `backend/.env`.

---

## 7. Test Quality Findings

- **`roles.guard.spec.ts` (5 tests):** Accurately tests missing `@Roles`, missing user (`401`), multiple allowed roles, unauthorized role (`403`), and `SUPER_ADMIN`.
- **`company-scope.guard.spec.ts` (5 tests):** Accurately tests `@Public()`, missing user (`401`), missing `companyId` (`403`), cross-company `query`/`params`/`body` rejection (`403`), and `SUPER_ADMIN`.
- **`tenants.service.spec.ts` (3 tests):** Uses mocked `PrismaService` to verify `where` clause shape and `NotFoundException`/`ForbiddenException`; **does not test against a live MySQL DB**.
- **`auth.service.spec.ts` (3 tests):** Mocks `@nestjs/jwt`, `UsersService`, and `PrismaService`; verifies `403` on privileged roles and default `PROPERTY_MANAGER`.
- **`jwt.config.spec.ts` (3 tests):** Tests `validateConfig` and `appConfig` directly against `process.env`.
- **Missing Tests:** **Zero** tests for `PropertiesService` cross-company `:id`/`unitId` isolation, **zero** real HTTP E2E security tests (`npm run test:e2e` fails with Jest ESM error on `@nestjs/jwt`).

---

## 8. Remaining Exposed Modules & Endpoints

| Controller | `JwtAuthGuard` | `CompanyScopeGuard` | `RolesGuard` / `@Roles` | Key Exposure |
|---|---|---|---|---|
| `properties.controller.ts` | Yes | Yes | Yes | `:id` & `:unitId` methods lack `companyId` check in `PropertiesService` |
| `billing.controller.ts` | Yes | **No** | **No** | Trusts `@Query('companyId')` first; `TENANT`/`STAFF` can access `owner-summary`, `invoices`, `payments`; `:id` unchecked |
| `leases.controller.ts` | Yes | **No** | **No** | Trusts `@Query('companyId')` first; `POST/PATCH/DELETE` lack `@Roles` & `companyId` check |
| `maintenance.controller.ts` | Yes | **No** | **No** | Trusts `@Query('companyId')` first; `:id` unchecked; lacks `@Roles` |
| `documents.controller.ts` | Yes | **No** | **No** | Trusts `@Query('companyId')` first; `DELETE :id` unchecked; lacks `@Roles` |
| `settings.controller.ts` | Yes | **No** | **No** | `GET ?companyId=` & `PUT` lack `@Roles('ADMIN','PROPERTY_MANAGER')` & `CompanyScopeGuard` |
| `notifications.controller.ts` | Yes | N/A (user-scoped) | **No** | Scoped to `user.id` (safe) |

---

## 9. Risk Summary

- **Critical:** `PropertiesService` `:id` and `:unitId` endpoints (`findOne`, `update`, `delete`, `getUnits`, `createUnit`, `updateUnit`, `deleteUnit`) allow cross-company IDOR.
- **High:** 5 other business controllers (`billing`, `leases`, `maintenance`, `documents`, `settings`) lack `CompanyScopeGuard`, `RolesGuard`, and `:id` ownership verification.
- **Medium:** `npm run test:e2e` fails (`@nestjs/jwt` ESM parse error), `npm run lint:check` fails (`6` errors, `180` warnings), and `Tenant` model lacks a direct `company_id` FK column.
- **Low:** `backend/.env` needs `JWT_ACCESS_SECRET` populated before next local server restart.

---

## 10. Recommended Next Steps

1. **Fix Critical `PropertiesService` IDOR:** Pass `companyId` from `PropertiesController` into `findOne`, `update`, `delete`, `getUnits`, `createUnit`, `updateUnit`, and `deleteUnit` (and add unit tests).
2. **Apply `CompanyScopeGuard` + `RolesGuard` + `:id` Checks** to `billing`, `leases`, `maintenance`, `documents`, and `settings` controllers/services (never trust `@Query('companyId')` for non-`SUPER_ADMIN`).
3. **Fix `test/jest-e2e.json` & ESLint Errors:** Resolve `@nestjs/jwt` ESM transform in E2E tests and fix the 6 ESLint errors.
4. **Update `backend/.env`:** Add a 32+ character `JWT_ACCESS_SECRET` locally.

---

## 11. Final Verdict

**Verdict: `B. P0 partially verified`**

`Tenants` isolation, `RolesGuard`, `CompanyScopeGuard`, `AuthService.register` role lockdown, and `JWT_ACCESS_SECRET` startup enforcement are verified in code and unit tests (`10/10` suites, `36/36` tests passed). However, **the remaining cross-company IDOR on `PropertiesService` `:id`/`unitId` endpoints**, failing `test:e2e`, and unguarded secondary controllers prevent classifying P0 as fully verified.

---

**STOPPED — Strict read-only audit complete. Waiting for your explicit approval before making any fixes.**
