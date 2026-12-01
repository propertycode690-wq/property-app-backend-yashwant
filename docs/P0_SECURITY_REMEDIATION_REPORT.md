# WHATS LANDLORD — P0 SECURITY REMEDIATION REPORT

**Date:** 2026-11-30  
**Scope:** Critical P0 Security Remediation (`backend/` only; `expo/` untouched; no commits/pushes; no DB migrations run)

---

## 1. Git Preflight Results

- **Root Branch & Remote:** `main` → `origin` `https://github.com/choudharyyashu/property-app.git`
- **Recent Commits:** `a254fa7 uiidd`, `528f9a4 uii`, `58c0575 feat: complete technical audit, MySQL integration, auth, properties, units, and tenants modules`, `2440938 Add Expo frontend source code to monorepo`
- **Nested `expo/.git`:** `False` (Expo is part of the root monorepo; zero `expo/` files were modified in this phase)
- **Merge / Rebase / Lock State:** All `False` (safe working tree)

---

## 2. Vulnerabilities Identified & Fixed

1. **Cross-Company Tenant Data Leak (`TenantsService.findAll`, `findOne`, `update`, `delete`, `create`):** `findAll(companyId)` ignored `companyId`, `:id` routes lacked company ownership verification, `create()` fell back to `prisma.company.findFirst()`, and property/unit lookups were unscoped.
2. **Public Privilege Escalation (`POST /api/v1/auth/register`):** Accepted arbitrary `UserRole` values including `SUPER_ADMIN`, `ADMIN`, `STAFF`, and `COLLECTION`.
3. **Weak `RolesGuard` & `CompanyScopeGuard`:** `CompanyScopeGuard` passed through when `!user` or `!user.companyId` and lacked `@Public()` awareness; neither guard was applied to `PropertiesController` or `TenantsController` and neither had unit tests.
4. **Hardcoded Fallback JWT Secret:** `app.config.ts`, `auth.module.ts`, and `jwt.strategy.ts` fell back to `'whatslandlord_dev_jwt_secret_key_2026_super_secure'`, and `validateConfig()` did not require `JWT_ACCESS_SECRET` (or `JWT_SECRET`).

---

## 3. Exact Fixes Implemented & Files Changed

