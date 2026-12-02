# WHATS LANDLORD — P0.2 SECURITY REMEDIATION REPORT

**Date:** 2026-12-02  
**Scope:** Backend Role Authorization, Financial Integrity, Account Status Enforcement & IDOR Remediation (`backend/`; `expo/` untouched; no DB migrations; no commits/pushes)

---

## 1. Executive Summary

P0.2 remediated the critical role authorization, privilege escalation, cross-company summary leakage, unverified tenant self-payment, suspended-account login bypass, communications authorization, and single-record/aggregate IDOR vulnerabilities identified in `backend/docs/WHATS_LANDLORD_COMPLETE_SOFTWARE_FLOW_AND_ACCESS_AUDIT.md`.

- **Fixed & Verified (Backend):** Findings 1, 2, 4, 5, 6, plus blocking unverified `TENANT` self-settlement in Finding 3 (`POST /api/v1/payments`) and preventing duplicate settlement of already-`PAID` invoices.
- **Blocked Pending Approval / Configuration (Finding 3 Gateway/Webhook):** No third-party payment gateway SDK (Stripe/Razorpay/etc.), webhook endpoint, webhook signing secret, or webhook event-idempotency table exists in the current architecture. Online tenant payment gateway verification and webhook signature validation are therefore marked **BLOCKED — APPROVAL REQUIRED** (no fake gateway was introduced).
- **Expo Frontend:** Completely untouched.

---

## 2. Initial Git & Repository Safety Status

- **Repository Root:** `property-app/` (`backend/` + `expo/`; no nested `.git` in `expo/`)
- **Branch:** `main` (`d668496 yashuzzzzs`, ahead 1 of `origin/main` `https://github.com/choudharyyashu/property-app.git`)
- **Pre-Remediation Working Tree:** Clean (`git diff --stat` and `git diff --cached --stat` empty; no merge/rebase/conflict state)
- **Git Operations:** Zero commits, zero pushes, zero destructive Git commands performed.

---

## 3. Previous Audit Findings Verified Against Current Code

| Finding | Verified Against Source Code | Status Before P0.2 |
|---|---|---|
| **1. Users Privilege Escalation** | `users.controller.ts` & `users.service.ts` allowed `PROPERTY_MANAGER` to create/promote/modify/delete `ADMIN` and modify own role | **Confirmed** |
| **2. Cross-Company Billing Summary Leak** | `billing.controller.ts:124` allowed `ADMIN` & `PROPERTY_MANAGER` on `GET /billing/superadmin-summary` | **Confirmed** |
| **3. Unverified Tenant Self-Payment** | `billing.controller.ts:85` allowed `TENANT` on `POST /payments`; `billing.service.ts:343` immediately set `PaymentStatus.PAID`; no payment gateway/webhook exists | **Confirmed (No Gateway)** |
| **4. Communications Authorization** | `communications.controller.ts:12` omitted `RolesGuard`; `markConversationRead` (`communications.service.ts:560`) omitted participant check; `sendMessage` allowed `{ participantAId: null }` | **Confirmed** |
| **5. Suspended User Login Bypass** | `auth.service.ts:39` and `jwt.strategy.ts:32` did not check `user.isVerified` | **Confirmed** |
| **6. Missing Ownership Checks & IDOR** | `maintenance.service.ts:174,212`, `leases.service.ts:53,170`, `billing.service.ts:442,487,514,556,592`, `documents.service.ts:53,74` lacked `ownerId`/`managerId`/`tenantUserId`/`staffUserId` or ref validation | **Confirmed** |

---

## 4. Actual Files Changed

- `backend/src/modules/users/users.controller.ts`
- `backend/src/modules/users/users.service.ts`
- `backend/src/modules/auth/auth.service.ts`
- `backend/src/modules/auth/strategies/jwt.strategy.ts`
- `backend/src/modules/communications/communications.controller.ts`
- `backend/src/modules/communications/communications.service.ts`
- `backend/src/modules/billing/billing.controller.ts`
- `backend/src/modules/billing/billing.service.ts`
- `backend/src/modules/maintenance/maintenance.controller.ts`
- `backend/src/modules/maintenance/maintenance.service.ts`
- `backend/src/modules/leases/leases.controller.ts`
- `backend/src/modules/leases/leases.service.ts`
- `backend/src/modules/documents/documents.service.ts`
- `backend/src/modules/p02-security.spec.ts` *(New test suite)*

