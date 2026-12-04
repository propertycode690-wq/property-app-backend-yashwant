# Phase 3.1 — Regression Test & Build Verification Results

**Date:** 2026-12-03  
**Important Scope Note:** All backend Jest specs use mocked Prisma/controller contexts (`RolesGuard`, mocked `SettingsService`, etc.) and `node --test` tests exercise pure frontend access-control & metric helpers. Live Railway MySQL connectivity/table counts were verified earlier read-only; live authenticated write/CRUD requests against Railway MySQL were intentionally **not** run per strict read-only safety rules.

---

## 1. Exact Command Results (Post-Final Edit)

| Target | Check | Command | Exit Code | Observed Output |
|---|---|---|---|---|
| **Backend** | Prisma Validate | `cd backend; npx prisma validate` | `0` | `The schema at prisma\schema.prisma is valid` |
| **Backend** | TypeScript | `cd backend; npx tsc --noEmit` | `0` | `0` errors |
| **Backend** | Nest Build | `cd backend; npm run build` | `0` | Clean compilation (`nest build`) |
| **Backend** | Unit & Security Jest Suites | `cd backend; npm test -- --no-coverage` | `0` | **27 passed, 27 total suites; 170 passed, 170 total tests** (24.731 s), including new `p09-phase3-1-settings-security.spec.ts` (4/4 tests) |
| **Backend** | E2E Suite | `cd backend; npm run test:e2e` | `0` | **1 passed, 1 total suite; 3 passed, 3 total tests** (8.829 s) |
| **Backend** | ESLint | `cd backend; npm run lint:check` | `0` | **0 errors, 636 warnings** |
| **Expo** | Phase 3.1 Access, Route Guard & Metrics Regression Tests | `node --test expo/scripts/phase3-1-access-and-data.test.mjs` | `0` | **8 passed, 8 total tests** (0 failed) |
| **Expo** | TypeScript | `cd expo; npx tsc --noEmit` | `0` | `EXPO_TSC=0` (`0` errors) |
| **Expo** | Import / Asset / Route Integrity Scan | Node AST/regex check across `expo/src` + `backend/src` | `0` | `brokenImports=0, brokenRequires=0, routeCount=98` |
| **Expo** | ESLint | `cd expo; npm run lint` | `1` | `266 problems (87 errors, 179 warnings)` — **0 errors** in all 15 files touched/added in Phase 3.1; 87 pre-existing errors remain in untouched portal/tab files |

---

## 2. New Regression Tests Added

1. `backend/src/modules/p09-phase3-1-settings-security.spec.ts` (`4` tests):
   - Verifies `GET /settings` permits `SUPER_ADMIN`, `OWNER`, `PROPERTY_MANAGER` and rejects `STAFF`, `TENANT`, `ADMIN` (`ForbiddenException`).
   - Verifies `PUT /settings` permits `OWNER`, `PROPERTY_MANAGER` and rejects **`SUPER_ADMIN`**, `STAFF`, `TENANT`, `ADMIN` (`ForbiddenException`).
   - Verifies `SettingsController.updateSettings` locks company context to `user.companyId` and ignores `?companyId=` query spoofing for `OWNER` and `PROPERTY_MANAGER`.
   - Verifies `SettingsService` rejects non-`SUPER_ADMIN` requests lacking a verified `companyId`.
2. `expo/scripts/phase3-1-access-and-data.test.mjs` (`8` tests):
   - Verifies `canViewDrawerMenu` per-role visibility for `super_admin`, `owner`, `property_manager`, `staff`, and `tenant` (confirming `Communications` is hidden from `super_admin` and `Settings` is hidden from `owner`, `staff`, `tenant`).
   - Verifies `resolveAuthenticatedSession` & `evaluateRouteAccess` reject `null`, empty token, malformed JSON, and legacy `'ADMIN'` roles.
   - Verifies all 6 guarded standalone routes (`/leasing`, `/documents`, `/reports`, `/settings`, `/communications`, `/property/[id]`) across all 5 active roles.
   - Verifies `buildMonthlyCashflowSeries`, `buildRevenueGrowthSeries`, `countOpenMaintenanceRequests`, and `getExpiringLeasesWithinDays` return zeroes on empty inputs and accurately aggregate real records.
