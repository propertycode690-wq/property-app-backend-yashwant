# Complete RBAC Security Audit Report (Read-Only)

**Date:** 2026-12-03  
**Project:** WhatsLandlord (`backend/` & `expo/`)  
**Branch:** `main` (`4cc4567`)  
**Audit Mode:** Strictly Read-Only (no code, schema, test, or database modifications)

---

## 1. Executive Summary

A full read-only RBAC audit was performed across **12 backend controller modules** (`auth`, `billing`, `communications`, `documents`, `expenses`, `leases`, `leasing`, `maintenance`, `notifications`, `properties`, `settings`, `tenants`, `users` — 13 controller files including `auth` and `notifications`), global/controller guards (`JwtAuthGuard`, `CompanyScopeGuard`, `RolesGuard`), `JwtStrategy`, service-layer Prisma queries, and `20` Jest unit suites (`107` tests) + `1` E2E suite (`3` tests).

### Key Conclusions
- **Remaining 6 Core Roles (`SUPER_ADMIN`, `ADMIN`, `PROPERTY_MANAGER`, `OWNER`, `TENANT`, `STAFF`):** Guarded at both controller (`@UseGuards(JwtAuthGuard, CompanyScopeGuard, RolesGuard)` + `@Roles(...)`) and service layers (`companyId`, `managerId`, `ownerId`, `tenant.userId`, `assignedUserId` / `inspectorId`).
- **Confirmed Vulnerability Found (1):**
  - **`MaintenanceService.findAll()` (`maintenance.controller.ts:40-56`, `maintenance.service.ts:10-22`):** `GET /api/v1/maintenance` allows `STAFF`, but neither the controller nor `findAll()` passes/filters by `staffUserId` (`workOrders: { some: { assignedUserId: staffUserId } }`). Unlike `GET /maintenance/:id`, `GET /maintenance/work-orders`, and `GET /maintenance/inspections` (which properly filter by `assignedUserId` / `inspectorId`), `GET /maintenance` returns all maintenance requests in the company to a `STAFF` user.
- **Secondary Observations / Low-Risk Notes:**
  - `SettingsController.resolveCompanyId()` (`settings.controller.ts:16-24`) returns `requestedCompanyId` for `SUPER_ADMIN` without falling back to `user?.companyId`, causing `GET /api/v1/settings` without `?companyId=` to return `403` even when the `SUPER_ADMIN` user has a `companyId` (unlike `UsersController.resolveCompanyId()`, which falls back to `user?.companyId`).
  - `NotificationsController` (`notifications.controller.ts:6-24`) uses `@UseGuards(JwtAuthGuard)` without `@Roles(...)` or `CompanyScopeGuard`, which is safe because every endpoint (`findAllForUser`, `markAllAsRead`, `markAsRead`) scopes strictly to `user.id`.
  - `COLLECTION` role is still active in Prisma `UserRole` enum, `12` backend controller/service/test/seed files, and `14+` frontend Expo files (detailed in `COLLECTION_ROLE_REMOVAL_IMPACT_REPORT.md`).

---

## 2. Phase 1 — Git State & Repository Safety

- **Branch:** `main...origin/main` (HEAD `4cc4567 yashhssh`)
- **Uncommitted Changes:** `M expo/eas.json` (`+6` lines adding `EXPO_PUBLIC_API_URL` to `preview` and `production` env — preserved untouched).
- **Database State (Read-Only Check):** Local MySQL `User` table contains `0` `COLLECTION` users (`SUPER_ADMIN: 1`, `PROPERTY_MANAGER: 1`, `OWNER: 1`, `TENANT: 3`, `STAFF: 1`).

---

## 3. Phase 2 — Guard & Authentication Architecture

1. **`JwtStrategy` (`backend/src/modules/auth/strategies/jwt.strategy.ts:31-47`):**
   - Queries `usersService.findById(payload.sub)` on every authenticated request.
   - Rejects deleted users (`!user -> UnauthorizedException`) and suspended/unverified users (`!user.isVerified -> UnauthorizedException('Account is suspended or inactive')`).
   - Attaches fresh DB `role` and `companyId` to `request.user` (stale JWT claims cannot override DB role/company changes).