---

## 5. Root Cause & Fix Implemented for Each Finding

1. **Finding 1 — Users Privilege Escalation (`users.controller.ts`, `users.service.ts`):**
   - **Root Cause:** `mapRoleInput` mapped `'ADMIN'` without checking caller role; no self-role-change check or `SUPER_ADMIN` protection existed.
   - **Fix:** Added `assertCanManageTargetRole(actorRole, targetRole)` blocking `PROPERTY_MANAGER` from creating, updating, suspending, or deleting `ADMIN`/`SUPER_ADMIN`, blocking `ADMIN` from touching `SUPER_ADMIN`, and blocking self-role-elevation or self-suspension.

2. **Finding 2 — Cross-Company Billing Summary Leak (`billing.controller.ts`, `billing.service.ts`):**
   - **Root Cause:** `GET /billing/superadmin-summary` had `@Roles('SUPER_ADMIN', 'ADMIN', 'PROPERTY_MANAGER')` and no service-level role check.
   - **Fix:** Restricted controller `@Roles('SUPER_ADMIN')` and enforced `actorRole === 'SUPER_ADMIN'` in `BillingService.getSuperAdminSummary()`.

3. **Finding 3 — Payment Verification & Unauthorized Invoice Settlement (`billing.controller.ts`, `billing.service.ts`):**
   - **Root Cause:** `TENANT` was included in `POST /payments`, which unconditionally created `PaymentStatus.PAID` and updated `RentInvoice.status` to `PAID` with no payment gateway.
   - **Fix:** Removed `TENANT` from `POST /payments` (`@Roles('SUPER_ADMIN', 'ADMIN', 'PROPERTY_MANAGER', 'COLLECTION')`) and added a service-layer `TENANT` block, `managerId` scoping for `PROPERTY_MANAGER`, over-payment / already-`PAID` duplicate settlement guards inside `prisma.$transaction`. *(Online gateway & webhook verification remain `BLOCKED — APPROVAL REQUIRED`.)*

4. **Finding 4 — Communications Authorization (`communications.controller.ts`, `communications.service.ts`):**
   - **Root Cause:** `RolesGuard` was missing on `CommunicationsController`; `markConversationRead` only checked `companyId`; `sendMessage` allowed `participantAId: null`.
   - **Fix:** Added `RolesGuard` and `@Roles(...)` on all 5 endpoints (`POST /broadcasts` restricted to `SUPER_ADMIN`, `ADMIN`, `PROPERTY_MANAGER`), enforced participant membership in `sendMessage` and `markConversationRead`, and enforced role check inside `createBroadcast`.

5. **Finding 5 — Suspended / Unverified User Login Bypass (`auth.service.ts`, `jwt.strategy.ts`):**
   - **Root Cause:** `User.isVerified` was toggled by `PATCH /users/:id/status` (`Suspended`/`Revoked`) but ignored by `AuthService.validateUser` and `JwtStrategy.validate`.
   - **Fix:** Enforced `if (!user.isVerified) throw new UnauthorizedException(...)` in both `AuthService.validateUser` and `JwtStrategy.validate`.

6. **Finding 6 — Missing Ownership Checks & IDOR (`maintenance`, `leases`, `billing`, `documents`):**
   - **Root Cause:** Single-record and aggregate endpoints filtered only by `companyId`.
   - **Fix:** Enforced `tenantUserId`, `managerId`, `ownerId`, and `staffUserId` across `MaintenanceService.findOne`, `updateStatus`, `updateWorkOrder`, `removeWorkOrder`, `dispatchWorkOrder` (assignee company validation); `LeasesService.findOne`, `create`, `updateStatus`, `remove`, `getLeasePdf`; `BillingService.createInvoice`, `previewLateFee`, `getInvoice`, `updateInvoice`, `deleteInvoice`, `getPayment`, `getDashboardStats`, `getAuditLedger`, `getMonthlyRentSummary`; and `DocumentsService.validateDocumentRefs`.

---

## 6. Role-Wise Permission Behavior After Remediation