- [app.config.ts](file:///c:/Users/abc/Desktop/yashwant%20projects/property-app/backend/src/config/app.config.ts): Removed hardcoded JWT secret fallback; `validateConfig()` now requires `JWT_ACCESS_SECRET` (or `JWT_SECRET`) >= 32 characters and rejects known placeholder strings.
- [.env.example](file:///c:/Users/abc/Desktop/yashwant%20projects/property-app/backend/.env.example): Documented required `JWT_ACCESS_SECRET` with `crypto.randomBytes(32).toString('hex')` generation instructions.
- [auth.module.ts](file:///c:/Users/abc/Desktop/yashwant%20projects/property-app/backend/src/modules/auth/auth.module.ts) & [jwt.strategy.ts](file:///c:/Users/abc/Desktop/yashwant%20projects/property-app/backend/src/modules/auth/strategies/jwt.strategy.ts): Replaced hardcoded fallback secret with `configService.getOrThrow<string>('app.jwt.secret')`.
- [auth.service.ts](file:///c:/Users/abc/Desktop/yashwant%20projects/property-app/backend/src/modules/auth/auth.service.ts): Restricted public `/auth/register` to `PROPERTY_MANAGER` (default), `OWNER`, and `TENANT`; rejects `SUPER_ADMIN`, `ADMIN`, `STAFF`, and `COLLECTION` with `403 ForbiddenException`.
- [roles.guard.ts](file:///c:/Users/abc/Desktop/yashwant%20projects/property-app/backend/src/common/guards/roles.guard.ts): Rejects missing `user`/`role` with `401 UnauthorizedException`, unauthorized roles with `403 ForbiddenException`, and supports `@Roles(...)` + `SUPER_ADMIN`.
- [company-scope.guard.ts](file:///c:/Users/abc/Desktop/yashwant%20projects/property-app/backend/src/common/guards/company-scope.guard.ts): Respects `@Public()`, throws `401` on missing `user`, throws `403` when non-`SUPER_ADMIN` lacks `companyId`, and blocks cross-company `params`/`query`/`body.companyId` overrides.
- [tenants.service.ts](file:///c:/Users/abc/Desktop/yashwant%20projects/property-app/backend/src/modules/tenants/tenants.service.ts) & [tenants.controller.ts](file:///c:/Users/abc/Desktop/yashwant%20projects/property-app/backend/src/modules/tenants/tenants.controller.ts): Applied `@UseGuards(JwtAuthGuard, CompanyScopeGuard, RolesGuard)` + `@Roles(...)`; scoped `findAll`, `findOne`, `create`, `update`, `delete` to verified `user.companyId` (returning `404` on cross-company `:id` access).
- [properties.controller.ts](file:///c:/Users/abc/Desktop/yashwant%20projects/property-app/backend/src/modules/properties/properties.controller.ts): Applied `@UseGuards(JwtAuthGuard, CompanyScopeGuard, RolesGuard)` + `@Roles(...)` on all endpoints and enforced `user.companyId` for non-`SUPER_ADMIN`.
- **New Security Test Files:** `roles.guard.spec.ts`, `company-scope.guard.spec.ts`, `tenants.service.spec.ts`, `auth.service.spec.ts`, `jwt.config.spec.ts` (plus updated `cors.config.spec.ts` and `test/app.e2e-spec.ts`).

---

## 4. Company Isolation, RBAC, Registration & JWT Details

- **Company Isolation:** `TenantsService` scopes queries via `{ OR: [{ user: { companyId } }, { leases: { some: { unit: { property: { companyId } } } } }] }`. `TenantsController` and `PropertiesController` ignore client-supplied `companyId` for non-`SUPER_ADMIN` users.
- **RBAC:** `JwtAuthGuard -> CompanyScopeGuard -> RolesGuard` executes on every `Properties` and `Tenants` route.
- **Registration Policy:** `PROPERTY_MANAGER` is default; `OWNER` and `TENANT` are permitted for existing `signup.tsx` compatibility; `SUPER_ADMIN`, `ADMIN`, `STAFF`, `COLLECTION` return `403 Forbidden`.
- **JWT Secret:** Zero hardcoded fallback secrets remain in `backend/src/` (verified via `Select-String`).

---

## 5. Verification & Security Test Results

| Check | Command | Actual Result |
|---|---|---|
| TypeScript | `npx tsc --noEmit` | **PASSED** (`exit 0`) |
| NestJS Build | `npm run build` | **PASSED** (`exit 0`) |
| Prisma Validate | `npx prisma validate` | **PASSED** (`exit 0`, `mysql` provider) |
| Unit & Security Tests | `npm test -- --no-coverage` | **PASSED** (`10 suites, 36 tests passed`) |
| E2E Tests | `npm run test:e2e` | **FAILED** (`exit 1` — pre-existing Jest ESM parse error on `@nestjs/jwt/dist/index.js` `import jsonwebtoken`) |
| ESLint | `npm run lint:check` | **FAILED** (`exit 1` — `186 problems: 6 errors, 180 warnings` in pre-existing modules like `users.service.ts` / `auth` / `properties`) |
| Expo Frontend | `git status --short expo` | **UNTOUCHED** (zero modifications) |

---

## 6. Remaining Risks, Schema Notes & Next Phase

1. **Local `.env` Action Required:** `backend/.env` currently does **not** have `JWT_ACCESS_SECRET` set (`JWT_SECRET_SET=False`). Before restarting the local NestJS server, add a 32+ character `JWT_ACCESS_SECRET` to `backend/.env`.
2. **Schema Recommendation (Requires Approval):** `tenants` table does not yet have a direct `company_id` FK column (currently scoped via `user.companyId` or `leases -> unit -> property.companyId`). Adding `company_id` directly on `tenants` is recommended in Phase 2.
3. **Remaining Modules:** `LeasesController`, `MaintenanceController`, `DocumentsController`, `SettingsController`, and `BillingController` still need `@Roles(...)` + `CompanyScopeGuard` + `:id` ownership checks, and `auth` still needs `Argon2id` + refresh token rotation + `test:e2e` ESM fix.
4. **Recommended Next Phase:** **Phase 2 — Apply `RolesGuard` + `CompanyScopeGuard` to remaining modules, fix `test:e2e` + ESLint errors, and implement `Argon2id` + Refresh Token Rotation.**

---

**STOPPED — Do not commit or push. Waiting for your explicit approval before proceeding.**
