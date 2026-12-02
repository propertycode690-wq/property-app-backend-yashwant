# WHATS LANDLORD — P0.2 INDEPENDENT SECURITY AUDIT

**Audit Type:** Strictly Read-Only Independent Verification  
**Date:** 2026-12-02  
**Branch:** `main` (`45b3b22 yaskbhjbs`, clean working tree before this report)  
**Documents Reviewed:**
- `backend/docs/P0_2_SECURITY_REMEDIATION_REPORT.md`
- `backend/docs/P0_2_SECURITY_VERIFICATION_MATRIX.md`
- `backend/src/modules/p02-security.spec.ts`
- All modified controllers, services, guards, and strategies in `backend/src/`

---

## 1. Independent Diagnostic Execution Results (Read-Only)

| Command | Exit Code | Actual Result | Notes |
|---|---|---|---|
| `git status -sb` | `0` | `## main...origin/main` | Clean working tree |
| `cd backend; npx prisma validate` | `0` | Schema valid (`mysql`) | `Expense` & `PropertyInspection` present in `schema.prisma` |
| `cd backend; npx tsc --noEmit` | `1` | **FAILED** (22 TS errors) | **Stale Prisma Client:** `node_modules/.prisma/client` lacks `Expense` and `PropertyInspection` after recent `main` merge (`billing.service.ts:832+`, `expenses.service.ts`, `maintenance.service.ts:405+`) |
| `cd backend; npm test -- --no-coverage` | `1` | **14 passed, 3 failed** (46 tests passed) | `maintenance.service.spec.ts`, `billing.service.spec.ts`, and `p02-security.spec.ts` failed to compile due to stale Prisma Client (`Expense`, `PropertyInspection`) |
| `cd backend; npm run test:e2e` | `1` | **FAILED** | Same stale Prisma Client compile error in `maintenance.service.ts:405` |

> **Important Finding:** P0.2 tests passed earlier before `Expense` / `PropertyInspection` were merged into `main`, but **currently fail compilation** because `npx prisma generate` has not been run against the updated `schema.prisma`.

---

## 2. Finding-by-Finding Independent Classification

### Finding 1 — User Role Escalation & Self-Role Modification
- **Evidence:** `backend/src/modules/users/users.controller.ts:43-112`, `users.service.ts:99-120, 172-320`
- **Verification:**
  - `assertCanManageTargetRole(actorRole, targetRole)` blocks `PROPERTY_MANAGER` from creating/updating/suspending/deleting `ADMIN` or `SUPER_ADMIN`, and blocks `ADMIN` from touching `SUPER_ADMIN`.
  - Self-role change (`actorId && id === actorId && requestedRole !== existing.role`) and self-suspension (`actorId && id === actorId && status !== 'Active'`) are blocked.
- **Gaps / Weaknesses Found:**
  - `UsersController` uses inline TypeScript `@Body()` types (`body: { fullName?: string; ... }`) instead of `class-validator` DTO classes — NestJS `ValidationPipe` (`whitelist: true, forbidNonWhitelisted: true`) cannot validate or strip extra properties on inline interfaces at runtime.
  - `p02-security.spec.ts` tests `UsersService` with mocked Prisma, but has **no HTTP-level test** for `POST /users` or `PATCH /users/:id`.
- **Classification:** **VERIFIED SECURE** *(at service/controller logic level; runtime DTO validation & HTTP tests incomplete)*

### Finding 2 — `SUPER_ADMIN` & Company-Level Billing Access
- **Evidence:** `backend/src/modules/billing/billing.controller.ts:124-128`, `billing.service.ts:22-25`
- **Verification:**
  - `GET /api/v1/billing/superadmin-summary` has `@Roles('SUPER_ADMIN')` and `BillingService.getSuperAdminSummary(actorRole)` throws `ForbiddenException` if `actorRole !== 'SUPER_ADMIN'`.
  - `GET /billing/dashboard`, `GET /billing/audit-ledger`, and `GET /billing/monthly-rent` pass `managerId` (`PROPERTY_MANAGER`) and `ownerId` (`OWNER`).
- **Gaps / Weaknesses Found:**
  - `resolveCompanyId(user, companyId)` in `BillingController` ignores client-supplied `companyId` for non-`SUPER_ADMIN` roles (uses `user.companyId`).
  - Newly added `expenses` endpoints (`GET /expenses`, `GET /expenses/:id`, `POST /expenses`, `PATCH /expenses/:id`, `POST /expenses/:id/payments` in `expenses.controller.ts`) and `billing.service.ts:832+` were **not audited/updated in P0.2** and lack `ownerId`/`managerId` scoping.
- **Classification:** **VERIFIED SECURE** *(for `superadmin-summary` & core billing summaries; `expenses` scoping gap noted)*