- **`SUPER_ADMIN`:** Full platform & company access, including `GET /billing/superadmin-summary` and `SUPER_ADMIN` user management.
- **`ADMIN`:** Full company-scoped access; cannot access `superadmin-summary` or modify/delete `SUPER_ADMIN`.
- **`PROPERTY_MANAGER`:** Scoped to `managerId` on properties, units, leases, invoices, payments, billing aggregates, and maintenance; cannot create/promote/modify/delete `ADMIN` or `SUPER_ADMIN`.
- **`OWNER`:** Scoped to `ownerId` on properties, leases, invoices, payments, maintenance, and billing aggregates (`owner-summary`, `dashboard`, `audit-ledger`, `monthly-rent`); read-only on financials.
- **`TENANT`:** Scoped to own `userId` on leases, invoices, payments, maintenance requests, gate passes, packages, and documents; blocked from `POST /payments` self-settlement and `POST /communications/broadcasts`; chat restricted to `Property Manager`.
- **`STAFF`:** Scoped to assigned work orders (`assignedUserId === user.id`) for read/update; blocked from reassigning work orders or sending broadcasts; chat restricted to `Property Manager`.
- **`COLLECTION`:** Company-scoped read on properties/tenants/leases/invoices/payments/billing aggregates and manual `POST /payments` / `POST /invoices` / `PATCH /invoices/:id`.

---

## 7. Payment Workflow Before & After Remediation

- **Before:** `POST /api/v1/payments` accepted `TENANT`, `PROPERTY_MANAGER`, `COLLECTION`, `ADMIN`, `SUPER_ADMIN` and immediately created `RentPayment(PAID)`, marked `RentInvoice(PAID)`, and decremented `Tenant.balance` inside `$transaction` with no duplicate-settlement check and no gateway verification.
- **After:**
  - **Manual Recording (Preserved):** `SUPER_ADMIN`, `ADMIN`, `PROPERTY_MANAGER` (scoped to `managerId`), and `COLLECTION` can record verified manual payments (`ACH_BANK_TRANSFER`, `CREDIT_CARD`, `AUTO_PAY`, `CHECK`, `CASH`) inside `prisma.$transaction`, with guards against `amount <= 0`, already-`PAID` invoices, and over-payment beyond remaining balance.
  - **Tenant Self-Payment:** Blocked at both `RolesGuard` (`403`) and `BillingService.recordPayment` (`ForbiddenException`) until an approved payment gateway + signed webhook flow is configured.

---

## 8. Tests Added & Commands Executed

- **Added:** `backend/src/modules/p02-security.spec.ts` (19 tests: service unit tests + NestJS HTTP `supertest` controller+guard integration tests with `RolesGuard` & `CompanyScopeGuard`; `@nestjs/jwt` and `@nestjs/passport` mocked in unit/guard harness due to Jest CJS/ESM config).

| Check | Command | Actual Result |
|---|---|---|
| TypeScript | `cd backend; npx tsc --noEmit` | **PASSED** (`exit 0`) |
| Prisma Schema | `cd backend; npx prisma validate` | **PASSED** (`exit 0`) |
| NestJS Build | `cd backend; npm run build` | **PASSED** (`exit 0`) |
| Unit & Security Tests | `cd backend; npm test -- --no-coverage` | **PASSED** (`17 suites, 70 tests passed`, including `19/19` in `p02-security.spec.ts`) |
| E2E Tests | `cd backend; npm run test:e2e` | **PASSED** (`1 suite, 3 tests passed`) |
| Targeted Spec Lint | `cd backend; npx eslint "src/modules/p02-security.spec.ts" --quiet` | **PASSED** (`exit 0`) |
| Full ESLint Check | `cd backend; npm run lint:check` | **FAILED** (`exit 1` — pre-existing `STARTER_CONVERSATIONS` unused var error in `communications.service.ts` + 434 warnings; 0 errors in `p02-security.spec.ts`) |

---

## 9. Required Configuration, Migrations & Remaining Risks

1. **Payment Gateway & Webhook (Approval Required):** Choose provider (e.g., Stripe/Razorpay), add `PAYMENT_WEBHOOK_SECRET`, create `webhook_events` / `gateway_transactions` schema fields, and implement `POST /api/v1/payments/webhook` with HMAC signature verification and idempotency before re-enabling tenant online payments.
2. **Pre-existing ESLint Cleanup:** Remove unused `STARTER_CONVERSATIONS` constant in `communications.service.ts` when convenient.
3. **Remaining Lower-Priority Scope:** `TenantsService.findOne`/`update`/`remove` and `LeasingService` still scope by `companyId` without `managerId`/`ownerId` filtering.
