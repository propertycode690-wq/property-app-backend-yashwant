# WHATS LANDLORD — P0.1 REMAINING SECURITY REMEDIATION REPORT

**Date:** 2026-11-30  
**Scope:** Backend authorization, company isolation, and IDOR remediation across `Properties`, `Billing`, `Leases`, `Maintenance`, `Documents`, and `Settings` (`expo/` untouched; no DB migrations; no commits/pushes)

---

## 1. Git Preflight Results

- **Root Branch & Remote:** `main` → `origin` `https://github.com/choudharyyashu/property-app.git`
- **Expo Frontend:** Zero files modified (`git status --short expo` empty)
- **Merge / Rebase / Lock State:** Clean (no conflicts, no lock files)

---

## 2. Properties IDOR Fixes ([properties.controller.ts](file:///c:/Users/abc/Desktop/yashwant%20projects/property-app/backend/src/modules/properties/properties.controller.ts), [properties.service.ts](file:///c:/Users/abc/Desktop/yashwant%20projects/property-app/backend/src/modules/properties/properties.service.ts))

- Updated `findOne`, `update`, `delete`, `getUnits`, `createUnit`, `updateUnit`, and `deleteUnit` to accept and enforce verified `companyId`.
- `findOne(id, companyId)` queries `property.findFirst({ where: { id, companyId } })` and throws `404 NotFoundException` on cross-company access.
- `updateUnit` and `deleteUnit` query `propertyUnit.findFirst({ where: { id: unitId, property: { companyId } } })`.
- Removed `prisma.company.findFirst()` fallback in `create()` — throws `403 ForbiddenException` when `companyId` is missing.
- `PropertiesController` derives `companyId` strictly from `user.companyId` for all non-`SUPER_ADMIN` callers.

---

## 3. Billing Security Changes ([billing.controller.ts](file:///c:/Users/abc/Desktop/yashwant%20projects/property-app/backend/src/modules/billing/billing.controller.ts), [billing.service.ts](file:///c:/Users/abc/Desktop/yashwant%20projects/property-app/backend/src/modules/billing/billing.service.ts))

- Applied `@UseGuards(JwtAuthGuard, CompanyScopeGuard, RolesGuard)` at controller level.
- Role-specific `@Roles(...)`:
  - `GET /invoices`, `GET /payments`: `SUPER_ADMIN`, `ADMIN`, `PROPERTY_MANAGER`, `COLLECTION`, `OWNER`, `TENANT` (`TENANT` further restricted to `tenant.userId === user.id`).
  - `POST /invoices`, `GET /invoices/:id/late-fee-preview`: `SUPER_ADMIN`, `ADMIN`, `PROPERTY_MANAGER`, `COLLECTION`.
  - `POST /payments/quote`, `POST /payments`: `SUPER_ADMIN`, `ADMIN`, `PROPERTY_MANAGER`, `COLLECTION`, `TENANT` (`TENANT` restricted to own `tenant.userId`).
  - `GET /billing/owner-summary`: `SUPER_ADMIN`, `ADMIN`, `PROPERTY_MANAGER`, `OWNER`, `COLLECTION`.
- Verified `lease`, `invoice`, and `tenant` company ownership in `createInvoice`, `previewLateFee`, `recordPayment`, and `getOwnerFinancialSummary` (removed `prisma.company.findFirst()` fallback).

---

## 4. Leases Security Changes ([leases.controller.ts](file:///c:/Users/abc/Desktop/yashwant%20projects/property-app/backend/src/modules/leases/leases.controller.ts), [leases.service.ts](file:///c:/Users/abc/Desktop/yashwant%20projects/property-app/backend/src/modules/leases/leases.service.ts))

- Applied `@UseGuards(JwtAuthGuard, CompanyScopeGuard, RolesGuard)`.
- `GET /leases`: `SUPER_ADMIN`, `ADMIN`, `PROPERTY_MANAGER`, `OWNER`, `COLLECTION`, `TENANT` (`TENANT` scoped to `tenant.userId`).
- `POST /leases`, `PATCH /leases/:id`, `DELETE /leases/:id`: `SUPER_ADMIN`, `ADMIN`, `PROPERTY_MANAGER` only.
- `create()` verifies both `unit` (`property.companyId`) and `tenant` (`user.companyId` or `leases`) belong to `companyId`. `updateStatus()` and `remove()` verify `lease.unit.property.companyId === companyId`.

---

## 5. Maintenance Security Changes ([maintenance.controller.ts](file:///c:/Users/abc/Desktop/yashwant%20projects/property-app/backend/src/modules/maintenance/maintenance.controller.ts), [maintenance.service.ts](file:///c:/Users/abc/Desktop/yashwant%20projects/property-app/backend/src/modules/maintenance/maintenance.service.ts))