### Finding 3 — Tenant Payment Restrictions & Invoice Settlement
- **Evidence:** `backend/src/modules/billing/billing.controller.ts:85-106`, `billing.service.ts:304-415`
- **Verification:**
  - `'TENANT'` removed from `@Roles(...)` on `POST /api/v1/payments` (`SUPER_ADMIN`, `ADMIN`, `PROPERTY_MANAGER`, `COLLECTION` only).
  - `BillingService.recordPayment` explicitly throws `ForbiddenException` if `actorRole === 'TENANT'`, scopes `PROPERTY_MANAGER` to `managerId`, rejects `amount <= 0`, rejects settling an already-`PAID` invoice, and rejects over-payment beyond remaining balance inside `prisma.$transaction`.
  - `POST /payments` uses inline `@Body()` type instead of a DTO class (no `class-validator` runtime validation on `amount` type/non-whitelisted fields).
  - No payment gateway SDK, webhook endpoint, signature verification, or idempotency table exists.
- **Classification:** **BLOCKED BY MISSING PAYMENT GATEWAY** *(tenant self-settlement is **VERIFIED SECURE** via blocking; online gateway + webhook verification cannot be implemented without provider/schema)*

### Finding 4 — Communications Broadcast & Conversation Permissions
- **Evidence:** `backend/src/modules/communications/communications.controller.ts:12-90`, `communications.service.ts:275-595`
- **Verification:**
  - `RolesGuard` added to `CommunicationsController`; `POST /communications/broadcasts` restricted to `@Roles('SUPER_ADMIN', 'ADMIN', 'PROPERTY_MANAGER')` + service-level `actorRole` check.
  - `sendMessage` and `markConversationRead` require `participantAId === currentUserId || participantBId === currentUserId` (removed `{ participantAId: null }` bypass).
- **Gaps / Weaknesses Found:**
  - `POST /communications/conversations` (`createConversation`) sets `participantAId: currentUserId || null` and leaves `participantBId: null`. While `OWNER`/`PM`/`ADMIN` can create such a row, the intended recipient (`participantBId`) is not linked, and `PATCH /communications/conversations/:id/read` has **no HTTP test** in `p02-security.spec.ts`.
  - `STARTER_CONVERSATIONS` unused variable in `communications.service.ts:9` causes `npm run lint:check` to fail.
- **Classification:** **VERIFIED SECURE** *(broadcasts & participant isolation fixed; `createConversation` `participantBId` design incomplete)*

### Finding 5 — Suspended / Unverified User Authentication & JWT Validation
- **Evidence:** `backend/src/modules/auth/auth.service.ts:39-44`, `backend/src/modules/auth/strategies/jwt.strategy.ts:31-38`
- **Verification:**
  - `AuthService.validateUser` throws `UnauthorizedException` if `!user.isVerified`.
  - `JwtStrategy.validate` re-fetches user from DB (`usersService.findById(payload.sub)`) and throws `UnauthorizedException` if `!user.isVerified`.
  - Existing tokens for newly suspended users are invalidated immediately on the next request.
- **Gaps / Weaknesses Found:**
  - No HTTP-level test with a real `JwtAuthGuard` + `JwtStrategy` (because `JwtAuthGuard` is mocked in `p02-security.spec.ts`).
- **Classification:** **VERIFIED SECURE** *(verified at `AuthService` and `JwtStrategy` unit level)*

### Finding 6 — Ownership Checks & IDOR (`Maintenance`, `Leases`, `Billing`, `Documents`)
- **Evidence:**
  - `maintenance.controller.ts:129-195`, `maintenance.service.ts:107-290`
  - `leases.controller.ts:57-125`, `leases.service.ts:53-200`
  - `billing.controller.ts:148-195`, `billing.service.ts:442-615`
  - `documents.service.ts:53-125`
- **Verification & Gaps:**
  - **Fixed:** `MaintenanceService.findOne`, `updateStatus`, `updateWorkOrder`, `removeWorkOrder`, `dispatchWorkOrder`; `LeasesService.findOne`, `create`, `updateStatus`, `remove`, `getLeasePdf`; `BillingService.createInvoice`, `previewLateFee`, `getInvoice`, `updateInvoice`, `deleteInvoice`, `getPayment`; `DocumentsService.validateDocumentRefs`.
  - **Unfixed Related Endpoints (Not Covered in P0.2):**
    1. `MaintenanceController` `inspections` (`GET/POST/PATCH/DELETE /maintenance/inspections*`): only `companyId` checked — no `ownerId`, `managerId`, or `inspectorId` scoping.
    2. `ExpensesController` (`GET/POST/PATCH /expenses*`): only `companyId` checked — no `ownerId` or `managerId` scoping.
    3. `TenantsController` (`GET/PATCH/DELETE /tenants/:id`, `POST /tenants`, `gate-passes`, `packages`): no `managerId` scoping for `PROPERTY_MANAGER`.
    4. `LeasingController` (`leads`, `applications`, `screenings`): no `ownerId`/`managerId` scoping and no cross-company FK validation on `propertyId`/`unitId`/`applicationId`/`tenantId`.
    5. `PropertiesService.create`/`update`: `dto.ownerId` and `dto.managerId` not verified to belong to `targetCompanyId`.
    6. `DocumentsService`: `TENANT` uploading via `POST /documents` or `/upload` is validated against `companyId`, but `tenantId`/`leaseId` are not restricted to the caller's own `tenant.userId === user.id`, and `category: 'Policy'` is not restricted to `ADMIN`/`PM`.
