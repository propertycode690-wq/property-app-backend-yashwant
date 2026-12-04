# Phase 2 Security Fix Report — WhatsLandlord

**Date:** 2026-12-03  
**Scope:** Backend NestJS API (`backend/`) and Expo client (`expo/`)  
**Database Rule Enforced:** Read-only posture maintained; no remote database writes, migrations, or row cleanups executed.

---

## Summary of Security Vulnerabilities Fixed

Every finding below is documented with its original audit finding, actual root cause, modified files, implemented fix, tests executed, verification result, and remaining limitations.

### 1. Unconditional `SUPER_ADMIN` Bypass in `RolesGuard` & Operational Routes
- **Original Finding:** `RolesGuard` unconditionally returned `true` when `normalizedUserRole === 'SUPER_ADMIN'`, allowing `SUPER_ADMIN` to invoke operational write routes (leases, maintenance, properties, billing invoices/payments, documents) even where `@Roles(...)` omitted `SUPER_ADMIN`.
- **Actual Root Cause:** `backend/src/common/guards/roles.guard.ts` had an unconditional early return (`if (normalizedUserRole === 'SUPER_ADMIN') return true;`) before checking `requiredRoles`, and operational controller `@Roles(...)` decorators still included `'SUPER_ADMIN'`.
- **Files Modified:**
  - `backend/src/common/guards/roles.guard.ts`
  - `backend/src/common/guards/roles.guard.spec.ts`
  - `backend/src/modules/tenants/tenants.controller.ts`
  - `backend/src/modules/properties/properties.controller.ts`
  - `backend/src/modules/leases/leases.controller.ts`
  - `backend/src/modules/leases/leasing.controller.ts`
  - `backend/src/modules/billing/billing.controller.ts`
  - `backend/src/modules/expenses/expenses.controller.ts`
  - `backend/src/modules/maintenance/maintenance.controller.ts`
  - `backend/src/modules/documents/documents.controller.ts`
  - `backend/src/modules/communications/communications.controller.ts`
- **Fix Implemented:** Removed the unconditional `SUPER_ADMIN` bypass in `RolesGuard` so `SUPER_ADMIN` is authorized only when `'SUPER_ADMIN'` is explicitly listed in `@Roles(...)`. Removed `'SUPER_ADMIN'` from operational write routes (tenant/lease/property/invoice/payment/expense/maintenance/work-order/inspection/document/broadcast mutations) and leasing screenings, retaining read-only platform oversight endpoints (`GET` lists/details and `superadmin-summary`).
- **Tests Executed:** `roles.guard.spec.ts`, `p08-phase2-security-regression.spec.ts`, and full backend `npm test -- --no-coverage` (26 suites, 166 tests passed).
- **Verification Result:** **PASS** (unit/controller metadata & guard tests). Live HTTP DB E2E for `SUPER_ADMIN` tokens is **NOT TESTED**.
- **Remaining Limitation:** Operational GET routes still accessible for `SUPER_ADMIN` read-only platform oversight remain explicitly annotated.

### 2. Tenant Detail `passwordHash` Leak & Cross-Owner Payment History Leak (`TenantsService.findOne`)
- **Original Finding:** `GET /tenants/:id` (`TenantsService.findOne`) returned full `user: true` (including `passwordHash`), unscoped `payments`, and private tenant financial/identity documents (`idNumber`, `govIdFile`, `incomeProofFile`, `monthlyIncome`) even for `OWNER`.
- **Actual Root Cause:** `TenantsService.findOne` used `include: { user: true, payments: ... }` without an explicit user `select` projection or property ownership filter on `payments`, and did not redact private KYC fields for `ownerId`.
- **Files Modified:** `backend/src/modules/tenants/tenants.service.ts`
- **Fix Implemented:** Replaced `user: true` with explicit safe `select` (`id`, `name`, `email`, `phone`, `role`, `companyId`, `isVerified`, `createdAt`, `updatedAt`), scoped `payments` using `OR: [{ invoice: { lease: { unit: { property: propFilter } } } }, { invoiceId: null }]` when `companyId`/`ownerId`/`managerId` is set, and redacted `idNumber`, `govIdFile`, `incomeProofFile`, and `monthlyIncome` to `null` when `ownerId` is passed.
- **Tests Executed:** `tenants.service.spec.ts`, `p08-phase2-security-regression.spec.ts`.
- **Verification Result:** **PASS** (verified with Prisma query-shape & mock return assertions).
- **Remaining Limitation:** Unlinked legacy payments (`invoiceId: null`) directly attached to the tenant remain visible under `{ invoiceId: null }`.