2. **`CompanyScopeGuard` (`backend/src/common/guards/company-scope.guard.ts:12-61`):**
   - Allows `@Public()` routes and `SUPER_ADMIN`.
   - Blocks non-`SUPER_ADMIN` users without `user.companyId` (`403 Forbidden`).
   - Rejects mismatched `companyId` in `params`, `body`, or `query` (`403 Forbidden`).
3. **`RolesGuard` (`backend/src/common/guards/roles.guard.ts:12-48`):**
   - Normalizes `user.role` (`toUpperCase().replace(/\s+/g, '_')`).
   - Grants `SUPER_ADMIN` bypass (`L34-36`), otherwise enforces `@Roles(...)` match.

---

## 4. Phase 2 & 3 — Role-by-Role Summary (6 Remaining Roles)

1. **`SUPER_ADMIN`:** Platform-wide access across all companies and modules; exclusive access to `GET /billing/superadmin-summary` (`billing.controller.ts:141`) and `SUPER_ADMIN` user management (`users.service.ts:112-123`).
2. **`ADMIN`:** Full company-scoped CRUD across all business modules (`properties`, `tenants`, `leases`, `leasing`, `billing`, `expenses`, `maintenance`, `documents`, `communications`, `users`, `settings`), except cannot manage `SUPER_ADMIN` accounts (`users.service.ts:117-119`) and cannot access `GET /billing/superadmin-summary`.
3. **`PROPERTY_MANAGER`:** Scoped to `companyId` + `managerId` across properties/units, tenants/gate-passes/packages, leases/leasing, maintenance/work-orders/inspections/staff, expenses, documents, and communications. Cannot reassign/clear property `ownerId` (`properties.service.ts:193-220`), cannot manage `ADMIN`/`SUPER_ADMIN` users (`users.service.ts:117-122`), and cannot delete company records outside their `managerId` scope.
4. **`OWNER`:** Scoped to `companyId` + `ownerId`. Can **create/write** only in `communications` (start conversations, send messages, mark read) and `documents` (upload/create). **Read-only** on owned properties/units, leases (+ PDF), invoices/payments, billing summaries/ledger, expenses, leads/applications, and maintenance/work-orders/inspections/staff. Blocked from all financial/property/tenant/lease/user mutations.
5. **`TENANT`:** Scoped to `userId` / own `tenantId`. Can **create/write** maintenance requests (`POST /maintenance`), own gate passes (`POST/PATCH/DELETE /tenants/services/gate-passes`), own package updates (`PATCH /tenants/services/packages/:id`), own documents (`POST /documents/upload`, `POST /documents`), conversation messages, and payment quotes (`POST /payments/quote`). Blocked from recording payments (`POST /payments`), creating/modifying invoices, leases, properties, expenses, or other tenants' records.
6. **`STAFF`:** Scoped to `assignedUserId` / `inspectorId` on work orders, inspections, and single-item maintenance (`GET/PATCH /maintenance/:id`, `PATCH /maintenance/work-orders/:id`, `PATCH /maintenance/inspections/:id`), plus package create/update (`POST/PATCH /tenants/services/packages`) and conversation messages. **Confirmed Gap:** `GET /maintenance` (`findAll`) does not filter by `staffUserId`.

---

## 5. Phase 4 & 5 — Test Quality & Verification Results

| Check | Command | Exit Code | Result |
|---|---|---|---|
| TypeScript Check | `npx tsc --noEmit` | 0 | Passed (0 errors) |
| Prisma Validation | `npx prisma validate` | 0 | Passed (`prisma\schema.prisma` valid) |
| Backend Build | `npm run build` | 0 | Passed (`nest build` succeeded) |
| Full Unit Suite | `npm test -- --no-coverage` | 0 | **20/20 suites passed, 107/107 tests passed** |
| E2E Suite | `npm run test:e2e` | 0 | **1/1 suite passed, 3/3 tests passed** |

**Missing Test Coverage Identified:**
1. `MaintenanceService.findAll()` for `STAFF` role (no test asserting `workOrders: { some: { assignedUserId } }` — and this is a confirmed code gap).
2. `SettingsController.resolveCompanyId()` for `SUPER_ADMIN` without `?companyId=`.
3. Live MySQL integration tests for RBAC (current unit suites `p02-security.spec.ts`, `p03-security.spec.ts`, `p03-1-security.spec.ts`, and `p03-2-security.spec.ts` assert exact Prisma arguments against mocked `PrismaService`).
