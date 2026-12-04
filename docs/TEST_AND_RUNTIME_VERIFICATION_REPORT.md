# TEST AND RUNTIME VERIFICATION REPORT — WhatsLandlord

**Audit Date:** 2026-12-03  
**Mode:** STRICT READ-ONLY (No source edits, no DB writes; executed on `HEAD` `da12a75` + working tree edits)

---

## 1. Executed Build, Static Analysis, Lint & Test Suite Results

| Verification Check | Exact Command | Exit Code | Observed Result | Verification Classification |
|---|---|---:|---|---|
| **Backend TypeScript** | `cd backend; npx tsc --noEmit` | `0` | `0` errors | **Static code verified (`PASS`)** |
| **Prisma Schema Validation** | `cd backend; npx prisma validate` | `0` | `prisma\schema.prisma` valid (`25` models) | **Schema verified (`PASS`)** |
| **Backend Production Build** | `cd backend; npm run build` | `0` | `nest build` succeeded (`0` errors) | **Build verified (`PASS`)** |
| **Backend Full Jest Unit/Security Suite** | `cd backend; npm test -- --no-coverage` | `0` | **26 passed / 26 total suites; 166 passed / 166 total tests** (`p02`–`p08`, services, guards, calculator, filters) | **Mocked unit/controller test verified (`PASS`)** *(Mocks `PrismaService` & `JwtAuthGuard`/`passport-jwt`)* |
| **Backend E2E Smoke Suite** | `cd backend; npm run test:e2e` | `0` | **1 passed / 1 total suite; 3 passed / 3 total tests** (`/api/v1/health`, CORS rejection, unknown route filter) | **Runtime E2E smoke verified (`PASS`)** |
| **Backend Full ESLint** | `cd backend; npm run lint:check` | `1` | **634 problems (`1` error, `633` warnings)** — error at `backend/src/modules/p04-security.spec.ts:7:10` unused `'UserRole'` (`@typescript-eslint/no-unused-vars`) | **Static lint verified (`FAIL — 1 error`)** |
| **Expo TypeScript** | `cd expo; npx tsc --noEmit` | `0` | `0` errors | **Static code verified (`PASS`)** |
| **Expo ESLint** | `cd expo; npm run lint` | `1` | **380 problems (`96` errors, `284` warnings)** — `47` `react/no-unescaped-entities`, `22` `react-hooks/set-state-in-effect` / render rules, `21` variable-before-declaration errors, `6` render-creation errors; Babel note that `OwnerPortal.tsx` exceeds `500KB`. *(Side-effect note: `expo lint` auto-generated untracked `expo/eslint.config.js`)* | **Static lint verified (`FAIL — 96 errors`)** |

---

## 2. Live Runtime & Database Inspection Results (Read-Only)

| Probe / Service | Target | Observed Result | Classification |
|---|---|---|---|
| **Running Backend Process** | PID `2500` (`node dist/main` on port `3000`) | `GET http://localhost:3000/api/v1/health` -> **`200 OK`** (`database.status: "connected"`, `"MySQL 8.0+ (InnoDB)"`) | **Read-only API & DB verified (`PASS`)** |
| **Running Metro Bundler** | PID `14092` (`expo start -c` on port `8081`) | `GET http://localhost:8081` -> **`200 OK`** | **Dev server health verified (`PASS`)** |
| **Auth Enforcement Probe** | `GET http://localhost:3000/api/v1/properties` (no JWT) | HTTP **`401 Unauthorized`** | **Read-only API verified (`PASS`)** |
| **CORS Origin Probes** | `Origin: http://localhost:8081` vs `Origin: http://192.168.1.137:8081` | `localhost:8081` -> `Access-Control-Allow-Origin: http://localhost:8081` (`PASS`); `192.168.1.137:8081` -> empty `Access-Control-Allow-Origin` (`FAIL` for LAN browser usage matching `expo/.env:3`) | **Read-only CORS verified (`PARTIAL / FAIL ON LAN`)** |
| **Railway MySQL Read-Only Schema & Integrity** | `railway` on `turntable.proxy.rlwy.net:38299` (MySQL `8.4.13`) | `25` tables, `41` FKs, `12` enums all match `schema.prisma`; `0` orphan FKs; **0 `_prisma_migrations` table**; `1` `owner_id=NULL` property; `5/5` tenants unleased; `18` tables at `0` rows | **Database verified (`PASS schema / SPARSE data`)** |

---

## 3. Explicitly NOT VERIFIED (Audit Boundaries)

Per strict read-only rules (no remote DB writes, no `POST /auth/login` mutating `lastActiveAt`, no seed/test row creation):
1. **Live Authenticated HTTP CRUD Execution:** `POST`, `PATCH`, `PUT`, `DELETE`, and role-scoped `GET` flows using real JWT tokens against live Railway MySQL were **NOT TESTED**.
2. **Interactive Mobile (iOS/Android) & Browser End-to-End Click-Through:** Interactive navigation, form submissions, multipart file uploads, native PDF downloads, and modal state transitions across all 5 portals were **NOT TESTED** live (static analysis only).
3. **Database Migration History & Concurrency Under Load:** Prisma migration deployment (`migrate deploy`) and concurrent payment locking under real MySQL `REPEATABLE READ` were **NOT TESTED**.