### 3. Tenant Creation Account Takeover (`POST /tenants`)
- **Original Finding:** `TenantsService.create` could link an existing email's `User` account across roles/companies or without verification/profile collision checks.
- **Actual Root Cause:** Insufficient validation on existing `User` records matching `dto.email` before linking `userId`.
- **Files Modified:** `backend/src/modules/tenants/tenants.service.ts`
- **Fix Implemented:** Enforced `ConflictException` when matching email belongs to a non-`TENANT` user (e.g., `OWNER`) or already has a `tenantProfile`, and `ForbiddenException` when the existing user belongs to a different `companyId` or has `isVerified === false`.
- **Tests Executed:** `tenants.service.spec.ts`, `p08-phase2-security-regression.spec.ts`.
- **Verification Result:** **PASS**.
- **Remaining Limitation:** Verified against mocked Prisma queries; live DB unique constraint paths remain **NOT TESTED**.

### 4. Leasing Screening PII Exposure to `OWNER`
- **Original Finding:** `OWNER` callers could retrieve full credit/background `screenings` records via leasing application routes.
- **Actual Root Cause:** `LeasingService.listApplications` and `LeasingService.getApplication` unconditionally included `screenings: true`, and `LeasingController` allowed `OWNER` on `/leasing/screenings`.
- **Files Modified:** `backend/src/modules/leases/leasing.service.ts`, `backend/src/modules/leases/leasing.controller.ts`
- **Fix Implemented:** Removed `'SUPER_ADMIN'` and restricted `/leasing/screenings` access appropriately; updated `listApplications` and `getApplication` to omit `screenings` from Prisma `include` when `ownerId` is set.
- **Tests Executed:** `p08-phase2-security-regression.spec.ts`, `p07-owner-isolation-security.spec.ts`.
- **Verification Result:** **PASS**.
- **Remaining Limitation:** None identified in application-level serialization.

### 5. Document & Communication Tenant/Staff Scoping Gaps
- **Original Finding:**
  - `TENANT` could read any company-wide `Policy`/`Notice` document even for another owner's property inside a shared company, or reference arbitrary `propertyId` on upload.
  - `TENANT`/`STAFF` in `CommunicationsService.getHubData` could view company-wide users or stale conversations across owners.
- **Actual Root Cause:** `DocumentsService.findAll`/`validateDocumentRefs` did not restrict `TENANT` Policy/Notice docs or `propertyId` checks to properties with the tenant's lease; `CommunicationsService.getHubData` queried `companyId` directory without filtering PMs by tenant leases / staff property assignments or pruning legacy shared conversations (`participantAId: null`).
- **Files Modified:**
  - `backend/src/modules/documents/documents.service.ts`
  - `backend/src/modules/communications/communications.service.ts`
- **Fix Implemented:**
  - Scoped `TENANT` Policy/Notice document reads and download stream checks strictly to properties where the tenant has a lease (`units.some.leases.some.tenant.userId`); enforced `tenantScopedPropertyWhere` for `refs.propertyId` while preserving lease-level `tenant: { userId }` validation for `refs.leaseId` (`p03-security.spec.ts`).
  - Removed dead mock code (`STARTER_CONVERSATIONS`, `STARTER_BROADCASTS`, `ensureSeededForCompany`) in `CommunicationsService`, restricted `TENANT`/`STAFF` directories strictly to assigned PMs, deleted unscoped `participantAId: null` legacy records, and filtered `conversations` strictly to `allowedUserIds`.
- **Tests Executed:** `documents.service.spec.ts`, `p03-security.spec.ts`, `p08-phase2-security-regression.spec.ts`.
- **Verification Result:** **PASS** (0 ESLint errors on `communications.service.ts`).
- **Remaining Limitation:** Live MySQL `deleteMany` execution on `chat_conversations` is **NOT TESTED** against Railway DB.

### 6. Client-Side Login Bypass & Registration Role Spoofing
- **Original Finding:** Expo `login.tsx` allowed local fallback/bypass when the backend returned 404/network/timeout errors, and `signup.tsx` could expose unauthorized roles.
- **Actual Root Cause:** Permissive `catch` and status-404 branches in `expo/src/app/(auth)/login.tsx`, and missing strict role whitelist in `signup.tsx`.
- **Files Modified:** `expo/src/app/(auth)/login.tsx`, `expo/src/app/(auth)/signup.tsx`, `expo/src/store/roleStore.ts`
- **Fix Implemented:** Removed all auth bypass fallbacks in `login.tsx` (requiring valid `accessToken` + `user.role`), restricted self-signup options strictly to `'owner' | 'property_manager' | 'tenant'`, and added `roleStore.logout()` clearing `AsyncStorage`/`localStorage` auth keys (`@whatslandlord_access_token`, `@whatslandlord_user`) and resetting active portal state.
- **Tests Executed:** `cd expo && npx tsc --noEmit` (EXIT 0).
- **Verification Result:** **PASS** (TypeScript compile check). Live device login UI flow **NOT TESTED**.
- **Remaining Limitation:** `forgot-password.tsx` remains UI-only pending backend password-reset endpoint.