- Applied `@UseGuards(JwtAuthGuard, CompanyScopeGuard, RolesGuard)`.
- `GET /maintenance`: `SUPER_ADMIN`, `ADMIN`, `PROPERTY_MANAGER`, `OWNER`, `STAFF`, `TENANT` (`TENANT` scoped to `tenant.userId`).
- `POST /maintenance`: `SUPER_ADMIN`, `ADMIN`, `PROPERTY_MANAGER`, `TENANT` (verifies `property.companyId` and optional `tenantId` ownership).
- `PATCH /maintenance/:id`: `SUPER_ADMIN`, `ADMIN`, `PROPERTY_MANAGER`, `STAFF` (verifies `request.property.companyId`).
- `POST /maintenance/:id/work-orders`: `SUPER_ADMIN`, `ADMIN`, `PROPERTY_MANAGER` (verifies `request.property.companyId`).

---

## 6. Documents Security Changes ([documents.controller.ts](file:///c:/Users/abc/Desktop/yashwant%20projects/property-app/backend/src/modules/documents/documents.controller.ts), [documents.service.ts](file:///c:/Users/abc/Desktop/yashwant%20projects/property-app/backend/src/modules/documents/documents.service.ts))

- Applied `@UseGuards(JwtAuthGuard, CompanyScopeGuard, RolesGuard)`.
- `GET /documents`: `SUPER_ADMIN`, `ADMIN`, `PROPERTY_MANAGER`, `OWNER`, `TENANT`, `COLLECTION`.
- `POST /documents`: `SUPER_ADMIN`, `ADMIN`, `PROPERTY_MANAGER`, `OWNER`, `TENANT` (requires verified `companyId`; removed `prisma.company.findFirst()` fallback).
- `DELETE /documents/:id`: `SUPER_ADMIN`, `ADMIN`, `PROPERTY_MANAGER` (verifies `doc.companyId === companyId`).

---

## 7. Settings Security Changes ([settings.controller.ts](file:///c:/Users/abc/Desktop/yashwant%20projects/property-app/backend/src/modules/settings/settings.controller.ts), [settings.service.ts](file:///c:/Users/abc/Desktop/yashwant%20projects/property-app/backend/src/modules/settings/settings.service.ts))

- Applied `@UseGuards(JwtAuthGuard, CompanyScopeGuard, RolesGuard)` and `@Roles('SUPER_ADMIN', 'ADMIN', 'PROPERTY_MANAGER')`.
- Removed `prisma.company.findFirst()` fallback; requires verified `companyId` (`403 ForbiddenException` if missing).

---

## 8. Files Modified & Added

- **Modified:** `properties.controller.ts`, `properties.service.ts`, `billing.controller.ts`, `billing.service.ts`, `leases.controller.ts`, `leases.service.ts`, `maintenance.controller.ts`, `maintenance.service.ts`, `documents.controller.ts`, `documents.service.ts`, `settings.controller.ts`, `settings.service.ts`
- **Added Security Tests:** `properties.service.spec.ts`, `leases.service.spec.ts`, `maintenance.service.spec.ts`, `documents.service.spec.ts`, `settings.service.spec.ts`, `billing.service.spec.ts`

---

## 9. Regression Verification & Actual Results

| Check | Command | Actual Result |
|---|---|---|
| TypeScript | `npx tsc --noEmit` | **PASSED** (`exit 0`) |
| NestJS Build | `npm run build` | **PASSED** (`exit 0`) |
| Prisma Validate | `npx prisma validate` | **PASSED** (`exit 0`, `mysql` provider) |
| Unit & Security Tests | `npm test -- --no-coverage` | **PASSED** (`16 suites, 51 tests passed`) |
| E2E Tests | `npm run test:e2e` | **FAILED** (`exit 1` — pre-existing Jest ESM parse error on `@nestjs/jwt/dist/index.js`) |
| ESLint | `npm run lint:check` | **FAILED** (`exit 1` — pre-existing `186 problems: 6 errors, 180 warnings`) |
| Expo Frontend | `git status --short expo` | **UNTOUCHED** |

---

## 10. Remaining Security Risks & Schema Notes

1. **Tenant Direct `company_id` Column (Schema Approval Needed):** `tenants` table still relies on `user.companyId` or `leases`; adding a direct `company_id` FK column is recommended in the next schema phase.
2. **Owner-Level Portfolio Filtering:** `OWNER` users within a multi-owner company can currently read company-wide properties/leases/invoices because `Property` does not yet have an `owner_id` FK column in `schema.prisma`.
3. **E2E Jest ESM & ESLint Cleanup:** `test:e2e` (`@nestjs/jwt` ESM transform) and the 6 pre-existing ESLint errors remain to be fixed.
4. **Local `.env`:** Ensure `JWT_ACCESS_SECRET` (>= 32 chars) is set in `backend/.env` before restarting the local server.

---

## 11. Recommended Next Step

1. Fix `test/jest-e2e.json` (`@nestjs/jwt` ESM transform) and the 6 pre-existing ESLint errors, then run live E2E HTTP cross-company tests.
2. Proceed to **Phase 2 Auth Hardening** (`Argon2id`, `15m` JWT + rotated refresh tokens, `/auth/logout`, `/auth/forgot-password`, `@nestjs/throttler`, and `expo-secure-store`).

---

**STOPPED — No commit, push, or DB migration performed. Waiting for your explicit approval before starting the next phase.**