- **Classification:** **PARTIALLY VERIFIED** *(targeted P0.2 routes fixed, but related endpoints & `Prisma` `where`-clause assertions in tests are incomplete)*

---

## 3. Critical Assessment of `p02-security.spec.ts` (19 Tests)

| Test Group | What It Actually Tests | False-Positive / Coverage Limitation |
|---|---|---|
| **1. Users Privilege Escalation (5 tests)** | `UsersService` hierarchy logic (`PROPERTY_MANAGER` vs `ADMIN`, self-role change, `ADMIN` vs `SUPER_ADMIN`) | `PrismaService` is mocked; **no HTTP-level test** for `POST /users` or `PATCH /users/:id` |
| **2. Auth & JWT (2 tests)** | `AuthService.validateUser` and `JwtStrategy.validate` reject `isVerified: false` | `@nestjs/jwt` and `@nestjs/passport` are mocked; real Passport/JWT filter chain not exercised over HTTP |
| **3. Billing & Payments (4 tests)** | `getSuperAdminSummary` role check, `recordPayment` `TENANT` block, duplicate `PAID` invoice rejection, `getInvoice`/`getPayment` `NotFoundException` | IDOR tests mock `findFirst.mockResolvedValue(null)` **without asserting the `where` clause arguments** (`expect(...).toHaveBeenCalledWith(...)`) — a regression dropping `ownerId`/`tenantUserId` from `where` would still pass this mock |
| **4. Maintenance, Leases & Comms (3 tests)** | `findOne`/`updateWorkOrder`/`getLeasePdf`/`markConversationRead` throw when `findFirst` returns `null`; `createBroadcast` rejects `TENANT` | Same mock limitation: `findFirst.mockResolvedValue(null)` does not assert the Prisma `where` filter contents |
| **5. HTTP Guard Integration (5 tests)** | Real NestJS HTTP routing + `RolesGuard` + `CompanyScopeGuard` for `GET /billing/superadmin-summary` (`403`/`200`), `POST /payments` (`403`), `POST /communications/broadcasts` (`403`), `GET /users?companyId=comp-other` (`403`) | `JwtAuthGuard` and services are mocked; missing negative HTTP tests for `POST/PATCH /users`, `PATCH /communications/conversations/:id/read`, `GET /maintenance/:id`, `GET /leases/:id`, `GET /invoices/:id`, `GET /payments/:id` |

---

## 4. Prioritized List of Unresolved Security Risks

1. **HIGH — Stale Prisma Client Breaking Build & Tests:** `npx tsc --noEmit`, `npm test`, and `npm run test:e2e` currently fail because `npx prisma generate` was not run after `Expense` and `PropertyInspection` were merged into `schema.prisma`.
2. **HIGH — Unscoped New Modules (`expenses` & `maintenance/inspections`):** `OWNER` and `PROPERTY_MANAGER` can access company-wide expenses and inspections without `ownerId`/`managerId` filtering.
3. **HIGH — Unscoped `tenants/:id` & `leasing/*` Endpoints:** `PROPERTY_MANAGER` is not scoped by `managerId` on single-tenant endpoints or leasing pipeline; `LeasingService` and `PropertiesService` do not validate cross-company foreign keys (`propertyId`, `unitId`, `ownerId`, `managerId`, `applicationId`, `tenantId`).
4. **HIGH — Document Upload Ownership Gap (`TENANT`):** `DocumentsService.create`/`uploadFile` checks `companyId` on `tenantId`/`leaseId` but does not restrict `TENANT` to their own `tenant.userId` or block `TENANT` from uploading `'Policy'`/`'Notice'` documents.
5. **MEDIUM — Inline `@Body()` Types Bypassing `ValidationPipe`:** `UsersController`, `BillingController` (`POST /invoices`, `PATCH /invoices/:id`, `POST /payments`, `POST /payments/quote`), and `MaintenanceController` (`POST /maintenance/staff`, `inspections`) lack `class-validator` DTO classes.
6. **MEDIUM — Test Suite Mock Blind Spot:** Service-level IDOR tests in `p02-security.spec.ts` do not assert Prisma `where` arguments, and HTTP tests mock `JwtAuthGuard`.
7. **BLOCKED — Payment Gateway & Webhook Verification:** Tenant online payment checkout and signed webhook settlement remain unimplemented pending provider & schema approval.
