# ADMIN Role Removal Verification Matrix

**Date:** 2026-12-03  
**Test Suite:** `backend/src/modules/p06-admin-removal-security.spec.ts` (7 tests) + full regression (`24/24` suites, `133/133` tests)

| # | Security / Functional Requirement | Code Evidence | Test Evidence | Status |
|---|---|---|---|---|
| 1 | Legacy `ADMIN` & `COLLECTION` users cannot log in | `auth.service.ts:17-58` (`ACTIVE_USER_ROLES` check) | `p06-admin-removal-security.spec.ts` test 1 (`UnauthorizedException`) | **VERIFIED** |
| 2 | Existing JWTs for legacy `ADMIN` DB users are rejected | `jwt.strategy.ts:7-51` (`ACTIVE_USER_ROLES` check) | `p06-admin-removal-security.spec.ts` test 2 (`UnauthorizedException`) | **VERIFIED** |
| 3 | `RolesGuard` denies `ADMIN` across all core controllers | All 11 business controllers (`@Roles` decorators updated) | `p06-admin-removal-security.spec.ts` test 3 (`ForbiddenException` across 11 handlers) | **VERIFIED** |
| 4 | Cannot create or update any user to `ADMIN` (even as `SUPER_ADMIN`) | `users.service.ts:99-112` (`mapRoleInput`) | `p06-admin-removal-security.spec.ts` test 4 (`ForbiddenException`, no `create`/`update` call) | **VERIFIED** |
| 5 | `OWNER` manages `PM`/`STAFF` in own company, cannot escalate or cross companies | `users.service.ts:115-128`, `users.controller.ts:34-118`, `company-scope.guard.ts` | `p06-admin-removal-security.spec.ts` test 5 | **VERIFIED** |
| 6 | `SUPER_ADMIN` retains platform billing summary while `OWNER` is denied | `billing.controller.ts:141`, `billing.service.ts:22-25` | `p06-admin-removal-security.spec.ts` test 6 | **VERIFIED** |
| 7 | Financial workflows (`createInvoice`, `recordPayment`, `findAllInvoices`, `quotePayment`) remain intact | `billing.controller.ts:25-230` | `p06-admin-removal-security.spec.ts` test 7 + `billing.service.spec.ts` + `p02-security.spec.ts` | **VERIFIED** |
| 8 | `OWNER` can manage units only on owned properties | `properties.controller.ts:75-130`, `properties.service.ts:289-388` | Compiled (`tsc` exit 0) & `properties.service.spec.ts` passes | **VERIFIED** |
| 9 | Expo frontend removes `ADMIN` role & compiles cleanly | `roleStore.ts`, `login.tsx`, `signup.tsx`, `dashboard.tsx`, `CompanySettings.tsx`, `GlobalNavigationDrawer.tsx`, `properties.tsx` | `cd expo && npx tsc --noEmit` exited `0` | **VERIFIED** |
| 10 | Combined `ADMIN` + `COLLECTION` DB enum migration | `backend/prisma/schema.prisma:21-28` | Held pending production DB check & explicit approval | **PENDING MIGRATION** |
